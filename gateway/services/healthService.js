const axios = require("axios");
const config = require("../config");
const redisClient = require("../utils/redisClient");

async function checkRedis() {
  const start = Date.now();
  try {
    const pong = await redisClient.ping();
    return {
      status: pong === "PONG" ? "ok" : "down",
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    return {
      status: "down",
      message: err.message,
    };
  }
}

async function checkService(name, baseUrl, healthPath) {
  const start = Date.now();
  const url = `${baseUrl.replace(/\/$/, "")}${healthPath}`;
  try {
    const response = await axios.get(url, { timeout: 3000 });
    return {
      status: response.status >= 200 && response.status < 300 ? "ok" : "down",
      latencyMs: Date.now() - start,
      url,
    };
  } catch (err) {
    return {
      status: "down",
      latencyMs: Date.now() - start,
      url,
      message: err.message,
    };
  }
}

async function getHealthReport() {
  const [redis, userService, orderService] = await Promise.all([
    checkRedis(),
    checkService(
      "user-service",
      config.services.user.url,
      config.services.user.healthPath
    ),
    checkService(
      "order-service",
      config.services.order.url,
      config.services.order.healthPath
    ),
  ]);

  const checks = {
    gateway: { status: "ok" },
    redis,
    userService,
    orderService,
  };

  const allOk = Object.values(checks).every((c) => c.status === "ok");
  const anyDown = Object.values(checks).some((c) => c.status === "down");

  return {
    status: allOk ? "ok" : anyDown ? "degraded" : "degraded",
    timestamp: new Date().toISOString(),
    checks,
  };
}

module.exports = {
  getHealthReport,
  checkRedis,
  checkService,
};
