const CircuitBreaker = require("opossum");
const config = require("../config");

function createBreaker(asyncFunction) {
  const options = {
    timeout: config.circuitBreaker.timeout,
    errorThresholdPercentage: config.circuitBreaker.errorThresholdPercentage,
    resetTimeout: config.circuitBreaker.resetTimeout,
  };

  const breaker = new CircuitBreaker(asyncFunction, options);

  breaker.on("open", () => console.log("Circuit OPEN"));
  breaker.on("halfOpen", () => console.log("Circuit HALF-OPEN"));
  breaker.on("close", () => console.log("Circuit CLOSED"));

  return breaker;
}

module.exports = createBreaker;
