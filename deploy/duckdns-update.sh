#!/usr/bin/env bash
# Point the DuckDNS hostname at this instance's current public IP.
# Run from host cron every 5 minutes (EC2 public IPv4 changes on stop/start
# unless you attach an Elastic IP — recommended, see docs/DEPLOY-AWS.md):
#   */5 * * * * cd /path/to/api-gateway-project && ./deploy/duckdns-update.sh >>/var/log/duckdns.log 2>&1
# Reads DUCKDNS_TOKEN / DUCKDNS_DOMAINS from .env.production (or environment).
set -euo pipefail

cd "$(dirname "$0")/.."
if [ -f .env.production ]; then
  set -a; # shellcheck disable=SC1091
  . ./.env.production; set +a
fi

: "${DUCKDNS_TOKEN:?DUCKDNS_TOKEN not set (in .env.production)}"
: "${DUCKDNS_DOMAINS:?DUCKDNS_DOMAINS not set (in .env.production)}"

# Empty ip= makes DuckDNS auto-detect the caller's public IP.
curl -fsS "https://www.duckdns.org/update?domains=${DUCKDNS_DOMAINS}&token=${DUCKDNS_TOKEN}&ip="
echo
