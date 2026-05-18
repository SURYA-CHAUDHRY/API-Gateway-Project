const express = require("express");

const app = express();

app.get("/orders", (req, res) => {
  res.json({
    service: "Order Service",
    orders: ["Order1", "Order2"]
  });
});

app.listen(4002, () => {
  console.log("Order Service running on 4002");
});