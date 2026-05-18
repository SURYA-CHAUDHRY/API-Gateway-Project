const redisClient = require("../utils/redisClient");
const config = require("../config");

async function rateLimiter(req, res, next) {
  try {
    const ip = req.ip;
    const requests = await redisClient.get(ip);

    if (requests && Number(requests) >= config.rateLimit.maxRequests) {
      return res.status(429).json({
        success: false,
        error: {
          code: "RATE_LIMIT_EXCEEDED",
          message: "Rate limit exceeded. Try again later.",
        },
      });
    }

    if (!requests) {
      await redisClient.set(ip, 1, {
        EX: config.rateLimit.windowSeconds,
      });
    } else {
      await redisClient.incr(ip);
    }

    next();
  } catch (err) {
    console.error("Rate limiter error:", err);
    next();
  }
}

module.exports = rateLimiter;
