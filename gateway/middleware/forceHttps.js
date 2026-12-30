const config = require("../config");

const LOOPBACK_IPS = new Set(["127.0.0.1", "::1"]);

// Loopback + RFC1918 private sources. This must include Docker bridge
// gateway addresses (e.g. 172.19.0.1): Docker's port publishing rewrites a
// host-local connection's source IP to the bridge gateway, so a strict
// 127.0.0.1 check would break host health checks against the loopback-bound
// prod port. This is safe in the intended deployment: the prod port is
// bound to 127.0.0.1 on the host (unreachable from the internet), and real
// internet clients arrive via Caddy with a public X-Forwarded-For IP
// (spoofed left-most XFF entries are ignored when trust proxy hops = 1).
function isLoopbackOrPrivate(ip) {
  if (typeof ip !== "string") return false;
  const addr = ip.replace(/^::ffff:/i, "");
  if (LOOPBACK_IPS.has(addr) || addr.startsWith("127.")) return true;
  if (/^10\./.test(addr)) return true;
  if (/^192\.168\./.test(addr)) return true;
  const m172 = addr.match(/^172\.(\d+)\./);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  if (/^fc[0-9a-f]{2}:/i.test(addr) || /^fd[0-9a-f]{2}:/i.test(addr)) return true;
  return false;
}

// HTTPS enforcement for the live deployment. TLS is terminated by Caddy
// (deploy/Caddyfile) in front of the gateway; this middleware is the
// gateway-side enforcement so a plain-HTTP request that somehow reaches the
// gateway is redirected to HTTPS instead of being served (and accepting a
// JWT) over plaintext. It is only active when REQUIRE_HTTPS=true.
//
// Loopback/private clients are exempt: in production the gateway port is
// bound to 127.0.0.1 only (docker-compose.prod.yml), so such HTTP can only
// come from the host itself (health checks, token minting), never the
// internet. See isLoopbackOrPrivate above.
function forceHttps(req, res, next) {
  if (!config.requireHttps) {
    return next();
  }

  const forwardedProto = req.headers && req.headers["x-forwarded-proto"];
  const secure =
    req.secure === true ||
    (config.trustProxy > 0 && forwardedProto === "https");

  if (secure) {
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains"
    );
    return next();
  }

  if (isLoopbackOrPrivate(req.ip)) {
    return next();
  }

  const host = (req.headers && req.headers.host) || req.hostname;
  const url = `https://${host}${req.originalUrl || req.url}`;
  // 301 for safe methods; 308 preserves method/body for the rest.
  const status = req.method === "GET" || req.method === "HEAD" ? 301 : 308;
  return res.redirect(status, url);
}

module.exports = forceHttps;
