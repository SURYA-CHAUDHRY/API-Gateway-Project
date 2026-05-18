require("dotenv").config();

const app = require("./app");
const config = require("./config");

app.listen(config.port, config.host, () => {
  console.log(`Gateway running on http://localhost:${config.port}`);
  console.log(`  API docs  -> http://localhost:${config.port}/api-docs`);
  console.log(`  Health    -> http://localhost:${config.port}/health`);
  console.log(`  Users     -> http://localhost:${config.port}/api/users`);
  console.log(`  Orders    -> http://localhost:${config.port}/api/orders`);
});
