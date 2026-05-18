const redisClient = require("../utils/redisClient");

function cache(duration = 30) {
  return async (req, res, next) => {

    const key = `cache:${req.originalUrl}`;

    try {

      const cachedData = await redisClient.get(key);

      if (cachedData) {

        console.log("⚡ Cache HIT");

        return res.json(JSON.parse(cachedData));
      }

      console.log("❌ Cache MISS");

      const originalJson = res.json.bind(res);

      res.json = (body) => {

        redisClient.set(
          key,
          JSON.stringify(body),
          {
            EX: duration
          }
        );

        return originalJson(body);
      };

      next();

    } catch (err) {

      console.error("Cache error:", err);

      next();
    }
  };
}

module.exports = cache;