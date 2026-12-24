# M1 — Local startup: implementation and verification record

- **Date:** 2026-12-20
- **Specifications:** `docs/SRS.md` (v1.0), `docs/architecture-microservices.md` (v1.0)
- **Goal:** establish the technology stack, the services, the API gateway, the message broker, persistent
  PostgreSQL databases and the health endpoint, and document how to configure, initialize, build and
  start the system locally with Docker Compose.

## 1. Scope delivered

| Area | Delivered in M1 |
| ---- | --------------- |
| Compose system | `docker-compose.yml` with the nine required services (`frontend`, `gateway`, `identity`, `jobs`, `applications`, `identity-db`, `jobs-db`, `applications-db`, `broker`), health checks, health-based start-up ordering, restart policies, one named volume per database plus one for the broker, internal networks isolating each database. |
| Configuration | `.env.example`; secrets are required environment variables without defaults; each database has its own name, user and password. |
| Business services | Identity, Jobs and Applications as separate FastAPI images, each with layered packages (`api`, `services`, `repositories`, `db`, `events`), pydantic-settings configuration, async SQLAlchemy engine with automatic reconnection, internal `GET /health` (database probe). |
| Database initialization | Alembic per service (`0001_initial_schema`), applied automatically by the container entrypoint with retries. Schema covers the SRS data model (users, jobs, applications with `(job_id, candidate_id)` uniqueness) plus the event tables (outbox, inbox, read models). |
| Message broker | RabbitMQ 4 with persistent storage. Producers (Identity, Jobs): transactional outbox, relay with publisher confirms, mandatory routing, retry/backoff, eager connection at start. Consumer (Applications): durable queue, bindings for the documented event types, dead-letter queue, idempotent inbox, version-guarded read-model projections, requeue on transient failures. |
| API gateway | FastAPI reverse proxy with a declarative route table for every SRS endpoint, header hygiene, 503/504 on upstream failures, aggregated `GET /api/health` (200 / 503). |
| Frontend | React 19 + TypeScript app built with Vite and served by nginx, which forwards `/api` to the gateway. Application shell, home route with the platform-status view backed by `/api/health`, not-found and route-error pages, design tokens, reusable UI components. |
| Documentation | `README.md` (setup, configuration, build/start, database initialization, health, event catalogue, routing, testing, smoke test, decisions), this record. |
| Tooling | `scripts/run-checks.sh` runs all static checks and automated tests in one command. |

Not in M1 scope (later milestones): registration/login/token issuing and validation, job and
application endpoints, emitting events from business operations, the seven SRS pages.

## 2. Verification performed in the development sandbox

All commands were run from the repository root on macOS, with Python 3.12.14, Node 26.5.1 and npm 11.17.

| # | Command | Result |
| - | ------- | ------ |
| 1 | `scripts/run-checks.sh` (creates `.venv`, installs `requirements-dev.txt` of all four Python components, runs `npm ci`) | **Exit 0**, "All checks passed" |
| 2 | `ruff check .` and `ruff format --check .` in each Python component | All checks passed / all files formatted |
| 3 | `mypy` (strict, pydantic plugin) in each Python component | No issues (identity 34, jobs 34, applications 38, gateway 13 source files) |
| 4 | `pytest -q` — identity | **20 passed** |
| 5 | `pytest -q` — jobs | **22 passed** |
| 6 | `pytest -q` — applications | **27 passed** |
| 7 | `pytest -q` — gateway | **26 passed** |
| 8 | `npm run lint` (ESLint: typescript-eslint strict + stylistic type-checked, react-hooks, jsx-a11y strict) | No problems |
| 9 | `npm run format:check` (Prettier) | All files formatted |
| 10 | `npm test` (Vitest + Testing Library + axe-core, jsdom) | **43 passed** (6 files) |
| 11 | `npm run build` (`tsc -b && vite build`) | Built: JS 328 kB (104 kB gzip), CSS 9.9 kB |
| 12 | `docker-compose --env-file .env.example config --quiet` (static) | Exit 0; 9 services, 4 volumes; all backend networks `internal` |
| 13 | `docker-compose --env-file /dev/null config` (static) | Fails as intended with "required variable … is missing a value: Set … in .env" |
| 14 | `alembic upgrade head --sql` per service (also asserted by tests) | Valid PostgreSQL DDL (BIGSERIAL keys, JSONB, CHECK constraints, unique `lower(email)`, unique `(job_id, candidate_id)`, partial outbox index) |
| 15 | `sh -n services/*/docker-entrypoint.sh` | Syntax OK; files executable |
| 16 | nginx template variable scan | Only `GATEWAY_URL` and `NGINX_RESOLVER` are substituted; nginx runtime variables untouched |
| 17 | `pip download --only-binary=:all: --python-version 3.12 --platform manylinux…` for x86_64 and aarch64 | All 36 pinned runtime packages resolve to Linux wheels on both architectures |
| 18 | Lockfile inspection | `package-lock.json` contains the Linux musl (x64, arm64) native bindings needed by `npm ci` on `node:24-alpine` |

