# Deploy on AWS Free Tier — shared EC2 + DuckDNS

This gateway is deployed onto the **same EC2 instance that already runs your
other (code platform) project** — no second instance, no second free-tier
allowance consumed. Everything is containerised with `api-gw-` prefixed
container names, its own Docker network, hard memory limits, and no host
ports except the gateway itself, so it cannot clash with or starve the
co-hosted project.

```text
Internet ──► EC2 (t2/t3.micro, Ubuntu, Docker) ── other project (unchanged)
                │
                └─ :443 HTTPS (Caddy, required) ─► gateway:3000 (127.0.0.1-bound)
                                                           ├─► user-service:4001
                                                           ├─► order-service:4002
                                                           └─► redis:6379 (cache/ratelimit)
        Prometheus/Grafana: NOT deployed here (local-only, --profile observability)
```

HTTPS is not optional on the live deployment: `./deploy/deploy.sh` defaults
to the Caddy HTTPS mode, the gateway port is loopback-bound on the host, and
the gateway redirects any plain-HTTP request to HTTPS (`REQUIRE_HTTPS`)
before auth runs — so JWTs are never accepted over plaintext. The single
exception is `./deploy/deploy.sh --allow-http` for a box where a *different*
proxy already terminates TLS; never hand out logins on that mode.

## 0. Know your actual free-tier status (2 minutes, AWS Console)

Free tier changed in July 2025, so check which one you have — it decides
whether "free" is $0 or credit-funded:

| Account created | EC2 free allowance | What happens at the end |
|---|---|---|
| Before 15 Jul 2025 ("legacy") | 750 h/mo of t2/t3.micro for 12 months from activation. **By now (Dec 2026) that 12-month window has expired for every legacy account.** | Instance bills at on-demand rates (~$8–9/mo for t3.micro) unless stopped |
| On/after 15 Jul 2025 ("new") | $100 credit immediately + up to $100 more for onboarding activities; EC2 (t3/t4g micro/small) is paid **from credits**, not a separate hour allowance | Free plan ends at 6 months or when credits run out (account closes; data kept 90 days to upgrade). On a Paid plan, standard rates apply after credits |

Either way, co-hosting on the one existing instance is the cheapest option:
a *second* t3.micro would roughly double the bill (~$8–9/mo compute +
$3.65/mo public IPv4 + ~$1/mo EBS for 8–16 GB gp3, region-dependent) once
allowances/credits are gone. Always-Free services (Lambda, DynamoDB, …)
remain free within monthly limits on both plans, but they don't fit this
Redis/proxy architecture without a rewrite.

Check yours: **Billing → Free tier / Credits** page, plus create a
**Billing → Budgets** alert at $5/month (email) so you are never surprised.
On the instance itself you already know the essentials — confirm in
**EC2 → Instances** (check the region selector top-right; instances only
show for the selected region): type (`t3.micro` = 1 GB RAM), state, public
IPv4. If it's actually a `t3.small` (2 GB), everything below gets easier.

## 1. Preflight on the EC2 instance (SSH in)

Run this first — it's read-only and shows your other project's footprint:

```bash
free -h
df -h /
docker ps --format 'table {{.Names}}\t{{.Ports}}\t{{.Status}}'
docker stats --no-stream
ss -tlnp        # note anything already on 80, 443, 3000
```

Decide from that output:

- **Port 3000 free?** If not, pick another, e.g. `3002`, for `GATEWAY_PORT`.
- **Ports 80/443 free?** They must be, for the required HTTPS mode. If your
  other project terminates HTTPS itself (host Nginx/Caddy, or a container
  publishing 443), add this gateway as an upstream in that existing proxy —
  that proxy is then your TLS terminator. Only in that specific case use
  `./deploy/deploy.sh --allow-http` (step 5) and treat that proxy's HTTPS
  as the login boundary; never expose `--allow-http` port 3000 directly.
- **RAM headroom:** this stack's caps sum to 736 MB (step 4). If
  `docker stats` shows the other project already using >400 MB, lower the
  gateway cap from `256m` to `192m` in `docker-compose.prod.yml` first.

## 2. Security Group (EC2 → instance → Security tab)

Add only what step 5/6 needs. Redis (6379), user/order services and
Prometheus/Grafana are **not** published and need no rules:

