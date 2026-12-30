jest.mock("../utils/redisClient", () => ({
  get: jest.fn(),
  set: jest.fn().mockResolvedValue("OK"),
  incr: jest.fn().mockResolvedValue(1),
  ping: jest.fn().mockResolvedValue("PONG"),
}));

const redisClient = require("../utils/redisClient");
const config = require("../config");
const cache = require("../middleware/cache");

function mockRes() {
  const res = { headers: {} };
  res.set = jest.fn((k, v) => {
    res.headers[k] = v;
  });
  res.status = jest.fn(() => res);
  res.send = jest.fn(() => res);
  return res;
}

describe("cache middleware", () => {
  const originalEnabled = config.cache.enabled;

  beforeEach(() => {
    jest.clearAllMocks();
    config.cache.enabled = true;
  });

  afterAll(() => {
    config.cache.enabled = originalEnabled;
  });

  it("with CACHE_ENABLED=false: skips Redis and never sets a cache key", async () => {
    config.cache.enabled = false;
    const req = { user: { userId: 1 }, originalUrl: "/api/users" };
    const next = jest.fn();
    await cache(30)(req, mockRes(), next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(redisClient.get).not.toHaveBeenCalled();
    expect(req.cacheKey).toBeUndefined();
  });

  it("on a cache hit: serves the cached body without calling next", async () => {
    redisClient.get.mockResolvedValueOnce(
      JSON.stringify({
        status: 200,
        contentType: "application/json",
        body: '{"users":["Surya"]}',
      })
    );
    const req = { user: { userId: 1 }, originalUrl: "/api/users" };
    const res = mockRes();
    const next = jest.fn();
    await cache(30)(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.send).toHaveBeenCalledWith('{"users":["Surya"]}');
  });

  it("on a cache miss: calls next and sets the cache key/TTL for the proxy to fill", async () => {
    redisClient.get.mockResolvedValueOnce(null);
    const req = { user: { userId: 7 }, originalUrl: "/api/orders" };
    const next = jest.fn();
    await cache(45)(req, mockRes(), next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(req.cacheKey).toBe("cache:7:/api/orders");
    expect(req.cacheTtl).toBe(45);
  });

  it("falls through to next when Redis errors", async () => {
    redisClient.get.mockRejectedValueOnce(new Error("redis down"));
    const next = jest.fn();
    await cache(30)(
      { user: { userId: 1 }, originalUrl: "/api/users" },
      mockRes(),
      next
    );
    expect(next).toHaveBeenCalledTimes(1);
  });
});