Total automated tests: **138** (95 Python, 43 frontend), all passing. Python suites also pass with
`-W error::DeprecationWarning` (no deprecated library APIs in use).

**Independent configuration review.** A separate reviewer read the Compose file, Dockerfiles, nginx template,
entrypoints and service start-up wiring, without containers being run. It found no defect that would stop
`docker compose up -d --build --wait` on a clean start, and three lower-severity issues, all addressed:

- The gateway now rewrites `Location` headers that point at internal service addresses
  (e.g. `http://jobs:8000/...`) into relative paths, so redirects work and internal hostnames are not exposed
  (new gateway test).
- The container health probes bypass any HTTP proxy that Docker may inject (`ProxyHandler({})`, `wget -Y off`).
- The README now warns that broker credentials, like database credentials, apply only when the volume is first created.

## 3. Deferred to external evaluation

The development sandbox prohibits starting containers, PostgreSQL instances and browsers. The
following checks were therefore **not executed** and are **deferred to external evaluation**:

| Check | How to run it |
| ----- | ------------- |
| Image builds (`docker compose build`) | README › Build and start |
| Full start-up (`docker compose up -d --wait`), all nine containers healthy | README › Build and start |
| Migrations applied on real PostgreSQL 17 | `docker compose exec identity alembic current` |
| `GET /api/health` returns 200 through gateway and through frontend `/api` | `curl -i http://localhost:8000/api/health`, `curl -i http://localhost:3000/api/health` |
| 503 when a database is stopped; recovery after restart | README › Health check (outage and recovery) |
| Data persistence across `docker compose down` / `up` | `docker compose exec jobs-db psql -U jobs -d jobs -c '\dt'` before/after |
| Broker connectivity, topology declaration (`applications.events`, DLX/DLQ) | `docker compose logs identity jobs applications`; `docker compose exec broker rabbitmqctl list_queues` |
| Frontend in a real browser: smoke test, responsive widths 320/375/768/1280 px, keyboard navigation | README › Frontend smoke-test procedure |
| Browser-based accessibility audit (including computed colour contrast) | e.g. axe DevTools / Lighthouse on http://localhost:3000 |

## 4. Architecture compliance (status after M1)

| # | Criterion | Status |
| - | --------- | ------ |
| 1 | Identity, Jobs and Applications are separate deployable services with their own PostgreSQL database | Met (separate images, Compose services and databases) |
| 2 | No access to another service's database; no shared tables, schemas or credentials | Met (separate credentials per database, network isolation per database) |
| 3 | Frontend reaches the backend only through the gateway; gateway has no business logic | Met (nginx forwards `/api` to the gateway; gateway does path routing and health aggregation only) |
| 4 | Cross-service data propagated through broker events; no synchronous service-to-service calls | Infrastructure met (no inter-service HTTP clients exist); event emission arrives with the business operations |
| 5 | Job lifecycle events published by Jobs and consumed by Applications | Partially met: consumer, bindings and projections implemented and tested; the Jobs service writes `job.*` events once job management exists |
| 6 | Each service separates API, service, data-access and event-handling responsibilities | Met (package structure; route handlers delegate to services) |
| 7 | Business rules and authorization enforced by the owning service | Not yet applicable (no business endpoints in M1) |
| 8 | Required Compose service names | Met |

## 5. Frontend quality requirements (UI-01 – UI-13) in M1

M1 contains only the application shell, the home page with the platform-status view, the not-found
page and the route-error page. The assessment below is limited to these screens; full evaluation
requires the seven SRS pages.

