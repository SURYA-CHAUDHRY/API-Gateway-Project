jest.mock("http-proxy-middleware", () => ({
  // Auth-passed requests land here instead of a real backend.
  createProxyMiddleware: () => (req, res) =>
    res.status(200).json({ proxied: true }),
}));

jest.mock("../utils/redisClient", () => ({
  get: jest.fn().mockResolvedValue(null),
  set: jest.fn().mockResolvedValue("OK"),
  incr: jest.fn().mockResolvedValue(1),
  ping: jest.fn().mockResolvedValue("PONG"),
}));

const jwt = require("jsonwebtoken");
const request = require("supertest");
const authenticate = require("../middleware/auth");
const app = require("../app");

const SECRET = process.env.JWT_SECRET;
const validToken = () =>
  jwt.sign({ userId: 7, role: "user" }, SECRET, { expiresIn: "1h" });

function mockRes() {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
}

describe("authenticate middleware", () => {
  it("rejects requests with no Authorization header (401 UNAUTHORIZED)", () => {
    const res = mockRes();
    const next = jest.fn();
    authenticate({ headers: {} }, res, next);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json.mock.calls[0][0].error.code).toBe("UNAUTHORIZED");
    expect(next).not.toHaveBeenCalled();
  });

  it("accepts a valid Bearer token and sets req.user", () => {
    const req = { headers: { authorization: `Bearer ${validToken()}` } };
    const res = mockRes();
    const next = jest.fn();
    authenticate(req, res, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(req.user.userId).toBe(7);
    expect(req.user.role).toBe("user");
  });

  it("accepts a case-insensitive 'bearer' scheme", () => {
    const req = { headers: { authorization: `bearer ${validToken()}` } };
    const next = jest.fn();
    authenticate(req, mockRes(), next);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["garbage token", "Bearer not-a-real-token"],
    ["missing token after Bearer", "Bearer"],
    ["token with no scheme", validToken()],
    ["wrong scheme (Basic) with a valid token", `Basic ${validToken()}`],
    [
      "token signed with the wrong secret",
      `Bearer ${jwt.sign({ userId: 7 }, "wrong-secret")}`,
    ],
    [
      "expired token",
      `Bearer ${jwt.sign({ userId: 7 }, SECRET, { expiresIn: "-1s" })}`,
    ],
  ])("rejects %s (401 INVALID_TOKEN)", (_label, header) => {
    const res = mockRes();
    const next = jest.fn();
    authenticate({ headers: { authorization: header } }, res, next);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json.mock.calls[0][0].error.code).toBe("INVALID_TOKEN");
    expect(next).not.toHaveBeenCalled();
  });
});

describe("authentication on protected routes (integration)", () => {
  it("GET /api/users without a token returns 401", async () => {
    const res = await request(app).get("/api/users");
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("GET /api/users with an invalid token returns 401", async () => {
    const res = await request(app)
      .get("/api/users")
      .set("Authorization", "Bearer garbage");
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_TOKEN");
  });

  it("GET /api/users with a valid token passes auth and reaches the proxy", async () => {
    const res = await request(app)
      .get("/api/users")
      .set("Authorization", `Bearer ${validToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.proxied).toBe(true);
  });

  it("GET /api/orders with a valid token passes auth and reaches the proxy", async () => {
    const res = await request(app)
      .get("/api/orders")
      .set("Authorization", `Bearer ${validToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.proxied).toBe(true);
  });
});
