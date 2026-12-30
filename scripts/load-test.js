#!/usr/bin/env node
/**
 * Fixed-count HTTP load test for the gateway (Node builtins only, no deps).
 *
 * Measures requests/second and p50/p95/p99 latency against a protected
 * endpoint. To compare cache on vs off:
 *
 *   # cache ON (default)
 *   docker compose up -d --build
 *   node scripts/load-test.js --label "cache ON"  --requests 2000 --concurrency 20
 *
 *   # cache OFF
 *   CACHE_ENABLED=false docker compose up -d --force-recreate gateway
 *   docker compose exec redis redis-cli FLUSHALL
 *   node scripts/load-test.js --label "cache OFF" --requests 2000 --concurrency 20
 *
 * Raise RATE_LIMIT_MAX for the test (e.g. RATE_LIMIT_MAX=100000) or every
 * client from one IP is throttled at 100 req/min. Warmup requests run first
 * (untimed) so a cache-ON run measures cache hits, not the first fill.
 *
 * Token: pass --token <jwt>, set TOKEN env, or let the script fetch the dev
 * demo token from GET /token on the target origin (local dev only).
 */
const http = require("http");
const https = require("https");
const fs = require("fs");

function parseArgs(argv) {
  const args = {
    url: "http://localhost:3000/api/users",
    token: process.env.TOKEN || "",
    requests: 1000,
    concurrency: 20,
    warmup: 20,
    label: "",
    timeoutMs: 10000,
    jsonOut: "",
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`missing value for ${a}`);
      return argv[++i];
    };
    if (a === "--url") args.url = next();
    else if (a === "--token") args.token = next();
    else if (a === "--requests") args.requests = Number(next());
    else if (a === "--concurrency") args.concurrency = Number(next());
    else if (a === "--warmup") args.warmup = Number(next());
    else if (a === "--label") args.label = next();
    else if (a === "--timeout-ms") args.timeoutMs = Number(next());
    else if (a === "--json-out") args.jsonOut = next();
    else if (a === "--help" || a === "-h") {
      console.log(
        "usage: node scripts/load-test.js [--url URL] [--token JWT] " +
          "[--requests N] [--concurrency N] [--warmup N] [--label NAME] [--json-out FILE]"
      );
      process.exit(0);
    } else {
      throw new Error(`unknown arg: ${a}`);
    }
  }
  return args;
}

function requestOnce({ url, token, agent, timeoutMs }) {
  return new Promise((resolve) => {
    const u = new URL(url);
    const lib = u.protocol === "https:" ? https : http;
    const start = performance.now();
    const req = lib.request(
      u,
      {
        method: "GET",
        agent,
        timeout: timeoutMs,
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      },
      (res) => {
        res.resume(); // drain
        res.on("end", () =>
          resolve({
            status: res.statusCode,
            ms: performance.now() - start,
            error: null,
          })
        );
      }
    );
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", (err) =>
      resolve({ status: 0, ms: performance.now() - start, error: err.message })
    );
    req.end();
  });
}

async function fetchDemoToken(baseUrl) {
  const u = new URL("/token", baseUrl);
  const body = await new Promise((resolve, reject) => {
    http
      .get(u, (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => resolve(data));
      })
      .on("error", reject);
  });
  try {
    return JSON.parse(body).token || "";
  } catch {
    return "";
  }
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)
  );
  return sorted[idx];
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.token) args.token = await fetchDemoToken(args.url);
  if (!args.token) {
    console.error(
      "No token: pass --token <jwt> or enable ENABLE_DEMO_TOKEN=true (local dev)."
    );
    process.exit(2);
  }

  const u = new URL(args.url);
  const lib = u.protocol === "https:" ? https : http;
  const agent = new lib.Agent({
    keepAlive: true,
    maxSockets: args.concurrency,
    maxFreeSockets: args.concurrency,
  });
  const opts = { url: args.url, token: args.token, agent, timeoutMs: args.timeoutMs };

  // Untimed warmup (fills the cache for cache-ON runs).
  for (let i = 0; i < args.warmup; i++) await requestOnce(opts);

  const latencies = [];
  const statuses = {};
  let errors = 0;
  let completed = 0;
  const startedAt = performance.now();

  async function worker() {
    while (true) {
      const idx = completed++;
      if (idx >= args.requests) return;
      const r = await requestOnce(opts);
      latencies.push(r.ms);
      statuses[r.status] = (statuses[r.status] || 0) + 1;
      if (r.error || !(r.status >= 200 && r.status < 300)) errors++;
    }
  }
  await Promise.all(
    Array.from({ length: args.concurrency }, () => worker())
  );
  const elapsedSec = (performance.now() - startedAt) / 1000;
  agent.destroy();

  latencies.sort((a, b) => a - b);
  const mean = latencies.reduce((s, v) => s + v, 0) / (latencies.length || 1);
  const summary = {
    label: args.label,
    url: args.url,
    requests: args.requests,
    concurrency: args.concurrency,
    warmup: args.warmup,
    elapsedSec: Number(elapsedSec.toFixed(3)),
    requestsPerSecond: Number((args.requests / elapsedSec).toFixed(1)),
    latencyMs: {
      min: Number((latencies[0] || 0).toFixed(2)),
      mean: Number(mean.toFixed(2)),
      p50: Number(percentile(latencies, 50).toFixed(2)),
      p95: Number(percentile(latencies, 95).toFixed(2)),
      p99: Number(percentile(latencies, 99).toFixed(2)),
      max: Number((latencies[latencies.length - 1] || 0).toFixed(2)),
    },
    statuses,
    errors,
    timestamp: new Date().toISOString(),
  };

  console.log(
    `${summary.label ? summary.label + " — " : ""}${args.requests} requests, ` +
      `concurrency ${args.concurrency}, warmup ${args.warmup}`
  );
  console.log(`  throughput : ${summary.requestsPerSecond} req/s (${summary.elapsedSec}s)`);
  console.log(
    `  latency ms : mean=${summary.latencyMs.mean} p50=${summary.latencyMs.p50} ` +
      `p95=${summary.latencyMs.p95} p99=${summary.latencyMs.p99} max=${summary.latencyMs.max}`
  );
  console.log(`  statuses   : ${JSON.stringify(statuses)} errors=${errors}`);
  if (args.jsonOut) fs.writeFileSync(args.jsonOut, JSON.stringify(summary, null, 2));
  process.exit(errors > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
