# M1 — Local startup

- **Specifications:** `docs/SRS.md` v1.0, `docs/architecture-modular-monolith.md` v1.0
- **Date:** 2026-12-24
- **Base commit:** `b220473` (documentation-only baseline; no prior workflows to preserve)

## Scope

Establish the specified technology stack, a persistent PostgreSQL service and the health
endpoint, and document how to configure, initialize, build and start the services locally
with Docker Compose. No business features (registration, jobs, applications) are in scope.

## Delivered

| Area | Result |
| --- | --- |
| Docker Compose | Services `db` (PostgreSQL 17, named volume `postgres-data`, `pg_isready` health check), `backend` (FastAPI, health check on `/api/health`), `frontend` (nginx serving the React build and proxying `/api`). Startup order `db` → `backend` → `frontend` via health conditions. `POSTGRES_PASSWORD` is mandatory. |
| Backend | Composition root `app` (factory, lifespan-managed engine, route registration, health). Technical kernel `shared` (settings, engine factory, declarative base, connectivity probe). Module packages `identity`, `jobs`, `applications` with documented responsibilities and public-interface convention (`<module>/public.py`). |
| Schema management | Alembic configured on the shared metadata; `alembic upgrade head` runs (with retries) in the backend entrypoint. Migration history is empty at M1. |
| Health endpoint | `GET /api/health` → `200 {"status":"ok","database":"ok"}` or `503 {"status":"unavailable","database":"unavailable"}`; no error details; `Cache-Control: no-store`; recovery after outages via `pool_pre_ping`. |
| Frontend | Vite + React 19 + TypeScript 6 application shell: router, layout with landmarks, skip link, focus management on navigation, home page introduction, not-found page, route error page, design tokens and CSS Modules. |
| Tests | Backend: 31 pytest tests (health, configuration, migrations, architecture boundaries). Frontend: 15 Vitest tests (shell, navigation, focus, error page, axe-core audits). |
| Documentation | `README.md` (setup, configuration, database initialization, modules, testing, decisions, limitations), `docs/smoke-test.md` (repeatable smoke procedure), `.env.example`. |
| Scripts | `scripts/smoke-test.sh` (HTTP smoke test), `scripts/check-db-recovery.sh` (outage/recovery). |

## Verification performed in the implementation sandbox

| Command (working directory) | Result |
| --- | --- |
| `.venv/bin/pip install -r requirements-dev.txt` (`backend/`) | Installed (Python 3.12.14) |
| `.venv/bin/python -m pytest -W error::DeprecationWarning` (`backend/`) | **31 passed** |
| `.venv/bin/ruff check .` (`backend/`) | All checks passed |
| `.venv/bin/ruff format --check .` (`backend/`) | 15 files already formatted |
| `.venv/bin/mypy` (strict) (`backend/`) | No issues in 15 source files |
| `POSTGRES_PASSWORD=x .venv/bin/alembic upgrade head --sql` (`backend/`) | PostgreSQL SQL generated offline (empty history) |
| `npm ci` (`frontend/`) | Installed from lockfile (237 packages) |
| `npm run typecheck` (`frontend/`) | Passed |
| `npm run lint` (`frontend/`) | Passed (typescript-eslint strict, jsx-a11y strict, react-hooks) |
| `npm test` (`frontend/`) | **15 passed** (4 files) |
| `npm run build` (`frontend/`) | Built: JS 101.27 kB gzip, CSS 1.66 kB gzip |
| `npm audit` (`frontend/`) | 0 vulnerabilities |
| `docker-compose --env-file .env.example config --quiet` | Valid |
| `docker-compose --env-file /dev/null config --quiet` | Rejected as intended: `POSTGRES_PASSWORD is not set - copy .env.example to .env` |
| `bash -n scripts/*.sh`, `sh -n backend/docker-entrypoint.sh` | Syntax valid |
| `scripts/smoke-test.sh` against an unreachable address | Reports 5 × FAIL and exits 1 (failure path verified); parsing of status/body verified with a stubbed `curl` |

## Deferred to external evaluation

Per the execution boundaries, no containers, PostgreSQL instances or browsers were started.

| Check | How to run |
| --- | --- |
| Docker image builds (`backend` runtime and test targets, `frontend`) | `docker compose build`; `docker build --target test -t jobboard-backend-test ./backend && docker run --rm jobboard-backend-test` |
| Compose startup and health of all services | `docker compose up -d --build --wait && docker compose ps` |
| Health endpoint against real PostgreSQL, directly and through the proxy | `scripts/smoke-test.sh` |
| 503 during PostgreSQL outage and recovery afterwards | `scripts/check-db-recovery.sh` |
| Persistence across backend restart and container recreation | `docs/smoke-test.md`, section 4 (meaningful once tables exist) |
| Browser checks: keyboard, responsive widths 320/375/768/1280, zoom, colour contrast | `docs/smoke-test.md`, section 5 |

## Known limitations

- Only the health endpoint exists; the modules are scaffolds and the frontend has no
  business pages yet (planned for later milestones).
- The module tables do not exist yet, so data persistence can only be checked for the
  database itself at M1.
- If PostgreSQL stops responding while keeping TCP connections open (e.g. a paused
  container), a health request on an already pooled connection can block for a long time:
  `connect_timeout` bounds only the establishment of new connections. Stopped, restarted or
  killed database containers close their connections and are detected immediately.
- Docker base image tags could not be checked against Docker Hub from the sandbox (host not
  on the network allow-list); well-established tags are used and not pinned by digest.
- Colour contrast is verified by calculation (all text pairs ≥ 6:1) rather than by a
  browser-based audit; jsdom cannot compute rendered colours.

## Unmet or unverified criteria

- No M1 criterion is known to be unmet. Every runtime criterion (Compose startup, health
  against real PostgreSQL, outage recovery, persistence, browser behaviour) is
  **unverified locally** and deferred to the external evaluation runner.

## Erratum (recorded during M2 correction round 1)

The M1 frontend did not display the backend health result; only the endpoint and the
application shell were delivered, and this report did not list the missing frontend health
workflow as unmet. The evaluation of M2 (criterion M2-14, regression testing) detected it.
The home page "Service status" panel was added in M2 correction round 1; see
[`M2-accounts-and-access.md`](M2-accounts-and-access.md#correction-round-1--m2-14-regression-testing-frontend-health-workflow).
