const redisClient = require("../utils/redisClient");

async function rateLimiter(req, res, next) {
  try {
    const ip = req.ip;

    const requests = await redisClient.get(ip);

    if (requests && Number(requests) >=  100) {
      return res.status(429).json({
        error: "Too many requests",
        message: "Rate limit exceeded. Try again later."
      });
    }

    if (!requests) {
      await redisClient.set(ip, 1, {
        EX: 60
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