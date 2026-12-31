# Cortex

[![CI](https://img.shields.io/github/actions/workflow/status/gavinspet/Cortex-Code-Intelligence-Platform/ci.yml?branch=main&label=CI)](https://github.com/gavinspet/Cortex-Code-Intelligence-Platform/actions)
[![C++20](https://img.shields.io/badge/C%2B%2B-20-blue.svg)](https://en.cppreference.com/w/cpp/20)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Cortex analyses public GitHub and GitLab repositories asynchronously. A C++20 API accepts a repository URL, queues the job on a Redis Stream and returns immediately; a pool of worker threads clones the repository, scans it and produces a rule-based report on its structure, technologies and engineering health. A React front end submits jobs, follows their progress and shows the report.

- **Live site:** https://cortex-code-intelligence-platform.vercel.app/
- **Live API:** https://cortex-code-intelligence-platform.onrender.com/health (Render free tier: the first request after a period of inactivity can take up to about a minute while the service wakes)

![Cortex — Repository Analysis](frontend/public/og-image.png)

## What it does

1. You submit a public repository URL (`https://github.com/owner/repo` or `https://gitlab.com/group/project`).
2. The API validates the URL against a strict allowlist, records a job and answers `202 Accepted` with a job ID.
3. A worker thread shallow-clones the repository (`git clone --depth 1`) without a shell, with a timeout and a per-file size limit.
4. The worker scans the files and runs the analysis steps:
   - file, directory and line counts and the number of files per extension;
   - GitHub metadata (stars, licence, topics), for github.com repositories only;
   - heuristic technology detection from marker files such as `package.json`, `CMakeLists.txt` and CI configuration;
   - a rule-based health score out of 100 across seven categories;
   - template-based insights.
5. The browser polls the job and renders the report when it completes.

The analysis is heuristic and file-based: it does not build, run or semantically review the code.

## Architecture

```mermaid
flowchart LR
    Browser["Browser<br/>React + Vite"] -->|static files| Vercel
    Browser -->|"HTTPS JSON (CORS)"| API

    subgraph Render["Render · one Docker container"]
        API["Drogon HTTP API"]
        Workers["Worker pool<br/>WORKER_COUNT threads, default 4"]
        Mem[("In-memory stores")]
        Telemetry["Prometheus metrics<br/>OpenTelemetry spans"]
    end

    API -->|XADD| Redis[("Redis Stream<br/>cortex:jobs")]
    Redis -->|XREADGROUP cortex-workers| Workers
    Workers -->|XACK / dead letter| Redis
    API --- Mem
    Workers --- Mem
    API -. "STORAGE_BACKEND=mysql" .- MySQL[("MySQL<br/>jobs, analysis_results")]
    Workers -->|git clone, REST| GitHub
```

- **API and workers share one process.** Workers are threads in the same binary as the HTTP server.
- **Queue.** Jobs travel through the Redis Stream `cortex:jobs`, consumed by the group `cortex-workers`. Each message carries the job ID, the attempt number and the W3C trace context.
- **Storage.** Jobs and core results are kept in memory by default. They go to MySQL when `STORAGE_BACKEND=mysql` and the connection succeeds. Technology, health, insight and GitHub metadata results are always kept in memory.
- **Observability.** `GET /metrics` serves Prometheus counters, gauges and histograms, and `GET /system/summary` combines them with a live Redis consumer-group snapshot. OpenTelemetry spans are exported over OTLP/HTTP.

The site's [Architecture page](https://cortex-code-intelligence-platform.vercel.app/#/architecture) covers the request flow, the job lifecycle, failure handling, persistence and the design trade-offs in more detail.

### Failure handling and guarantees

- **Retries.** Clone errors that mean the repository is missing or private (for example "Repository not found" or "could not read Username") fail the job immediately. Other failures are re-queued with `attempt + 1`, up to `JOB_MAX_RETRIES` (default 3). Retries start immediately: there is no backoff.
- **Dead-letter stream.** Jobs that cannot complete are marked `FAILED` and copied to the dead-letter stream `cortex:jobs:dead`, together with a reason. Nothing consumes or reprocesses that stream automatically.
- **Backpressure.** When pending and undelivered messages reach `JOB_MAX_BACKLOG` (default 64), the API refuses new jobs with `429`.
- **Delivery is at least once.** A message is acknowledged only after its job has completed, been re-queued or been dead-lettered. After a crash, a worker re-reads its own unacknowledged messages.
- **Not implemented:**
  - exactly-once processing;
  - job timeouts;
  - reclaiming pending messages from a consumer that never returns (no `XAUTOCLAIM`);
  - idempotent submission;
  - durable enrichment results.

## Technology stack

| Area | Used in the live deployment | Optional / local only |
|---|---|---|
| Backend | C++20 (GCC 13), [Drogon](https://github.com/drogonframework/drogon), spdlog, jsoncpp, libcurl, hiredis | MySQL 8 via MySQL Connector/C++ |
| Queue | Redis Streams with a consumer group | |
| Observability | Prometheus text format at `/metrics`, OpenTelemetry C++ SDK (OTLP/HTTP exporter) | OpenTelemetry Collector, Jaeger, Prometheus server and Grafana in Docker Compose |
| Front end | React 18, Vite 6 | |
| Hosting | Render (Docker) for the API, Vercel for the front end | |
| CI | GitHub Actions: backend build and CTest | |

## Repository layout

```
backend/            C++20 service (Drogon API, workers, analysis, observability)
  include/, src/    headers and sources, grouped by module (api, worker, analysis, technology, health, insight, ...)
  tests/            CTest tests
  migrations/       MySQL schema (jobs, analysis_results)
  Dockerfile        multi-stage image used by Render and Docker Compose
frontend/           React + Vite single-page app (deployed to Vercel)
docker/             local OpenTelemetry Collector, Prometheus and Grafana configuration
docker-compose.yml  local stack: MySQL, Redis, API, collector, Jaeger, Prometheus, Grafana
docs/               design notes (may lag behind the code; the Architecture page is kept current)
```

## Running locally

### Option 1: Docker Compose (whole stack)

```bash
docker compose up --build
```

| Service | Address |
|---|---|
| API | http://localhost:8080 (change the host port with `CORTEX_PORT`) |
| Jaeger UI | http://localhost:16686 |
| Prometheus | http://localhost:9090 |
| Grafana | http://localhost:3001 (sign in with `GRAFANA_ADMIN_USER` / `GRAFANA_ADMIN_PASSWORD`) |

Compose sets `STORAGE_BACKEND=mysql` and applies `backend/migrations` when the MySQL container is first created. To stop the stack, run `docker compose down`.

### Option 2: Backend from source (Linux)

You need:
- CMake 3.20+ and GCC 13;
- the development packages for spdlog, jsoncpp, hiredis, libcurl, protobuf (including `protobuf-compiler`), MySQL Connector/C++, OpenSSL, uuid, c-ares and zlib;
- Drogon built from source;
- a running Redis.

The exact Ubuntu 24.04 package list is in [.github/workflows/ci.yml](.github/workflows/ci.yml) and [backend/Dockerfile](backend/Dockerfile).

```bash
cd backend
cmake -B build -DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_COMPILER=g++-13
cmake --build build --parallel
REDIS_HOST=127.0.0.1 ./build/bin/cortex   # run from backend/ so config/config.json is found
```

### Front end

```bash
cd frontend
npm install
npm run dev        # http://localhost:3000, calls the API at http://localhost:8080
```

Set `VITE_API_URL` to point the front end at another API, for example `VITE_API_URL=https://your-api.example.com npm run build`. Without it, builds served from `*.vercel.app` use the Render API, and everything else uses `http://localhost:8080`.

## Configuration

All settings are optional environment variables. Never commit real credentials. The values shown are placeholders or code defaults.

| Variable | Default | Purpose |
|---|---|---|
| `WORKER_COUNT` | `4` (max 16) | Worker threads |
| `JOB_MAX_RETRIES` | `3` | Retries before a job is dead-lettered |
| `JOB_MAX_BACKLOG` | `64` | Pending plus undelivered messages before the API returns `429` |
| `CLONE_TIMEOUT_SECONDS` | `120` (max 3600) | Time limit for each clone attempt |
| `CLONE_MAX_FILE_BYTES` | 1 GiB | Largest file the clone may write |
| `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` | `127.0.0.1` / `6379` / none | Redis connection |
| `STORAGE_BACKEND` | in-memory | Set to `mysql` to store jobs and core results in MySQL |
| `MYSQL_HOST` / `MYSQL_PORT` / `MYSQL_DATABASE` / `MYSQL_USER` / `MYSQL_PASSWORD` | `127.0.0.1` / `3306` / `<database>` / `<user>` / `<password>` | MySQL connection (when `STORAGE_BACKEND=mysql`) |
| `MYSQL_CONNECT_RETRIES` / `MYSQL_CONNECT_RETRY_DELAY_MS` | code defaults | MySQL connection retries at start-up |
| `GITHUB_TOKEN` | none | Optional token for the GitHub REST API (raises rate limits) |
| `GITHUB_API_BASE_URL` | `https://api.github.com` | GitHub API base URL |
| `GITHUB_HTTP_TIMEOUT_MS` / `GITHUB_HTTP_CONNECT_TIMEOUT_MS` | `10000` / `3000` | GitHub API timeouts |
| `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` | `http://otel-collector:4318/v1/traces` | OTLP/HTTP trace endpoint |
| `OTEL_SERVICE_NAME` / `OTEL_RESOURCE_ENVIRONMENT` | `cortex-backend` / `development` | Trace resource attributes |
| `VITE_API_URL` (front end, build time) | see above | API base URL used by the browser |

Server host, port and HTTP thread count come from [backend/config/config.json](backend/config/config.json).

## Build and test

```bash
# Backend: build with tests and run them
cd backend
cmake -B build -DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_COMPILER=g++-13 -DCORTEX_BUILD_TESTS=ON
cmake --build build --parallel
ctest --test-dir build --output-on-failure

# Front end: production build (no automated front-end tests are configured)
cd frontend
npm run build
```

GitHub Actions ([ci.yml](.github/workflows/ci.yml)) builds Drogon and the backend on Ubuntu 24.04 and runs CTest on every push and pull request to `main`.

## API overview

| Method and path | Purpose | Main responses |
|---|---|---|
| `GET /health` | Service status, version and uptime | `200` |
| `POST /repositories` | Submit `{"repositoryUrl": "https://github.com/owner/repo"}` | `202` with `jobId`; `400` invalid URL; `429` backlog full |
| `GET /jobs/{id}` | Job status: `QUEUED`, `RUNNING`, `COMPLETED` or `FAILED` | `200`; `404` unknown job |
| `GET /jobs/{id}/details` | Attempts, retry and dead-letter state, failure reason, stream position, trace ID | `200`; `404` |
| `GET /analysis/{id}` | Full report for a completed job | `200`; `404` not available |
| `GET /metrics` | Prometheus text format | `200` |
| `GET /system/summary` | Job counters, worker and queue snapshot | `200` |

Responses are JSON objects with a `success` flag plus `data` on success or a `message` on error. CORS is open (`*`).

```bash
API=http://localhost:8080
curl -s -X POST "$API/repositories" -H 'Content-Type: application/json' \
     -d '{"repositoryUrl":"https://github.com/gabime/spdlog"}'
curl -s "$API/jobs/<jobId>"
curl -s "$API/analysis/<jobId>"
```

## Known limitations

- **Hosting.** The live API runs on Render's free tier in a single container. It sleeps when idle, and every restart clears in-memory jobs, reports and metric counters.
- **Results are not permanent.** Enrichment results (technology, health, insights, metadata) are never written to MySQL.
- **Persistence failures are not propagated.** With MySQL, a failed save of the core analysis result is logged but does not fail the job, so a `COMPLETED` job can return `404` from `/analysis`.
- **Simple scheduling.** Retries have no backoff, there are no job timeouts, and pending messages are not reclaimed from other consumers.
- **Repository size.** Clones are limited per file (`CLONE_MAX_FILE_BYTES`) and per attempt (`CLONE_TIMEOUT_SECONDS`), but not by total repository size or file count.
- **Heuristic analysis.** Technology detection and health scoring are rule-based checks for files and settings. They are not measurements of code quality.
- **No production trace viewer.** Spans are exported over OTLP; Jaeger is included only in the local Docker Compose stack.

## License

[MIT](LICENSE)

## Author

Kartick Kumar Ghosh, C++ backend engineer: [LinkedIn](https://www.linkedin.com/in/kartick-kumar-ghosh/) · [GitHub](https://github.com/gavinspet) · kartick.ghosh.dev@gmail.com
