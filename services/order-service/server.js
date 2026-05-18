require("dotenv").config();

const express = require("express");

const app = express();
const PORT = Number(process.env.ORDER_SERVICE_PORT) || 4002;

app.get("/health", (req, res) => {
  res.json({ status: "ok", service: "order-service" });
});

app.get("/orders", (req, res) => {
  res.json({
    service: "Order Service",
    orders: ["Order1", "Order2"],
  });
});

app.listen(PORT, () => {
  console.log(`Order Service running on ${PORT}`);
});
