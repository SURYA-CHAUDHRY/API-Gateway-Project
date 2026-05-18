const logger = require("../utils/logger");

class AppError extends Error {
  constructor(message, statusCode = 500, code = "INTERNAL_ERROR") {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;
  }
}

function notFoundHandler(req, res, next) {
  next(
    new AppError(
      "Route not found. Use GET /api/users or GET /api/orders.",
      404,
      "NOT_FOUND"
    )
  );
}

function errorHandler(err, req, res, next) {
  const statusCode = err.statusCode || 500;
  const code = err.code || "INTERNAL_ERROR";

  if (statusCode >= 500) {
    logger.error({
      message: err.message,
      stack: err.stack,
      path: req.originalUrl,
      method: req.method,
    });
  }

  res.status(statusCode).json({
    success: false,
    error: {
      code,
      message: err.isOperational ? err.message : "Internal server error",
    },
    ...(process.env.NODE_ENV === "development" && !err.isOperational
      ? { stack: err.stack }
      : {}),
  });
}

module.exports = {
  AppError,
  notFoundHandler,
  errorHandler,
};
