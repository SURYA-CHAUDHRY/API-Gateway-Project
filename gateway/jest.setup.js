require("dotenv").config();

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";
process.env.USER_SERVICE_URL =
  process.env.USER_SERVICE_URL || "http://localhost:4001";
process.env.ORDER_SERVICE_URL =
  process.env.ORDER_SERVICE_URL || "http://localhost:4002";
