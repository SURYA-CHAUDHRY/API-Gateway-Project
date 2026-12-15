const express = require("express");
const morgan = require("morgan");
const swaggerUi = require("swagger-ui-express");
const rateLimiter = require("./middleware/rateLimiter");
const requestLogger = require("./middleware/requestLogger");
const { metricsMiddleware } = require("./middleware/metrics");
const { notFoundHandler, errorHandler } = require("./middleware/errorHandler");
const routes = require("./routes");
const swaggerSpec = require("./docs/swagger");
const config = require("./config");

const app = express();

app.disable("x-powered-by");
if (config.trustProxy > 0) {
  app.set("trust proxy", config.trustProxy);
}

// morgan("dev") is noisy + CPU-heavy in prod; winston requestLogger covers it.
if (config.env !== "production") {
  app.use(morgan("dev"));
}
app.use(express.json({ limit: "1mb" }));
app.use(rateLimiter);
app.use(requestLogger);
app.use(metricsMiddleware);

app.use(
  "/api-docs",
  swaggerUi.serve,
  swaggerUi.setup(swaggerSpec, {
    customSiteTitle: "API Gateway Docs",
  })
);

app.get("/api-docs.json", (req, res) => {
  res.json(swaggerSpec);
});

app.use(routes);
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
