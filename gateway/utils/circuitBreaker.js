const CircuitBreaker = require("opossum");

function createBreaker(asyncFunction) {

  const options = {

    timeout: 3000,

    errorThresholdPercentage: 50,

    resetTimeout: 10000
  };

  const breaker = new CircuitBreaker(asyncFunction, options);

  breaker.on("open", () => {
    console.log("🔥 Circuit OPEN");
  });

  breaker.on("halfOpen", () => {
    console.log("⚠️ Circuit HALF-OPEN");
  });

  breaker.on("close", () => {
    console.log("✅ Circuit CLOSED");
  });

  return breaker;
}

module.exports = createBreaker;