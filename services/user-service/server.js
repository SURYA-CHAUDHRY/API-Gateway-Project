const express = require("express");

const app = express();

app.get("/users", (req, res) => {
  res.json({
    service: "User Service",
    users: ["Surya", "Naruto"]
  });
});

app.listen(4001, () => {
  console.log("User Service running on 4001");
});