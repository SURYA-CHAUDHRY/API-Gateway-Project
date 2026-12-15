#!/usr/bin/env bash
# Deploy/update the gateway on EC2.
#   ./deploy/deploy.sh            HTTP mode (published GATEWAY_PORT)
#   ./deploy/deploy.sh --https    + Caddy HTTPS on 80/443 (DuckDNS domain)
#   ./deploy/deploy.sh --build    build locally instead of pulling GHCR
# Images normally come from GHCR (built by GitHub Actions), so nothing is
# compiled on the 1GB shared instance. Requires .env.production in repo root.
set -euo pipefail

cd "$(dirname "$0")/.."
PROFILE=()
MODE_BUILD=0
for arg in "$@"; do
  case "$arg" in
    --https) PROFILE=(--profile https) ;;
    --build) MODE_BUILD=1 ;;
    *) echo "unknown arg: $arg" >&2; exit 1 ;;
  esac
done

[ -f .env.production ] || { echo "Missing .env.production — cp .env.production.example .env.production" >&2; exit 1; }
grep -q '^JWT_SECRET=.' .env.production || { echo "JWT_SECRET is empty in .env.production" >&2; exit 1; }
for a in "$@"; do
  if [ "$a" = "--https" ]; then
    grep -q '^DUCKDNS_DOMAIN=.' .env.production || {
      echo "DUCKDNS_DOMAIN is empty in .env.production (required for --https)" >&2; exit 1; }
    grep -q '^TRUST_PROXY=1' .env.production || {
      echo "WARNING: TRUST_PROXY=1 not set in .env.production — behind Caddy all clients share one rate-limit bucket. Set TRUST_PROXY=1." >&2; }
  fi
done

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
for i in $(seq 1 15); do
  if curl -fsS "http://127.0.0.1:${PORT}/health" >/dev/null 2>&1; then
    echo "OK: gateway is up."
    curl -s "http://127.0.0.1:${PORT}/health" || true
    echo
    exit 0
  fi
  sleep 2
done
echo "Gateway did not become healthy. Logs:"
"${COMPOSE[@]}" logs --tail=50 gateway || true
exit 1
