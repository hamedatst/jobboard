# JobBoard local startup

M1 provides a React and TypeScript frontend, a FastAPI gateway, three independently built FastAPI services, three PostgreSQL databases, and RabbitMQ. Open the frontend to check whether the gateway can reach every service and its database. The starting repository contained the specifications only. Recruitment workflows begin in later milestones.

## Configure and start

Install Docker Engine with the current Docker Compose plugin, or Docker Desktop with Compose. The static checks below used Compose 5.8.1. The first build needs registry access for the base images, Python packages, and npm packages. Run these commands from the repository root.

1. Copy the local configuration template.

   ```sh
   cp .env.example .env
   ```

2. Edit the git-ignored `.env` before first startup. Set a distinct value for each of `IDENTITY_DB_PASSWORD`, `JOBS_DB_PASSWORD`, `APPLICATIONS_DB_PASSWORD`, and `BROKER_PASSWORD`. The template contains development values. Change `FRONTEND_PORT` (default 3000) or `GATEWAY_PORT` (default 8000) if those ports are occupied.

3. Validate the configuration, build the five application images, and start the stack. Compose pulls the PostgreSQL and RabbitMQ images and waits for health checks.

   ```sh
   docker compose config --quiet
   docker compose build
   docker compose up -d --wait --wait-timeout 180
   docker compose ps
   ```

