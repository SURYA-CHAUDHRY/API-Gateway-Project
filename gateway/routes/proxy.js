const express = require("express");
const { createProxyMiddleware } = require("http-proxy-middleware");
const authenticate = require("../middleware/auth");
const cache = require("../middleware/cache");
const config = require("../config");
const { AppError } = require("../middleware/errorHandler");
const { orderServiceBreaker } = require("../services/orderService");

const router = express.Router();

function proxyOptions(target, pathFilter, rewriteTo) {
  return {
    target,
    changeOrigin: true,
    pathFilter,
    pathRewrite: { [`^${pathFilter}`]: rewriteTo },
    on: {
      error(err, req, res) {
        res.status(503).json({
          success: false,
          error: {
            code: "SERVICE_UNAVAILABLE",
            message: `Cannot reach ${target}. Start the backend service first.`,
          },
          path: req.url,
        });
      },
    },
  };
}

/**
 * @openapi
 * /api/users:
 *   get:
 *     summary: List users (proxied to user-service)
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: User list
 *       401:
 *         description: Missing or invalid JWT
 *       429:
 *         description: Rate limit exceeded
 *       503:
 *         description: User service unavailable
 */
router.use(
  "/api/users",
  cache(config.cache.defaultTtlSeconds),
  authenticate,
  createProxyMiddleware(
    proxyOptions(
      process.env.USER_SERVICE_URL,
      "/api/users",
      "/users"
    )
  )
);

/**
 * @openapi
 * /api/orders:
 *   get:
 *     summary: List orders (proxied to order-service)
 *     tags: [Orders]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Order list
 *       401:
 *         description: Missing or invalid JWT
 *       429:
 *         description: Rate limit exceeded
 *       503:
 *         description: Order service unavailable
 */
router.use(
  "/api/orders",
  cache(config.cache.defaultTtlSeconds),
  authenticate,
  createProxyMiddleware(
    proxyOptions(
      process.env.ORDER_SERVICE_URL,
      "/api/orders",
      "/orders"
    )
  )
);

/**
 * @openapi
 * /test-breaker:
 *   get:
 *     summary: Test circuit breaker against order-service
 *     tags: [Orders]
 *     responses:
 *       200:
 *         description: Order data from breaker
 *       503:
 *         description: Circuit breaker open
 */
router.get("/test-breaker", async (req, res, next) => {
  try {
    const data = await orderServiceBreaker.fire();
    res.json(data);
  } catch (err) {
    next(
      new AppError(
        "Service temporarily unavailable. Circuit breaker activated.",
        503,
        "CIRCUIT_BREAKER_OPEN"
      )
    );
  }
});

module.exports = router;
