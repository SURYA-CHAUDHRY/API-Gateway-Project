const CircuitBreaker = require("opossum");
const config = require("../config");

// overrides lets callers/tests tune a breaker (e.g. a short resetTimeout)
// without changing the env-driven defaults for the real services.
function createBreaker(asyncFunction, overrides = {}) {
  const options = {
    timeout: config.circuitBreaker.timeout,
    errorThresholdPercentage: config.circuitBreaker.errorThresholdPercentage,
    resetTimeout: config.circuitBreaker.resetTimeout,
    ...overrides,
  };

  const breaker = new CircuitBreaker(asyncFunction, options);

  breaker.on("open", () => console.log("Circuit OPEN"));
  breaker.on("halfOpen", () => console.log("Circuit HALF-OPEN"));
  breaker.on("close", () => console.log("Circuit CLOSED"));

  return breaker;
}

module.exports = createBreaker;
