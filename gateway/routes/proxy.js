const express = require("express");
const { createProxyMiddleware } = require("http-proxy-middleware");
const authenticate = require("../middleware/auth");
const cache = require("../middleware/cache");
const redisClient = require("../utils/redisClient");
const config = require("../config");
const { AppError } = require("../middleware/errorHandler");
const { orderServiceBreaker } = require("../services/orderService");

const router = express.Router();

function proxyOptions(target, rewriteTo) {
  return {
    target,
    changeOrigin: true,
    pathRewrite: (path) => `${rewriteTo}${path}`,
    selfHandleResponse: true,
    on: {
      proxyRes(proxyRes, req, res) {
        const chunks = [];

        proxyRes.on("data", (chunk) => chunks.push(chunk));

        proxyRes.on("end", () => {
          const body = Buffer.concat(chunks);

          if (
            req.cacheKey &&
            proxyRes.statusCode >= 200 &&
            proxyRes.statusCode < 300
          ) {
            redisClient
              .set(
                req.cacheKey,
                JSON.stringify({
                  status: proxyRes.statusCode,
                  contentType: proxyRes.headers["content-type"],
                  body: body.toString("utf8"),
                }),
                { EX: req.cacheTtl }
              )
              .catch((err) => console.error("Cache write error:", err));
          }

          res.statusCode = proxyRes.statusCode;

          Object.entries(proxyRes.headers).forEach(([name, value]) => {
            if (
              value !== undefined &&
              name.toLowerCase() !== "content-length" &&
              name.toLowerCase() !== "transfer-encoding"
            ) {
              res.setHeader(name, value);
            }
          });

          res.end(body);
        });
      },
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
  authenticate,
  cache(config.cache.defaultTtlSeconds),
  createProxyMiddleware(
    proxyOptions(process.env.USER_SERVICE_URL, "/users")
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
  authenticate,
  cache(config.cache.defaultTtlSeconds),
  createProxyMiddleware(
    proxyOptions(process.env.ORDER_SERVICE_URL, "/orders")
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
