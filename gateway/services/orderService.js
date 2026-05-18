const axios = require("axios");
const config = require("../config");
const createBreaker = require("../utils/circuitBreaker");

const orderServiceBreaker = createBreaker(async () => {
  const response = await axios.get(
    `${config.services.order.url.replace(/\/$/, "")}/orders`
  );
  return response.data;
});

module.exports = { orderServiceBreaker };
