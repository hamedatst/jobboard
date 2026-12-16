# JobBoard

A small recruitment platform connecting employers and job seekers, built as a **layered
monolith** for the thesis experiment described in [`docs/SRS.md`](docs/SRS.md) and
[`docs/architecture-monolith.md`](docs/architecture-monolith.md).

> **Project status — Milestone M6 (UI/UX and frontend quality).** All functional SRS
> requirements and the seven required pages are implemented. M1 delivered the technology
> stack, PostgreSQL with the full schema, the health endpoint, and the frontend foundation; M2
> accounts and access; M3 job postings and search; M4 applications and review. M5 verified the
> whole application against the SRS: the evaluation scenarios as automated tests (in memory,
> against PostgreSQL, and against the running stack), an access-control matrix, outage
> recovery, architecture compliance checks, and the smoke-test procedure. M6 evaluates and
> refines the frontend against UI-01 – UI-13: a new start page, job pages with a two-column
> desktop layout, consistent dashboards and empty and error states, shared frontend modules
> instead of cross-feature imports, and a static style check (design tokens, CSS Modules,
> narrow-screen widths, overlap, colour contrast).
> Verification records and known limitations:
> [`docs/milestones/M1-local-startup.md`](docs/milestones/M1-local-startup.md),
> [`docs/milestones/M2-accounts-and-access.md`](docs/milestones/M2-accounts-and-access.md),
> [`docs/milestones/M3-job-postings-and-search.md`](docs/milestones/M3-job-postings-and-search.md),
> [`docs/milestones/M4-applications-and-review.md`](docs/milestones/M4-applications-and-review.md),
> [`docs/milestones/M5-integrated-functional-evaluation.md`](docs/milestones/M5-integrated-functional-evaluation.md)
> (with the SRS traceability matrix),
> [`docs/milestones/M6-ui-ux-and-frontend-quality.md`](docs/milestones/M6-ui-ux-and-frontend-quality.md)
> (UI-01 – UI-13 evaluation).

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

Compliance with these rules is checked automatically: `backend/tests/test_architecture.py`
verifies the allowed imports between layers, that route handlers never get a database session,
that there is one FastAPI application and no message broker, and that the API exposes exactly
the SRS endpoints. An ESLint rule keeps all browser-to-backend traffic in `src/api`.

```
.
├── docker-compose.yml        # db + backend + frontend
├── .env.example              # Compose configuration template
├── backend/
│   ├── app/                  # FastAPI application (layers above)
│   ├── migrations/           # Alembic environment and revisions
│   ├── scripts/start.sh      # container entry point: migrate, then serve
│   ├── tests/                # unit, PostgreSQL integration (integration/), end-to-end (e2e/)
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
The job and application endpoints (below) use these building blocks for roles and ownership.

**Frontend.**

- The token and its expiry time are stored in `localStorage` (`jobboard.session`), so a login
  survives reloads and is shared by tabs. The user object is never stored: on start-up the
  token is verified with `GET /api/auth/me`; a rejected token is discarded.
- Logging out (header or account page) removes the token and the user and opens the login
  page with a confirmation. Protected pages (**My account**, **My applications**, and the
  employer pages) redirect to the login page and return there after logging in. Logging out
  in one tab also logs out other tabs. When a protected API request is rejected with `401`,
  the session ends in the same way.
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
only when the search form is submitted. **Back to jobs** on a job page returns to the results
page and filters the job was opened from. This also works after logging in or registering
from that job page to apply: the login and registration pages pass the job page's state on
and restore it when they return to the job. Candidates who open employer pages see an explanation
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

| Suite                                   | Location                         | Needs                                | Command                         |
| --------------------------------------- | -------------------------------- | ------------------------------------ | ------------------------------- |
| Backend unit, API, and architecture     | `backend/tests/`                 | nothing (no database)                | `.venv/bin/pytest`              |
| PostgreSQL integration                  | `backend/tests/integration/`     | PostgreSQL, `TEST_DATABASE_URL`      | `.venv/bin/pytest -m integration` |
| End-to-end against the running stack    | `backend/tests/e2e/`             | Compose stack, `E2E_BASE_URL`        | `.venv/bin/pytest -m e2e`       |
| Frontend unit, component, and page      | `frontend/src/**/*.test.ts(x)`   | nothing                              | `npm test`                      |
| Frontend smoke test (manual, browser)   | [below](#frontend-smoke-test)    | Compose stack and a browser          | —                               |

The suites that need PostgreSQL or the stack are skipped, with a reason, when their
variable is not set.

### Complete verification from a fresh clone

```bash
cp .env.example .env                                  # optional; defaults work without it
docker compose up --build --detach --wait             # build and start; waits until healthy
docker compose ps                                     # all three services "healthy"

