const client = require("prom-client");

const collectDefaultMetrics = client.collectDefaultMetrics;

collectDefaultMetrics();

const httpRequestDurationMicroseconds = new client.Histogram({
  name: "http_request_duration_ms",
  help: "Duration of HTTP requests in ms",

  labelNames: ["method", "route", "status"],

  buckets: [50, 100, 200, 300, 400, 500]
});

function metricsMiddleware(req, res, next) {

  const start = Date.now();

  res.on("finish", () => {

    const duration = Date.now() - start;

    httpRequestDurationMicroseconds
      .labels(req.method, req.originalUrl, res.statusCode)
      .observe(duration);
  });

  next();
}

module.exports = {
  metricsMiddleware,
  client
};