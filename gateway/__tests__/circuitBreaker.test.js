jest.mock("http-proxy-middleware", () => ({
  createProxyMiddleware: () => (req, res, next) => next(),
}));

jest.mock("../utils/redisClient", () => ({
  get: jest.fn().mockResolvedValue(null),
  set: jest.fn().mockResolvedValue("OK"),
  incr: jest.fn().mockResolvedValue(1),
  ping: jest.fn().mockResolvedValue("PONG"),
}));

jest.mock("../services/healthService", () => ({
  getHealthReport: jest.fn().mockResolvedValue({
    status: "ok",
    timestamp: new Date().toISOString(),
    checks: { gateway: { status: "ok" } },
  }),
}));

const mockOrderBreaker = { fire: jest.fn() };
jest.mock("../services/orderService", () => ({
  orderServiceBreaker: mockOrderBreaker,
}));

const request = require("supertest");
const createBreaker = require("../utils/circuitBreaker");
const app = require("../app");

const FAST = {
  timeout: 1000,
  errorThresholdPercentage: 50,
  // Minimum requests before the breaker can open (opossum default is 10).
  volumeThreshold: 5,
  rollingCountTimeout: 10000,
  resetTimeout: 150,
};

describe("createBreaker (opossum wrapper)", () => {
  it("passes through successful results while closed", async () => {
    const breaker = createBreaker(async () => 42, FAST);
    await expect(breaker.fire()).resolves.toBe(42);
    expect(breaker.closed).toBe(true);
    expect(breaker.opened).toBe(false);
  });

  it("opens after failures reach the error threshold at the minimum volume", async () => {
    const failing = jest.fn(async () => {
      throw new Error("order-service down");
    });
    const breaker = createBreaker(failing, FAST);

    for (let i = 0; i < 5; i++) {
      await expect(breaker.fire()).rejects.toThrow("order-service down");
    }
    expect(breaker.opened).toBe(true);
    expect(breaker.stats.failures).toBeGreaterThanOrEqual(5);
  });

  it("rejects fast while open without calling the underlying function", async () => {
    const failing = jest.fn(async () => {
      throw new Error("order-service down");
    });
    const breaker = createBreaker(failing, FAST);
    for (let i = 0; i < 5; i++) {
      await breaker.fire().catch(() => {});
    }
    expect(breaker.opened).toBe(true);

    const callsWhenOpened = failing.mock.calls.length;
    await expect(breaker.fire()).rejects.toThrow(/open/i);
    expect(failing.mock.calls.length).toBe(callsWhenOpened);
  });

  it("goes half-open after resetTimeout and closes on a successful trial", async () => {
    let healthy = false;
    const fn = jest.fn(async () => {
      if (!healthy) throw new Error("order-service down");
      return { orders: ["Order1"] };
    });
    const breaker = createBreaker(fn, FAST);
    for (let i = 0; i < 5; i++) {
      await breaker.fire().catch(() => {});
    }
    expect(breaker.opened).toBe(true);

    healthy = true;
    await new Promise((r) => setTimeout(r, FAST.resetTimeout + 50));
    expect(breaker.halfOpen).toBe(true);

    await expect(breaker.fire()).resolves.toEqual({ orders: ["Order1"] });
    expect(breaker.closed).toBe(true);
    expect(breaker.opened).toBe(false);
  });
});

describe("GET /test-breaker route", () => {
  beforeEach(() => mockOrderBreaker.fire.mockReset());

  it("returns order data when the breaker call succeeds", async () => {
    mockOrderBreaker.fire.mockResolvedValue({ orders: ["Order1"] });
    const res = await request(app).get("/test-breaker");
    expect(res.status).toBe(200);
    expect(res.body.orders).toEqual(["Order1"]);
  });

  it("returns 503 CIRCUIT_BREAKER_OPEN when the breaker rejects", async () => {
    mockOrderBreaker.fire.mockRejectedValue(new Error("Breaker is open"));
    const res = await request(app).get("/test-breaker");
    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe("CIRCUIT_BREAKER_OPEN");
  });
});