cd backend                                            # backend tools on the host
python3.12 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/ruff check . && .venv/bin/ruff format --check . && .venv/bin/mypy
.venv/bin/pytest                                      # unit tests (integration/e2e skipped)
docker compose exec db createdb -U jobboard jobboard_test   # once
TEST_DATABASE_URL=postgresql://jobboard:jobboard_local_dev@localhost:5432/jobboard_test \
  .venv/bin/pytest -m integration
E2E_BASE_URL=http://localhost:8080 \
E2E_RESTART_COMMAND="docker compose restart backend" \
E2E_DB_STOP_COMMAND="docker compose stop db" \
E2E_DB_START_COMMAND="docker compose start db" \
  .venv/bin/pytest -m e2e

cd ../frontend
npm ci
npm run check                                         # typecheck, lint, format, tests, build
```

Then follow the [frontend smoke test](#frontend-smoke-test). The commands assume the default
`POSTGRES_*` values; substitute yours if you changed them.

### Backend (from `backend/`)

```bash
.venv/bin/ruff check . && .venv/bin/ruff format --check .   # lint + formatting
.venv/bin/mypy                                              # strict type checking
.venv/bin/pytest                                            # unit tests
```

The unit tests need no database (API tests use in-memory stores and a cheap Argon2
configuration). They cover:

- **SRS evaluation scenarios** (`tests/scenarios.py`, run by `test_evaluation_scenarios.py`):
  registration and login for both roles, publishing a valid job, finding it with search and
  filters, applying, persistence across a backend restart, duplicate applications rejected,
  candidates unable to publish, employers unable to change other employers' jobs, viewing
  applicants and marking one *Reviewed*, the candidate seeing the new status, closed jobs
  refusing applications, the health check, and recovery after a database outage. The same
  scenarios also run against PostgreSQL and against the running stack (below).
- **Access control** (`test_access_control.py`): a matrix of every endpoint requested by a
  guest, the candidate who applied, another candidate, the employer who owns the job, and
  another employer (expected 200/201/401/403/404/409); candidates see only their own
  applications; refused changes leave the data unchanged; every endpoint has rules.
- **Database outages** (`test_database_outage.py`): every endpoint answers `503` without
  details while PostgreSQL is unreachable.
- **Architecture** (`test_architecture.py`): layer import rules (routes never use
  repositories, sessions, or SQL; services are independent of HTTP and SQL; repositories and
  domain types do not depend on higher layers), one FastAPI application, no message brokers,
  and an API that exposes exactly the 13 SRS endpoints.
- **Health:** 200/503, recovery, no leaked details, a time limit when the server never answers
  (this test binds a local port and is skipped where that is not permitted).
- **Authentication:** registration (201, no password data in responses, case-insensitive
  duplicates → 409, invalid input → 422 without echoing it), login (token shape and expiry,
  case-insensitive email, identical 401 for wrong passwords and unknown emails), `/me`
  (missing, malformed, expired, forged, other-scheme tokens, and deleted accounts → 401),
  client-side logout semantics, a generic JSON 500; Argon2id hashing, token verification
  (tampering, `alg: none`, other algorithms, missing claims), and the auth service and user
  repository.
- **Jobs:** creation (published by default, trimmed, every field's limits → 422), editing,
  closing and reopening, role and ownership rules, closed jobs → 404 except for their owner,
  search by text, location, work mode, and employment type (case-insensitive, combined),
  newest-first order, pagination without gaps or duplicates, invalid parameters → 422, the
  employer list with closed jobs; the job service and the repository's SQL.
- **Applications:** submission (always *Submitted*, trimmed cover letter, résumé URL stored as
  submitted), duplicates → 409, employers → 403, closed jobs → 409, 14 invalid bodies → 422;
  the candidate and applicant lists (fields, ownership, closed jobs kept, newest first,
  pagination); status updates (owner only, any status, nothing else changes); the
  application service (including a duplicate that slips past the pre-check) and the
  repository's SQL and unique-constraint translation.
- **Schema and configuration:** a drift check that renders the Alembic migrations offline and
  compares them with the ORM model DDL; settings validation.

### PostgreSQL integration tests (`-m integration`)

They apply the real migrations to a dedicated database and check the live schema against the
models, constraints (case-insensitive email, one application per job and candidate, foreign
keys, allowed values), defaults and time zones, and the health endpoint. They also run the
account, job, and application flows against PostgreSQL: case-insensitive lookups, the
unique-index and unique-constraint race paths, search and pagination in SQL with literal
`%`/`_`, edit timestamps, closing jobs with applications, and data surviving an application
restart. Finally they run the **SRS evaluation scenarios** (`test_evaluation_scenarios.py`).
For the outage scenario, the test makes PostgreSQL refuse connections to the test database
and terminates the open ones, then allows connections again. This checks that the same
running application answers `503` and then recovers without data loss.

They are skipped unless `TEST_DATABASE_URL` is set, and they refuse to run unless the
database name ends in `_test`, because they reset the schema. The role needs to own the test
database and be able to connect to the `postgres` maintenance database (the Compose
`POSTGRES_USER` can):

```bash
docker compose up -d db
docker compose exec db createdb -U jobboard jobboard_test
TEST_DATABASE_URL=postgresql://jobboard:jobboard_local_dev@localhost:5432/jobboard_test \
  .venv/bin/pytest -m integration
