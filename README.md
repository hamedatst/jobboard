# JobBoard — Modular Monolith

JobBoard is a small recruitment platform that connects employers and job seekers.
It is implemented according to [`docs/SRS.md`](docs/SRS.md) (SRS v1.0) in the
modular monolith style defined in
[`docs/architecture-modular-monolith.md`](docs/architecture-modular-monolith.md).

> **Milestone status — M2 (accounts and access).** On top of the M1 stack (Docker
> Compose, PostgreSQL, migrations, health endpoint, frontend shell), the `identity`
> module provides registration, login, current-user lookup and access tokens, and the
> frontend provides the registration and login pages, the account area in the header,
> client-side logout and a route guard for protected pages. The home page shows the
> current backend health result ("Service status"). The `jobs` and
> `applications` modules are scaffolded and follow in later milestones.
> Milestone reports: [`M1`](docs/milestones/M1-local-startup.md),
> [`M2`](docs/milestones/M2-accounts-and-access.md).

## Contents

- [Technology stack](#technology-stack)
- [Repository layout](#repository-layout)
- [Quick start with Docker Compose](#quick-start-with-docker-compose)
- [Configuration](#configuration)
- [Database initialization and persistence](#database-initialization-and-persistence)
- [Health endpoint](#health-endpoint)
- [Accounts and authentication](#accounts-and-authentication)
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
│   ├── shared/               # small technical kernel: settings, database, error handling
│   ├── identity/             # module: users, registration, login, tokens
│   ├── jobs/                 # module: job postings, search
│   ├── applications/         # module: job applications, review
│   ├── migrations/           # Alembic environment and revisions (users table)
│   ├── tests/                # pytest suite
│   ├── alembic.ini
│   ├── docker-entrypoint.sh  # applies migrations, then starts uvicorn
│   ├── Dockerfile            # targets: runtime (default) and test
│   ├── pyproject.toml        # ruff, mypy and pytest configuration
│   └── requirements*.txt     # pinned dependencies
├── frontend/
│   ├── src/
│   │   ├── api/              # HTTP client, response decoding, account endpoints
│   │   ├── app/              # router and route table
│   │   ├── auth/             # session state (AuthProvider), route guard, validation
│   │   ├── components/       # layout, ui, forms, feedback, status and brand components
│   │   ├── hooks/            # reusable React hooks (document title, focus, forms)
│   │   ├── navigation/       # typed router location state (redirect target, notices)
│   │   ├── pages/            # route-level pages (auth/ for login and registration)
│   │   ├── styles/           # design tokens and global styles
│   │   ├── test/             # test setup, fake backend and helpers
│   │   ├── types/            # shared TypeScript types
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

1. **Configure** — create the local environment file and set the two secrets:

   ```bash
   cp .env.example .env
   # edit .env and replace
   #   POSTGRES_PASSWORD   (e.g. with the output of: openssl rand -hex 24)
   #   ACCESS_TOKEN_SECRET (at least 32 characters, e.g. openssl rand -hex 32)
   ```

   **Upgrading an M1 checkout:** an existing `.env` lacks `ACCESS_TOKEN_SECRET`; add it
   (and optionally `ACCESS_TOKEN_EXPIRE_MINUTES`) from `.env.example`. Compose refuses to
   start the stack without it.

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
   | <http://localhost:8080/register>, <http://localhost:8080/login> | Registration and login pages |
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
| `ACCESS_TOKEN_SECRET` | — (**required**) | `backend` | Key that signs access tokens; at least 32 characters. Compose refuses to start without it and the backend refuses to start with a shorter value. Changing it invalidates all issued tokens. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `60` | `backend` | Access-token lifetime in minutes (1–1440). |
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

Migration history:

| Revision | Module | Change |
| --- | --- | --- |
| `3f9a1c2b7d10` | `identity` | Table `users` (`id`, `email`, `password_hash`, `role` with check constraint `Candidate`/`Employer`, `created_at`) and unique index `uq_users_email_lower` on `lower(email)` (case-insensitive uniqueness). |

The `jobs` and `applications` tables are added by the milestones that implement those
modules.

## Health endpoint

`GET /api/health` (composition root, `backend/app/health.py`):

| Situation | Status | Body |
| --- | --- | --- |
| Backend and PostgreSQL available | `200 OK` | `{"status": "ok", "database": "ok"}` |
| Backend running, PostgreSQL unavailable | `503 Service Unavailable` | `{"status": "unavailable", "database": "unavailable"}` |

The check runs `SELECT 1` on every request (`Cache-Control: no-store`) and never returns
error details. The frontend home page shows the current result in a **Service status**
panel (see [Frontend](#frontend)). Connection failures are bounded by `DATABASE_CONNECT_TIMEOUT_SECONDS`.
The connection pool uses `pool_pre_ping`, so connections broken by an outage are replaced
transparently: once PostgreSQL is back, health and database operations recover without
restarting the backend. Compose uses the endpoint as the backend health check.

## Accounts and authentication

Implemented by the `identity` module (`backend/identity/`). All endpoints are under `/api`
and exchange JSON.

| Method | Path | Auth | Success | Errors |
| --- | --- | --- | --- | --- |
| `POST` | `/api/auth/register` | — | `201` user | `409` email already registered, `422` invalid input |
| `POST` | `/api/auth/login` | — | `200` token | `401` wrong email or password, `422` invalid input |
| `GET` | `/api/auth/me` | Bearer | `200` user | `401` missing, invalid or expired token |

```text
POST /api/auth/register  {"email": "ada@example.com", "password": "correct-horse", "role": "Candidate"}
→ 201 {"id": 1, "email": "ada@example.com", "role": "Candidate", "created_at": "2026-12-24T10:00:00Z"}

POST /api/auth/login     {"email": "ADA@example.com", "password": "correct-horse"}
→ 200 {"access_token": "<JWT>", "token_type": "bearer", "expires_in": 3600}

GET  /api/auth/me        Authorization: Bearer <JWT>
→ 200 {"id": 1, "email": "ada@example.com", "role": "Candidate", "created_at": "..."}
```

**Validation rules** (enforced by the backend; the frontend mirrors them for immediate
feedback):

- `email`: a syntactically valid address (checked with `email-validator`, no
  deliverability lookup), surrounding spaces removed, at most 254 characters. It is stored
  as entered; uniqueness is **case-insensitive** (database index on `lower(email)`), and
  login accepts any letter case.
- `password`: 8–128 characters. Stored only as an **Argon2id** hash (`argon2-cffi`
  defaults); never returned or logged.
- `role`: exactly `Candidate` or `Employer`.
- No email verification, password reset or third-party login (out of scope per SRS).

**Error responses** have the shape `{"detail": "<message>"}`. Validation errors (422) list
the field location, message and type (`{"detail": [{"loc": ["body", "password"], "msg":
"...", "type": "..."}]}`) and never echo the submitted values. Login answers wrong
passwords and unknown addresses with the same 401 message (and comparable timing, by
verifying against a dummy hash), so it does not reveal which addresses are registered.
Every 401 carries `WWW-Authenticate: Bearer`. Database outages return 503 and unexpected
errors 500, both with generic messages.

### Access-token approach

| Aspect | Policy |
| --- | --- |
| Format | JSON Web Token signed with **HS256** (PyJWT) using `ACCESS_TOKEN_SECRET`. |
| Claims | `sub` (user id), `iat` (issued at), `exp` (expiry), `iss` = `jobboard`; all are required when verifying, and only HS256 is accepted. |
| Lifetime | `ACCESS_TOKEN_EXPIRE_MINUTES` (default **60 minutes**, 1–1440); returned as `expires_in` (seconds) by the login endpoint. No refresh tokens: after expiry the user logs in again. |
| Transport | `Authorization: Bearer <access_token>` on protected requests. |
| Verification | Signature, expiry, issuer and claims are checked on every request, and the user is loaded from the database; a token of a deleted user is rejected. |
| Logout | **Client-side only** (no endpoint, as specified): the frontend discards the token and the user state. A token copied before logout stays valid until it expires. |
| Restarts | Tokens are stateless and survive backend restarts while `ACCESS_TOKEN_SECRET` is unchanged; changing the secret invalidates all tokens. |

Other modules use the `CurrentUser` dependency from `identity.public` to require an
authenticated user, and check roles and ownership in their own service layer.

### Frontend session handling

- **Storage:** after login the access token and its expiry time are stored in
  `localStorage` (`jobboard.session`), so the session survives page reloads and is shared
  by tabs. The user object is not stored; at startup it is fetched with `GET /api/auth/me`
  (a "Checking your session…" state is shown meanwhile). A rejected token is discarded.
- **Logout** (header button) navigates to the home page, removes the stored token and
  clears the user state; the page confirms "You have been logged out.". Other open tabs
  follow the logout through the `storage` event.
- **Expiry:** the interface ends the session when the token expires and the login page
  then explains "Your session has ended. Please log in again.".
- **Route guard:** `RequireAuth` (`src/auth/RequireAuth.tsx`) protects pages: guests are
  redirected to `/login` and returned to the requested page after logging in; accounts
  with a role that is not allowed see an "Access denied" page. The guard only shapes the
  interface — the backend authorizes every request. The pages it will protect (dashboards)
  arrive with later milestones.

## Backend architecture

One FastAPI process, deployed as one unit, organized first by business area.

| Package | Kind | Responsibility | Owns tables |
| --- | --- | --- | --- |
| `app` | Composition root | Creates the FastAPI app, manages the database engine lifecycle, registers module routes, answers `/api/health`. No business logic. | — |
| `shared` | Technical kernel | Settings from environment variables, database engine/session, declarative base with naming convention, UTC timestamp column type, connectivity probe, error types and their JSON/HTTP mapping. No business rules, no module models. | — |
| `identity` | Module | Registration, login, current user, password hashing, access tokens. | `users` |
| `jobs` | Module | Job creation, editing, closure, employer listing, public search/filter/pagination. | `jobs` |
| `applications` | Module | Application submission, duplicate prevention, candidate tracking, applicant listing, status updates. | `applications` |

**Module conventions** (binding for all milestones):

- **Public interface:** `<module>/public.py` in every module. Other modules and the
  composition root import only from `<module>.public` (operations and plain data types;
  never persistence models or queries). Everything else in a module is internal.
- **Internal layering:** each module separates its API layer (routes, request/response
  schemas), service layer (use cases, business rules, permissions, ownership) and
  data-access layer (repositories, persistence models). File convention, as in
  `identity`: `api.py` + `schemas.py` (API), `service.py` (service), `repository.py` +
  `models.py` (data access), `domain.py` (plain types and domain errors), plus technical
  helpers (`passwords.py`, `tokens.py`). The API layer does not access the repository,
  models or SQL directly; the service layer does not depend on FastAPI.
- **Data ownership:** a table is read and written only by its owning module; cross-module
  data is obtained through public interfaces. Foreign keys across module tables are the only
  database-level dependency.
- **Dependencies:** must be acyclic. Planned direction: `applications → jobs`,
  `applications → identity`, `jobs → identity`. At M2 there are no inter-module
  dependencies yet; the composition root registers `identity.public.router`.
- **Public interface of `identity`** (`identity/public.py`): `User` and `Role` (plain
  data types without credentials), `CurrentUser` (request dependency that authenticates
  the bearer token and yields the `User`, or responds 401) and `router`.

These rules are checked automatically by `backend/tests/test_architecture.py`:
public-interface-only imports, `shared` independent of modules, modules independent of
the composition root, acyclic module graph, the layer file convention, no persistence
models or sessions in public interfaces, table ownership per module, no data-access
imports in the API layer and no web-framework imports in the service layer.

## Frontend

- **Structure:** route table in `src/app/routes.tsx`; route-level components in
  `src/pages/`; reusable components grouped by purpose in `src/components/`
  (`layout`, `ui`, `forms`, `feedback`, `status`, `brand`); hooks in `src/hooks/`;
  helpers in `src/utils/`; shared types in `src/types/`.
- **Service status (health workflow):** the home page shows the current result of
  `GET /api/health` in a "Service status" panel: an overall summary ("All systems
  operational", "Database unavailable", "Service unavailable" or "Status unknown"), the
  availability of the backend and the database (icon + text), and the time of the last
  check. It is checked when the page opens, every 30 seconds while it stays open, and on
  "Check again". `src/api/health.ts` maps the responses: `200` → both available; `503`
  with the health body → backend available, database unavailable; network errors and
  other server errors (e.g. `502` from nginx while the backend is down) → backend
  unavailable. The panel is a labelled region; result changes are announced through a
  polite live region, the check time is not.
- **Separation of concerns:** API communication in `src/api/` (`apiRequest` sends JSON,
  attaches the bearer token and turns every failure into an `ApiError` with a
  user-facing message; responses are checked at runtime by small decoders instead of
  type casts). Session state in `src/auth/` (`AuthProvider` context with
  `restoring`/`anonymous`/`authenticated` states, `useAuth` hook, `RequireAuth` guard,
  client-side validation mirroring the backend rules). Form state in the reusable
  `useForm` hook (values, field and form errors, submitting state, focus handling).
  Pages compose these pieces and contain no fetch calls.
- **Forms:** `TextField`, `PasswordField` (show/hide toggle) and `ChoiceGroup` (radio
  cards in a fieldset) render a visible label, optional hint, `aria-invalid` and an error
  message linked with `aria-describedby`; messages combine colour with an icon and text.
  After a failed submission focus moves to the first invalid field, or to the form-level
  error (`role="alert"`). Busy buttons show a spinner and stay focusable
  (`aria-disabled`), and repeated submissions are ignored.
- **Feedback states:** loading (`LoadingState`, `role="status"`), validation (per field),
  errors (`Alert`, never showing internal details) and success notices passed between
  pages in the router's location state (e.g. after login, registration or logout); a
  notice receives focus so that it is announced, and can be dismissed.
- **Styling:** design tokens (CSS custom properties) in `src/styles/tokens.css` and base
  element styles in `src/styles/global.css`; components use co-located CSS Modules
  referencing semantic tokens. No CSS framework or component library is used.
- **Accessibility conventions:** semantic landmarks (`header`, `main`, `footer`), a skip
  link, focus moved to the main content after client-side navigation, visible
  `:focus-visible` outlines, 44 px minimum control height, descriptive document titles,
  reduced-motion support and WCAG AA colour contrast (text pairs ≥ 6:1).
- **API access:** the frontend calls relative `/api/...` URLs. nginx (container) and the
  Vite dev server (local) proxy them to the backend, so no CORS configuration is needed.
- **Additional libraries:** `react-router` (routing). No libraries were added for M2
  (state uses React context, forms and API access are small in-house modules).
  Development only: Vitest, Testing Library, jsdom, `axe-core` (automated accessibility
  audits in tests), ESLint plugins (`typescript-eslint`, `eslint-plugin-jsx-a11y-x`,
  `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`).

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
export ACCESS_TOKEN_SECRET=...                          # at least 32 characters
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
.venv/bin/python -m pytest        # tests (no PostgreSQL needed, see below)
.venv/bin/ruff check .            # lint
.venv/bin/ruff format --check .   # formatting
.venv/bin/mypy                    # strict type checking
```

Each backend test runs against a fresh in-memory SQLite database created with the real
Alembic migrations, through the real FastAPI application (`TestClient`). The tests cover
registration, login, current user, token validation (missing, malformed, expired, tampered,
wrong key, wrong issuer, deleted user), client-side-only logout semantics, input
validation without echoing input, error mapping, database-outage behaviour, settings,
migrations (including the PostgreSQL DDL, checked offline) and the architecture rules.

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

Frontend tests run the real pages, router and API client against an in-memory fake of
the backend (`src/test/fakeBackend.ts`: health and account endpoints, with a switchable
database outage), installed as `fetch` before every test so that no test reaches the
network. They cover the service status (healthy, database unavailable, backend
unreachable, unexpected response, periodic and manual re-checks), and
registration and login (success, validation, duplicate email, wrong credentials, server
and network errors, busy state), session restore, expiry and cross-tab logout, logout,
the route guard (redirect to login and back, wrong role, login required again after
logout) and axe-core audits of the pages.

The repeatable frontend smoke-test procedure (automated and manual steps, including
keyboard, screen-reader and responsive checks) is described in
[`docs/smoke-test.md`](docs/smoke-test.md).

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
| Stateless HS256 JWT access tokens (PyJWT), 60-minute default lifetime, no refresh tokens | Simple, documented approach required by the SRS; no server-side session store; client-side logout as specified. |
| User loaded from the database on every authenticated request | Tokens of deleted users are rejected and the current role is always used. |
| Argon2id password hashing (`argon2-cffi`), rehash on login when parameters change | Current OWASP recommendation; parameters can be raised later without forcing password resets. |
| Same 401 message and dummy-hash verification for unknown emails | Login does not reveal which email addresses are registered. |
| Email stored as entered, unique index on `lower(email)` | Case-insensitive uniqueness enforced by the database itself (also under concurrent requests), without altering what the user typed. |
| `email-validator` called directly (`test_environment=True`) | Same syntax rules as Pydantic's `EmailStr`, but reserved test domains (e.g. `.test`) used by evaluation fixtures are accepted. |
| Shared `ApplicationError` hierarchy mapped to `{"detail": ...}` in `shared/errors.py` | Consistent error format for all modules; services raise domain errors without depending on FastAPI; 422 responses never echo input. |
| Settings split into database and access-token settings | Migrations need only the database settings; the API fails fast at startup if the token secret is missing or too short. |
| `UtcDateTime` column type | Timestamps are always timezone-aware UTC, on PostgreSQL and on the SQLite test database. |
| Tests on in-memory SQLite migrated by Alembic; PostgreSQL DDL checked offline | Fast, isolated tests that need no database server (no containers in the implementation sandbox) while still exercising the real migrations. |
| Access token in `localStorage`, user fetched via `/api/auth/me` at startup | Sessions survive reloads and tabs. Trade-off: a script injected into the page could read the token; React escapes all rendered content and the app renders no HTML from users. An HttpOnly cookie would require CSRF protection and a cookie-based API contract, which the SRS does not specify (it specifies bearer tokens). |
| Registration does not log in by itself; the page logs in right after | Keeps the API contract (`register` returns the user, not a token) and the context operations independent. |
| React context + small `useForm` hook instead of state or form libraries | Two forms and one piece of global state do not justify extra dependencies (UI-11). |

## Known limitations

- **Scope at M2:** jobs and applications (and their pages and dashboards) are delivered
  in later milestones. The route guard is therefore not yet used by a page of the
  application; its behaviour is verified by automated tests.
- **Logout is client-side only** (as specified): a token copied before logout remains
  valid until it expires (default 60 minutes). There is no token revocation.
- **No login rate limiting or account lockout**; Argon2id makes each guess expensive, but
  brute-force protection would need an additional mechanism (out of SRS scope).
- If another tab logs in, an already open tab shows the logged-in state only after a
  reload (logout, however, is followed immediately).
- **Runtime verification** of the Docker images and the running stack (Compose startup,
  persistence across restarts, database outage/recovery, browser checks) is performed by
  the independent evaluation runner; see the milestone report for what was verified locally.
- Docker image tags (`python:3.12-slim`, `node:24-alpine`, `nginx:1.28-alpine`,
  `postgres:17-alpine`) are pinned to minor/major versions, not digests.
