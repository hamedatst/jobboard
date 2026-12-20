# JobBoard — microservices implementation

JobBoard is a small recruitment platform connecting employers and job seekers, implemented in
the **microservices** architectural style defined in
[`docs/architecture-microservices.md`](docs/architecture-microservices.md) against the
requirements in [`docs/SRS.md`](docs/SRS.md) (SRS v1.0).

> **Milestone status — M1 (local startup).** The complete system starts with Docker Compose: frontend,
> API gateway, the three business services with their own PostgreSQL databases, the message broker,
> database migrations, the event infrastructure and the aggregated health endpoint. The business
> endpoints (registration, jobs, applications) and their pages are **not implemented yet**; the
> gateway already routes their paths, and the services answer them with `404` for now. See
> [`docs/milestones/M1-local-startup.md`](docs/milestones/M1-local-startup.md) for the verification
> record and known limitations.

## Contents

- [Architecture](#architecture)
- [Technology stack](#technology-stack)
- [Repository layout](#repository-layout)
- [Prerequisites](#prerequisites)
- [Configuration](#configuration)
- [Build and start](#build-and-start)
- [Database initialization](#database-initialization)
- [Health check](#health-check)
- [Messaging and event catalogue](#messaging-and-event-catalogue)
- [API gateway routing](#api-gateway-routing)
- [Frontend](#frontend)
- [Testing and static checks](#testing-and-static-checks)
- [Technical decisions](#technical-decisions)
- [Stopping, logs and resetting data](#stopping-logs-and-resetting-data)

## Architecture

```
                 Browser
                    │  http://localhost:3000
          ┌─────────▼─────────┐
          │     frontend      │  nginx: static React app; forwards /api/* unchanged
          └─────────┬─────────┘
                    │  /api/*                     (also published at http://localhost:8000)
          ┌─────────▼─────────┐
          │      gateway      │  FastAPI reverse proxy, path-based routing, aggregated health
          └──┬──────┬──────┬──┘
     HTTP    │      │      │    (internal "services" network)
   ┌─────────▼┐ ┌───▼────┐ ┌▼─────────────┐
   │ identity │ │  jobs  │ │ applications │   FastAPI business services
   └────┬─────┘ └───┬────┘ └──────┬───────┘
        │           │             │           each on a private network with its own database
 ┌──────▼─────┐ ┌───▼────┐ ┌──────▼──────────┐
 │identity-db │ │jobs-db │ │ applications-db │  PostgreSQL 17, one named volume each
 └────────────┘ └────────┘ └─────────────────┘
        │           │             ▲
        └──outbox───┴──outbox──►  broker (RabbitMQ) ──► applications consumer (read models)
```

| Compose service   | Component            | Responsibility                                                                   |
| ----------------- | -------------------- | -------------------------------------------------------------------------------- |
| `frontend`        | Frontend             | React + TypeScript UI served by nginx; talks only to the gateway (`/api`).       |
| `gateway`         | API gateway          | Single public entry point for `/api`; routes by path; no business logic.         |
| `identity`        | Identity service     | Registration, login, current user, access tokens (endpoints: later milestone).   |
| `jobs`            | Jobs service         | Job lifecycle, employer listing, public search (endpoints: later milestone).     |
| `applications`    | Applications service | Submissions, tracking, applicant review (endpoints: later milestone).            |
| `identity-db`     | PostgreSQL           | Owned exclusively by `identity`.                                                 |
| `jobs-db`         | PostgreSQL           | Owned exclusively by `jobs`.                                                     |
| `applications-db` | PostgreSQL           | Owned exclusively by `applications`.                                             |
| `broker`          | RabbitMQ 4           | Asynchronous event delivery between services.                                    |

There are no additional Compose services: database migrations run in each service's container
entrypoint (see [Database initialization](#database-initialization)).

**Data ownership.** Each business service is the only component that connects to its database.
Databases have separate names, users and passwords, and each sits on its own internal Docker
network that only its owning service joins, so other containers cannot reach it at the network level.
References to data owned by another service (`employer_id`, `job_id`, `candidate_id`) are stored
as plain identifiers.

**Communication.** The browser reaches the backend only through the gateway. The gateway forwards
requests to services over HTTP. Services never call each other synchronously; state that another
service needs is published as events through RabbitMQ (choreography, no orchestrator).

**Service internal structure** (identical in every business service):

| Package             | Responsibility                                                    |
| ------------------- | ----------------------------------------------------------------- |
| `app/api`           | Endpoints, request validation, HTTP responses (no DB access).     |
| `app/services`      | Use cases, business rules, permissions.                           |
| `app/repositories`  | Data access (SQLAlchemy queries).                                 |
| `app/db`            | ORM models, engine/session setup.                                 |
| `app/events`        | Event publishing (outbox relay) or consuming (consumer, handlers). |
| `migrations`        | Alembic schema migrations owned by the service.                   |

## Technology stack

| Concern              | Choice                                                                          |
| -------------------- | ------------------------------------------------------------------------------- |
| Business services    | Python 3.12, FastAPI 0.168, Uvicorn, Pydantic 2, pydantic-settings              |
| Persistence          | PostgreSQL 17 (`postgres:17-alpine`), SQLAlchemy 2.1 (async, asyncpg), Alembic   |
| Message broker       | RabbitMQ 4 (`rabbitmq:4-alpine`), aio-pika 10                                    |
| API gateway          | FastAPI + httpx reverse proxy                                                   |
| Frontend             | React 19, TypeScript 6.0, Vite 8, React Router 8, CSS Modules                   |
| Frontend serving     | nginx 1.28 (`nginx:1.28-alpine`), multi-stage build on `node:24-alpine`          |
| Tests                | pytest + pytest-asyncio; Vitest + Testing Library + axe-core (jsdom)            |
| Static analysis      | ruff, mypy (strict); ESLint (typescript-eslint strict, jsx-a11y strict), Prettier |
| Orchestration        | Docker Compose                                                                  |

All dependency versions are pinned (`requirements*.txt`, `package-lock.json`).

## Repository layout

```
.
├── docker-compose.yml          # complete local system
├── .env.example                # configuration template (copy to .env)
├── scripts/run-checks.sh       # all static checks and automated tests
├── docs/
│   ├── SRS.md, architecture-microservices.md
│   └── milestones/M1-local-startup.md
├── gateway/                    # API gateway (FastAPI)
├── services/
│   ├── identity/               # Identity service (FastAPI + identity-db)
│   ├── jobs/                   # Jobs service (FastAPI + jobs-db)
│   └── applications/           # Applications service (FastAPI + applications-db)
└── frontend/                   # React + TypeScript app, nginx config, Dockerfile
```

Each Python component contains `app/`, `tests/`, `Dockerfile`, `requirements.txt` (runtime),
`requirements-dev.txt` (tests and tooling) and `pyproject.toml` (tool configuration). Business
services additionally contain `alembic.ini`, `migrations/` and `docker-entrypoint.sh`.

## Prerequisites

- Docker Engine 24+ (or Docker Desktop) with the Compose v2 plugin (`docker compose`).
- Free host ports `3000` (frontend) and `8000` (gateway); both are configurable.
- Only for running checks outside Docker: Python 3.12 and Node.js ≥ 22.12 with npm.

## Configuration

All configuration is supplied through environment variables. Docker Compose reads them from a
`.env` file in the repository root (git-ignored):

```sh
cp .env.example .env
# edit .env and replace every change-me-* password
```

| Variable                                    | Default        | Purpose                                     |
| ------------------------------------------- | -------------- | ------------------------------------------- |
| `FRONTEND_PORT`                             | `3000`         | Host port of the web frontend.              |
| `GATEWAY_PORT`                              | `8000`         | Host port of the API gateway.               |
| `LOG_LEVEL`                                 | `INFO`         | Log level of gateway and services.          |
| `IDENTITY_DB_NAME` / `IDENTITY_DB_USER`     | `identity`     | Identity database name / user.              |
| `IDENTITY_DB_PASSWORD`                      | **required**   | Identity database password.                 |
| `JOBS_DB_NAME` / `JOBS_DB_USER`             | `jobs`         | Jobs database name / user.                  |
| `JOBS_DB_PASSWORD`                          | **required**   | Jobs database password.                     |
| `APPLICATIONS_DB_NAME` / `APPLICATIONS_DB_USER` | `applications` | Applications database name / user.      |
| `APPLICATIONS_DB_PASSWORD`                  | **required**   | Applications database password.             |
| `RABBITMQ_USER`                             | `jobboard`     | Broker user.                                |
| `RABBITMQ_PASSWORD`                         | **required**   | Broker password.                            |

Secrets have no defaults: `docker compose` refuses to start and names the missing variable if one is
not set. Database **and broker** credentials are only applied on the **first** start, when the
volume is created. If you change them later, the services can no longer authenticate. A wrong broker
password does not affect `/api/health`, which checks only the gateway, services and databases;
instead, events stop flowing and the service logs show authentication errors. To change credentials,
reset the volumes (see [Stopping, logs and resetting data](#stopping-logs-and-resetting-data)).

Service-level settings (read by each container; Compose sets them from the variables above):

| Setting                                          | Used by        | Meaning                                         |
| ------------------------------------------------ | -------------- | ----------------------------------------------- |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | services | Connection to the service's own database.   |
| `RABBITMQ_HOST`, `RABBITMQ_PORT`, `RABBITMQ_USER`, `RABBITMQ_PASSWORD` | services | Broker connection.          |
| `EVENTS_EXCHANGE`                                | services       | Topic exchange name (`jobboard.events`).        |
| `RUN_MIGRATIONS`                                 | services       | `true` (default) applies migrations at start.   |
| `IDENTITY_SERVICE_URL`, `JOBS_SERVICE_URL`, `APPLICATIONS_SERVICE_URL` | gateway | Upstream base URLs.     |
| `UPSTREAM_TIMEOUT_SECONDS` (15), `HEALTH_TIMEOUT_SECONDS` (3) | gateway | Upstream timeouts.                     |
| `GATEWAY_URL`                                    | frontend       | Where nginx forwards `/api` (`http://gateway:8000`). |

## Build and start

```sh
cp .env.example .env                 # once; then set the passwords
docker compose build                 # build frontend, gateway and service images
docker compose up -d --wait          # start everything and wait until all containers are healthy
docker compose ps                    # every service should be "running (healthy)"
```

(`docker compose up -d --build --wait` combines the build and start steps.)

| URL                                | What                                           |
| ---------------------------------- | ---------------------------------------------- |
| http://localhost:3000              | Web frontend (includes the platform status view) |
| http://localhost:3000/api/health   | Health check through the frontend's `/api` forwarding |
| http://localhost:8000/api/health   | Health check directly on the API gateway        |

Start-up order is enforced with health-based `depends_on`: each database and the broker become
healthy → services apply migrations and start → gateway → frontend.

## Database initialization

Database initialization is automatic. When a business service container starts, its entrypoint
runs `alembic upgrade head` against **its own** database (retrying for up to 60 s while the
database becomes reachable) and then starts the API. Migrations are idempotent, so restarts are safe.

| Database          | Tables created by `0001_initial_schema`                                     |
| ----------------- | --------------------------------------------------------------------------- |
| `identity`        | `users` (unique `lower(email)`), `outbox_events`                             |
| `jobs`            | `jobs` (status/work mode/employment type checks, listing index), `outbox_events` |
| `applications`    | `applications` (unique `(job_id, candidate_id)`), `job_snapshots`, `user_snapshots`, `processed_events` |

Useful commands:

```sh
docker compose exec identity alembic current                    # applied revision
docker compose exec jobs alembic history                        # available revisions
docker compose run --rm applications alembic upgrade head       # apply migrations manually
docker compose exec jobs-db psql -U jobs -d jobs -c '\dt'       # inspect tables
```

To render the SQL without a database (used by the automated tests):

```sh
cd services/jobs
DATABASE_URL=postgresql+asyncpg://user:pass@localhost/jobs EVENTS_ENABLED=false \
  alembic upgrade head --sql
```

**Persistence.** Each database (and the broker) stores its data in a named volume
(`identity-db-data`, `jobs-db-data`, `applications-db-data`, `broker-data`). Data survives
`docker compose restart`, `docker compose down` / `up` and container recreation; only
`docker compose down -v` deletes it.

## Health check

`GET /api/health` is answered by the gateway, which polls every service's internal `GET /health`
endpoint concurrently (3 s timeout). Each service's endpoint runs `SELECT 1` against its own database.

- **200** — the gateway, all three services and all three databases are available.
- **503** — the gateway is reachable but at least one service or database is not.

```sh
curl -i http://localhost:8000/api/health
```

```json
{
  "status": "ok",
  "gateway": "ok",
  "services": [
    { "name": "identity", "status": "ok", "database": "ok" },
    { "name": "jobs", "status": "ok", "database": "ok" },
    { "name": "applications", "status": "ok", "database": "ok" }
  ]
}
```

Outage and recovery check:

```sh
docker compose stop jobs-db
curl -i http://localhost:8000/api/health     # 503, jobs: {"status":"unavailable","database":"unavailable"}
docker compose start jobs-db
curl -i http://localhost:8000/api/health     # 200 again once PostgreSQL accepts connections
```

Services recover without restarting: the connection pool discards broken connections
(`pool_pre_ping`), and the event relay and consumer retry with backoff.

## Messaging and event catalogue

**Broker topology.**

| Object                       | Type                 | Owner          | Purpose                                         |
| ---------------------------- | -------------------- | -------------- | ----------------------------------------------- |
| `jobboard.events`            | durable topic exchange | all services | Carries every domain event; routing key = event type. |
| `applications.events`        | durable queue        | applications   | Bound to `user.registered`, `job.created`, `job.updated`, `job.closed`. |
| `applications.events.dlx`    | durable fanout exchange | applications | Dead-letter exchange of `applications.events`.  |
| `applications.events.dlq`    | durable queue        | applications   | Messages that can never be processed (malformed). |

**Envelope** (JSON, `content_type: application/json`, persistent delivery, AMQP `message_id` = `event_id`):

```json
{
  "event_id": "4f3c6a1e-9a43-4e1e-8c1e-6a8f1f0b2c3d",
  "event_type": "job.created",
  "event_version": 1,
  "occurred_at": "2026-12-20T10:15:00.123456Z",
  "producer": "jobs",
  "data": { "...": "event-specific payload" }
}
```

**Events.** The consumer side is implemented in M1. The producers write these events to their
outbox once the corresponding business operations exist (later milestones).

| Event type        | Producer | Consumer     | Payload (`data`)                                                                 | Emitted when                     |
| ----------------- | -------- | ------------ | -------------------------------------------------------------------------------- | -------------------------------- |
| `user.registered` | identity | applications | `user_id` (int), `email` (string), `role` (`Candidate`\|`Employer`)              | An account is created.           |
| `job.created`     | jobs     | applications | `job_id`, `employer_id`, `title`, `company_name`, `status`, `version` (int), `updated_at` (ISO 8601) | A job is created.  |
| `job.updated`     | jobs     | applications | same as `job.created`                                                            | A job's fields change (not closing). |
| `job.closed`      | jobs     | applications | same as `job.created` with `status: "Closed"`                                    | A job is closed.                 |

The Applications service keeps local read models built from these events: `job_snapshots` (owner,
status, title, company, version) and `user_snapshots` (email and role, for applicant listings).

**Delivery guarantees.**

- *Transactional outbox (producers).* An event is written to `outbox_events` in the same database
  transaction as the state change, so committed changes always produce their event. A background
  relay publishes pending events in commit order.
- *At-least-once publishing.* The relay uses publisher confirms and marks an event as published
  only after the broker has confirmed it. Messages are persistent, the exchange and queues are
  durable, and the broker stores its data on a volume. Undelivered events therefore survive restarts
  of the producer, the consumer or the broker.
- *No silent loss before a consumer exists.* Messages are published as `mandatory`. If no queue is
  bound yet (for example, the consumer has never started), the broker returns the message, it stays
  in the outbox, and the relay retries with backoff (up to 30 s).
- *Idempotent consumption.* The consumer acknowledges manually. Each event's `event_id` is recorded
  in `processed_events` in the same transaction as its effect, so duplicates are acknowledged
  without being applied twice.
- *Ordering.* Job events carry a monotonically increasing `version`; a snapshot is updated only by a
  newer version, so re-delivered or out-of-order events cannot overwrite newer state.
- *Failure handling.* Transient failures (for example, the database being down) lead to a
  negative acknowledgement with re-queueing after 5 s, so nothing is lost during an outage.
  Malformed messages or payloads that violate the contract go to the dead-letter queue.

## API gateway routing

The gateway forwards requests unchanged (method, path, query, body, `Authorization` and other
end-to-end headers) and returns the service's response unchanged. A service it cannot reach yields
`503`, a timeout yields `504`, and an unknown `/api` path yields `404`.

| Public path                                                   | Service      |
| ------------------------------------------------------------- | ------------ |
| `/api/health`                                                 | gateway (aggregated) |
| `/api/auth/**`                                                | identity     |
| `/api/jobs/{id}/applications`                                 | applications |
| `/api/me/applications`, `/api/applications/**`                | applications |
| `/api/jobs`, `/api/jobs/**`, `/api/employer/jobs`             | jobs         |

## Frontend

- **M1 scope.** The application shell (header, skip link, main landmark, footer), the home route
  with the **platform status** view (backed by `GET /api/health`, demonstrating frontend → gateway →
  services connectivity), a not-found page and a route error page. The seven SRS pages follow in
  later milestones together with their endpoints. The status view is transitional and will move
  out of the home page when the job listings take its place.
- **Structure.** `src/api` (HTTP client and typed API functions), `src/types` (shared types),
  `src/features/<feature>` (feature components and hooks), `src/components/ui` (reusable
  presentational components), `src/components/layout`, `src/pages`, `src/app` (routes),
  `src/styles` (design tokens and global styles), `src/utils`.
- **Styling.** CSS Modules co-located with components, plus a single design-token file
  (`src/styles/tokens.css`) for colours, typography, spacing, radii and shadows. No CSS framework or
  component library is used, which keeps dependencies minimal. System fonts are used, so no external
  font requests are made.
- **Accessibility.** Semantic landmarks, a skip link, visible `:focus-visible` rings, status
  communicated with icon + text (never colour alone), `role="status"`/`role="alert"` feedback,
  busy buttons that stay focusable (`aria-disabled`), reduced-motion support. Token colour pairs
  are checked automatically against WCAG AA contrast ratios.
- **Additional libraries.** `react-router` (routing). Development only: Vitest, Testing Library,
  jsdom, axe-core, ESLint plugins, Prettier.
- **Local development** (with the backend running in Docker):

  ```sh
  cd frontend
  npm ci
  npm run dev      # http://localhost:5173, proxies /api to http://localhost:8000
  ```

## Testing and static checks

Run everything that does not require containers with one command (creates `.venv/`, needs
Python 3.12 and Node.js):

```sh
scripts/run-checks.sh
```

Or per component:

```sh
# Python services and gateway (repeat for services/jobs, services/applications, gateway)
cd services/identity
python3.12 -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
ruff check . && ruff format --check .
mypy
pytest

# Frontend
cd frontend
npm ci
npm run lint && npm run format:check
npm test
npm run build      # includes the TypeScript type-check (tsc -b)

# Compose file
docker compose --env-file .env.example config --quiet
```

What the automated tests cover in M1:

| Component    | Coverage                                                                                         |
| ------------ | ------------------------------------------------------------------------------------------------ |
| identity     | health 200/503, settings and secret handling, outbox relay (ordering, partial failure, retry loop), publisher (persistent messages, mandatory routing, unroutable/connection errors), migrations (offline PostgreSQL DDL), case-insensitive unique email, role check |
| jobs         | the same infrastructure tests, plus job defaults (`Published`, version 1) and enum constraints   |
| applications | health, settings, migrations, unique `(job_id, candidate_id)`, event processing (read-model projection, duplicate delivery, out-of-order versions, unknown events, invalid payloads, rollback on failure), consumer acknowledgement policy (ack / dead-letter / requeue), queue topology |
| gateway      | routing of every SRS endpoint, request/response forwarding, hop-by-hop header filtering, redirect `Location` rewriting, 404/503/504, health aggregation (all up, database down, service unreachable, malformed payload) |
| frontend     | health API parsing, status panel loading/success/degraded/error/retry states, routing and landmarks, skip link, not-found navigation, button behaviour, axe-core checks of rendered pages, WCAG contrast of design tokens |

### Frontend smoke-test procedure (manual, repeatable)

With the system running (`docker compose up -d --wait`):

1. Open http://localhost:3000. The page shows "Connecting employers and job seekers" and a
   *Platform status* panel reporting **All services are operational**, with three cards (Accounts,
   Jobs, Applications) showing "Operational" and "Database: Connected".
2. Press <kbd>Tab</kbd> once: a "Skip to main content" link appears. Press <kbd>Enter</kbd>; focus
   moves to the main content. Continue tabbing: the JobBoard logo link and the *Check again* button
   show a visible focus ring.
3. Run `docker compose stop jobs-db`, then activate *Check again*. The panel shows **Some services are
   unavailable**, and the Jobs card reads "Unavailable" / "Database: Unavailable".
4. Run `docker compose start jobs-db`, wait a few seconds, then activate *Check again*. All services are
   operational again.
5. Open http://localhost:3000/does-not-exist. A *Page not found* page appears; *Go to the home
   page* returns to the home page.
6. Resize the window (or use device emulation) to widths of 320, 375, 768 and 1280 px. There is no
   horizontal scrolling, the status cards reflow into one or more columns, and the *Check again* button
   wraps below the heading on narrow screens.

## Technical decisions

| Decision | Rationale |
| -------- | --------- |
| **RabbitMQ** as broker | Mature open-source broker with durable topic exchanges, persistent messages, publisher confirms, manual acks and dead-lettering: exactly the guarantees the architecture requires. Classic durable queues are used rather than quorum queues because a quorum queue's delivery limit would dead-letter events during a long database outage. |
| **Transactional outbox + idempotent inbox** | Gives "committed change ⇒ event eventually delivered" and "duplicates have no effect" without distributed transactions. |
| **Mandatory publishing** instead of pre-declared queues | Producers do not need to know consumer queues; events stay in the outbox until a consumer's queue is bound. |
| **Per-aggregate `version` on jobs** | Lets the read model ignore stale or re-ordered events. |
| **Candidate email via `user.registered` read model** | The Applications service must list applicant emails (owned by Identity) without synchronous calls; a local read model fed by events satisfies the architecture's data-propagation rule. |
| **FastAPI gateway** (not nginx) | The gateway must aggregate health across services; a small FastAPI/httpx proxy does that, is testable, and keeps routing declarative with no business logic. Its own OpenAPI UI is disabled. |
| **Frontend nginx forwards `/api` to the gateway** | Same-origin requests (no CORS); the gateway remains the only component that routes to services. The Docker DNS resolver is re-queried so a restarted gateway is found again. |
| **Self-contained services** (no shared Python package) | Each service builds and deploys independently. The small infrastructure modules (settings, DB session, envelope) are intentionally duplicated rather than coupled through a shared library. |
| **Migrations in the container entrypoint** | No extra one-off Compose services; every start converges the schema; retry loop tolerates a slow database. |
| **Network isolation per database** | Enforces data ownership at the network level in addition to separate credentials. |
| **Integer identifiers** | Simple, consistent JSON representation (`BIGSERIAL`), as allowed by the SRS. Event ids are UUIDs. |
| **Async SQLAlchemy + asyncpg; SQLite in unit tests** | Fits FastAPI and the async broker client. Unit tests use SQLite (no database server may be started in the development sandbox); PostgreSQL-specific DDL is verified by rendering the migrations offline. |
| **TypeScript 6.0 and ESLint 9** (not the newest majors) | `typescript-eslint` supports TypeScript < 6.1, and `eslint-plugin-jsx-a11y` does not yet support ESLint 10. npm warns that ESLint 9 is deprecated; this is expected. |

## Stopping, logs and resetting data

```sh
docker compose logs -f gateway jobs      # follow logs of selected services
docker compose stop                      # stop containers, keep them and all data
docker compose down                      # remove containers and networks, keep volumes (data)
docker compose down -v                   # remove containers AND delete all databases and broker data
```
