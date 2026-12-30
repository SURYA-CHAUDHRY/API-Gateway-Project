const express = require("express");
const request = require("supertest");
const config = require("../config");
const forceHttps = require("../middleware/forceHttps");

function mockRes() {
  return {
    headers: {},
    setHeader: jest.fn(function (k, v) {
      this.headers[k] = v;
    }),
    redirect: jest.fn(function () {
      return this;
    }),
  };
}

function mockReq(overrides = {}) {
  return {
    secure: false,
    ip: "203.0.113.10",
    method: "GET",
    headers: { host: "api.example.com" },
    originalUrl: "/api/users",
    url: "/api/users",
    hostname: "api.example.com",
    ...overrides,
  };
}

describe("forceHttps middleware", () => {
  const original = { requireHttps: config.requireHttps, trustProxy: config.trustProxy };

  beforeEach(() => {
    config.requireHttps = true;
    config.trustProxy = 0;
  });

  afterAll(() => {
    config.requireHttps = original.requireHttps;
    config.trustProxy = original.trustProxy;
  });

  it("passes everything through when REQUIRE_HTTPS is off (local dev)", () => {
    config.requireHttps = false;
    const next = jest.fn();
    forceHttps(mockReq(), mockRes(), next);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("passes secure requests and sets HSTS", () => {
    const res = mockRes();
    const next = jest.fn();
    forceHttps(mockReq({ secure: true }), res, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.setHeader).toHaveBeenCalledWith(
      "Strict-Transport-Security",
      expect.stringContaining("max-age=31536000")
    );
  });

  it("redirects insecure external GET requests to HTTPS (301)", () => {
    const res = mockRes();
    const next = jest.fn();
    forceHttps(mockReq({ originalUrl: "/api/users?limit=5" }), res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith(
      301,
      "https://api.example.com/api/users?limit=5"
    );
  });

  it("uses 308 for non-GET methods so method/body are preserved", () => {
    const res = mockRes();
    forceHttps(mockReq({ method: "POST" }), res, jest.fn());
    expect(res.redirect).toHaveBeenCalledWith(
      308,
      "https://api.example.com/api/users"
    );
  });

  it("exempts loopback clients (prod health checks on the 127.0.0.1-bound port)", () => {
    const res = mockRes();
    const next = jest.fn();
    forceHttps(mockReq({ ip: "127.0.0.1" }), res, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.redirect).not.toHaveBeenCalled();
  });

  it.each(["172.19.0.1", "192.168.65.1", "10.0.0.5", "::ffff:172.17.0.1"])(
    "exempts private/Docker-bridge source %s (Docker rewrites host-local source IPs)",
    (ip) => {
      const res = mockRes();
      const next = jest.fn();
      forceHttps(mockReq({ ip }), res, next);
      expect(next).toHaveBeenCalledTimes(1);
      expect(res.redirect).not.toHaveBeenCalled();
    }
  );

  it("honours X-Forwarded-Proto=https only behind a trusted proxy", () => {
    config.trustProxy = 1;
    const proxiedReq = mockReq({
      headers: { host: "api.example.com", "x-forwarded-proto": "https" },
    });
    const next = jest.fn();
    forceHttps(proxiedReq, mockRes(), next);
    expect(next).toHaveBeenCalledTimes(1);

    // Same header without a trusted proxy is client-spoofable: redirect.
    config.trustProxy = 0;
    const spoofedRes = mockRes();
    forceHttps(proxiedReq, spoofedRes, jest.fn());
    expect(spoofedRes.redirect).toHaveBeenCalledWith(
      301,
      "https://api.example.com/api/users"
    );
  });
});

describe("forceHttps (integration, behind trusted proxy)", () => {
  const original = { requireHttps: config.requireHttps, trustProxy: config.trustProxy };

  beforeAll(() => {
    config.requireHttps = true;
    config.trustProxy = 1;
  });

  afterAll(() => {
    config.requireHttps = original.requireHttps;
    config.trustProxy = original.trustProxy;
  });

  function buildApp() {
    const app = express();
    app.set("trust proxy", 1);
    app.use(forceHttps);
    app.get("/ping", (req, res) => res.json({ ok: true, secure: req.secure }));
    return app;
  }

  it("serves HTTPS (forwarded) requests with an HSTS header", async () => {
    const res = await request(buildApp())
      .get("/ping")
      .set("X-Forwarded-Proto", "https")
      .set("X-Forwarded-For", "203.0.113.10");
    expect(res.status).toBe(200);
    expect(res.headers["strict-transport-security"]).toContain(
      "max-age=31536000"
    );
  });

  it("redirects plain-HTTP requests from external IPs to HTTPS", async () => {
    const res = await request(buildApp())
      .get("/ping")
      .set("X-Forwarded-Proto", "http")
      .set("X-Forwarded-For", "203.0.113.10");
    expect(res.status).toBe(301);
    expect(res.headers.location).toMatch(/^https:\/\//);
    expect(res.headers.location).toContain("/ping");
  });
});