```

### End-to-end tests against the running stack (`-m e2e`)

These run the same SRS evaluation scenarios over real HTTP against the Compose stack. They
also check that nginx serves every page with its security headers and passes `/api` through.
Point `E2E_BASE_URL` at the frontend so requests go through the reverse proxy. Each run
registers new, uniquely named accounts and jobs, so it also works on a database with data;
use a disposable stack if you do not want to keep them. The restart and outage scenarios run
the given commands from the repository root. They restart the backend and stop PostgreSQL for
a few seconds, and are skipped when their variables are not set:

```bash
docker compose up --build --detach --wait
cd backend
E2E_BASE_URL=http://localhost:8080 \
E2E_RESTART_COMMAND="docker compose restart backend" \
E2E_DB_STOP_COMMAND="docker compose stop db" \
E2E_DB_START_COMMAND="docker compose start db" \
  .venv/bin/pytest -m e2e -v
```

### Frontend (from `frontend/`)

```bash
npm ci
npm run typecheck      # TypeScript project build (strict)
npm run lint           # ESLint: typescript-eslint strict, React hooks, jsx-a11y rules
npm run lint:styles    # static style check (tokens, CSS Modules, 320 px widths, overlap, contrast)
npm run format:check   # Prettier
npm test               # Vitest + Testing Library + axe-core (jsdom)
npm run build          # production build into dist/
npm run check          # all of the above in sequence
```

The tests mock `fetch` and render pages through the real router. They cover:

- **Foundation:** the service status panel (loading, success, warning, error), the API client's
  error handling, routing (home, 404, crash fallback), focus management, and an axe-core
  accessibility check of each page. The start page: the quick search opens the listings
  with the search in the URL, the next steps shown to visitors, candidates, and employers,
  and the account type preselected from **Create a candidate/employer account**. Page
  structure (`app/pageStructure.test.tsx`): when part of a page fails to load, the page keeps
  a single `h1` and its title, and the failure is announced with **Try again**; pages that
  are loading already have their `h1` and title; each outcome of the edit page has its own
  title; a session that ends while an employer page loads leads to the login page. Keyboard
  focus after actions that replace the control used (`app/keyboardFocus.test.tsx`): status
  changes, closing a job, a new search, dashboard pagination, and **Try again**.
- **Accounts:** the auth API functions (requests, Bearer header, response validation),
  validation rules, token storage, the login and registration pages (validation messages and
  focus, progress, 401/409/422/network/server errors without technical details, automatic
  login after registration, return to the requested page), the account page, session restore
  (rejected token, unreachable API with retry), logout from the header and account page and
  in another tab, token expiry, and the header navigation per role.
- **Jobs:** the job API functions, form validation, URL search parameters, the listing page
  (search and filters in the URL, empty and no-match states, pagination with focus, retry),
  job details (closed jobs only for their owner, editing only for the owner), returning
  from a job to the same results page and filters, also after logging in or registering
  there to apply (`ReturnToSearch.test.tsx`), the employer
  dashboard (statuses, closing, failures, pagination, session end on `401`, other roles kept
  out), and the create and edit forms (validation and focus, API field errors, connection
  problems, other employers' jobs).
- **Applications:** the application API functions and validation, applying from the job page
  (success and focus, duplicate and closed-job conflicts, API field errors, connection
  problems, login prompt for visitors, no form for employers or closed jobs), the candidate
  dashboard (status, date, closed jobs, cover letter and résumé, empty state, pagination,
  retry, session end, employers kept out), and the applicants page (email, cover letter,
  résumé link, marking as reviewed, failures, closed jobs, empty state, other employers'
  jobs, candidates kept out, never linking non-http résumé addresses).

ESLint also enforces the frontend's side of the architecture: only `src/api/client.ts` may
call `fetch` (or `XMLHttpRequest`, `WebSocket`, `EventSource`), so all backend access goes
through the documented API functions in `src/api`.

`npm run lint:styles` runs `scripts/check-styles.ts` (Node's built-in TypeScript support, no
dependencies). jsdom has no layout engine and Vitest stubs CSS Modules, so these checks cover
what the tests cannot see:

- every `var(--…)` names a token from `src/styles/tokens.css`, and colours are written only
  there;
- every `styles.name` used in a component exists in its stylesheet, and no class is unused;
- outside media queries, no `width`, `min-width`, or flex basis exceeds 288 px (the content
  width at 320 px), so nothing forces horizontal scrolling;
- the body sets `overflow-wrap: anywhere` and nothing overrides it, so long emails, titles,
  and URLs break instead of widening the page; `white-space: nowrap` only in reviewed places
  (status badges, visually hidden text);
- `position: absolute`/`fixed` only in three reviewed places (skip link, visually hidden
  text, the job card's stretched link), so no control is laid over another;
- 32 foreground/background token pairs meet WCAG AA contrast (4.5:1 for text, 3:1 for
  borders and the focus ring). `node scripts/check-styles.ts --verbose` prints the ratios.

Page layout itself (overflow, overlap, wrapping) can only be confirmed in a browser: see smoke
test steps 47–50.

## Frontend smoke test

A repeatable manual procedure for the complete application in a browser. It covers the guest,
candidate, and employer workflows, every SRS evaluation scenario, persistence, recovery from a
database outage, pagination with a return to the search after logging in, and responsive and
keyboard checks. Each step gives the expected result
after "→". Record the result of each step (pass or fail, with notes). The M5 record
([`docs/milestones/M5-integrated-functional-evaluation.md`](docs/milestones/M5-integrated-functional-evaluation.md))
has a results table.

**Preparation.**

- Start from an empty database so that the results are repeatable. This **deletes all
  stored data**: `docker compose down -v && docker compose up --build --detach --wait`.
- Use a current desktop browser. When a step switches accounts, log out first or use a
  separate private window per account. Section H needs two windows at the same time.
- Use this test data:

| Item                  | Value                                                                                |
| --------------------- | ------------------------------------------------------------------------------------ |
| Password (every user) | `smoke-test-pass`                                                                    |
| Employers             | `employer1@example.com`, `employer2@example.com`                                     |
| Candidates            | `candidate1@example.com` … `candidate4@example.com`                                   |
| Job A                 | *Backend Engineer*, *Acme Corp*, *Ferrara*, *Hybrid*, *Full-time*                    |
| Job B                 | *Data Analyst*, *Globex*, *Bologna*, *Remote*, *Part-time*                           |
| Job description       | `Build and maintain the services behind our recruitment platform with a small team.` |
| Cover letter          | `I have five years of experience with Python and PostgreSQL.`                        |
| Résumé link           | `https://example.com/cv.pdf`                                                         |

