const express = require("express");
const { client } = require("../middleware/metrics");

const router = express.Router();

/**
 * @openapi
 * /metrics:
 *   get:
 *     summary: Prometheus metrics
 *     tags: [Observability]
 *     responses:
 *       200:
 *         description: Prometheus text exposition format
 */
router.get("/", async (req, res, next) => {
  try {
    res.set("Content-Type", client.register.contentType);
    res.end(await client.register.metrics());
  } catch (err) {
    next(err);
  }
});

module.exports = router;