4. Open [JobBoard](http://localhost:3000). With the default ports, either request below should return HTTP 200 and `{"status":"ok"}`. The first URL follows the same path as the browser.

   ```sh
   curl -i http://localhost:3000/api/health
   curl -i http://localhost:8000/api/health
   ```

If startup times out, inspect `docker compose ps` and the affected component's logs, for example `docker compose logs jobs jobs-db`. Once the cause is resolved, repeat the startup command. Use `docker compose down` to stop and remove the containers while retaining their data. Start again with `docker compose up -d --wait`. Add `--build` after source changes.

## Components and data ownership

| Compose service | Responsibility | Connection |
| --- | --- | --- |
| `frontend` | Serves the Vite production build with Nginx | Loopback port 3000. Forwards same-origin `/api/` requests to `gateway`. |
| `gateway` | Routes the SRS API by path and method. Aggregates readiness. | Loopback port 8000 and the internal service network |
| `identity` | Identity service and its database readiness probe | `identity-db`, database `identity`, role `identity_owner` |
| `jobs` | Jobs service and its database readiness probe | `jobs-db`, database `jobs`, role `jobs_owner` |
| `applications` | Applications service and its database readiness probe | `applications-db`, database `applications`, role `applications_owner` |
| `identity-db`, `jobs-db`, `applications-db` | Separate PostgreSQL 17 instances | Each database shares a private network only with its owner |
| `broker` | RabbitMQ with persistent storage and a stable node name | AMQP on port 5672 on the internal events network shared with Jobs and Applications |

On first startup into empty volumes, the official PostgreSQL entrypoints initialize each cluster and create the configured database and bootstrap role. No manual SQL or seed data is required for M1. Each owner receives its own libpq connection settings. Gateway and frontend receive no database credentials. Recreating the containers under the same Compose project reuses the named volumes `identity-db-data`, `jobs-db-data`, `applications-db-data`, and `broker-data`. Removing volumes with `down -v` erases that data. On initialized volumes, rotating a password requires updating the stored PostgreSQL role or RabbitMQ user as well as the corresponding environment setting.

The backend Dockerfile builds a distinct image for each entrypoint from a shared Python 3.12 lockfile. Business images install psycopg, and the gateway installs HTTPX. The shared probe contains no domain models or cross-service data access. The gateway forwards the SRS routes to their owners, including job-specific application requests to Applications. Business endpoints return 404 until their owning workflows are implemented.

### Health contract

`GET /api/health` concurrently requests each service's private `/internal/health`. Each probe opens a fresh connection to its database and executes `SELECT 1`. A successful check across all three returns HTTP 200. A failed database query, unreachable service, or upstream timeout returns HTTP 503 with `{"status":"unavailable"}`. The next request probes again, allowing recovery after a database restart. Compose checks RabbitMQ readiness separately. The public endpoint follows the service-and-database health contract in the architecture specification.

### Event catalogue

M1 publishes and consumes no domain events. Compose provisions the broker, event network, Jobs and Applications connection settings, and broker volume. The job creation, update, and closure workflows will require Jobs to publish committed changes and Applications to update its local read model. Event payloads, delivery guarantees, and duplicate handling belong to those workflows.

## Sandbox checks

Backend checks need Python 3.12 and uv (the image uses 0.13.6). The topology tests also use the Compose CLI to render the configuration. The service tests use in-process ASGI requests, a mocked database connection, and a mocked HTTP transport. They exercise success, dependency failure, recovery, private probe isolation, and routing to the correct owner.

```sh
cd backend
uv sync --locked --all-extras
.venv/bin/python -m pytest -q
.venv/bin/ruff check .
.venv/bin/ruff format --check .
.venv/bin/python -m compileall -q applications gateway identity jobs shared tests
```

For frontend checks, use Node.js 22.12 or newer within a supported Node LTS release and npm. The frontend image uses Node 22 to build the bundle.

```sh
cd frontend   # from the repository root
npm ci
npm test
npm run build
```

Validate Compose without a running stack from the repository root.

```sh
docker compose --env-file .env.example config --quiet
docker compose --env-file .env.example config --services
docker compose --env-file .env.example build --print
```

| M1 verification | Sandbox result |
| --- | --- |
| Backend and Compose topology tests | 25 passed |
| Ruff lint, format check, Python bytecode compilation | Passed |
| Frontend health-client and status-component tests | 10 passed |
| Strict TypeScript check and Vite production build | Passed |
| Compose model and build plan | Valid configuration, nine services, five application build targets |
| Container builds and startup, live database persistence and recovery, RabbitMQ readiness, browser smoke and accessibility checks | Deferred to external evaluation |

The sandbox blocked a registry metadata request to `auth.docker.io`, so base-image availability remains unverified.

## External smoke procedure

Use a disposable local evaluation project. These steps assume the default host ports.

1. Start the stack using the setup commands. Confirm all nine services are healthy in `docker compose ps`. For RabbitMQ, `docker compose exec -T broker rabbitmq-diagnostics -q check_running` should succeed.
2. Open the frontend at widths of 320, 375, 768, and 1280 pixels. Confirm the page shows **Connected**, text wraps, and the control stays visible without horizontal scrolling. Tab to **Check again**, verify the focus indicator, and activate it with the keyboard. Use network throttling to observe the checking state. With a screen reader, verify the result is announced.
3. Run `docker compose stop jobs-db`. Request `/api/health` through the gateway and expect HTTP 503. Activate **Check again** and confirm **Service unavailable**. Run `docker compose start jobs-db` and retry until the endpoint returns 200 and the page shows **Connected**. Repeat for `identity-db` and `applications-db`. The services should recover without an application restart.
4. To check persistence, insert a marker in the evaluation database, recreate its container, and read it back. For example, run the following against Jobs. Repeat with the corresponding service, role, and database for Identity and Applications.

   ```sh
   docker compose exec -T jobs-db psql -v ON_ERROR_STOP=1 -U jobs_owner -d jobs \
     -c 'CREATE TABLE IF NOT EXISTS m1_probe (id integer PRIMARY KEY)' \
     -c 'INSERT INTO m1_probe VALUES (1) ON CONFLICT DO NOTHING'
   docker compose up -d --force-recreate --wait jobs-db
   docker compose exec -T jobs-db psql -U jobs_owner -d jobs -c 'TABLE m1_probe'
   ```

   The result should contain the stored row with ID 1.

## Frontend quality and milestone limits

The M1 page uses locally bundled DM Sans, a fluid single-column layout, native headings and button semantics, a visible keyboard focus style, and a polite live status message. Each state includes a text description. The React component displays the result, the application manages the request lifecycle, and a typed client owns communication with the gateway. Component and client tests cover checking, success, service failure, and connection failure. Visual layout and assistive-technology behavior are covered by the external smoke procedure.

Authentication, job and application tables, recruitment pages, permissions, and domain event delivery are outside M1. Guest, candidate, and employer workflow criteria and their associated UI checks remain pending for the corresponding milestones.

Requirements and architecture are specified in [docs/SRS.md](docs/SRS.md) and [docs/architecture-microservices.md](docs/architecture-microservices.md).
