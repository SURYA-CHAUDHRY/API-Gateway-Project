jest.mock("../utils/redisClient", () => {
  const store = new Map();
  let shouldFail = false;
  return {
    __store: store,
    __setFail: (v) => {
      shouldFail = v;
    },
    get: jest.fn(async (key) => {
      if (shouldFail) throw new Error("redis down");
      return store.has(key) ? store.get(key) : null;
    }),
    set: jest.fn(async (key, value) => {
      if (shouldFail) throw new Error("redis down");
      store.set(key, String(value));
      return "OK";
    }),
    incr: jest.fn(async (key) => {
      if (shouldFail) throw new Error("redis down");
      const next = Number(store.get(key) || 0) + 1;
      store.set(key, String(next));
      return next;
    }),
    ping: jest.fn().mockResolvedValue("PONG"),
  };
});

const express = require("express");
const request = require("supertest");
const redisClient = require("../utils/redisClient");
const config = require("../config");
const rateLimiter = require("../middleware/rateLimiter");

const MAX = 3;

function mockRes() {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
}

beforeEach(() => {
  redisClient.__store.clear();
  redisClient.__setFail(false);
  config.rateLimit.maxRequests = MAX;
  jest.clearAllMocks();
});

describe("rateLimiter middleware", () => {
  it("allows the first request, creates the counter with the window TTL", async () => {
    const next = jest.fn();
    await rateLimiter({ ip: "203.0.113.1" }, mockRes(), next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(redisClient.set).toHaveBeenCalledWith("203.0.113.1", 1, {
      EX: config.rateLimit.windowSeconds,
    });
  });

  it("allows requests up to the limit, then returns 429 RATE_LIMIT_EXCEEDED", async () => {
    const ip = "203.0.113.2";
    for (let i = 0; i < MAX; i++) {
      const next = jest.fn();
      await rateLimiter({ ip }, mockRes(), next);
      expect(next).toHaveBeenCalledTimes(1);
    }
    const res = mockRes();
    const next = jest.fn();
    await rateLimiter({ ip }, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(429);
    expect(res.json.mock.calls[0][0].error.code).toBe("RATE_LIMIT_EXCEEDED");
  });

  it("tracks different IPs independently", async () => {
    const ipA = "203.0.113.3";
    for (let i = 0; i < MAX; i++) {
      await rateLimiter({ ip: ipA }, mockRes(), jest.fn());
    }
    // IP A is now at the limit; a different IP still passes.
    const next = jest.fn();
    await rateLimiter({ ip: "203.0.113.4" }, mockRes(), next);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("fails open (calls next) when Redis errors instead of blocking traffic", async () => {
    redisClient.__setFail(true);
    const res = mockRes();
    const next = jest.fn();
    await rateLimiter({ ip: "203.0.113.5" }, res, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalledWith(429);
  });
});

describe("rate limiting (integration)", () => {
  it("returns 429 after RATE_LIMIT_MAX requests from one IP", async () => {
    const app = express();
    app.use(rateLimiter);
    app.get("/ping", (req, res) => res.json({ ok: true }));

    for (let i = 0; i < MAX; i++) {
      const res = await request(app).get("/ping");
      expect(res.status).toBe(200);
    }
    const blocked = await request(app).get("/ping");
    expect(blocked.status).toBe(429);
    expect(blocked.body.success).toBe(false);
    expect(blocked.body.error.code).toBe("RATE_LIMIT_EXCEEDED");
  });
});
