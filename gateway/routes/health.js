const express = require("express");
const { getHealthReport } = require("../services/healthService");

const router = express.Router();

/**
 * @openapi
 * /health:
 *   get:
 *     summary: Gateway health check
 *     description: Reports status of the gateway, Redis, and downstream microservices.
 *     tags: [Health]
 *     responses:
 *       200:
 *         description: All dependencies healthy
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/HealthReport'
 *       503:
 *         description: One or more dependencies unhealthy
 */
router.get("/", async (req, res, next) => {
  try {
    const report = await getHealthReport();
    const statusCode = report.status === "ok" ? 200 : 503;
    res.status(statusCode).json(report);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
