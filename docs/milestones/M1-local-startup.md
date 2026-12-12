# M1 — Local startup: implementation and verification record

- **Date:** 2026-12-12
- **Specifications:** `docs/SRS.md` (v1.0), `docs/architecture-monolith.md` (v1.0)
- **Scope:** establish the technology stack, a persistent PostgreSQL service, and the health
  endpoint; document configuring, initializing, building, and starting the services locally
  with Docker Compose. Previously completed workflows: none (the repository contained only
  the specifications), so no existing behaviour needed preserving.

## Delivered

| Area | Result |
| --- | --- |
| Backend | One FastAPI application (`backend/app`) with API → service → repository layers, settings from environment variables, app factory `create_app`, OpenAPI docs at `/api/docs`. |
| Database | PostgreSQL 17 service with the named volume `postgres-data`; Alembic revision `0001` creates the full SRS data model (`users`, `jobs`, `applications`) with foreign keys, case-insensitive unique email, unique (`job_id`, `candidate_id`), allowed-value CHECK constraints, defaults, and `timestamptz` timestamps. |
| Initialization | Migrations are applied automatically on every backend container start (`scripts/start.sh`, with retries); manual and offline commands are documented. |
| Health | `GET /api/health` → `200 {"status":"ok","database":"ok"}` or `503 {"status":"unavailable","database":"unavailable"}`; no connection details exposed; checked per request on a fresh connection bounded by the 3 s connect timeout; pooled connections recover via `pool_pre_ping` and TCP keepalives. |
| Frontend | Vite + React + TypeScript foundation: design tokens, reusable UI components, app shell (skip link, header, main, footer), routing with 404 and error pages, typed API client, and a home page whose service-status panel exercises the frontend → nginx → backend → PostgreSQL path. |
| Compose | `db`, `backend`, `frontend` with health checks, start-up ordering, restart policies, configurable host ports, loopback-only database port. |
| Documentation | `README.md`: stack, architecture, configuration, initialization, startup, tests, smoke test, technical and design decisions. |

## Verification performed in the sandbox

| Command | Result |
| --- | --- |
| `cd backend && .venv/bin/ruff check .` | All checks passed |
| `cd backend && .venv/bin/ruff format --check .` | 38 files already formatted |
| `cd backend && .venv/bin/mypy` (strict) | Success: no issues found in 38 source files |
| `cd backend && .venv/bin/pytest -W error` | **28 passed**, 11 skipped: 10 PostgreSQL integration tests (`TEST_DATABASE_URL` not set) and the frozen-server timeout test (local port binding not permitted in the sandbox) |
| `cd backend && DATABASE_URL=postgresql://o:o@localhost/o .venv/bin/alembic upgrade head --sql` | Valid offline SQL: 3 tables, 3 indexes, all named constraints |
| `uv pip check` (backend virtualenv) | All installed packages are compatible |
| `cd frontend && npm ci` | Clean install from lockfile succeeded |
| `cd frontend && npm run typecheck` | No errors (TypeScript strict) |
| `cd frontend && npm run lint` | No errors or warnings (`--max-warnings=0`) |
| `cd frontend && npm run format:check` | All matched files use Prettier code style |
| `cd frontend && npm test` | **24 passed** (4 files), including axe-core checks of `/` and the 404 page |
| `cd frontend && npm run build` | Built: JS 325 kB (103 kB gzip), CSS 8.6 kB (2.5 kB gzip) |
| `docker-compose config --quiet` (with and without `--env-file .env.example`) | Valid; resolved services, ports, volume, and dependencies as designed |
| `sh -n backend/scripts/start.sh` | Syntax OK; SIGTERM trap exits with 143 (simulated) |

Additional checks:

- The schema drift test was mutation-tested: changing a model column length or the email
  index expression makes it fail.
- A lint probe confirmed that the React hooks and jsx-a11y rules are active.
- libpq (v18, bundled with psycopg) accepts all configured connection options.
- An independent static review of the Compose, Docker, nginx, backend, and frontend files
  found no defect blocking startup or the 200 → 503 → 200 health sequence. It reported three
  issues, all fixed:
  1. nginx dropped the port from the `Host` header, so backend redirects would point to
     port 80. Now `$http_host` is forwarded.
  2. A health check could hang on a pooled connection if PostgreSQL froze without closing
     connections. The check now uses an unpooled connection bounded by the connect timeout,
     and keepalives were added.
  3. The startup script ignored SIGTERM while retrying migrations. A trap was added.

