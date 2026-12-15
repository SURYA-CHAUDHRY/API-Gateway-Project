# API Gateway

A production-style **API Gateway** built with Node.js, Express, Redis, Prometheus, and Grafana. It routes traffic to microservices with JWT authentication, rate limiting, response caching, circuit breaking, structured logging, and OpenAPI documentation.

## Architecture

```mermaid
flowchart TB
    Client([Client / Browser])
    GW[API Gateway :3000]
    Redis[(Redis :6379)]
    US[User Service :4001]
    OS[Order Service :4002]
    Prom[Prometheus :9090]
    Graf[Grafana :3001]

    Client -->|JWT + /api/*| GW
    GW --> Redis
    GW --> US
    GW --> OS
    Prom -->|scrape /metrics| GW
    Graf --> Prom
```

| Component | Role |
|-----------|------|
| **Gateway** | Auth, rate limit, cache, proxy, metrics, health aggregation |
| **Redis** | Rate-limit counters and response cache |
| **User / Order services** | Sample backends behind the gateway |
| **Prometheus** | Scrapes gateway histogram metrics |
| **Grafana** | Pre-provisioned dashboard for latency and throughput |

## Features

- **Reverse proxy** to `user-service` and `order-service` via `http-proxy-middleware`
- **JWT authentication** on protected routes (`Authorization: Bearer <token>`)
- **Redis rate limiting** (configurable window and max requests)
- **Redis response caching** with TTL per route
- **Circuit breaker** (Opossum) for order-service resilience
- **Structured logging** with Winston
- **Prometheus metrics** at `/metrics`
- **Health checks** at `/health` (gateway, Redis, downstream services)
- **Swagger UI** at `/api-docs` with OpenAPI 3.0 spec
- **Centralized error handling** with consistent JSON error shape
- **Environment-based configuration** via `.env`
- **GitHub Actions CI** — tests and Docker build on every push

## Project structure

```
api-gateway-project/
├── gateway/
│   ├── config/           # env-backed configuration
│   ├── docs/             # OpenAPI / Swagger spec
│   ├── middleware/       # auth, cache, rate limit, errors, metrics
│   ├── routes/           # health, metrics, token, proxy
│   ├── services/         # health checks, circuit breaker
│   └── utils/
├── services/
│   ├── user-service/
│   └── order-service/
├── docs/
│   ├── grafana/          # dashboard + provisioning
│   └── images/           # README screenshots
├── .github/workflows/    # CI/CD
└── docker-compose.yml
```

## Setup

### Prerequisites