**A. Start page and navigation (guest)**

1. Open <http://localhost:8080>. → Header with the **JobBoard** brand, **Find jobs**,
   **Log in**, and **Create account**; heading "Find your next job or your next hire" with a
   job search (*Job title or company*, *Location*, **Search jobs**); cards **For candidates**
   and **For employers**; a **Service status** card with *API: Operational*, *Database:
   Operational*, and "All services are operational. Last checked at …". Search for
   `engineer`. → **Find jobs** opens with `?q=engineer` in the address and the text in the
   search form.
2. Open <http://localhost:8080/does-not-exist> and reload it. → "Page not found" (also after
   reloading); **Go to the home page** returns to the start page.
3. Reload the start page and press <kbd>Tab</kbd>. → "Skip to main content" appears with a
   visible focus ring; <kbd>Enter</kbd> moves focus to the main content.

**B. Accounts**

4. Select **Create account**, then the **Create account** button without filling in anything.
   → Messages under *Account type*, *Email address*, and *Password*; focus on the first
   account type option. Enter a password of 7 characters. → "This password is too short."
5. Register `employer1@example.com` as **Employer** (or start from **Create an employer
   account** on the start page, which selects *Employer* for you). → "Creating account…", then **My
   account** with "Welcome to JobBoard!", the email, *Account type: Employer*, and *Login
   expires* about 60 minutes ahead. The header shows **Find jobs**, **My jobs**, **My
   account**, and **Log out**.
6. Reload the page. → Still on **My account**.
7. Select **Log out**. → Login page with "You have logged out"; the header shows **Log in**
   and **Create account**. Open <http://localhost:8080/account>. → Login page with "Log in to
   continue".
8. Register `EMPLOYER1@example.com` (any account type). → "An account with this email address
   already exists…" under the email field.
9. Log in as `employer1@example.com` with a wrong password. → "Incorrect email address or
   password". Log in with the correct password. → **My account**, the page that required the
   login.
10. Open <http://localhost:8080/account> in a second tab, log out in the first tab, and switch
    back. → The second tab shows the login page.
