# JobBoard

A small recruitment platform connecting employers and job seekers, built as a **layered
monolith** for the thesis experiment described in [`docs/SRS.md`](docs/SRS.md) and
[`docs/architecture-monolith.md`](docs/architecture-monolith.md).

> **Project status — Milestone M2 (accounts and access).** M1 delivered the technology stack,
> the persistent PostgreSQL service with the full SRS schema, the health endpoint, and the
> frontend foundation. M2 adds registration, login, current-user lookup, client-side logout,
> the access-token approach, role-based authorization rules, and the login, registration, and
> account pages. Jobs and applications (API endpoints and pages) follow in later milestones.
> Verification records and known limitations:
> [`docs/milestones/M1-local-startup.md`](docs/milestones/M1-local-startup.md),
> [`docs/milestones/M2-accounts-and-access.md`](docs/milestones/M2-accounts-and-access.md).

## Contents

- [Technology stack](#technology-stack)
- [Architecture](#architecture)
- [Prerequisites](#prerequisites)
- [Quick start with Docker Compose](#quick-start-with-docker-compose)
- [Configuration](#configuration)
- [Database initialization and migrations](#database-initialization-and-migrations)
- [Health endpoint](#health-endpoint)
- [Authentication and access tokens](#authentication-and-access-tokens)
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
| Security       | Argon2id password hashing (argon2-cffi), JWT access tokens (PyJWT, HS256)     |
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

Example request flows: `GET /api/health` → `api/routes/health.py` → `HealthService` →
`HealthRepository` → PostgreSQL, and `POST /api/auth/login` → `api/routes/auth.py` →
`AuthService` (password check, token issuing) → `UserRepository` → PostgreSQL. Business-rule
violations are raised as domain errors (`app/domain/errors.py`) and translated into HTTP status
codes in one place (`app/api/errors.py`).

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
| `JWT_SECRET_KEY`                   | local dev value      | backend          | Secret that signs access tokens (≥ 32 chars)    |
| `ACCESS_TOKEN_EXPIRE_MINUTES`      | `60`                 | backend          | Access token lifetime in minutes (5–1440)       |
| `POSTGRES_HOST_PORT`               | `5432`               | host             | Host port for PostgreSQL (bound to 127.0.0.1)   |
| `BACKEND_HOST_PORT`                | `8000`               | host             | Host port for the API                           |
| `FRONTEND_HOST_PORT`               | `8080`               | host             | Host port for the web application               |

The backend itself reads `DATABASE_URL` (assembled by Compose from the `POSTGRES_*` values),
`DATABASE_CONNECT_TIMEOUT_SECONDS`, `JWT_SECRET_KEY`, and `ACCESS_TOKEN_EXPIRE_MINUTES`; it
refuses to start if `JWT_SECRET_KEY` is missing or shorter than 32 characters. Notes:

- The Compose default for `JWT_SECRET_KEY` is public and meant for local development only.
  Set your own value in `.env`, e.g. the output of
  `python3 -c "import secrets; print(secrets.token_urlsafe(48))"`. Changing it invalidates all
  issued tokens, so everyone has to log in again.
- Database migrations read only the database settings, so `alembic` commands do not need the
  token secret.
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

## Authentication and access tokens

Accounts have exactly one role, `Candidate` or `Employer`. Authentication is **stateless
bearer tokens**; there is no server-side session and no logout endpoint (SRS).

| Method | Endpoint             | Body                          | Success                                                        | Errors                    |
| ------ | -------------------- | ----------------------------- | -------------------------------------------------------------- | ------------------------- |
| POST   | `/api/auth/register` | `{email, password, role}`     | `201` `{"id", "email", "role"}`                                | `409` duplicate, `422`    |
| POST   | `/api/auth/login`    | `{email, password}`           | `200` `{"access_token", "token_type": "bearer", "expires_in"}` | `401` incorrect, `422`    |
| GET    | `/api/auth/me`       | — (`Authorization: Bearer …`) | `200` `{"id", "email", "role"}`                                | `401` missing/invalid/expired |

```bash
curl -i -X POST http://localhost:8000/api/auth/register -H 'Content-Type: application/json' \
  -d '{"email": "ada@example.com", "password": "correct horse", "role": "Employer"}'   # → 201
TOKEN=$(curl -s -X POST http://localhost:8000/api/auth/login -H 'Content-Type: application/json' \
  -d '{"email": "ADA@example.com", "password": "correct horse"}' | python3 -c 'import json,sys; print(json.load(sys.stdin)["access_token"])')
curl -i http://localhost:8000/api/auth/me -H "Authorization: Bearer $TOKEN"              # → 200
```

**Validation (HTTP 422).** `email` must look like `name@example.com` (the rule browsers use for
`<input type="email">`, plus a dot in the domain; at most 254 characters); surrounding spaces
are ignored and the address is stored as entered. `password` must have 8–128 characters (the
upper bound limits hashing work per request). `role` must be exactly `Candidate` or
`Employer`. Validation errors list the invalid fields (`loc`, `msg`, `type`) but never echo
submitted values.

**Email uniqueness** ignores case: registering `ADA@example.com` after `ada@example.com`
returns `409`. It is enforced by the unique index on `lower(email)`; a concurrent duplicate that
slips past the service's check is still reported as `409`. Login also matches the email
ignoring case.

**Passwords** are hashed with **Argon2id** (argon2-cffi defaults, RFC 9106 low-memory profile:
64 MiB, 3 iterations, parallelism 4, random 16-byte salt) and only the hash is stored. Login
answers wrong passwords and unknown emails with the same `401` message and similar timing
(a reference hash is verified when no account matches).

**Access-token approach.**

- Tokens are JSON Web Tokens signed with **HS256** using `JWT_SECRET_KEY`. They contain only
  `sub` (user id), `iat`, and `exp`. The algorithm is pinned when verifying, so unsigned or
  differently signed tokens are rejected.
- **Expiration policy:** a token expires `ACCESS_TOKEN_EXPIRE_MINUTES` after login (default
  60 minutes, allowed 5–1440). There are no refresh tokens: after expiry, requests return
  `401` and the user logs in again. `expires_in` in the login response states the lifetime in
  seconds.
- Every protected request loads the user from the database, so the role is always current and
  a token for a deleted account stops working. Tokens keep working across backend restarts as
  long as `JWT_SECRET_KEY` is unchanged (the SRS does not require this).
- **Logout is client-side only (SRS):** the frontend discards the token and the user. The API
  cannot revoke tokens, so a copy of a token remains valid until it expires; keep the lifetime
  short in exposed environments.
- Login and `/me` responses carry `Cache-Control: no-store`.

**Authorization.** The API layer authenticates requests (`get_current_user` in
`app/api/dependencies.py`: missing, malformed, expired, or forged tokens → `401` with
`WWW-Authenticate: Bearer`). Role and ownership rules live in the service layer
(`ensure_role` in `app/services/authorization.py`) and raise `PermissionDeniedError` → `403`.
M2 has no role-restricted endpoint yet; the job and application endpoints of later milestones
use these building blocks, and the tests exercise them through a test-only route.

**Frontend.**

- The token and its expiry time are stored in `localStorage` (`jobboard.session`), so a login
  survives reloads and is shared by tabs. The user object is never stored: on start-up the
  token is verified with `GET /api/auth/me`; a rejected token is discarded.
- Logging out (header or account page) removes the token and the user and opens the login
  page with a confirmation. Protected pages (currently **My account**) redirect to the login
  page and return there after logging in. Logging out in one tab also logs out other tabs.
- When the token expires, the frontend ends the session automatically and asks the user to
  log in again.
- Because a script injected into the page could read `localStorage`, nginx sends a strict
  `Content-Security-Policy` that only allows the application's own scripts and styles.
- Route guards only shape the interface; the API enforces authentication and permissions.

## Local development without Docker

Run only PostgreSQL in Docker and the applications on the host:

```bash
docker compose up -d db

# Backend (from backend/)
python3.12 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
cp .env.example .env                     # DATABASE_URL for the Compose database + JWT settings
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

The unit tests need no database. They cover:

- the health endpoint (200/503, recovery, no leaked details, a time limit when the server never
  answers), the service and repository, and configuration;
- **authentication:** registration (201, response without password data, case-insensitive
  duplicates → 409, invalid email/password/role and malformed bodies → 422 without echoing
  input), login (token shape and expiry, case-insensitive email, wrong password and unknown
  email → identical 401), `/me` (200; missing, malformed, expired, forged, other-scheme tokens
  and deleted accounts → 401), client-side logout semantics, 503 without details when
  PostgreSQL is down, and a generic JSON 500;
- **authorization:** `ensure_role` and the 401 → 403 → 200 chain through a test-only route;
- password hashing (Argon2id, salted, parameters), token issuing/verification (tampering,
  `alg: none`, other algorithms, missing claims), the user repository's SQL and duplicate
  translation, and the auth service with in-memory test doubles;
- a **schema drift check** that renders the Alembic migrations offline and compares them with
  the ORM model DDL.

API tests use a cheap Argon2 configuration and an in-memory user store; the time-limit test
binds a local port and is skipped where that is not permitted.

PostgreSQL integration tests (`tests/integration/`) apply the real migrations and verify the
live schema, constraints (case-insensitive email, one application per job/candidate, foreign
keys, allowed values), defaults, the health endpoint, and the account flows against the real
database (repository lookups ignoring case, the unique-index race path, register → login →
`/me`, stored Argon2id hashes, and accounts and tokens surviving an application restart). They are skipped unless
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
and automated axe-core accessibility checks of each page. For accounts they cover the auth
API functions (requests, Bearer header, response validation), client-side validation rules,
token storage, the login and registration pages (validation messages and focus, progress,
401/409/422/network/server errors without technical details, automatic login after
registration, return to the requested page), the account page, session restore (loading,
rejected token, unreachable API with retry), logout from the header and the account page
(token and user cleared, protected page requires login again), logout in another tab, token
expiry, and the header navigation for visitors and logged-in users.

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
   **Check again** button wraps below the card heading and the header links wrap below the
   brand.
8. Select **Create account**. Select **Create account** again without filling in anything. →
   Messages under *Account type*, *Email address*, and *Password*; focus is on the first
   account type option. Enter a password of 7 characters. → "This password is too short."
9. Choose **Employer**, enter `employer1@example.com` and an 8+ character password, submit. →
   "Creating account…", then the **My account** page with "Welcome to JobBoard!", the email,
   *Account type: Employer*, and a *Login expires* time about 60 minutes ahead. The header
   shows **My account** and **Log out**.
10. Reload the page. → Still on **My account** (the stored token is verified again).
11. Select **Log out** in the header. → Login page with "You have logged out"; the header shows
    **Log in** and **Create account**. Open <http://localhost:8080/account>. → Redirected to the
    login page with "Log in to continue".
12. Register again with `EMPLOYER1@example.com` (any role). → "An account with this email
    address already exists…" under the email field.
13. Log in with `employer1@example.com` and a wrong password. → "Incorrect email address or
    password". Log in with the correct password. → Back on **My account** (the page that
    required the login).
14. Open a second tab on <http://localhost:8080/account>, log out in the first tab, and switch
    back. → The second tab shows the login page.
15. Register a **Candidate** account and check that *Account type* shows *Candidate*.
16. With **Log in** and **Create account** pages: keyboard only, every field, the **Show
    password** toggle, the account type options (arrow keys), and the submit button are
    reachable with a visible focus ring; error messages are read with their field by a screen
    reader.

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
- **Stateless JWT access tokens (HS256, PyJWT)** satisfy the SRS's simple, documented
  token approach with client-side logout: no token table or session store is needed, and the
  role is re-read from the database on every request. The trade-off, no revocation before
  expiry, is accepted by the SRS and bounded by the configurable lifetime.
- **Argon2id via argon2-cffi** is the OWASP-recommended password hash; its encoded hashes
  carry their parameters, so costs can be raised later.
- **Domain errors mapped centrally to HTTP.** Services raise `EmailAlreadyRegisteredError`,
  `InvalidCredentialsError`, `AuthenticationRequiredError`, or `PermissionDeniedError`;
  `app/api/errors.py` maps them to 409/401/401/403 with fixed messages. Database connection
  failures become `503` and unexpected errors a generic `500`, both without details.
- **Authorization in the service layer** (`ensure_role`), as the architecture specification
  requires; the API layer only authenticates.
- **Unique-violation safety net.** Registration checks for an existing email first and inserts
  inside a savepoint; if a concurrent request wins, the `lower(email)` unique index rejects the
  insert and the repository reports the same `409`.

## Frontend design conventions

- **Styling (UI-01, UI-02, UI-10):** plain CSS Modules co-located with components, driven by
  design tokens in `src/styles/tokens.css` (colour palette, type scale, spacing, radii,
  elevation). No CSS framework or component library is used. Text colours meet WCAG AA
  contrast (≥ 4.5:1) and control borders meet 3:1.
- **Organisation (UI-08, UI-09):**
  `src/components/ui` (reusable presentational components: Button, Card, StatusBadge, Alert,
  PageHeader, PageMessage, FormField/TextField/PasswordField, ChoiceGroup, Spinner,
  LoadingState, icons) · `src/components/layout` (app shell) · `src/features` (feature
  components and their hooks, e.g. `features/auth`: provider, route guard, forms, validation,
  error messages, token storage) · `src/pages` (route-level pages) · `src/api` (HTTP client
  and endpoint functions) · `src/types` (API contract types) · `src/hooks` (shared hooks,
  e.g. `useForm`) · `src/app` (providers and routing) · `src/test` (test utilities).
- **State and data fetching:** local state with focused custom hooks (e.g.
  `useServiceHealth`, `useForm`). Authentication state is shared through React context
  (`AuthProvider`, `useAuth`) as an explicit state machine: `restoring` → `authenticated` /
  `anonymous` / `unverified`. No global state library is needed. API responses are validated
  with type guards instead of unchecked casts.
- **Forms:** `useForm` validates on submit, then re-validates as the user types, moves focus to
  the first invalid field, and keeps the submit button enabled (repeated submissions are
  ignored while one is in progress) so focus is never lost. Fields link their hint and error
  through `aria-describedby` and mark errors with `aria-invalid`; form-level problems use an
  `role="alert"` message. Client-side rules mirror the API's, which stays authoritative.
- **Accessibility (UI-07):** semantic landmarks, a skip link, a single `h1` per page,
  descriptive document titles, focus moved to the main content after navigation, a visible
  focus ring on all controls, 44 px minimum control height, status conveyed by text and icon
  (never colour alone), a polite live region for status updates, and `prefers-reduced-motion`
  support.
- **States (UI-06):** loading ("Checking…", "Checking your login…", "Logging in…"),
  success ("Welcome to JobBoard!", "You have logged out"), validation, warning ("Your login
  has expired"), error (incorrect credentials, unreachable API, server problem — never with
  technical details), not-found, and an unexpected-error page.
- **Dependencies:** runtime — `react`, `react-dom`, `react-router`. Development — Vite,
  TypeScript, Vitest, jsdom, Testing Library, axe-core, ESLint (typescript-eslint,
  react-hooks, react-refresh, `eslint-plugin-jsx-a11y-x`), Prettier.
  `eslint-plugin-jsx-a11y-x` (eslint-community) is used because the original
  `eslint-plugin-jsx-a11y` does not support ESLint 10; TypeScript is kept at 6.0 because
  typescript-eslint does not yet support TypeScript 7.
