const express = require("express");
const config = require("../config");
const healthRoutes = require("./health");
const metricsRoutes = require("./metrics");
const tokenRoutes = require("./token");
const proxyRoutes = require("./proxy");

const router = express.Router();

/**
 * @openapi
 * /:
 *   get:
 *     summary: Gateway info
 *     tags: [Gateway]
 *     responses:
 *       200:
 *         description: Available endpoints
 */
router.get("/", (req, res) => {
  res.json({
    message: "API Gateway",
    docs: "/api-docs",
    health: "/health",
    metrics: "/metrics",
    endpoints: {
      users: `GET http://localhost:${config.port}/api/users`,
      orders: `GET http://localhost:${config.port}/api/orders`,
    },
  });
});

router.use("/health", healthRoutes);
router.use("/metrics", metricsRoutes);
router.use("/token", tokenRoutes);
router.use(proxyRoutes);

module.exports = router;