| Req. | M1 status |
| ---- | --------- |
| UI-01 Visual design | Design tokens (palette, type scale, spacing, radii, elevation); coherent hierarchy. Visual inspection deferred. |
| UI-02 Consistency | Shared Button/ButtonLink, Alert, StatusBadge, EmptyState and LoadingIndicator components and tokens. |
| UI-03 Complete interfaces | No placeholders or dead controls: the only controls are the brand link, *Check again* and *Go to the home page*. |
| UI-04 Responsive | Fluid layout, `minmax(min(100%, 15rem), 1fr)` grids, wrapping headers, `overflow-wrap`. Browser checks at 320/375/768/1280 px deferred. |
| UI-05 Navigation/usability | Clear brand link home, not-found recovery link, explicit re-check action with feedback. |
| UI-06 States | Loading, success, degraded, error (no technical details) and retry, plus the route error page; covered by tests. |
| UI-07 Accessibility | Landmarks, skip link, focus-visible rings, icon + text status, live regions, focusable busy button; axe-core finds no violations on the rendered pages; token contrast ≥ 4.5:1 (text) and ≥ 3:1 (UI) verified by tests. |
| UI-08 Components | Small, focused components; feature folder for platform status. |
| UI-09 Separation of concerns | `api/` (HTTP + runtime validation), `types/`, `features/*/use…` hooks (state), components (presentation), CSS Modules (styling). |
| UI-10 Styling | CSS Modules + tokens; decisions documented in the README. |
| UI-11 Code quality | Strict TypeScript (`noUncheckedIndexedAccess`, `erasableSyntaxOnly`), strict type-checked ESLint, no `any`, no non-null assertions. |
| UI-12 Preservation | No API contracts or workflows existed before M1; nothing outside the SRS was added except the transitional status view (see limitations). |
| UI-13 Verification | Vitest suite (43 tests), build, lint, documented smoke-test procedure; browser verification deferred. |

## 6. Known limitations and open items

1. **Runtime not verified in the sandbox.** Image builds, container start-up, real PostgreSQL/RabbitMQ
   behaviour and browser checks are deferred to external evaluation (section 3). The base image tags
   (`postgres:17-alpine`, `rabbitmq:4-alpine`, `nginx:1.28-alpine`, `node:24-alpine`,
   `python:3.12-slim`) could not be checked against Docker Hub from the sandbox.
2. **No business endpoints yet.** `/api/auth/**`, `/api/jobs/**`, `/api/employer/jobs`, `/api/me/applications`
   and `/api/applications/**` are routed by the gateway, but the services answer them with `404` until
   the corresponding milestones are implemented. No events are emitted yet, so the outbox relays idle.
3. **Transitional home page content.** The home page shows the platform-status view (an SRS health
   endpoint consumer) because no SRS page exists yet. It is intended to move out of the home page when
   the public job listings take its place.
4. **Unit tests use SQLite**, because starting PostgreSQL is not permitted in the sandbox.
   PostgreSQL-specific behaviour (row locking with `SKIP LOCKED`, JSONB, timestamptz) is covered only by
   offline DDL rendering and must be confirmed by the external runtime evaluation.
5. **Single broker account.** All services share one RabbitMQ user (database credentials are not shared).
   Per-service broker accounts would need a broker definitions file; not required by the specification.
6. **No container-level static linters.** `hadolint`, `shellcheck` and `nginx -t` are not installed in the
   sandbox; Dockerfiles, the entrypoint and the nginx template were reviewed manually (shell syntax checked
   with `sh -n`).
7. **ESLint 9** is used because `eslint-plugin-jsx-a11y` does not support ESLint 10 yet; npm prints a deprecation
   warning for ESLint 9. npm also prints an `allow-scripts` notice for the optional macOS-only `fsevents` package;
   this does not affect Linux builds.
8. The access-token policy (issuing, expiry, local validation) is part of the authentication milestone and is
   not yet documented or implemented.

## 7. Unmet criteria at the end of M1

- Not met in the sandbox: SRS completion criterion 1 ("starts using documented commands") and the evaluation
  scenario "the application can be started using Docker Compose" are implemented and statically validated
  but **deferred to external evaluation**.
- Not applicable yet: all functional SRS workflows (registration, authentication, job management, search,
  applications, review), architecture criteria 5 (event emission) and 7, and full UI-01 – UI-13 evaluation
  across the seven required pages.