11. Register `employer2@example.com` (**Employer**), `candidate1@example.com` and
    `candidate2@example.com` (**Candidate**), logging out after each. → *Account type* shows
    the chosen type each time. Candidates see **My applications** in the header, not **My
    jobs**.

**C. Job management (employer1)**

12. Log in as employer1 and select **My jobs**. → "You have not posted any jobs yet" with
    **Post your first job**.
13. Select **Post a job**, then **Publish job** without filling in anything. → A message under
    every field; focus on *Job title*. Enter a description of 10 characters. → "Description
    must be at least 30 characters."
14. Publish job A. → **My jobs** with "Job published" and job A marked *Published*.
15. Publish job B. Select **Edit** for it, change the title to *Senior Data Analyst*, and save.
    → "Changes saved" and the new title.

**D. Public search (guest)**

16. Log out and select **Find jobs**. → Both jobs, newest first (*Senior Data Analyst* first),
    and "Showing 1–2 of 2 jobs".
17. Search for `acme` (lower case). → Only *Backend Engineer*; the address contains `q=acme`.
    Select **Clear filters**, choose *Work mode: Remote*, and select **Search jobs**. → Only
    *Senior Data Analyst*. Clear the filters again and search for location `FERRARA`. → Only
    *Backend Engineer*. Select the browser's back button. → The previous search again.
18. Open *Backend Engineer*. → The full description, company, location, work mode, employment
    type, and posting date, and an **Apply for this job** section with **Log in to apply** and
    **Create an account** (beside the description on wide screens, below it on narrow ones).
    **Back to jobs** returns to the search. As employer1, the same page shows **Manage this
    job** with **Edit job** and **View applicants** instead.

**E. Applying (candidate1)**

19. On *Backend Engineer*, select **Log in to apply** and log in as candidate1. → Back on the
    job page with the application form.
20. Select **Submit application** with a cover letter of 10 characters and `example.com/cv` as
    the résumé link. → Messages under both fields; focus on *Cover letter*.
21. Enter the cover letter and résumé link from the test data and submit. → "Submitting…",
    then "Application submitted" with **View my applications**.
22. Reload the job page and submit the form again. → "You have already applied for this job".
23. Select **My applications** in the header. → *Backend Engineer*, *Acme Corp*, "Applied on
    …", and the status *Submitted*; **Your application** shows the cover letter and résumé
    link.
24. Open <http://localhost:8080/employer/jobs> and <http://localhost:8080/employer/jobs/new>.
    → "This page is for employers" on both.

**F. Review (employer1) and tracking (candidate1)**

25. Log in as employer1, open **My jobs**, and select **Applicants** for *Backend Engineer*. →
    candidate1's email, "Applied on …", the cover letter, a **View résumé** link that opens in
    a new tab, and *Submitted*.
26. Select **Mark as reviewed**. → "The application from candidate1@example.com is marked as
    reviewed." and the status *Reviewed*.
27. Log in as candidate1 and open **My applications**. → *Backend Engineer* shows *Reviewed*.

**G. Ownership and roles (employer2)**

28. Log in as employer2 and open *Backend Engineer* from **Find jobs**. Note its id in the
    address (`/jobs/<id>`). → No **Edit** button. Open `/employer/jobs/<id>/edit`. → "You can
    only edit your own jobs". Open `/employer/jobs/<id>/applications`. → "You can only view
    applicants for your own jobs". **My jobs** shows "You have not posted any jobs yet".
29. Open <http://localhost:8080/applications>. → "This page is for candidates".

**H. Closing a job and keeping its applications**

30. Log in as candidate2, open *Senior Data Analyst*, and apply. → "Application submitted".
31. In a second window, log in as candidate1 and open *Senior Data Analyst*. Leave the
    application form open without submitting it.
32. Log in as employer1 in the first window, open **My jobs**, and select **Close job** for
    *Senior Data Analyst*. → "“Senior Data Analyst” is closed. It no longer appears in public
    search." and the status *Closed*.
33. In candidate1's window, enter a cover letter and submit. → "This job no longer accepts
    applications".
34. As employer1, select **Applicants** for *Senior Data Analyst*. → A "This job is closed"
    notice and candidate2's application, still listed. Open the job from **My jobs**. → "This
    job is closed", with a note that its page is visible only to you.
35. As a guest, open **Find jobs**. → Only *Backend Engineer*. Open `/jobs/<id>` of the closed
    job. → "We could not find this job".
36. Log in as candidate2 and open **My applications**. → *Senior Data Analyst* (not a link)
    with "This job is now closed" and the status *Submitted*.

**I. Pagination and returning to the search**