- [Docker](https://docs.docker.com/get-docker/) and Docker Compose
- (Optional) Node.js 20+ for local development without Docker

### Quick start (Docker)

1. Clone the repository:

   ```bash
   git clone <your-repo-url>
   cd api-gateway-project
   ```

2. Copy environment templates:

   ```bash
   cp .env.example .env
   cp gateway/.env.example gateway/.env
   ```

3. Edit `gateway/.env` and set a strong `JWT_SECRET` for production.

4. Start the stack:

   ```bash
   docker compose up --build
   # Prometheus/Grafana are heavy and opt-in (local only):
   docker compose --profile observability up --build
   ```

5. Verify:

   | URL | Description |
   |-----|-------------|
   | http://localhost:3000 | Gateway root |
   | http://localhost:3000/health | Aggregated health |
   | http://localhost:3000/api-docs | Swagger UI |
   | http://localhost:3000/token | Demo JWT (dev) |
   | http://localhost:9090 | Prometheus |
   | http://localhost:3001 | Grafana (`admin` / `admin`) |

### Authenticated API calls

```bash
# Get a token
TOKEN=$(curl -s http://localhost:3000/token | jq -r .token)

# Call proxied endpoints
curl -H "Authorization: Bearer $TOKEN" http://localhost:3000/api/users
curl -H "Authorization: Bearer $TOKEN" http://localhost:3000/api/orders
```

### Local development (gateway only)

```bash
cd gateway
cp .env.example .env
# Point REDIS_URL, USER_SERVICE_URL, ORDER_SERVICE_URL to running instances
npm install
npm run dev
```

### Production — shared AWS free-tier EC2

Deploys onto an existing `t2/t3.micro` instance alongside another Docker
project: slim Alpine images pulled from GHCR (built by GitHub Actions, so
nothing builds on the 1 GB box), Redis/services internal-only, hard memory
limits, no Prometheus/Grafana, optional Caddy HTTPS on a DuckDNS hostname,
and the demo `/token` endpoint disabled. Full runbook (free-tier costs,
Security Group, Elastic IP, deploy/update/rollback):
**[docs/DEPLOY-AWS.md](docs/DEPLOY-AWS.md)** — quick version on EC2:

```bash
git clone https://github.com/SURYA-CHAUDHRY/API-Gateway-Project.git
cd API-Gateway-Project
cp .env.production.example .env.production   # set JWT_SECRET etc.
./deploy/ec2-setup.sh && ./deploy/deploy.sh  # add --https for DuckDNS + HTTPS
```

### Run tests

```bash
cd gateway
npm install
npm test
```

## Environment variables

| Variable | Default | Description |
|----------|---------|-------------|
| `GATEWAY_PORT` | `3000` | Gateway listen port |
| `JWT_SECRET` | — | Secret for signing/verifying JWTs |
| `REDIS_URL` | `redis://redis:6379` | Redis connection URL |
| `USER_SERVICE_URL` | `http://user-service:4001` | User service base URL |
| `ORDER_SERVICE_URL` | `http://order-service:4002` | Order service base URL |
| `RATE_LIMIT_MAX` | `100` | Max requests per IP per window |
| `CACHE_TTL_SECONDS` | `30` | Default cache TTL for GET routes |

See [gateway/.env.example](gateway/.env.example) for the full list.

## Screenshots

### Swagger UI

Interactive API documentation is served at `/api-docs`:

![Swagger UI placeholder](docs/images/swagger-ui.svg)

> After starting the stack, open http://localhost:3000/api-docs and replace this with a PNG in `docs/images/swagger-ui.png` if you want a real screenshot in the README.

### Grafana dashboard

The **API Gateway** dashboard is auto-loaded from `docs/grafana/dashboards/`:

![Grafana dashboard placeholder](docs/images/grafana-dashboard.svg)

Login at http://localhost:3001 (default `admin` / `admin`), open **Dashboards → API Gateway**, and export a screenshot to `docs/images/grafana-dashboard.png` for your portfolio.

### Health check

```bash
curl -s http://localhost:3000/health | jq
```

Example response when all dependencies are healthy:

```json
{
  "status": "ok",
  "timestamp": "2026-05-18T12:00:00.000Z",
  "checks": {
    "gateway": { "status": "ok" },
    "redis": { "status": "ok", "latencyMs": 2 },
    "userService": { "status": "ok", "latencyMs": 8, "url": "http://user-service:4001/health" },
    "orderService": { "status": "ok", "latencyMs": 7, "url": "http://order-service:4002/health" }
  }
}
```

## CI/CD

GitHub Actions runs on every push and pull request to `main` / `master`:

- Gateway unit tests with Jest + Supertest
- Docker image build for the gateway
- Smoke tests for user-service and order-service `/health` endpoints

Workflow: [.github/workflows/ci.yml](.github/workflows/ci.yml)

On pushes to `main`, [.github/workflows/publish.yml](.github/workflows/publish.yml)
also builds the three production images and pushes them to GHCR
(`ghcr.io/surya-chaudhry/api-gateway-*`), which the EC2 deployment pulls
via `./deploy/deploy.sh`. See [docs/DEPLOY-AWS.md](docs/DEPLOY-AWS.md).

## API documentation

| Endpoint | Auth | Description |
|----------|------|-------------|
| `GET /` | No | Gateway info |
| `GET /health` | No | Health aggregation |
| `GET /metrics` | No | Prometheus metrics |
| `GET /token` | No | Issue demo JWT |
| `GET /api/users` | Bearer JWT | Proxy to user service |
| `GET /api/orders` | Bearer JWT | Proxy to order service |
| `GET /test-breaker` | No | Circuit breaker demo |
| `GET /api-docs` | No | Swagger UI |

OpenAPI JSON: `GET /api-docs.json`

## License

ISC — Surya Chaudhary
