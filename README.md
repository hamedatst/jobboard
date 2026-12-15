# JobBoard

A small recruitment platform connecting employers and job seekers, built as a **layered
monolith** for the thesis experiment described in [`docs/SRS.md`](docs/SRS.md) and
[`docs/architecture-monolith.md`](docs/architecture-monolith.md).

> **Project status — Milestone M4 (applications and review).** M1 delivered the technology
> stack, the persistent PostgreSQL service with the full SRS schema, the health endpoint, and
> the frontend foundation. M2 added registration, login, current-user lookup, client-side
> logout, and the account pages. M3 added job creation, editing, closing and reopening, the
> employer job list, public job search, and job details. M4 adds applying for jobs, duplicate
> prevention, the candidate applications dashboard, the employer applicants list, and
> application status updates. All seven SRS pages now exist.
> Verification records and known limitations:
> [`docs/milestones/M1-local-startup.md`](docs/milestones/M1-local-startup.md),
> [`docs/milestones/M2-accounts-and-access.md`](docs/milestones/M2-accounts-and-access.md),
> [`docs/milestones/M3-job-postings-and-search.md`](docs/milestones/M3-job-postings-and-search.md),
> [`docs/milestones/M4-applications-and-review.md`](docs/milestones/M4-applications-and-review.md).

## Contents

