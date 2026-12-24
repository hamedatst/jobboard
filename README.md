# JobBoard — Modular Monolith

JobBoard is a small recruitment platform that connects employers and job seekers.
It is implemented according to [`docs/SRS.md`](docs/SRS.md) (SRS v1.0) in the
modular monolith style defined in
[`docs/architecture-modular-monolith.md`](docs/architecture-modular-monolith.md).

> **Milestone status — M1 (local startup).** The technology stack, the persistent
> PostgreSQL service, schema management, the health endpoint and the frontend
> application shell are in place. The business modules (`identity`, `jobs`,
> `applications`) are scaffolded and will be implemented in later milestones.
> See [`docs/milestones/M1-local-startup.md`](docs/milestones/M1-local-startup.md).

## Contents

- [Technology stack](#technology-stack)
- [Repository layout](#repository-layout)
- [Quick start with Docker Compose](#quick-start-with-docker-compose)
- [Configuration](#configuration)
- [Database initialization and persistence](#database-initialization-and-persistence)
- [Health endpoint](#health-endpoint)
- [Backend architecture](#backend-architecture)
- [Frontend](#frontend)
- [Local development without Docker](#local-development-without-docker)
- [Testing and quality checks](#testing-and-quality-checks)
- [Technical decisions](#technical-decisions)
- [Known limitations](#known-limitations)

## Technology stack

| Component | Technology |
| --- | --- |
| Frontend | React 19, TypeScript 6, Vite 8, React Router 8, CSS Modules; served by nginx 1.28 |
| Backend | Python 3.12, FastAPI, SQLAlchemy 2 (psycopg 3), Alembic, pydantic-settings |
| Database | PostgreSQL 17 |
| Orchestration | Docker Compose (services `frontend`, `backend`, `db`) |
| Tests and tooling | pytest, ruff, mypy (strict); Vitest, Testing Library, axe-core, ESLint (typescript-eslint, jsx-a11y, react-hooks) |

## Repository layout

```text
.
├── docker-compose.yml        # db + backend + frontend
├── .env.example              # configuration template (copy to .env)
├── backend/
│   ├── app/                  # composition root: app factory, lifecycle, route registration, health
│   ├── shared/               # small technical kernel: settings, database engine/base
│   ├── identity/             # module: users, registration, login, tokens
│   ├── jobs/                 # module: job postings, search
│   ├── applications/         # module: job applications, review
│   ├── migrations/           # Alembic environment and revisions
│   ├── tests/                # pytest suite
│   ├── alembic.ini
│   ├── docker-entrypoint.sh  # applies migrations, then starts uvicorn
│   ├── Dockerfile            # targets: runtime (default) and test
│   ├── pyproject.toml        # ruff, mypy and pytest configuration
│   └── requirements*.txt     # pinned dependencies
├── frontend/
│   ├── src/
│   │   ├── app/              # router and route table
│   │   ├── components/       # layout, ui, feedback and brand components
│   │   ├── hooks/            # reusable React hooks
│   │   ├── pages/            # route-level pages
│   │   ├── styles/           # design tokens and global styles
│   │   ├── test/             # test setup and helpers
│   │   └── utils/            # framework-independent helpers
│   ├── nginx.conf            # static hosting + /api reverse proxy
│   └── Dockerfile            # build (node) -> runtime (nginx)
├── scripts/
│   ├── smoke-test.sh         # HTTP smoke test of a running stack
│   └── check-db-recovery.sh  # database outage / recovery check
└── docs/
```

## Quick start with Docker Compose

Prerequisites: Docker Engine with the Docker Compose v2 plugin (`docker compose`).

1. **Configure** — create the local environment file and set a database password:

   ```bash
   cp .env.example .env
   # edit .env and replace POSTGRES_PASSWORD (e.g. with the output of: openssl rand -hex 24)
   ```

2. **Build and start** all services in the background and wait until they are healthy:

   ```bash
   docker compose up -d --build --wait
   ```

   On startup the backend applies all pending database migrations automatically
   (see [Database initialization](#database-initialization-and-persistence)).

3. **Open the application**

   | URL | Description |
   | --- | --- |
   | <http://localhost:8080> | Frontend (nginx; also proxies `/api` to the backend) |
   | <http://localhost:8080/api/health> | Health check through the frontend proxy |
   | <http://localhost:8000/api/health> | Health check directly on the backend |
   | <http://localhost:8000/api/docs> | Interactive OpenAPI documentation |

4. **Inspect and stop**

   ```bash
   docker compose ps                 # service status and health
   docker compose logs -f backend    # follow backend logs
   docker compose down               # stop and remove containers; data is kept
   docker compose down -v            # also delete the database volume (all data)
   ```

The services start in dependency order: `db` (healthy) → `backend` (healthy) → `frontend`.
The PostgreSQL port is not published to the host; use
`docker compose exec db psql -U jobboard -d jobboard` for direct database access.

## Configuration

All configuration is supplied through environment variables. Docker Compose reads them
from `.env` in the repository root; `.env` is git-ignored and must never be committed.

| Variable | Default | Used by | Description |
| --- | --- | --- | --- |
| `POSTGRES_PASSWORD` | — (**required**) | `db`, `backend` | Database password. Compose refuses to start without it. |
| `POSTGRES_DB` | `jobboard` | `db`, `backend` | Database name. |
| `POSTGRES_USER` | `jobboard` | `db`, `backend` | Database user. |
| `BACKEND_PORT` | `8000` | Compose | Host port of the backend API. |
| `FRONTEND_PORT` | `8080` | Compose | Host port of the frontend. |

Backend-only variables (set by Compose or for local runs):

| Variable | Default | Description |
| --- | --- | --- |
| `POSTGRES_HOST` | `localhost` (`db` in Compose) | Database host. |
| `POSTGRES_PORT` | `5432` | Database port. |
| `DATABASE_CONNECT_TIMEOUT_SECONDS` | `5` | Maximum wait for a database connection before a request fails. |
| `MIGRATION_MAX_ATTEMPTS` | `30` | Startup attempts to apply migrations before the container exits. |
| `MIGRATION_RETRY_DELAY_SECONDS` | `2` | Delay between migration attempts. |

PostgreSQL applies `POSTGRES_USER`/`POSTGRES_PASSWORD`/`POSTGRES_DB` only when it
initializes an **empty** volume. To change them later, either change them inside
PostgreSQL or recreate the volume with `docker compose down -v` (this deletes all data).

## Database initialization and persistence

- **Schema management** uses [Alembic](https://alembic.sqlalchemy.org/). Revisions live in
  `backend/migrations/versions/`; `backend/migrations/env.py` reads the same settings as
  the application, so no connection string is duplicated.
- **Automatic initialization:** the backend container's entrypoint runs
  `alembic upgrade head` before starting the API server. It is idempotent, so it is safe on
  every start. If PostgreSQL is not reachable yet, it retries
  (`MIGRATION_MAX_ATTEMPTS` × `MIGRATION_RETRY_DELAY_SECONDS`) and then exits non-zero;
  Compose restarts the container.
- **Manual commands** (with the stack running):

  ```bash
  docker compose exec backend alembic upgrade head    # apply pending migrations
  docker compose exec backend alembic current         # show the applied revision
  docker compose exec backend alembic history         # list revisions
  ```

- **Persistence:** PostgreSQL stores its data in the named volume `postgres-data`
  (`jobboard_postgres-data`). Data survives `docker compose restart`, `docker compose down`
  and container recreation (`docker compose up --force-recreate`). Only
  `docker compose down -v` removes it.

At M1 the migration history is empty; the module tables (`users`, `jobs`, `applications`)
are added by the milestones that implement the modules.

## Health endpoint

`GET /api/health` (composition root, `backend/app/health.py`):

| Situation | Status | Body |
| --- | --- | --- |
| Backend and PostgreSQL available | `200 OK` | `{"status": "ok", "database": "ok"}` |
| Backend running, PostgreSQL unavailable | `503 Service Unavailable` | `{"status": "unavailable", "database": "unavailable"}` |

The check runs `SELECT 1` on every request (`Cache-Control: no-store`) and never returns
error details. Connection failures are bounded by `DATABASE_CONNECT_TIMEOUT_SECONDS`.
The connection pool uses `pool_pre_ping`, so connections broken by an outage are replaced
transparently: once PostgreSQL is back, health and database operations recover without
restarting the backend. Compose uses the endpoint as the backend health check.

## Backend architecture

One FastAPI process, deployed as one unit, organized first by business area.

| Package | Kind | Responsibility | Owns tables |
| --- | --- | --- | --- |
| `app` | Composition root | Creates the FastAPI app, manages the database engine lifecycle, registers module routes, answers `/api/health`. No business logic. | — |
| `shared` | Technical kernel | Settings from environment variables, database engine factory, declarative base with naming convention, connectivity probe. No business rules, no module models. | — |
| `identity` | Module | Registration, login, current user, access tokens. | `users` |
| `jobs` | Module | Job creation, editing, closure, employer listing, public search/filter/pagination. | `jobs` |
| `applications` | Module | Application submission, duplicate prevention, candidate tracking, applicant listing, status updates. | `applications` |

**Module conventions** (binding for all milestones):

- **Public interface:** `<module>/public.py` in every module. Other modules and the
  composition root import only from `<module>.public` (operations and plain data types;
  never persistence models or queries). Everything else in a module is internal.
- **Internal layering:** each module separates its API layer (routes, request/response
  schemas), service layer (use cases, business rules, permissions, ownership) and
  data-access layer (repositories, persistence models).
- **Data ownership:** a table is read and written only by its owning module; cross-module
  data is obtained through public interfaces. Foreign keys across module tables are the only
  database-level dependency.
- **Dependencies:** must be acyclic. Planned direction: `applications → jobs`,
  `applications → identity`. At M1 there are no inter-module dependencies.

These rules are checked automatically by `backend/tests/test_architecture.py`
(public-interface-only imports, `shared` independent of modules, modules independent of
the composition root, acyclic module graph).

## Frontend

- **Structure:** route table in `src/app/routes.tsx`; route-level components in
  `src/pages/`; reusable components grouped by purpose in `src/components/`
  (`layout`, `ui`, `feedback`, `brand`); hooks in `src/hooks/`; helpers in `src/utils/`.
- **Styling:** design tokens (CSS custom properties) in `src/styles/tokens.css` and base
  element styles in `src/styles/global.css`; components use co-located CSS Modules
  referencing semantic tokens. No CSS framework or component library is used.
- **Accessibility conventions:** semantic landmarks (`header`, `main`, `footer`), a skip
  link, focus moved to the main content after client-side navigation, visible
  `:focus-visible` outlines, 44 px minimum control height, descriptive document titles,
  reduced-motion support and WCAG AA colour contrast (text pairs ≥ 6:1).
- **API access:** the frontend calls relative `/api/...` URLs. nginx (container) and the
  Vite dev server (local) proxy them to the backend, so no CORS configuration is needed.
- **Additional libraries:** `react-router` (routing). Development only: Vitest, Testing
  Library, jsdom, `axe-core` (automated accessibility audits in tests), ESLint plugins
  (`typescript-eslint`, `eslint-plugin-jsx-a11y-x`, `eslint-plugin-react-hooks`,
  `eslint-plugin-react-refresh`).

## Local development without Docker

Requires Python 3.12 and Node.js ≥ 22.22 (Node 24 is used in the image), plus a reachable
PostgreSQL for database-backed features. The Compose `db` service does not publish its
port; use your own PostgreSQL instance or add a port mapping in a local
`docker-compose.override.yml`.

```bash
# Backend (http://localhost:8000)
cd backend
python3.12 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
export POSTGRES_PASSWORD=... POSTGRES_HOST=localhost   # plus any other settings
.venv/bin/alembic upgrade head
.venv/bin/uvicorn app.main:app --reload

# Frontend (http://localhost:5173, proxies /api to http://localhost:8000)
cd frontend
npm ci
npm run dev        # VITE_API_PROXY_TARGET overrides the proxy target
```

## Testing and quality checks

**Backend** (from `backend/`, after installing `requirements-dev.txt`):

```bash
.venv/bin/python -m pytest        # tests (no database needed at M1)
.venv/bin/ruff check .            # lint
.venv/bin/ruff format --check .   # formatting
.venv/bin/mypy                    # strict type checking
```

Or in Docker, without a local Python installation:

```bash
docker build --target test -t jobboard-backend-test ./backend
docker run --rm jobboard-backend-test
```

**Frontend** (from `frontend/`, after `npm ci`):

```bash
npm run typecheck   # TypeScript project build (tsc -b)
npm run lint        # ESLint incl. accessibility and hooks rules
npm test            # Vitest + Testing Library, incl. axe-core accessibility audits
npm run build       # production bundle (type-check + vite build)
```

**Configuration and running stack** (from the repository root):

```bash
docker compose config --quiet       # validate docker-compose.yml with .env
scripts/smoke-test.sh               # HTTP smoke test (stack must be running)
scripts/check-db-recovery.sh        # health 200 -> 503 (db stopped) -> 200 (db restarted)
```

The repeatable frontend smoke-test procedure (automated and manual steps, including
keyboard and responsive checks) is described in [`docs/smoke-test.md`](docs/smoke-test.md).

## Technical decisions

| Decision | Rationale |
| --- | --- |
| Composition root named `app`, run as `uvicorn app.main:app` | Conventional FastAPI entry point; contains only wiring and the health check. |
| Engine created in the FastAPI lifespan, exposed via the `get_engine` dependency | No connection at import or startup, so the API starts and reports 503 while PostgreSQL is down; tests override the dependency. |
| Database URL assembled from `POSTGRES_*` variables with `URL.create` | Same variables as the official PostgreSQL image (one `.env`); credentials with special characters are escaped correctly. |
| `pool_pre_ping` + `connect_timeout` | Automatic recovery after database outages; bounded latency while the database is unreachable. |
| Alembic migrations run by the backend entrypoint (with retries) | Repeatable, idempotent initialization without an extra one-off service; works with `docker compose up --wait`. |
| One shared declarative `Base` with a constraint naming convention | Single metadata for Alembic; stable constraint names. Models stay inside their modules. |
| Public interface file `<module>/public.py`, enforced by AST-based tests | Makes module boundaries explicit and verifiable without extra tooling. |
| nginx serves the SPA and reverse-proxies `/api` with runtime DNS resolution | Single origin (no CORS), SPA deep links, and the proxy survives backend container restarts. |
| Required `POSTGRES_PASSWORD` (`${VAR:?}` in Compose), no secret defaults | Secrets come only from the environment (NFR-03). |
| CSS Modules + design tokens, no UI framework | Consistent, maintainable styling with minimal dependencies (UI-02, UI-10, UI-11). |
| ESLint 10 with `eslint-plugin-jsx-a11y-x` | The original `eslint-plugin-jsx-a11y` does not support ESLint 10; the eslint-community fork provides the same rules. |
| TypeScript 6.0 (not 7.x) | `typescript-eslint` supports TypeScript < 6.1. |
| `httpx2` for the FastAPI/Starlette test client | Starlette deprecates `httpx` for its test client in favour of `httpx2`. |

## Known limitations

- **M1 scope:** only `/api/health` is implemented. Registration, authentication, jobs and
  applications, and the related frontend pages, are delivered in later milestones.
- **Runtime verification** of the Docker images and the running stack (Compose startup,
  persistence across restarts, database outage/recovery, browser checks) is performed by
  the independent evaluation runner; see the milestone report for what was verified locally.
- Docker image tags (`python:3.12-slim`, `node:24-alpine`, `nginx:1.28-alpine`,
  `postgres:17-alpine`) are pinned to minor/major versions, not digests.
