const redisClient = require("../utils/redisClient");
const config = require("../config");

function cache(duration = 30) {
  return async (req, res, next) => {
    // CACHE_ENABLED=false: skip cache reads entirely and don't set
    // req.cacheKey, so the proxy also skips cache writes. This is the
    // switch used to measure the cache's effect in load tests.
    if (!config.cache.enabled) {
      return next();
    }
    const user = req.user ? req.user.userId : "anon";
    const key = `cache:${user}:${req.originalUrl}`;

    try {
      const cachedData = await redisClient.get(key);

      if (cachedData) {
        const { status, contentType, body } = JSON.parse(cachedData);

        console.log("⚡ Cache HIT");

        if (contentType) {
          res.set("Content-Type", contentType);
        }

        return res.status(status || 200).send(body);
      }

      console.log("❌ Cache MISS");

      req.cacheKey = key;
      req.cacheTtl = duration;

      next();
    } catch (err) {
      console.error("Cache error:", err);

      next();
    }
  };
}

module.exports = cache;