- [Technology stack](#technology-stack)
- [Architecture](#architecture)
- [Prerequisites](#prerequisites)
- [Quick start with Docker Compose](#quick-start-with-docker-compose)
- [Configuration](#configuration)
- [Database initialization and migrations](#database-initialization-and-migrations)
- [Health endpoint](#health-endpoint)
- [Authentication and access tokens](#authentication-and-access-tokens)
- [Job postings and search](#job-postings-and-search)
- [Applications and review](#applications-and-review)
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
The job endpoints (below) use these building blocks for the employer role and job ownership.

**Frontend.**

- The token and its expiry time are stored in `localStorage` (`jobboard.session`), so a login
  survives reloads and is shared by tabs. The user object is never stored: on start-up the
  token is verified with `GET /api/auth/me`; a rejected token is discarded.
- Logging out (header or account page) removes the token and the user and opens the login
  page with a confirmation. Protected pages (currently **My account**) redirect to the login
  page and return there after logging in. Logging out in one tab also logs out other tabs.
  When a protected API request is rejected with `401`, the session ends in the same way.
- When the token expires, the frontend ends the session automatically and asks the user to
  log in again.
- Because a script injected into the page could read `localStorage`, nginx sends a strict
  `Content-Security-Policy` that only allows the application's own scripts and styles.
- Route guards only shape the interface; the API enforces authentication and permissions.

## Job postings and search

Employers publish jobs; everyone, including guests, can search and read published jobs.

| Method | Endpoint             | Who                        | Success                          | Errors                                       |
| ------ | -------------------- | -------------------------- | -------------------------------- | -------------------------------------------- |
| GET    | `/api/jobs`          | anyone                     | `200` page of published jobs     | `422` invalid parameters                     |
| GET    | `/api/jobs/{id}`     | anyone (closed: owner only) | `200` job                       | `404` unknown or closed, `422` invalid id    |
| POST   | `/api/jobs`          | employers                  | `201` job (status `Published`)   | `401`, `403` candidate, `422`                |
| PATCH  | `/api/jobs/{id}`     | the employer who owns it   | `200` updated job                | `401`, `403` candidate/other employer, `404`, `422` |
| GET    | `/api/employer/jobs` | employers                  | `200` page of own jobs (all statuses) | `401`, `403` candidate                  |

**Job fields** (SRS): `title` 3–120 characters, `company_name` 2–100, `description` 30–5,000,
`location` 2–100, `work_mode` `Remote` | `Hybrid` | `On-site`, `employment_type` `Full-time` |
`Part-time` | `Internship`. Surrounding whitespace is removed and does not count; lengths are
counted in Unicode characters. Responses also contain `id`, `employer_id`, `status`
(`Published` | `Closed`), `created_at`, and `updated_at`.

- **Creating:** new jobs are always `Published`; a `status` in the request body is ignored.
- **Editing and closing:** `PATCH` changes only the fields it contains (at least one, none
  `null`). `{"status": "Closed"}` closes a job, `{"status": "Published"}` reopens it. Only the
  employer who created a job may change it (`403` for anyone else). Jobs are never deleted, so
  applications stay stored when a job is closed.
- **Closed jobs** disappear from `GET /api/jobs`, and `GET /api/jobs/{id}` returns `404` for
  them to guests, candidates, and other employers. The employer who owns a closed job still
  gets it (with a valid token, `status: "Closed"`), and it stays in their
  `GET /api/employer/jobs` list, so they can edit or reopen it. Reopening makes it public
  again. An invalid or expired token on `GET /api/jobs/{id}` is treated like no token.

**Search and pagination** (`GET /api/jobs`):

| Parameter         | Meaning                                                              |
| ----------------- | -------------------------------------------------------------------- |
| `q`               | case-insensitive substring of the title **or** company name (≤ 200)  |
| `location`        | case-insensitive substring of the location (≤ 100)                   |
| `work_mode`       | exact value                                                          |
| `employment_type` | exact value                                                          |
| `page`            | page number, from 1 (default 1)                                      |
| `page_size`       | jobs per page, 1–100 (default 10)                                    |

All given filters must match. Empty `q`/`location` values do not filter, and `%` and `_` match
literally. Results are ordered by creation time, newest first, with the id as tie-breaker so
pages never overlap or skip jobs while the data is unchanged. List responses are
`{"items": [...], "page", "page_size", "total"}`; `total` counts all matches. Invalid values
(page < 1, page size outside 1–100, unknown enumeration values) return `422`; a page beyond the
end returns an empty `items` list. `GET /api/employer/jobs` accepts `page` and `page_size`
in the same way and lists the employer's own jobs in every status.

```bash
curl -s 'http://localhost:8000/api/jobs?q=engineer&work_mode=Remote&page=1&page_size=10'
curl -s -X POST http://localhost:8000/api/jobs -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"title": "Backend Engineer", "company_name": "Acme", "location": "Ferrara",
       "work_mode": "Hybrid", "employment_type": "Full-time",
       "description": "Build and maintain the services behind our recruitment platform."}'  # → 201
curl -s -X PATCH http://localhost:8000/api/jobs/1 -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"status": "Closed"}'                           # → 200
```

**Frontend pages.**

| Path                         | Page                                   | Access          |
| ---------------------------- | -------------------------------------- | --------------- |
| `/jobs`                      | Public job listings and search         | everyone        |
| `/jobs/:id`                  | Job details                            | everyone        |
| `/employer/jobs`             | Employer job management dashboard      | employers       |
| `/employer/jobs/new`         | Create job form                        | employers       |
| `/employer/jobs/:id/edit`    | Edit job form (own jobs only)          | employers       |

The search lives in the URL (`/jobs?q=…&location=…&work_mode=…&employment_type=…&page=…`),
so results can be bookmarked and the back button restores the previous search. Results change
only when the search form is submitted. Candidates who open employer pages see an explanation
instead; visitors are asked to log in. The header shows **Find jobs** for everyone and
**My jobs** for employers.

## Applications and review

Candidates apply for published jobs with a cover letter and an optional résumé link; employers
review the applications to their own jobs and set their status.

| Method | Endpoint                         | Who                            | Success                                   | Errors |
| ------ | -------------------------------- | ------------------------------ | ----------------------------------------- | ------ |
| POST   | `/api/jobs/{id}/applications`    | candidates                     | `201` application (status `Submitted`)     | `401`, `403` employer, `404` unknown job, `409` closed job or duplicate, `422` |
| GET    | `/api/me/applications`           | candidates                     | `200` page of own applications            | `401`, `403` employer, `422` |
| GET    | `/api/jobs/{id}/applications`    | the employer who owns the job  | `200` page of applicants                  | `401`, `403` candidate/other employer, `404` unknown job, `422` |
| PATCH  | `/api/applications/{id}/status`  | the employer who owns the job  | `200` updated application                 | `401`, `403` candidate/other employer, `404` unknown application, `422` |

**Application objects** contain `id`, `job_id`, `candidate_id`, `cover_letter`, `resume_url`,
`status` (`Submitted` | `Reviewed` | `Rejected`), `created_at` (the submission time), and
`updated_at`. Candidate listings add `job_title`, plus `job_company_name` and `job_status`
for display; employer listings add `candidate_email` (no other account data). Lists use the
shared `{items, page, page_size, total}` format with `page` and `page_size` parameters
(default 1 and 10, page size up to 100), newest first.

- **Validation:** `cover_letter` 20–1,000 characters (surrounding whitespace removed and not
  counted). `resume_url` may be omitted or `null`; otherwise it must be an absolute `http://`
  or `https://` URL with a host and no spaces, at most 2,048 characters. It is stored exactly
  as submitted (trimmed). A `status` in the submission body is ignored: new applications are
  always `Submitted`.
- **Duplicates:** one application per candidate and job. The service checks first, and the
  `uq_applications_job_id_candidate_id` constraint in PostgreSQL rejects concurrent
  duplicates; both cases return `409` "You have already applied for this job."
- **Closed jobs** accept no applications (`409` "This job is closed and no longer accepts
  applications."). Their applications are kept: candidates still see them (with
  `job_status: "Closed"`) and the owner can still list and review them. Reopening a job
  accepts applications again.
- **Status updates:** `PATCH /api/applications/{id}/status` with `{"status": "Reviewed"}`
  (or `Submitted`, `Rejected`; any change is allowed). Only `status` changes; other fields in
  the body are ignored.

```bash
curl -s -X POST http://localhost:8000/api/jobs/1/applications -H "Authorization: Bearer $CANDIDATE_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"cover_letter": "I have five years of experience with Python.", "resume_url": "https://example.com/cv.pdf"}'  # → 201
curl -s http://localhost:8000/api/me/applications -H "Authorization: Bearer $CANDIDATE_TOKEN"
curl -s http://localhost:8000/api/jobs/1/applications -H "Authorization: Bearer $EMPLOYER_TOKEN"
curl -s -X PATCH http://localhost:8000/api/applications/1/status -H "Authorization: Bearer $EMPLOYER_TOKEN" \
  -H 'Content-Type: application/json' -d '{"status": "Reviewed"}'                                     # → 200
```

**Frontend pages.**

| Path                             | Page                                     | Access                       |
| -------------------------------- | ---------------------------------------- | ---------------------------- |
| `/jobs/:id` (section)            | Apply for this job                       | candidates (visitors: login prompt) |
| `/applications`                  | Candidate applications dashboard         | candidates                   |
| `/employer/jobs/:id/applications`| Applicants list for an employer-owned job | employers (own jobs)         |

The job page of a published job shows an **Apply for this job** section: the form for
candidates, a **Log in to apply** prompt for visitors (returning to the job after login), and
nothing for employers. After submitting, the form is replaced by a confirmation with a link to
**My applications** (header link for candidates). There, each application shows the job title,
company, submission date, and status, and can be expanded to show the cover letter and résumé
link; closed jobs are marked and not linked (their pages are private to the employer). The
employer dashboard has an **Applicants** button per job; the applicants page shows each
applicant's email, submission date, cover letter, résumé link (opens in a new tab), and status,
with buttons to **Mark as reviewed**, **Reject**, or **Move back to submitted**.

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
- **jobs:** creation (201, published by default, whitespace trimmed, every field's limits and
  allowed values → 422 and boundary values accepted), editing, closing and reopening, role and
  ownership rules (candidate → 403, other employer → 403 with the job unchanged, guest → 401,
  unknown job → 404), invalid updates and ids → 422, public details of published jobs, closed
  jobs → 404 except for their owner (the close → owner list shows *Closed* → public 404 sequence)
  and public again after reopening, search by text, location, work mode, and employment type (case-insensitive, combined,
  closed jobs excluded), newest-first order, pagination without gaps or duplicates, invalid
  search parameters → 422, the employer list with closed jobs, and the OpenAPI documentation;
  the job service with in-memory doubles; the job repository's SQL (filters, `ILIKE` with
  escaped wildcards, order, limit/offset, employer list without a status filter);
- **applications:** submission (201, `Submitted` by default whatever is sent, trimmed cover
  letter, résumé URL stored as submitted, `null` allowed), duplicates → 409 with nothing stored,
  employers → 403, guests → 401, closed jobs → 409 and accepted again after reopening, unknown
  job → 404, 14 invalid bodies → 422 without echoing input (cover letter limits, `ftp:`,
  `javascript:`, relative, empty, spaced, and over-long URLs) and boundary values accepted; the
  candidate list (own applications only, job title/company/status, newest first, pagination,
  applications to closed jobs kept), the employer applicant list (email, cover letter, résumé
  link, owner only, closed jobs kept, unknown job → 404), status updates (owner only, candidate
  and other employer → 403, any status, nothing else changes, unknown → 404, invalid → 422,
  candidate sees the new status), invalid pagination → 422, and the OpenAPI documentation; the
  application service with in-memory doubles (including a duplicate that slips past the
  pre-check); the repository's SQL (joins, filters, order, paging, no password hash) and the
  translation of the unique constraint into a duplicate;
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
`/me`, stored Argon2id hashes, and accounts and tokens surviving an application restart), and
the job flows (search, filters, and pagination in SQL, literal `%`/`_`, edit timestamps,
closing a job with an existing application (public 404, owner still sees it as *Closed*), and jobs surviving an application restart), and
the application flows (submit → duplicate 409 → applicants with email → mark as reviewed →
candidate sees *Reviewed*, the unique constraint rejecting a duplicate that bypasses the
service check, applications kept and new ones refused after closing, and applications
surviving an application restart). They are skipped unless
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
expiry, and the header navigation for visitors and logged-in users. For jobs they cover the
job API functions (query strings, field mapping, response validation), job form validation
and URL search parameters, the listing page (results, search and filters in the URL, clearing,
empty and no-match states, pagination with focus on the results, retry after errors), the job
details page (closed jobs shown to their owner with the token, not found for the public,
editing only for the owner, return to the search, not found), the
employer dashboard (statuses, closing with confirmation, failure messages, pagination, notices,
session end on `401`, candidates and visitors kept out), and the create and edit forms
(validation and focus, trimmed request, API field errors, connection problems, other
employers' jobs, closed jobs). For applications they cover the application API functions,
form validation (cover letter limits, résumé URL rules), applying from the job page (success
with focus on the confirmation, validation and focus, duplicate and closed-job conflicts, API
field errors, connection problems, login prompt for visitors returning to the job, no form
for employers or closed jobs), the candidate dashboard (status, date, closed jobs not linked,
cover letter and résumé on request, empty state, pagination, retry, session end, employers
kept out), and the applicants page (email, cover letter, résumé link, marking as reviewed with
confirmation, failed changes, closed jobs, empty state, other employers' jobs, unknown jobs,
candidates kept out, never linking non-http résumé addresses).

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
17. Log in as the employer from step 9. → The header shows **Find jobs** and **My jobs**.
    Select **My jobs**. → "You have not posted any jobs yet" with **Post your first job**.
18. Select **Post a job** and **Publish job** without filling in anything. → A message under
    every field, focus on *Job title*. Enter a 10-character description. → "Description must be
    at least 30 characters."
19. Fill in a valid job (e.g. *Backend Engineer*, *Acme Corp*, *Ferrara*, *Hybrid*,
    *Full-time*, a description of a few sentences) and publish. → **My jobs** with "Job
    published" and the job marked *Published*.
20. Publish a second job (*Data Analyst*, *Globex*, *Bologna*, *Remote*, *Part-time*).
21. Log out and select **Find jobs**. → Both jobs, newest first, "Showing 1–2 of 2 jobs".
22. Search for `acme` (lower case). → Only *Backend Engineer*; the URL contains `?q=acme`.
    Select **Clear filters**, choose *Work mode: Remote*, and search. → Only *Data Analyst*.
    Select the browser's back button. → The previous search is shown again.
23. Open *Backend Engineer*. → The full description, company, location, work mode, employment
    type, and posting date. **Back to jobs** returns to the search.
24. Log in as the employer, open **My jobs**, and select **Edit** for *Data Analyst*. Change
    the title and save. → "Changes saved" and the new title.
25. Select **Close job** for *Data Analyst*. → "… is closed. It no longer appears in public
    search." and the status *Closed*. Open the job from **My jobs**. → "This job is closed …
    visible only to you". In a private window, **Find jobs** no longer lists it and its address
    (`/jobs/<id>`) shows "We could not find this job".
26. Log in as the candidate from step 15 and open <http://localhost:8080/employer/jobs>. →
    "This page is for employers"; the header has no **My jobs** link.
27. Run `docker compose restart backend` and reload **Find jobs**. → The published job is
    still listed.
28. With 11 or more published jobs (create more as the employer): **Find jobs** shows
    "Showing 1–10 of …" and **Next**; the second page shows the rest and focus moves to
    "Search results".
29. Responsive and keyboard checks of **Find jobs**, a job page, **My jobs**, and the job form
    at 320, 375, 768, and 1280 px. → No horizontal scrolling or overlap; filters stack on
    narrow screens; every control is reachable with a visible focus ring.
30. Log out, open a published job, and select **Log in to apply**. Log in as the candidate. →
    Back on the job page with the **Apply for this job** form.
31. Select **Submit application** with a 10-character cover letter and `example.com/cv` as the
    résumé link. → Messages under both fields; focus on *Cover letter*.
32. Enter a cover letter of at least 20 characters and `https://example.com/cv.pdf`, submit. →
    "Application submitted" with **View my applications**.
33. Reload the job page and submit again. → "You have already applied for this job".
34. Select **My applications** in the header. → The job with its company, "Applied on …", and
    *Submitted*; **Your application** shows the cover letter and résumé link.
35. Log in as the employer, open **My jobs**, and select **Applicants** for the job. → The
    candidate's email, cover letter, **View résumé** link, and *Submitted*.
36. Select **Mark as reviewed**. → "The application from … is marked as reviewed." and status
    *Reviewed*. Log in as the candidate again. → **My applications** shows *Reviewed*.
37. Run `docker compose restart backend` and reload **My applications**. → The application is
    still listed.
38. As the employer, close the job. → The applicants page still lists the application with a
    "This job is closed" notice. As a second candidate, the job no longer appears in **Find
    jobs**; a stale job page form returns "This job no longer accepts applications".
39. As the employer, open <http://localhost:8080/applications>; as the candidate, open
    `/employer/jobs/<id>/applications`. → "This page is for candidates" / "This page is for
    employers".
40. Responsive and keyboard checks of the apply form, **My applications**, and the applicants
    page at 320, 375, 768, and 1280 px. → No horizontal scrolling or overlap; status buttons
    wrap; every control, including **Your application**, is reachable with a visible focus ring.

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
- **Closed jobs are private to their owner.** A closed job is no longer public: its details
  return `404` to everyone except the employer who owns it, who can still view, edit, and
  reopen it. This matches the shared evaluation (criterion M3-07). `GET /api/jobs/{id}`
  identifies the owner through an optional bearer token.
- **Partial updates with an explicit allow-list.** `PATCH /api/jobs/{id}` accepts any subset of
  the editable fields, including `status` for closing and reopening; the service refuses any
  other field, so `employer_id` and timestamps cannot be changed through the API.
- **Bounded pagination.** `page_size` is limited to 100 and `page` to the PostgreSQL integer
  range to keep queries cheap; larger values return `422`. Sorting is fixed to newest first, as
  the SRS specifies; there are no other sort options.
- **Search with `ILIKE`.** Substring matching with escaped wildcards is simple and correct for
  the expected data size; it does not use an index (see the M3 record).
- **Search state in the URL** (frontend) instead of component state, so searches can be
  shared, bookmarked, and restored with the back button.
- **Application duplicates: check plus constraint.** The service refuses a second application
  before inserting, and the insert runs in a savepoint so that the PostgreSQL unique
  constraint turns a concurrent duplicate into the same `409` instead of a server error.
- **Application status changes are unrestricted** between `Submitted`, `Reviewed`, and
  `Rejected` (the SRS defines no workflow), so employers can correct mistakes.
- **Résumé URLs are validated but stored verbatim.** Pydantic's `HttpUrl` checks the syntax, but
  it would normalise the address (e.g. add a trailing slash), so the trimmed original is
  stored. The frontend also links only `http(s)` addresses, with `rel="noopener noreferrer"`.
- **Extra display fields.** Candidate listings include `job_company_name` and `job_status`
  besides the required `job_title` (the SRS allows additional non-sensitive fields), so the
  dashboard can show the company and avoid linking to closed (private) job pages.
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
  PageHeader, PageMessage, FormField/TextField/PasswordField/SelectField/TextAreaField,
  ChoiceGroup, Pagination, Spinner, StatusBadge with an `info` tone, LoadingState, icons) · `src/components/layout` (app shell) · `src/features` (feature
  components and their hooks, e.g. `features/auth`: provider, route and role guards, forms,
  validation, error messages, token storage; `features/jobs`: search form, job card and facts,
  job form, validation, URL search parameters, error messages; `features/applications`:
  application form and apply section, status labels and tones, résumé link, validation, error
  messages) · `src/pages` (route-level pages) · `src/api` (HTTP client
  and endpoint functions) · `src/types` (API contract types) · `src/hooks` (shared hooks,
  e.g. `useForm`) · `src/app` (providers and routing) · `src/test` (test utilities).
- **State and data fetching:** local state with focused custom hooks (e.g.
  `useServiceHealth`, `useForm`, and `useRemoteData`, which loads data for a key, cancels
  outdated requests, and offers a retry). Authentication state is shared through React context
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
- **States (UI-06):** loading ("Checking…", "Checking your login…", "Loading jobs…",
  "Publishing…", "Closing…", "Submitting…", "Marking as reviewed…"), success ("Welcome to
  JobBoard!", "Job published", "Changes saved", "… is closed", "Application submitted", "… is
  marked as reviewed"), empty ("No jobs match your search", "You have not posted any jobs
  yet", "You have not applied for any jobs yet", "No applications yet"), conflict ("You have
  already applied for this job", "This job no longer accepts applications"), validation, warning ("Your login has expired"), information ("This job is closed"),
  error (incorrect credentials, unreachable API, server problem, no permission — never with
  technical details, with **Try again** where useful), not-found, wrong account type, and an
  unexpected-error page.
- **Dependencies:** runtime — `react`, `react-dom`, `react-router`. Development — Vite,
  TypeScript, Vitest, jsdom, Testing Library, axe-core, ESLint (typescript-eslint,
  react-hooks, react-refresh, `eslint-plugin-jsx-a11y-x`), Prettier.
  `eslint-plugin-jsx-a11y-x` (eslint-community) is used because the original
  `eslint-plugin-jsx-a11y` does not support ESLint 10; TypeScript is kept at 6.0 because
  typescript-eslint does not yet support TypeScript 7.