## Deferred to external evaluation

The following require Docker, PostgreSQL, or a real browser and were not run here, per the
execution boundaries of this experiment.

| Check | How to run | Expected |
| --- | --- | --- |
| Image builds and startup | `docker compose up --build --detach --wait` | All three services healthy |
| Health with database | `curl -i http://localhost:8000/api/health` and `http://localhost:8080/api/health` | 200 `{"status":"ok","database":"ok"}` |
| Health during outage and recovery | `docker compose stop db` → curl; `docker compose start db` → wait ~5 s → curl | 503, then 200 without restarting the backend |
| Health with a frozen database | `docker compose pause db` → curl; `docker compose unpause db` → curl | 503 within ~3 s, then 200 |
| Frozen-server timeout unit test | `cd backend && .venv/bin/pytest tests/test_database.py` on a machine that allows binding local ports | 2 passed |
| Persistence across recreation | Insert a row, `docker compose down && docker compose up -d --wait`, query again | Row still present |
| Migrations against PostgreSQL | `docker compose exec backend alembic current` | `0001 (head)` |
| PostgreSQL integration tests | README → *Testing and quality checks* (`pytest -m integration`) | 10 passed |
| Frontend smoke test | README → *Frontend smoke test* | All steps as described |
| Responsive layouts (UI-04) | Browser at 320, 375, 768, 1280 px | No page-level horizontal overflow or overlap |
| Browser accessibility audit (UI-07) | axe/Lighthouse in a browser, keyboard walkthrough | No violations; contrast passes |

## Frontend quality requirements at M1

| Requirement | M1 status |
| --- | --- |
| UI-01/02/10 Visual design, consistency, styling | Token-based design system and shared components used by every page. Visual inspection deferred. |
| UI-03 Complete interfaces | Every rendered control works; no placeholder content. The seven SRS pages are later milestones. |
| UI-04 Responsive | Fluid layouts, wrapping toolbars, 320 px-safe spacing; browser verification deferred. |
| UI-05 Navigation | Brand link, 404 page with a route back home; navigation grows with later pages. |
| UI-06 States | Loading, success, warning, error, not-found, and unexpected-error states implemented and tested. |
| UI-07 Accessibility | Landmarks, skip link, focus management, focus ring, text+icon status, live region, reduced motion; axe-core (jsdom) passes; contrast computed from tokens. |
| UI-08/09/11 Organisation and code quality | Components, hooks, API client, types, and styles separated; strict TypeScript and lint rules. |
| UI-12 Preservation | No existing workflows to preserve; API contract follows the SRS. |
| UI-13 Verification | Automated tests and a documented smoke test; browser runs deferred. |

## Known limitations and issues

- **Runtime unverified:** none of the Docker, PostgreSQL, or browser checks above have been run
  yet; results depend on the external evaluation.
- **Base images are pinned by tag only** (`postgres:17-alpine`, `python:3.12-slim`,
  `node:26-alpine`, `nginx:stable-alpine`). Docker Hub was not reachable from the sandbox, so
  the tags could not be confirmed, and `nginx:stable-alpine` floats.
- **Development defaults:** Compose has a local default database password so the stack starts
  without a `.env`; override it via `.env` outside local development.
- **Backend start during a database outage:** a backend container that *starts* while
  PostgreSQL is down retries migrations for about 60 s, then exits, and Docker restarts it.
  During that window the API is unreachable rather than returning 503. A backend that is
  already running returns 503 as specified.
- **Frozen (paused) database:** the health check is time-bounded, but application queries
  on pooled connections (used from later milestones) wait until PostgreSQL resumes, because
  the paused host's kernel still acknowledges TCP traffic. They complete normally afterwards.
- **Colour contrast** is verified by calculation from the design tokens; axe's contrast rule
  cannot run in jsdom.
- **Scope:** registration, authentication, jobs, applications, and the seven SRS pages are
  not part of M1. The home page currently presents the service status and will become the
  public job listings page in the corresponding milestone.

## Unmet criteria

No M1 implementation criterion is known to be unmet. Acceptance of the runtime criteria
(Docker Compose startup, live health behaviour, persistence, browser-based UI checks) is
pending external evaluation.
