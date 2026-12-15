const config = {
  env: process.env.NODE_ENV || "development",
  port: Number(process.env.PORT || process.env.GATEWAY_PORT) || 3000,
  host: process.env.GATEWAY_HOST || "0.0.0.0",

  jwt: {
    secret: process.env.JWT_SECRET,
    expiresIn: process.env.JWT_EXPIRES_IN || "1h",
  },

  redis: {
    url: process.env.REDIS_URL || "redis://redis:6379",
  },

  services: {
    user: {
      url: process.env.USER_SERVICE_URL,
      healthPath: process.env.USER_SERVICE_HEALTH_PATH || "/health",
    },
    order: {
      url: process.env.ORDER_SERVICE_URL,
      healthPath: process.env.ORDER_SERVICE_HEALTH_PATH || "/health",
    },
  },

  rateLimit: {
    maxRequests: Number(process.env.RATE_LIMIT_MAX) || 100,
    windowSeconds: Number(process.env.RATE_LIMIT_WINDOW_SECONDS) || 60,
  },

  cache: {
    defaultTtlSeconds: Number(process.env.CACHE_TTL_SECONDS) || 30,
  },

  // GET /token issues an admin JWT to anyone who calls it. Enabled outside
  // production; keep disabled (default) on the public EC2 deployment and
  // mint tokens locally instead — see docs/DEPLOY-AWS.md.
  enableDemoToken:
    process.env.ENABLE_DEMO_TOKEN !== undefined
      ? process.env.ENABLE_DEMO_TOKEN === "true"
      : process.env.NODE_ENV !== "production",

  // Hops of trusted proxies (Caddy) in front of the gateway. Needed so
  // req.ip (rate limiting) is the real client IP. Set TRUST_PROXY=1 only
  // when the https profile (Caddy) is in front; never when :3000 is public.
  trustProxy: Number(process.env.TRUST_PROXY) || 0,

  circuitBreaker: {
    timeout: Number(process.env.CIRCUIT_BREAKER_TIMEOUT_MS) || 3000,
    errorThresholdPercentage:
      Number(process.env.CIRCUIT_BREAKER_ERROR_THRESHOLD) || 50,
    resetTimeout: Number(process.env.CIRCUIT_BREAKER_RESET_TIMEOUT_MS) || 10000,
  },
};

module.exports = config;