37. Publish 11 more jobs for employer1 through the API (from any terminal):

    ```bash
    TOKEN=$(curl -s -X POST http://localhost:8080/api/auth/login -H 'Content-Type: application/json' \
      -d '{"email": "employer1@example.com", "password": "smoke-test-pass"}' \
      | python3 -c 'import json,sys; print(json.load(sys.stdin)["access_token"])')
    for i in $(seq 1 11); do
      curl -s -o /dev/null -w '%{http_code} ' -X POST http://localhost:8080/api/jobs \
        -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
        -d "{\"title\": \"Pagination Test $i\", \"company_name\": \"Initech\", \"location\": \"Ferrara\",
             \"work_mode\": \"Remote\", \"employment_type\": \"Full-time\",
             \"description\": \"Build and maintain the services behind our recruitment platform.\"}"
    done
    ```

    → `201` printed 11 times.
38. As a guest, open **Find jobs** and search for `pagination` with location `ferrara`,
    *Work mode: Remote*, and *Employment type: Full-time*. → "Showing 1–10 of 11 jobs" and
    **Next**. Select **Next**. → "Showing 11–11 of 11 jobs", "Page 2 of 2", and focus on
    "Search results"; the address contains `page=2` and all four filters.
39. Open *Pagination Test 1*, select **Create an account** in **Apply for this job**, and
    register `candidate3@example.com` as **Candidate**. → Back on *Pagination Test 1*, logged
    in, with the application form.
40. Select **Back to jobs**. → Page 2 of the same search: "Showing 11–11 of 11 jobs" and the
    search form still filled in with `pagination`, `ferrara`, *Remote*, and *Full-time*.
    Repeat steps 38–40 after logging out, this time with **Log in to apply**, either logging
    in as candidate3 or choosing **Create an account** on the login page (with
    `candidate4@example.com`). → The same results.

**J. Persistence**

41. Run `docker compose restart backend` and reload **My applications** as candidate1. → The
    application to *Backend Engineer* is still listed as *Reviewed*; you are still logged in.
42. Run `docker compose down`, then `docker compose up --detach --wait` (new containers, same
    volume). Reload the page. → Still logged in; accounts, jobs (**Find jobs**, **My jobs**),
    applications, and statuses are unchanged.

**K. Database outage and recovery**

43. Run `docker compose stop db`. On the start page, select **Check again**. → *Database:
    Unavailable* and a "Database unavailable" warning; *API* stays *Operational*.
44. Open **Find jobs**. → "Something went wrong on our side" with **Try again**. Reload **My
    applications**. → "We could not confirm your login" with **Try again** and **Go to login**
    (the login is kept).
45. Run `docker compose start db`, wait about 5 seconds, and select **Try again** on both
    pages. → The jobs and the application appear again, unchanged. **Check again** on the start
    page shows both services *Operational*. As employer1, publish another job. → "Job
    published".
46. Run `docker compose stop backend` and select **Check again** on the start page. → *API:
    Unavailable*, *Database: Unknown*, and an "API unreachable" message. Run
    `docker compose start backend`.

**L. Responsive layout, keyboard, and accessibility**