| Port | Source | When |
|---|---|---|
| 22 | My IP | SSH (tighten from `0.0.0.0/0` if it's currently open) |
| 80, 443 | `0.0.0.0/0` | HTTPS/Caddy mode (**required** for the live deployment) |
| 3000 (or your `GATEWAY_PORT`) | — none — | Bound to `127.0.0.1` on the host in `docker-compose.prod.yml`; no Security Group rule, unreachable from the internet |

## 3. DuckDNS + Elastic IP

1. At [duckdns.org](https://www.duckdns.org) create a **separate** domain
   for this project, e.g. `surya-apigw.duckdns.org` (your other project
   keeps its own). Note the token shown on the homepage.
2. **EC2 → Elastic IPs → Allocate**, associate it with this instance.
   This keeps the public IP stable across stop/start (a stopped instance's
   auto-assigned IPv4 changes; an Elastic IP doesn't). An in-use Elastic IP
   costs the same public-IPv4 charge as an auto-assigned one — no extra fee
   while attached to a running instance; release it if you terminate.
3. The host updater in step 5 keeps DuckDNS pointing at that IP.

## 4. Clone, configure, one-time setup

```bash
git clone https://github.com/SURYA-CHAUDHRY/API-Gateway-Project.git
cd API-Gateway-Project

cp .env.production.example .env.production
openssl rand -hex 32        # paste into JWT_SECRET=
# edit .env.production: GATEWAY_PORT (free port from step 1),
# DUCKDNS_DOMAIN=surya-apigw.duckdns.org, DUCKDNS_TOKEN=..., DUCKDNS_DOMAINS=surya-apigw

./deploy/ec2-setup.sh       # Docker if missing + 2GB swap; changes nothing else
```

Memory budget on the 1 GB instance (caps, not reservations — idle usage is
far lower; `memswap_limit` prevents swap-thrashing your other project):

| Container | Cap | Heap cap |
|---|---|---|
| `api-gw-gateway` | 256 MB | `--max-old-space-size=192` |
| `api-gw-user-service` / `api-gw-order-service` | 128 MB each | 96 MB |
| `api-gw-redis` | 96 MB | `--maxmemory 64mb`, no persistence |
| `api-gw-caddy` (https only) | 128 MB | — |

## 5. Deploy — HTTPS from the start (required before anyone logs in)

Images are built by GitHub Actions and published to GHCR on every push to
`main` (`.github/workflows/publish.yml`), so the EC2 box only pulls — no
builds on 1 GB. After the first Actions run, either make the three
`api-gateway-*` packages **Public** (GitHub repo → Packages → package →
Package settings → Change visibility) or run
`echo <PAT-with-read:packages> | docker login ghcr.io -u surya-chaudhry --password-stdin`
on EC2. If the pull fails, `deploy.sh` automatically falls back to building
locally (`--build` forces that).

```bash
./deploy/deploy.sh            # HTTPS mode (default; --https is the same thing)
```

This starts Caddy on 80/443 (generic cert issuance for `DUCKDNS_DOMAIN`,
HTTP→HTTPS redirect, HSTS), forces `TRUST_PROXY=1` + `REQUIRE_HTTPS=true`
on the gateway, and keeps the gateway's own port on host loopback only.
`deploy.sh` refuses HTTPS mode without `DUCKDNS_DOMAIN` set — there is no
silent HTTP fallback. (`./deploy/deploy.sh --allow-http` exists only for the
shared-box case in step 1 where another proxy already terminates TLS.)

Verify (note: in production the demo `GET /token` is **disabled** — it would
hand an admin JWT to anyone. Mint a token inside the container instead,
using the same secret. Host-local checks over `http://127.0.0.1:...` still
work because the port is loopback-bound and the gateway exempts host-local/private
clients (Docker rewrites the host source IP to the bridge gateway) from
the HTTPS redirect; external clients cannot use that path):

```bash
curl -s http://127.0.0.1:${GATEWAY_PORT:-3000}/health | jq .

TOKEN=$(docker exec api-gw-gateway node -e \
  "console.log(require('jsonwebtoken').sign({userId:1,role:'admin'},process.env.JWT_SECRET,{expiresIn:'1h'}))")
curl -H "Authorization: Bearer $TOKEN" http://127.0.0.1:${GATEWAY_PORT:-3000}/api/users
curl -H "Authorization: Bearer $TOKEN" http://127.0.0.1:${GATEWAY_PORT:-3000}/api/orders
```

Then from your laptop: `curl https://<duckdns-domain>/health` (first cert
issuance can take a minute right after deploy — see `docker logs api-gw-caddy`
if it fails). Swagger UI is at `https://<duckdns-domain>/api-docs`.

DuckDNS upkeep (needed after any IP change, harmless otherwise):

```bash
./deploy/duckdns-update.sh
( crontab -l 2>/dev/null; echo "*/5 * * * * cd $PWD && ./deploy/duckdns-update.sh >>/var/log/duckdns.log 2>&1" ) | crontab -
```

### How HTTPS is enforced

Caddy obtains a Let's Encrypt certificate automatically for `DUCKDNS_DOMAIN`
(DNS must resolve to this instance and 80/443 must be reachable), redirects
`http://` → `https://`, and sets HSTS. Behind it, the gateway runs with
`TRUST_PROXY=1` (real client IPs for rate limiting) and `REQUIRE_HTTPS=true`:
any plain-HTTP request that somehow reaches the gateway (e.g. misrouted to
the loopback port) is redirected to HTTPS before auth, and HTTPS responses
carry `Strict-Transport-Security`. The gateway port itself is published only
on `127.0.0.1`, so there is no plaintext path from the internet at all.
If issuance fails, check `docker logs api-gw-caddy` — almost always DNS not
yet pointing here, or 80/443 held by the other project (then see step 1).

## 6. Updates & rollback

```bash
# after pushing to main and Actions finishing:
cd API-Gateway-Project && git pull && ./deploy/deploy.sh            # HTTPS (default)
# rollback: set IMAGE_TAG=<full-commit-sha> in .env.production, then redeploy
```

Day-2 commands (all safe for the co-hosted project —
`docker-compose.prod.yml` only ever manages its own `api-gw-*` containers):

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production ps
docker compose -f docker-compose.prod.yml --env-file .env.production logs -f gateway
docker stats --no-stream
```

## Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| `deploy.sh` pull fails | GHCR packages private → make them Public or `docker login ghcr.io` (step 5); script falls back to local `--build` |
| Gateway up, `/api/users` → 503 | user/order container unhealthy: `docker compose ... logs user-service order-service`, `docker ps` |
| `/health` reports redis down | `docker logs api-gw-redis`; gateway fails open (rate-limit/cache bypassed) rather than crashing |
| Everything → 429 | Rate limit is per-IP; behind Caddy you forgot `TRUST_PROXY=1`, so all clients share one bucket |
| DuckDNS name doesn't resolve | Run `./deploy/duckdns-update.sh`, confirm the Elastic IP association, check cron with `crontab -l` |
| HTTPS cert never issued | DNS not pointing at instance yet, or 80/443 already used by the other project → free 80/443, or terminate TLS in that existing proxy and use `--allow-http` behind it (never expose port 3000 directly) |
| Instance unreachable from internet | Security Group inbound for the chosen port (step 2); `curl` from the instance itself bypasses the SG, so test from your laptop |
| Container keeps restarting / OOM | `docker stats` + `dmesg \| tail` for OOM-kills; lower caps in `docker-compose.prod.yml`, confirm the 2 GB swap from `ec2-setup.sh` is active (`free -h`) |
| Port already in use on `up` | Another project holds it: pick a different `GATEWAY_PORT` (step 1) |

## What deliberately is NOT in production

- **Prometheus/Grafana** — the single biggest saving. Grafana + Prometheus
  idle at several hundred MB and Prometheus grows disk forever (30 GB EBS
  fills up). `/metrics` is still served by the gateway if you ever want to
  scrape it externally. Run the full observability stack locally with
  `docker compose --profile observability up` (base `docker-compose.yml`).
- **Published redis/service ports, demo `/token`, `morgan("dev")`** — all
  disabled/internal-only in prod (see `gateway/config/index.js`,
  `gateway/app.js`).
- **Image bloat** — multi-stage `node:20-alpine`, `npm ci --omit=dev`,
  non-root user, and `.dockerignore` (previously `COPY . .` copied your
  host `node_modules` *and* `.env` into the image).
