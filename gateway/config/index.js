require("dotenv").config();

const config = {
  env: process.env.NODE_ENV || "development",
  port: Number(process.env.GATEWAY_PORT) || 3000,
  host: process.env.GATEWAY_HOST || "0.0.0.0",

  jwt: {
    secret: process.env.JWT_SECRET || "mysecret",
    expiresIn: process.env.JWT_EXPIRES_IN || "1h",
  },

  redis: {
    url: process.env.REDIS_URL || "redis://redis:6379",
  },

  services: {
    user: {
      url: process.env.USER_SERVICE_URL || "http://user-service:4001",
      healthPath: process.env.USER_SERVICE_HEALTH_PATH || "/health",
    },
    order: {
      url: process.env.ORDER_SERVICE_URL || "http://order-service:4002",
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

  circuitBreaker: {
    timeout: Number(process.env.CIRCUIT_BREAKER_TIMEOUT_MS) || 3000,
    errorThresholdPercentage:
      Number(process.env.CIRCUIT_BREAKER_ERROR_THRESHOLD) || 50,
    resetTimeout: Number(process.env.CIRCUIT_BREAKER_RESET_TIMEOUT_MS) || 10000,
  },
};

module.exports = config;
