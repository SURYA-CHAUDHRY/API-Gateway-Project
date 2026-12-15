#!/usr/bin/env bash
# One-time, non-destructive setup of the shared free-tier EC2 instance.
# Safe on an instance that already runs another Docker project: it does not
# stop/restart anything, does not touch firewall rules, and skips anything
# already installed.
set -euo pipefail

SUDO=""
command -v sudo >/dev/null 2>&1 && SUDO="sudo"

echo "== Preflight: what is already running (your other project) =="
free -h || true
df -h / || true
docker ps --format 'table {{.Names}}\t{{.Ports}}\t{{.Status}}' 2>/dev/null || echo "(docker not reachable yet)"
echo "Listening ports (check 80/443/3000 before choosing GATEWAY_PORT / https profile):"
ss -tlnp 2>/dev/null | grep -v '^State' || netstat -tlnp 2>/dev/null || true
echo

if ! command -v docker >/dev/null 2>&1; then
  echo "== Installing Docker =="
  curl -fsSL https://get.docker.com | $SUDO sh
  $SUDO usermod -aG docker "${SUDO_USER:-$USER}" || true
  echo "NOTE: log out and back in (or run: newgrp docker) for docker group access."
else
  echo "== Docker already installed: $(docker --version) =="
fi

if ! docker compose version >/dev/null 2>&1; then
  echo "== Installing docker compose plugin =="
  $SUDO apt-get update -qq && $SUDO apt-get install -y -qq docker-compose-v2 || \
    $SUDO apt-get install -y -qq docker-compose-plugin || true
fi
docker compose version || echo "WARNING: compose plugin still missing — install Docker Compose v2 manually."

# 2GB swap: on a 1GB instance shared with another project this prevents
# hard OOM-kills during deploys/spikes. It is a safety net, not fast RAM.
if [ "$(swapon --show 2>/dev/null | wc -l)" -eq 0 ] && [ ! -f /swapfile ]; then
  echo "== Creating 2GB swapfile =="
  $SUDO fallocate -l 2G /swapfile
  $SUDO chmod 600 /swapfile
  $SUDO mkswap /swapfile
  $SUDO swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | $SUDO tee -a /etc/fstab >/dev/null
fi
$SUDO sysctl -w vm.swappiness=10 >/dev/null 2>&1 || true
grep -q '^vm.swappiness' /etc/sysctl.conf 2>/dev/null || \
  echo 'vm.swappiness=10' | $SUDO tee -a /etc/sysctl.conf >/dev/null
echo "Swap now:"; free -h | grep -i swap || true

echo
echo "Done. Next:"
echo "  1. cp .env.production.example .env.production && set JWT_SECRET (openssl rand -hex 32)"
echo "  2. ./deploy/deploy.sh            # HTTP on :\$GATEWAY_PORT"
echo "  3. ./deploy/deploy.sh --https   # only if 80/443 are free + DuckDNS points here"
