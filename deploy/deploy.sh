#!/usr/bin/env bash
# Deploy/update the gateway on EC2.
#   ./deploy/deploy.sh            HTTPS mode (DEFAULT, required for live):
#                                 Caddy on 80/443, gateway port loopback-only,
#                                 REQUIRE_HTTPS + TRUST_PROXY forced on.
#   ./deploy/deploy.sh --https    same as the default (explicit)
#   ./deploy/deploy.sh --allow-http
#                                 INSECURE escape hatch for a shared box whose
#                                 other project already terminates TLS itself.
#                                 Never accept logins over this mode: JWTs
#                                 would travel over plaintext HTTP.
#   ./deploy/deploy.sh --build    build locally instead of pulling GHCR
# Images normally come from GHCR (built by GitHub Actions), so nothing is
# compiled on the 1GB shared instance. Requires .env.production in repo root.
set -euo pipefail

cd "$(dirname "$0")/.."
PROFILE=(--profile https)
MODE_BUILD=0
ALLOW_HTTP=0
for arg in "$@"; do
  case "$arg" in
    --https) PROFILE=(--profile https) ;;
    --allow-http) PROFILE=(); ALLOW_HTTP=1 ;;
    --build) MODE_BUILD=1 ;;
    *) echo "unknown arg: $arg" >&2; exit 1 ;;
  esac
done

[ -f .env.production ] || { echo "Missing .env.production — cp .env.production.example .env.production" >&2; exit 1; }
grep -q '^JWT_SECRET=.' .env.production || { echo "JWT_SECRET is empty in .env.production" >&2; exit 1; }

if [ "$ALLOW_HTTP" -eq 1 ]; then
  echo "WARNING: --allow-http deploys WITHOUT HTTPS. Anyone who can reach the" >&2
  echo "gateway port can read JWTs in plaintext. Only use this when another" >&2
  echo "project's proxy on this box already terminates TLS. Do NOT hand out" >&2
  echo "logins/tokens for this deployment." >&2
  # Shell env takes precedence over --env-file in compose interpolation.
  export REQUIRE_HTTPS=false TRUST_PROXY=0
else
  grep -q '^DUCKDNS_DOMAIN=.' .env.production || {
    echo "DUCKDNS_DOMAIN is empty in .env.production (required for HTTPS mode)." >&2
    echo "Create a DuckDNS hostname pointing at this instance's Elastic IP and" >&2
    echo "set DUCKDNS_DOMAIN=... in .env.production — see docs/DEPLOY-AWS.md §3." >&2
    echo "HTTPS is required before anyone logs in to the live gateway; pass" >&2
    echo "--allow-http only if another proxy on this box terminates TLS." >&2
    exit 1; }
  # Behind Caddy (an HTTPS terminator): the gateway must trust the proxy
  # for real client IPs (rate limiting) and must enforce HTTPS.
  export REQUIRE_HTTPS=true TRUST_PROXY=1
fi

COMPOSE=(docker compose -f docker-compose.prod.yml --env-file .env.production "${PROFILE[@]}")

if [ "$MODE_BUILD" -eq 1 ]; then
  echo "== Building images on this host (slow on t-micro; GHCR pull preferred) =="
  "${COMPOSE[@]}" build
else
  echo "== Pulling images from GHCR =="
  if ! "${COMPOSE[@]}" pull; then
    echo "Pull failed (private package? see docs/DEPLOY-AWS.md) — falling back to local build."
    "${COMPOSE[@]}" build
  fi
fi

echo "== Starting (api-gw-* containers only; other project untouched) =="
"${COMPOSE[@]}" up -d
"${COMPOSE[@]}" ps

# Prune dangling images only — never -a, which would delete the other project's images.
docker image prune -f >/dev/null 2>&1 || true

PORT="$(grep -E '^GATEWAY_PORT=' .env.production | tail -1 | cut -d= -f2)"
PORT="${PORT:-3000}"
echo "== Health check on http://127.0.0.1:${PORT}/health =="
# The prod gateway port is loopback-bound and forceHttps exempts host-local/private sources,
# so this host-local check works in HTTPS mode too.
for i in $(seq 1 15); do
  if curl -fsS "http://127.0.0.1:${PORT}/health" >/dev/null 2>&1; then
    echo "OK: gateway is up."
    curl -s "http://127.0.0.1:${PORT}/health" || true
    echo
    if [ "$ALLOW_HTTP" -eq 0 ]; then
      DOMAIN="$(grep -E '^DUCKDNS_DOMAIN=' .env.production | tail -1 | cut -d= -f2-)"
      echo "Live (HTTPS): https://${DOMAIN}/health"
      echo "First cert issuance can take a minute; check: docker logs api-gw-caddy"
    fi
    exit 0
  fi
  sleep 2
done
echo "Gateway did not become healthy. Logs:"
"${COMPOSE[@]}" logs --tail=50 gateway || true
exit 1
