require("dotenv").config();

const express = require("express");

const app = express();
app.disable("x-powered-by");
const PORT = Number(process.env.USER_SERVICE_PORT) || 4001;

app.get("/health", (req, res) => {
  res.json({ status: "ok", service: "user-service" });
});

app.get("/users", (req, res) => {
  res.json({
    service: "User Service",
    users: ["Surya", "Naruto"],
  });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`User Service running on ${PORT}`);
});