47. In the browser's device toolbar, check widths of 320, 375, 768, and 1280 px for: the start
    page, **Find jobs**, a job page with the application form, **Log in**, **Create account**,
    **My applications**, **My jobs**, the job form, and an applicants page. → No horizontal page
    scrolling and no overlapping or clipped content at any width, also with a long email
    address (e.g. on **My account** and in an applicant's confirmation) or a long job title.
    Expected layouts:
    - **320 and 375 px:** one column. The header links wrap below the brand; the start page's
      search fields stack above a full-width **Search jobs** button; the search filters stack;
      on a job page the application form follows the description; dashboard actions sit
      below each item and wrap. On **Log in** and **Create account**, the **Show password**
      button sits next to the password field.
    - **768 px:** the start page's search is one row and its two cards sit side by side; the
      search filters form two columns; on **My jobs**, each job's actions sit to its right.
    - **1280 px:** the search filters form one row; on a job page the **Apply for this job**
      (or **Manage this job**) card sits to the right of the description.
48. Go through the same pages with the keyboard only. → Every link, field, button, account type
    option (arrow keys), **Show password**, and **Your application** can be reached and used,
    always with a visible focus ring. After **Next page** on a dashboard, a new search, **Try
    again**, closing a job, or changing an application's status, focus stays on the page (on
    the list heading, the results heading, the same button, or the application's heading)
    instead of returning to the top of the document.
49. Spot-check with a screen reader (VoiceOver or NVDA). → Field errors are read together
    with their fields; "Application submitted" and status change confirmations are announced.
50. Optional: run axe DevTools or the Lighthouse accessibility audit on the same pages. → No
    violations.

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
- **One scenario suite, three targets (M5).** The SRS evaluation scenarios are written once
  (`backend/tests/scenarios.py`) against the HTTP API and an interface with three operations:
  restart the backend, stop the database, start the database. They run in memory on every
  test run, against PostgreSQL in the integration tests, and against the live Compose stack in
  the end-to-end tests, so the checks that run without Docker are the same checks that the
  stack must pass.
- **Realistic outage simulation without Docker (M5).** The PostgreSQL integration tests make
  the database refuse new connections (`ALTER DATABASE … ALLOW_CONNECTIONS false`) and
  terminate the open ones. The running application then sees what it would see if the
  server went away, which tests the `503` mapping and the `pool_pre_ping` recovery on the
  same application instance.
- **Architecture rules as tests (M5).** Layer boundaries are enforced by an AST-based import
  test and an ESLint rule rather than by convention only, so a violation fails the build.
- **Unique-violation safety net.** Registration checks for an existing email first and inserts
  inside a savepoint; if a concurrent request wins, the `lower(email)` unique index rejects the
  insert and the repository reports the same `409`.

- **Shared frontend modules instead of cross-feature imports (M6).** Formatting, request-error
  messages, pagination, and load-failure components moved from `features/jobs` to `src/lib`
  and `src/components`. Three copies of the 422 field mapping and of the "unreachable" and
  "server problem" messages became one (`lib/requestErrors.ts`). Three copies of the "end
  the session on 401" effect became `useSessionData`, which the edit page and the applicants
  page now use too, so an expired login there leads to the login page instead of a generic
  error. The two copies of the row-action logic on **My jobs** and the applicants page
  became `useSessionAction` and `ActionFeedback`.
- **Page-level versus in-page failures (M6).** A page that could not load at all shows a
  full-page message with the page's `h1` (`PageLoadFailure`). When only the content below the
  page header fails (search results, dashboards, applicants), the header and its `h1` stay,
  and the failure appears in place as an announced panel with **Try again**
  (`SectionLoadFailure`). This keeps a single `h1` per page and a stable document title.
  While a whole page loads, `PageLoading` already provides its (visually hidden) `h1` and
  title.
- **Keyboard focus is never dropped (M6).** Buttons of a change being saved are marked
  `aria-disabled` instead of `disabled`, which would push focus back to the start of the
  document. When the control that was used disappears (pagination, **Try again**, a new
  search, a status change), focus moves to the heading of the content that replaces it
  (`useFocusAfterChange`).
- **Static style check instead of a CSS linter dependency (M6).** The rules that matter here
  (tokens only, CSS Module classes in sync, no fixed widths over 288 px, no overlaid
  controls, contrast of the token pairs) fit in one dependency-free TypeScript script, run
  with Node's built-in type stripping and type-checked like the rest of the code.

## Frontend design conventions

- **Design approach (UI-01, UI-02, UI-10):** a light, neutral interface with one brand blue,
  white cards on a grey-blue page background, and the system font stack (no web-font
  download, native rendering on every platform). Plain CSS Modules co-located with their
  components, driven by design tokens in `src/styles/tokens.css`: colour palette with status
  tones, type scale (including a fluid display size for the start page), spacing scale,
  radii, elevation, control height, and focus ring. No CSS framework or component library:
  the seven pages need a small set of components, and CSS Modules keep styles scoped and
  type-free without a build plugin or runtime cost. `npm run lint:styles` keeps the
  convention honest (tokens only, no unused or missing classes, contrast).
- **Visual language:** each page starts with the same header (`PageHeader`: title,
  description, main action such as **Post a job**); detail pages add a **Back to …** link
  (`BackLink`). Lists on dashboards use `ListSection` (title with total count), `ItemList`, and
  `ItemCard`. Empty and failed states use `StatePanel` (icon, title, explanation, next step);
  outcomes of changes on a list use `ActionFeedback`; form-level problems use `Alert`; statuses use `StatusBadge` (text + icon + tone:
  *Published*, *Closed*, *Submitted*, *Reviewed*, *Rejected*, *Operational*). Buttons have
  three variants: `primary` (the main action), `secondary`, and `danger` (outlined, for
  **Reject**). Job cards and job pages show a decorative company initial
  (`CompanyAvatar`, hidden from screen readers).
- **Layout:** mobile-first single column, widened at 40, 48, and 64 rem: search filters in
  two columns and then one row, dashboard actions beside each item, and on job pages the
  description beside the **Apply for this job** or **Manage this job** card. The header
  wraps its links below the brand on narrow screens instead of hiding them in a menu, so
  every destination stays one click away at every width.
- **Organisation (UI-08, UI-09):**
  - `src/components/ui`: reusable presentational components (Button, ButtonLink, Card,
    PageHeader, PageMessage, BackLink, ListSection/ItemList/ItemCard, StatePanel, Alert,
    FormErrorAlert, ActionFeedback, StatusBadge, LoadingState, Spinner, Pagination, the form
    fields, and icons).
  - `src/components/layout`: the app shell (header, `HeaderNav` link groups, footer, skip
    link, container).
  - `src/components/feedback`: `PageLoading`, `PageLoadFailure`, and `SectionLoadFailure`.
  - `src/features`: feature components, hooks, and rules. `auth`: provider, route and role
    guards, forms, validation, messages, token storage, `useSessionData`, and
    `useSessionAction`. `jobs`: search
    forms, job cards, job form, validation, URL search parameters, and messages.
    `applications`: application form, apply section, candidate and applicant cards, status
    labels and badges. `home` and `service-status`.
  - `src/pages`: route-level pages that compose features.
  - `src/lib`: framework-free helpers shared across features: formatting, request-error
    messages and status checks, pagination, `classNames`, and type guards (`isRecord`,
    `isOneOf`).
  - Also: `src/api` (HTTP client and endpoint functions), `src/types` (API contract types),
    `src/hooks` (`useForm`, `useRemoteData`, `usePageParam`, `useDocumentTitle`,
    `useFocusOnNavigation`, `useFocusAfterChange`), `src/app` (providers and routes), and `src/test` (test
    utilities).
  - Features do not import each other's internals except the auth session.
- **State and data fetching:** local state with focused custom hooks. `useRemoteData` loads
  data for a key, cancels outdated requests, and offers a retry. `useSessionData` adds the
  access token and ends the session on HTTP 401; `useSessionAction` does the same for a
  change to one list item (one at a time, confirmation or failure). `useForm` handles
  validation and submission, `useServiceHealth` the status checks. Authentication state is shared through
  React context (`AuthProvider`, `useAuth`) as an explicit state machine: `restoring` →
  `authenticated` / `anonymous` / `unverified`. The job search lives in the URL. No global
  state library is needed. API responses are validated with type guards, without type
  assertions.
- **Forms:** `useForm` validates on submit, then re-validates as the user types, moves focus to
  the first invalid field, and keeps the submit button enabled (repeated submissions are
  ignored while one is in progress) so focus is never lost. Fields link their hint and error
  through `aria-describedby` and mark errors with `aria-invalid` (for the account type, the
  error is linked to the group and to each option); form-level problems use an
  `role="alert"` message. Client-side rules mirror the API's, which stays authoritative.
- **Accessibility (UI-07):**
  - Structure: semantic landmarks, a skip link, a single `h1` per page (also in loading,
    empty, and error states), and document titles that match the content shown.
  - Keyboard and focus: focus moves to the main content after navigation, and to the heading
    of new content when the control that was used disappears; busy buttons stay focusable.
    Every control has a visible focus ring (whole cards for job results and account types),
    and controls are at least 44 px high.
  - Status is conveyed by text and icon, never by colour alone. Confirmations go to a polite
    live region, and failures that replace content use `role="alert"`. A confirmation carried
    over from the previous page (e.g. "Job published") is present when the page opens, so
    some screen readers read it only when it is reached, and it reappears after a reload
    (see the M6 record's known limitations).
  - Contrast: text pairs are at least 4.5:1, borders and the focus ring at least 3:1
    (checked).
  - `prefers-reduced-motion` support.
- **States (UI-06):**
  - Loading: "Checking…", "Checking your login…", "Loading jobs…", "Publishing…",
    "Closing…", "Submitting…", "Marking as reviewed…".
  - Success: "Welcome to JobBoard!", "Job published", "Changes saved", "… is closed",
    "Application submitted", "… is marked as reviewed".
  - Empty: "No jobs match your search", "You have not posted any jobs yet", "You have not
    applied for any jobs yet", "No applications yet".
  - Conflict: "You have already applied for this job", "This job no longer accepts
    applications".
  - Validation messages, a warning ("Your login has expired"), and information ("This job is
    closed").
  - Errors: incorrect credentials, unreachable API, server problem, no permission. They never
    show technical details and offer **Try again** where useful.
  - Not found, wrong account type, and an unexpected-error page.
- **Dependencies:** runtime: `react`, `react-dom`, `react-router`. Development: Vite,
  TypeScript, Vitest, jsdom, Testing Library, axe-core, ESLint (typescript-eslint,
  react-hooks, react-refresh, `eslint-plugin-jsx-a11y-x`), and Prettier. M6 added no
  dependencies: the style check uses only Node's standard library.
  `eslint-plugin-jsx-a11y-x` (eslint-community) is used because the original
  `eslint-plugin-jsx-a11y` does not support ESLint 10; TypeScript is kept at 6.0 because
  typescript-eslint does not yet support TypeScript 7.
