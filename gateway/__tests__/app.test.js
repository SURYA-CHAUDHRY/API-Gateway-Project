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
    checks: {
      gateway: { status: "ok" },
      redis: { status: "ok", latencyMs: 1 },
      userService: { status: "ok", latencyMs: 5 },
      orderService: { status: "ok", latencyMs: 5 },
    },
  }),
}));

const request = require("supertest");
const app = require("../app");

describe("API Gateway", () => {
  it("GET / returns gateway info", async () => {
    const res = await request(app).get("/");
    expect(res.status).toBe(200);
    expect(res.body.message).toBe("API Gateway");
    expect(res.body.docs).toBe("/api-docs");
  });

  it("GET /health returns health report", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(res.body.checks.gateway.status).toBe("ok");
  });

  it("GET /token returns a JWT", async () => {
    const res = await request(app).get("/token");
    expect(res.status).toBe(200);
    expect(res.body.token).toBeDefined();
  });

  it("GET /api/users without token returns 401", async () => {
    const res = await request(app).get("/api/users");
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("GET /unknown returns 404 with structured error", async () => {
    const res = await request(app).get("/unknown-route");
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });

  it("GET /api-docs.json returns OpenAPI spec", async () => {
    const res = await request(app).get("/api-docs.json");
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe("3.0.3");
    expect(res.body.info.title).toBe("API Gateway");
  });
});
