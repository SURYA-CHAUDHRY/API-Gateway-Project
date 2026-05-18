const swaggerJsdoc = require("swagger-jsdoc");
const config = require("../config");

const options = {
  definition: {
    openapi: "3.0.3",
    info: {
      title: "API Gateway",
      version: "1.0.0",
      description:
        "Production-style API gateway with JWT auth, rate limiting, Redis cache, circuit breaker, and observability.",
      contact: {
        name: "Surya Chaudhary",
      },
    },
    servers: [
      {
        url: `http://localhost:${config.port}`,
        description: "Local development",
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
        },
      },
      schemas: {
        Error: {
          type: "object",
          properties: {
            success: { type: "boolean", example: false },
            error: {
              type: "object",
              properties: {
                code: { type: "string" },
                message: { type: "string" },
              },
            },
          },
        },
        HealthReport: {
          type: "object",
          properties: {
            status: {
              type: "string",
              enum: ["ok", "degraded", "down"],
            },
            timestamp: { type: "string", format: "date-time" },
            checks: { type: "object" },
          },
        },
      },
    },
  },
  apis: ["./routes/*.js", "./server.js"],
};

const swaggerSpec = swaggerJsdoc(options);

module.exports = swaggerSpec;
