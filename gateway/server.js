const express = require("express");
const morgan = require("morgan");
const jwt = require("jsonwebtoken");
const authenticate = require("./middleware/auth");
const { createProxyMiddleware } = require("http-proxy-middleware");
const rateLimiter = require("./middleware/rateLimiter");
const requestLogger = require("./middleware/requestLogger");
const cache = require("./middleware/cache");
const { metricsMiddleware, client } = require("./middleware/metrics");


const app = express();


app.use(morgan("dev"));
app.use(rateLimiter);
app.use(requestLogger);
app.use(metricsMiddleware);


app.get("/", (req, res) => {
  res.json({
    message: "API Gateway",
    endpoints: {
      users: "GET http://localhost:3000/api/users",
      orders: "GET http://localhost:3000/api/orders"
    }
  });
});


app.get("/test-breaker", async (req, res) => {
  try {
    const data = await orderServiceBreaker.fire();
    res.json(data);
  } catch (err) {
    res.status(503).json({
      error: "Service temporarily unavailable",
      message: "Circuit breaker activated"
    });
  }
});


const axios = require("axios");
const createBreaker = require("./utils/circuitBreaker");
const orderServiceBreaker = createBreaker(async () => {
  const response = await axios.get(
    "http://order-service:4002/orders"
  );
  return response.data;
});


app.get("/metrics", async (req, res) => {
  res.set("Content-Type", client.register.contentType);
  res.end(await client.register.metrics());

});


app.get("/token", (req, res) => {
  const token = jwt.sign(
    {
      userId: 1,
      role: "admin"
    },
    "mysecret",
    {
      expiresIn: "1h"
    }
  );
  res.json({ token });

});


const proxyOptions = (target, pathFilter, rewriteTo) => ({
  target,
  changeOrigin: true,
  pathFilter,
  pathRewrite: { [`^${pathFilter}`]: rewriteTo },
  on: {
    error(err, req, res) {
      res.status(503).json({
        error: "Service unavailable",
        message: `Cannot reach ${target}. Start the backend service first.`,
        path: req.url
      });
    }
  }
});


app.use(
  "/api/users",
  cache(30),
  authenticate,
  createProxyMiddleware(
    proxyOptions("http://user-service:4001", "/api/users", "/users")
  )
);


app.use(
  "/api/orders",
  cache(30),
  authenticate,
  createProxyMiddleware(
    proxyOptions("http://order-service:4002", "/api/orders", "/orders")
  )
);


app.use((req, res) => {
  res.status(404).json({
    error: "Not found",
    hint: "Use GET /api/users or GET /api/orders (not /api/users/users)"
  });
});


app.listen(3000, () => {
  console.log("Gateway running on http://localhost:3000");
  console.log("  -> http://localhost:3000/api/users  (user-service :4001)");
  console.log("  -> http://localhost:3000/api/orders (order-service :4002)");
});