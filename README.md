# JobBoard

A small recruitment platform connecting employers and job seekers, built as a **layered
monolith** for the thesis experiment described in [`docs/SRS.md`](docs/SRS.md) and
[`docs/architecture-monolith.md`](docs/architecture-monolith.md).

> **Project status — Milestone M1 (local startup).** The technology stack, the persistent
> PostgreSQL service with the full SRS schema, the health endpoint, and the frontend
> foundation are in place. Authentication, jobs, and applications (API endpoints and pages)
> are delivered in later milestones. See
> [`docs/milestones/M1-local-startup.md`](docs/milestones/M1-local-startup.md) for the
> verification record and known limitations.

## Contents

- [Technology stack](#technology-stack)
- [Architecture](#architecture)
- [Prerequisites](#prerequisites)
- [Quick start with Docker Compose](#quick-start-with-docker-compose)
- [Configuration](#configuration)
- [Database initialization and migrations](#database-initialization-and-migrations)
- [Health endpoint](#health-endpoint)
- [Local development without Docker](#local-development-without-docker)
- [Testing and quality checks](#testing-and-quality-checks)
- [Frontend smoke test](#frontend-smoke-test)
- [Technical decisions](#technical-decisions)
- [Frontend design conventions](#frontend-design-conventions)

## Technology stack

| Part           | Technology                                                                    |
| -------------- | ----------------------------------------------------------------------------- |
| Frontend       | React 19, TypeScript 6, Vite 8, React Router 8, CSS Modules + design tokens   |
| Frontend serve | nginx (static files + reverse proxy for `/api`)                               |
| Backend        | Python 3.12, FastAPI, Uvicorn, SQLAlchemy 2.1 (psycopg 3), pydantic-settings  |
| Migrations     | Alembic                                                                       |
| Database       | PostgreSQL 17                                                                 |
| Orchestration  | Docker Compose                                                                |
| Quality        | pytest, Ruff, mypy (strict) · Vitest, Testing Library, axe-core, ESLint, Prettier |

## Architecture

```
Browser ──HTTP──▶ frontend (nginx, :8080) ──/api/*──▶ backend (FastAPI, :8000) ──SQL──▶ db (PostgreSQL, :5432)
                  serves the React build              one deployable application         named volume: postgres-data
```

The browser only talks to one origin: nginx (or the Vite dev server) forwards `/api/*` to the
backend, so no CORS configuration is required. All backend functionality lives in **one**
FastAPI application organised in layers that communicate through in-process calls:

| Layer                   | Location                                       | Responsibility                                                   |
| ----------------------- | ---------------------------------------------- | ---------------------------------------------------------------- |
| API                     | `backend/app/api/`, `backend/app/schemas/`     | Routes, request/response models, status codes, dependency wiring |
| Application / service   | `backend/app/services/`                        | Use cases, business rules, permission checks                     |
| Data access             | `backend/app/repositories/`, `backend/app/db/` | Queries, persistence, engine/sessions, ORM models                |
| Schema management       | `backend/migrations/`                          | Versioned Alembic migrations                                     |
| Shared                  | `backend/app/core/`, `backend/app/domain/`     | Settings from environment variables, domain enumerations         |

Example request flow: `GET /api/health` → `api/routes/health.py` → `HealthService` →
`HealthRepository` → PostgreSQL.

```
.
├── docker-compose.yml        # db + backend + frontend
├── .env.example              # Compose configuration template
├── backend/
│   ├── app/                  # FastAPI application (layers above)
│   ├── migrations/           # Alembic environment and revisions
│   ├── scripts/start.sh      # container entry point: migrate, then serve
│   ├── tests/                # unit tests + PostgreSQL integration tests
│   └── Dockerfile
├── frontend/
│   ├── src/                  # React application (see "Frontend design conventions")
│   ├── nginx/default.conf    # static hosting + /api reverse proxy
│   └── Dockerfile            # Node build stage → nginx runtime stage
└── docs/                     # SRS, architecture specification, milestone records
```

## Prerequisites

- Docker Engine with Docker Compose v2 or later (`docker compose version`).
- Optional, for development and tests outside Docker: Python 3.12, Node.js ≥ 22.22 (verified
  with Node 26) and npm.

## Quick start with Docker Compose

```bash
# 1. Configure (optional — every value has a local-development default)
cp .env.example .env

# 2. Build the images and start PostgreSQL, the backend, and the frontend
docker compose up --build --detach --wait

# 3. Check that everything is up
docker compose ps
curl -i http://localhost:8000/api/health     # → HTTP 200 {"status":"ok","database":"ok"}
```

| URL                                   | What                                         |
| ------------------------------------- | -------------------------------------------- |
| <http://localhost:8080>               | Web application                              |
| <http://localhost:8080/api/health>    | Health check through the frontend proxy      |
| <http://localhost:8000/api/health>    | Health check directly on the backend         |
| <http://localhost:8000/api/docs>      | Interactive OpenAPI documentation            |

On startup, Compose waits for PostgreSQL to report healthy, the backend applies database
migrations, and then the API starts. Useful commands:

```bash
docker compose logs -f backend      # follow backend logs
docker compose restart backend      # restart the API (data is kept)
docker compose down                 # stop and remove containers (data is kept)
docker compose down -v              # also delete the database volume (ALL DATA IS LOST)
```

## Configuration

All settings and secrets come from environment variables. Compose reads `.env` in the
repository root; the defaults below apply when a variable is not set.

| Variable                           | Default              | Used by          | Purpose                                         |
| ---------------------------------- | -------------------- | ---------------- | ----------------------------------------------- |
| `POSTGRES_DB`                      | `jobboard`           | db, backend      | Database name                                   |
| `POSTGRES_USER`                    | `jobboard`           | db, backend      | Database user                                   |
| `POSTGRES_PASSWORD`                | `jobboard_local_dev` | db, backend      | Database password (local default — change it)   |
| `DATABASE_CONNECT_TIMEOUT_SECONDS` | `3`                  | backend          | Connection timeout used by health checks (1–60) |
| `POSTGRES_HOST_PORT`               | `5432`               | host             | Host port for PostgreSQL (bound to 127.0.0.1)   |
| `BACKEND_HOST_PORT`                | `8000`               | host             | Host port for the API                           |
| `FRONTEND_HOST_PORT`               | `8080`               | host             | Host port for the web application               |

The backend itself reads `DATABASE_URL` (assembled by Compose from the `POSTGRES_*` values)
and `DATABASE_CONNECT_TIMEOUT_SECONDS`. Notes:

- Use URL-safe characters in `POSTGRES_PASSWORD`; it is embedded in `DATABASE_URL`.
- PostgreSQL applies `POSTGRES_*` only when its volume is first created. After changing them,
  recreate the volume with `docker compose down -v` (deletes data).
- `.env` files are git-ignored; only the `.env.example` templates are committed.

## Database initialization and migrations

The schema is managed with Alembic (`backend/migrations/`). Revision `0001` creates the SRS
data model:

- `users` — unique email **case-insensitively** (unique index on `lower(email)`), role
  restricted to `Candidate` / `Employer`.
- `jobs` — foreign key to `users`, field lengths from the SRS, work mode / employment type /
  status restricted by CHECK constraints, status defaults to `Published`.
- `applications` — foreign keys to `jobs` and `users`, **unique (`job_id`, `candidate_id`)**,
  status restricted to `Submitted` / `Reviewed` / `Rejected` and defaulting to `Submitted`.
- `created_at` / `updated_at` are `timestamptz` set by the database.

**Initialization is automatic and repeatable:** every time the backend container starts,
`scripts/start.sh` runs `alembic upgrade head` (retrying while PostgreSQL finishes starting)
before launching the API. Applying migrations is idempotent. Manual commands:

```bash
docker compose run --rm backend alembic upgrade head   # apply migrations explicitly
docker compose exec backend alembic current            # show the applied revision
docker compose exec db psql -U jobboard -d jobboard -c '\dt'   # list tables
```

(Commands using `-U jobboard` / `-d jobboard` assume the default `POSTGRES_USER` and
`POSTGRES_DB`; substitute your values if you changed them.)

Preview the SQL without a database (offline mode) from `backend/`:

```bash
DATABASE_URL=postgresql://user:pass@localhost/jobboard .venv/bin/alembic upgrade head --sql
```

**Persistence:** PostgreSQL stores its data in the named volume `jobboard_postgres-data`. Data
survives container restarts, `docker compose down`, and image rebuilds; only
`docker compose down -v` removes it.

## Health endpoint

`GET /api/health` checks the backend and its database on every request.

| Situation                                   | Response                                                  |
| ------------------------------------------- | --------------------------------------------------------- |
| Backend and PostgreSQL available            | `200` `{"status": "ok", "database": "ok"}`                |
| Backend running, PostgreSQL unavailable     | `503` `{"status": "unavailable", "database": "unavailable"}` |

Responses carry `Cache-Control: no-store` and never include connection details. Each check
opens a fresh connection limited by `DATABASE_CONNECT_TIMEOUT_SECONDS`, so it answers within a
few seconds even if PostgreSQL hangs instead of shutting down. Pooled connections for
application queries are validated before use (`pool_pre_ping`) and use TCP keepalives, so
the API recovers automatically once PostgreSQL is back, without restarting the backend:

```bash
docker compose stop db  && curl -i http://localhost:8000/api/health   # → 503
docker compose start db && sleep 5 && curl -i http://localhost:8000/api/health   # → 200
```

## Local development without Docker

Run only PostgreSQL in Docker and the applications on the host:

```bash
docker compose up -d db

# Backend (from backend/)
python3.12 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
cp .env.example .env                     # DATABASE_URL for the Compose database
.venv/bin/alembic upgrade head
.venv/bin/uvicorn app.main:create_app --factory --reload --port 8000

# Frontend (from frontend/, in another terminal)
npm ci
npm run dev                              # http://localhost:5173, proxies /api to :8000
```

Set `API_PROXY_TARGET` (e.g. in `frontend/.env`) if the backend runs on another address.

## Testing and quality checks

### Backend (from `backend/`)

```bash
.venv/bin/ruff check . && .venv/bin/ruff format --check .   # lint + formatting
.venv/bin/mypy                                              # strict type checking
.venv/bin/pytest                                            # unit tests
```

The unit tests need no database. They cover the health endpoint (200/503, recovery, no
leaked details, a time limit when the server never answers), the service and repository,
configuration, and a **schema drift check** that renders the Alembic migrations offline and
compares them with the ORM model DDL. The time-limit test binds a local port and is skipped
where that is not permitted.

PostgreSQL integration tests (`tests/integration/`) apply the real migrations and verify the
live schema, constraints (case-insensitive email, one application per job/candidate, foreign
keys, allowed values), defaults, and the health endpoint. They are skipped unless
`TEST_DATABASE_URL` is set, and they refuse to run unless the database name ends in `_test`
because they reset the schema:

```bash
docker compose up -d db
docker compose exec db createdb -U jobboard jobboard_test
TEST_DATABASE_URL=postgresql://jobboard:jobboard_local_dev@localhost:5432/jobboard_test \
  .venv/bin/pytest -m integration
```

### Frontend (from `frontend/`)

```bash
npm ci
npm run typecheck      # TypeScript project build (strict)
npm run lint           # ESLint: typescript-eslint strict, React hooks, jsx-a11y rules
npm run format:check   # Prettier
npm test               # Vitest + Testing Library + axe-core (jsdom)
npm run build          # production build into dist/
npm run check          # all of the above in sequence
```

Component tests cover the loading, success, warning, and error states of the service status
panel, the API client error handling, routing (home, 404, crash fallback), focus management,
and automated axe-core accessibility checks of each page.

## Frontend smoke test

A repeatable manual procedure against the Docker Compose stack (`docker compose up --build -d
--wait`). Expected results are listed after each step.

1. Open <http://localhost:8080>. → Header with the **JobBoard** brand, heading "Welcome to
   JobBoard", and a **Service status** card showing *API: Operational* and
   *Database: Operational* with "All services are operational. Last checked at …".
2. Run `docker compose stop db`, then select **Check again**. → *Database: Unavailable* and a
   "Database unavailable" warning; *API* stays *Operational*.
3. Run `docker compose start db`, wait about 5 seconds, select **Check again**. → Both
   *Operational* again.
4. Run `docker compose stop backend`, select **Check again**. → *API: Unavailable*,
   *Database: Unknown*, and an "API unreachable" message. Run `docker compose start backend`.
5. Open <http://localhost:8080/does-not-exist>, and reload it. → "Page not found" page (also
   after reloading); **Go to the home page** returns to step 1's page.
6. Keyboard only: reload the home page and press <kbd>Tab</kbd>. → A "Skip to main content"
   link appears with a visible focus ring; <kbd>Enter</kbd> moves to the main content and
   further <kbd>Tab</kbd> presses reach **Check again**, always with a visible focus ring.
7. Responsive: in the browser's device toolbar check widths 320, 375, 768, and 1280 px. → No
   horizontal page scrolling, no overlapping or clipped content; on narrow screens the
   **Check again** button wraps below the card heading.

## Technical decisions

- **Layered monolith.** One FastAPI application; route handlers only validate and delegate to
  services; services depend on repositories; repositories own all SQL. Dependencies are wired
  with FastAPI `Depends` and the app is created by a factory (`create_app`), which keeps the
  layers testable in isolation.
- **Synchronous SQLAlchemy 2 + psycopg 3.** Simple, well-supported, and sufficient for the
  workload; FastAPI runs sync handlers in a thread pool. One session per request.
- **Database outage recovery.** `pool_pre_ping` replaces dead pooled connections and TCP
  keepalives detect vanished peers. The health check uses its own unpooled connection, so the
  connect timeout bounds it even when PostgreSQL is frozen rather than stopped.
- **Hand-written, reviewed migrations** with deterministic constraint names. A unit test
  compares the migration SQL with the model DDL, and an integration test compares the live
  schema with the models, so drift is caught early.
- **Enumerations as `VARCHAR` + `CHECK`** rather than PostgreSQL enum types: equally strict,
  simpler to evolve in migrations.
- **Migrations on container start** (with retries) make `docker compose up` a one-step
  initialization; `alembic upgrade head` remains available as an explicit command.
- **The whole SRS data model is created in M1.** This makes database initialization and
  persistence verifiable from the first milestone; the endpoints that use these tables are
  added in later milestones.
- **Same-origin API access through a reverse proxy** (nginx in Docker, Vite in development)
  avoids CORS and keeps the API address out of the frontend bundle. nginx re-resolves the
  backend hostname at request time so backend restarts are picked up.
- **Security baseline.** Secrets only through environment variables, the backend container
  runs as a non-root user, PostgreSQL is published on `127.0.0.1` only, and error responses
  and logs omit connection details.

## Frontend design conventions

- **Styling (UI-01, UI-02, UI-10):** plain CSS Modules co-located with components, driven by
  design tokens in `src/styles/tokens.css` (colour palette, type scale, spacing, radii,
  elevation). No CSS framework or component library is used. Text colours meet WCAG AA
  contrast (≥ 4.5:1) and control borders meet 3:1.
- **Organisation (UI-08, UI-09):**
  `src/components/ui` (reusable presentational components: Button, Card, StatusBadge, Alert,
  PageHeader, PageMessage, icons) · `src/components/layout` (app shell) · `src/features`
  (feature components and their hooks) · `src/pages` (route-level pages) · `src/api` (HTTP
  client and endpoint functions) · `src/types` (API contract types) · `src/hooks` (shared
  hooks) · `src/app` (routing) · `src/test` (test utilities).
- **State and data fetching:** local state with focused custom hooks (e.g.
  `useServiceHealth`); no global state library is needed yet. API responses are validated
  with type guards instead of unchecked casts.
- **Accessibility (UI-07):** semantic landmarks, a skip link, a single `h1` per page,
  descriptive document titles, focus moved to the main content after navigation, a visible
  focus ring on all controls, 44 px minimum control height, status conveyed by text and icon
  (never colour alone), a polite live region for status updates, and `prefers-reduced-motion`
  support.
- **States (UI-06):** loading ("Checking…"), success, warning, error, not-found, and an
  unexpected-error page that hides technical details.
- **Dependencies:** runtime — `react`, `react-dom`, `react-router`. Development — Vite,
  TypeScript, Vitest, jsdom, Testing Library, axe-core, ESLint (typescript-eslint,
  react-hooks, react-refresh, `eslint-plugin-jsx-a11y-x`), Prettier.
  `eslint-plugin-jsx-a11y-x` (eslint-community) is used because the original
  `eslint-plugin-jsx-a11y` does not support ESLint 10; TypeScript is kept at 6.0 because
  typescript-eslint does not yet support TypeScript 7.
