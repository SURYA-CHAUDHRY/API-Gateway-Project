const redis = require("redis");
const config = require("../config");

const client = redis.createClient({
  url: config.redis.url,
});

client.on("error", (err) => {
  console.error("Redis Error:", err);
});

(async () => {
  try {
    await client.connect();
    console.log("Connected to Redis");
  } catch (err) {
    console.error("Redis connection failed:", err.message);
  }
})();

module.exports = client;
