require("dotenv").config();

const app = require("./app");
const config = require("./config");
const redisClient = require("./utils/redisClient");

const server = app.listen(config.port, config.host, () => {
  console.log(`Gateway running on http://localhost:${config.port}`);
  console.log(`  API docs  -> http://localhost:${config.port}/api-docs`);
  console.log(`  Health    -> http://localhost:${config.port}/health`);
  console.log(`  Users     -> http://localhost:${config.port}/api/users`);
  console.log(`  Orders    -> http://localhost:${config.port}/api/orders`);
});

// Graceful shutdown so `docker compose` restarts/redeploys don't drop
// in-flight requests or leak the Redis connection.
let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received, shutting down...`);
  setTimeout(() => process.exit(1), 10000).unref();
  server.close(async () => {
    try {
      await redisClient.quit();
    } catch {
      // Redis may already be disconnected; shutting down anyway.
    }
    process.exit(0);
  });
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
