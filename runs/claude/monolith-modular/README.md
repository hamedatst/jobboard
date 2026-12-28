# JobBoard — Modular Monolith

JobBoard is a small recruitment platform that connects employers and job seekers.
It is implemented according to [`docs/SRS.md`](docs/SRS.md) (SRS v1.0) in the
modular monolith style defined in
[`docs/architecture-modular-monolith.md`](docs/architecture-modular-monolith.md).

> **Milestone status — M6 (UI/UX and frontend quality).** All functional
> requirements of the SRS are implemented: M1 (Docker Compose, PostgreSQL, migrations,
> health endpoint, frontend shell with service status), M2 (registration, login, access
> tokens, logout, route guard), M3 (job creation, editing, closing and reopening, the
> employer's job list, public search with filters and pagination) and M4 (applications,
> duplicate prevention, candidate tracking, applicant review with status updates). M5
> verified the complete application against the SRS and the architecture specification
> and added integrated tests (evaluation scenarios, authorization matrix, API contract,
> database outage and recovery, persistence across restarts, observed table ownership,
> UI workflows), the scripted recovery and persistence checks and the requirement
> traceability matrix [`docs/srs-verification.md`](docs/srs-verification.md).
> M6 evaluated and refined the frontend against UI-01 to UI-13: a shared surface and
> type scale in the design tokens, shared field, list and action-state building blocks,
> loading placeholders, a home page that explains both workflows, automated contrast and
> responsive-layout checks, Prettier, and the design documentation
> [`docs/frontend-design.md`](docs/frontend-design.md).
> Milestone reports: [`M1`](docs/milestones/M1-local-startup.md),
> [`M2`](docs/milestones/M2-accounts-and-access.md),
> [`M3`](docs/milestones/M3-job-postings-and-search.md),
> [`M4`](docs/milestones/M4-applications-and-review.md),
> [`M5`](docs/milestones/M5-integrated-functional-evaluation.md),
> [`M6`](docs/milestones/M6-ui-ux-frontend-quality.md).

## Contents

- [Technology stack](#technology-stack)
- [Repository layout](#repository-layout)
- [Quick start with Docker Compose](#quick-start-with-docker-compose)
- [Configuration](#configuration)
- [Database initialization and persistence](#database-initialization-and-persistence)
- [Health endpoint](#health-endpoint)
- [Accounts and authentication](#accounts-and-authentication)
- [Job postings and search](#job-postings-and-search)
- [Applications and review](#applications-and-review)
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
│   ├── shared/               # small technical kernel: settings, database, errors, pagination
│   ├── identity/             # module: users, registration, login, tokens
│   ├── jobs/                 # module: job postings, search
│   ├── applications/         # module: job applications, review
│   ├── migrations/           # Alembic environment and revisions (users, jobs, applications)
│   ├── tests/                # pytest suite
│   ├── alembic.ini
│   ├── docker-entrypoint.sh  # applies migrations, then starts uvicorn
│   ├── Dockerfile            # targets: runtime (default) and test
│   ├── pyproject.toml        # ruff, mypy and pytest configuration
│   └── requirements*.txt     # pinned dependencies
├── frontend/
│   ├── src/
│   │   ├── api/              # HTTP client, response decoding, account, job and application endpoints
│   │   ├── app/              # router and route table
│   │   ├── auth/             # session state (AuthProvider), route guard, validation
│   │   ├── applications/     # application feature logic: form validation, paths, options, messages
│   │   ├── components/       # layout, ui, forms, feedback, navigation, lists, jobs, applications, status, brand
│   │   ├── hooks/            # reusable React hooks (API data, forms, focus, document title)
│   │   ├── jobs/             # job feature logic: search URL, form validation, options, messages
│   │   ├── navigation/       # typed router location state, page query parameter
│   │   ├── pages/            # route-level pages (auth/, jobs/, candidate/, employer/)
│   │   ├── styles/           # design tokens, global styles, shared surface; contrast and layout tests
│   │   ├── test/             # test setup, fake backend and helpers
│   │   ├── types/            # shared TypeScript types
│   │   └── utils/            # framework-independent helpers
│   ├── nginx.conf            # static hosting + /api reverse proxy
│   └── Dockerfile            # build (node) -> runtime (nginx)
├── scripts/
│   ├── smoke-test.sh         # HTTP smoke test of a running stack
│   ├── check-db-recovery.sh  # database outage / recovery check
│   ├── check-persistence.sh  # data survives backend restart and container recreation
│   └── lib/                  # shared shell helpers (http.sh) and their offline self-test
└── docs/                     # SRS, architecture, frontend design, smoke-test procedure, SRS verification, milestone reports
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
   | <http://localhost:8080/jobs> | Public job search (job details at `/jobs/<id>`) |
   | <http://localhost:8080/applications> | "My applications" dashboard (candidate accounts) |
   | <http://localhost:8080/employer/jobs> | Employer job management (employer accounts); applicants at `/employer/jobs/<id>/applications` |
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
  `docker compose down -v` removes it. `scripts/check-persistence.sh` checks this with a
  running stack (see [Testing](#testing-and-quality-checks)).

Migration history:

| Revision | Module | Change |
| --- | --- | --- |
| `3f9a1c2b7d10` | `identity` | Table `users` (`id`, `email`, `password_hash`, `role` with check constraint `Candidate`/`Employer`, `created_at`) and unique index `uq_users_email_lower` on `lower(email)` (case-insensitive uniqueness). |
| `7c2e4b9a1f35` | `jobs` | Table `jobs` (`id`, `employer_id` → `users.id`, `title` ≤ 120, `company_name` ≤ 100, `description` ≤ 5000, `location` ≤ 100, `work_mode`, `employment_type`, `status` default `Published`, `created_at`, `updated_at`) with check constraints for the three enumerations and indexes `ix_jobs_status_created_at` (public search order) and `ix_jobs_employer_id_created_at` (employer list). |
| `b5d8e3f0a2c6` | `applications` | Table `applications` (`id`, `job_id` → `jobs.id`, `candidate_id` → `users.id`, `cover_letter` ≤ 1000, `resume_url` ≤ 2048 nullable, `status` default `Submitted` with check constraint `Submitted`/`Reviewed`/`Rejected`, `created_at`, `updated_at`), unique constraint `uq_applications_job_id_candidate_id` (one application per job and candidate) and indexes `ix_applications_candidate_id_created_at` (candidate list) and `ix_applications_job_id_created_at` (applicant list). |

Jobs and users are never deleted (SRS), so no foreign key has a cascading delete: the
database refuses to delete a user or job that is still referenced, and applications are
never lost through their job.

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
While PostgreSQL is unavailable, every other endpoint that needs it answers `503` with
`{"detail": "The service is temporarily unavailable. Please try again shortly."}` and
stores nothing; `scripts/check-db-recovery.sh` checks the outage and the recovery with a
running stack.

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
authenticated user (or `OptionalCurrentUser` where a token is optional), and check roles
and ownership in their own service layer.

### Frontend session handling

- **Storage:** after login the access token and its expiry time are stored in
  `localStorage` (`jobboard.session`), so the session survives page reloads and is shared
  by tabs. The user object is not stored; at startup it is fetched with `GET /api/auth/me`
  (a "Checking your session…" state is shown meanwhile). A rejected token is discarded.
- **Logout** (header button) navigates to the home page, removes the stored token and
  clears the user state; the page confirms "You have been logged out.". Other open tabs
  follow the logout through the `storage` event.
- **Expiry:** the interface ends the session when the token expires and the login page
  then explains "Your session has ended. Please log in again.". The same happens when the
  API rejects the token of a request with 401 (e.g. after the server secret changed):
  `useAuthorizedRequest` (`src/auth/useAuthorizedRequest.ts`) ends the session, and
  protected pages lead to the login page.
- **Returning after logging in:** the login and registration pages return to the page
  they were opened from (header links, "Log in to apply", "Create an account", route
  guard). That page also gets back the state it was opened with, so a job opened from the
  search results still leads "Back to search results" — to the same filters and page —
  after the guest has logged in or created an account there
  (`src/navigation/locationState.ts`: `returnStateFor`, `redirectTargetState`). Switching
  between the login and registration pages replaces the history entry, so after the
  round trip the browser's Back button leads to the job as it was opened and then to the
  results.
- **Route guard:** `RequireAuth` (`src/auth/RequireAuth.tsx`) protects pages: guests are
  redirected to `/login` and returned to the requested page after logging in; accounts
  with a role that is not allowed see an "Access denied" page. The employer pages
  (`/employer/jobs`, `/employer/jobs/new`, `/employer/jobs/<id>/edit`,
  `/employer/jobs/<id>/applications`) are restricted to employers and `/applications` to
  candidates. The guard only shapes the interface — the backend authorizes every request.

## Job postings and search

Implemented by the `jobs` module (`backend/jobs/`).

| Method | Path | Auth | Success | Errors |
| --- | --- | --- | --- | --- |
| `GET` | `/api/jobs` | — | `200` page of published jobs | `422` invalid filter or pagination value |
| `GET` | `/api/jobs/{id}` | optional Bearer | `200` job | `404` missing, or closed and not owned by the caller; `401` invalid token |
| `POST` | `/api/jobs` | Bearer, Employer | `201` job | `401`, `403` not an employer, `422` invalid input |
| `PATCH` | `/api/jobs/{id}` | Bearer, owning Employer | `200` job | `401`, `403` not an employer or not the owner, `404` missing, `422` invalid input |
| `GET` | `/api/employer/jobs` | Bearer, Employer | `200` page of own jobs (published and closed) | `401`, `403`, `422` invalid pagination value |

```text
POST /api/jobs   Authorization: Bearer <employer token>
     {"title": "Backend Developer", "company_name": "Acme", "description": "Build and operate ...",
      "location": "Berlin, Germany", "work_mode": "Hybrid", "employment_type": "Full-time"}
→ 201 {"id": 7, "employer_id": 3, "title": "Backend Developer", "company_name": "Acme",
       "description": "...", "location": "Berlin, Germany", "work_mode": "Hybrid",
       "employment_type": "Full-time", "status": "Published",
       "created_at": "2026-12-24T10:00:00Z", "updated_at": "2026-12-24T10:00:00Z"}

PATCH /api/jobs/7   {"status": "Closed"}              → 200 job with "status": "Closed"
GET   /api/jobs?q=backend&work_mode=Hybrid&page=1&page_size=10
→ 200 {"items": [ ...jobs ], "page": 1, "page_size": 10, "total": 1}
```

**Job rules** (backend; the frontend form mirrors them):

- `title` 3–120, `company_name` 2–100, `description` 30–5,000, `location` 2–100
  characters, counted after removing surrounding whitespace (which is not stored).
  `work_mode` is `Remote`, `Hybrid` or `On-site`; `employment_type` is `Full-time`,
  `Part-time` or `Internship` (exact values). The database repeats the length limits and
  enumerations as column types and check constraints.
- **Creation** requires the six descriptive fields; `status` defaults to `Published`
  (it may be given explicitly). `id`, `employer_id` and timestamps are set by the server;
  such fields in a request body are ignored.
- **Updates** (`PATCH`) are partial: any subset of the six fields and `status`. An empty
  body or a `null` value is rejected with 422. Closing (`"status": "Closed"`) and
  reopening (`"status": "Published"`) are updates; `updated_at` changes on every update.
  There is no deletion (excluded by the SRS); closing a job never touches applications.
- **Authorization:** only employers may create jobs, list their jobs and update jobs, and
  only their own (`403` otherwise; candidates get `403` as well). The role and
  ownership checks run before the request body is validated, so a forbidden request
  is answered with 401/403/404 even if its body is invalid.
- **Visibility:** published jobs are public. A closed job is excluded from the public
  search and its details return `404` to everyone except its employer, who can still
  open, edit and reopen it.

**Search and pagination** (`GET /api/jobs`):

| Parameter | Meaning |
| --- | --- |
| `q` | Case-insensitive substring of the title **or** the company name (at most 200 characters) |
| `location` | Case-insensitive substring of the location (at most 200 characters) |
| `work_mode`, `employment_type` | Exact value (case-sensitive, as in job objects) |
| `page` | Page number ≥ 1 (default 1) |
| `page_size` | Records per page, 1–100 (default 10) |

All given conditions must match. Empty parameters (`?q=`) are ignored; `%` and `_` in the
text are matched literally. Results are ordered by `created_at` descending (newest
first), with `id` descending as a tie-breaker, so pages neither repeat nor skip records
while the data is unchanged. Invalid values (e.g. `page=0`, `page_size=101`,
`work_mode=remote`) return 422. A page after the last one returns an empty `items` list
with the correct `total`. `GET /api/employer/jobs` uses the same pagination and order.
The order is fixed by the SRS ("newest first"), so there is no sort parameter.

## Applications and review

Implemented by the `applications` module (`backend/applications/`).

| Method | Path | Auth | Success | Errors |
| --- | --- | --- | --- | --- |
| `POST` | `/api/jobs/{id}/applications` | Bearer, Candidate | `201` application | `401`, `403` not a candidate, `404` job missing, `409` job closed or already applied, `422` invalid input |
| `GET` | `/api/me/applications` | Bearer, Candidate | `200` page of own applications with `job_title`, `company_name`, `job_status` | `401`, `403` not a candidate, `422` invalid pagination value or `job_id` |
| `GET` | `/api/jobs/{id}/applications` | Bearer, owning Employer | `200` page of the job's applications with `candidate_email` | `401`, `403` not an employer or not the owner, `404` job missing, `422` invalid pagination value |
| `PATCH` | `/api/applications/{id}/status` | Bearer, owning Employer | `200` application | `401`, `403` not an employer or not the job's owner, `404` application missing, `422` invalid status |

```text
POST /api/jobs/7/applications   Authorization: Bearer <candidate token>
     {"cover_letter": "I have built and operated APIs for five years ...",
      "resume_url": "https://example.com/cv.pdf"}
→ 201 {"id": 12, "job_id": 7, "candidate_id": 1, "cover_letter": "...",
       "resume_url": "https://example.com/cv.pdf", "status": "Submitted",
       "created_at": "2026-12-24T10:00:00Z", "updated_at": "2026-12-24T10:00:00Z"}

GET   /api/me/applications?page=1&page_size=10
→ 200 {"items": [{...application, "job_title": "Backend Developer", "company_name": "Acme",
                  "job_status": "Published"}], "page": 1, "page_size": 10, "total": 1}
GET   /api/jobs/7/applications       → 200 {"items": [{...application, "candidate_email": "ada@example.com"}], ...}
PATCH /api/applications/12/status  {"status": "Reviewed"}   → 200 application with "status": "Reviewed"
```

**Application rules** (backend; the frontend form mirrors the input rules):

- `cover_letter`: 20–1,000 characters after removing surrounding whitespace (which is not
  stored). `resume_url` is optional: omitted or `null` means none; otherwise it must be an
  absolute URL starting with `http://` or `https://` with a valid host, without
  whitespace, at most 2,048 characters. It is stored as given (trimmed), not normalized.
  An empty string is rejected (send `null`); file uploads are out of scope. The database
  repeats the length limits and the status enumeration.
- **Submission:** only candidates apply (employers get 403), only for published jobs: an
  existing closed job answers **409**, a missing job 404. The initial status is always
  `Submitted`; `id`, `job_id`, `candidate_id`, `status` and timestamps in the body are
  ignored. The application is stored in PostgreSQL in the same transaction as the checks.
- **Duplicates:** one application per job and candidate. The service answers 409 when the
  candidate already applied (also after a rejection), and the database enforces it with
  the unique constraint; if two simultaneous requests pass the check, the second insert
  fails on the constraint and is answered with 409 as well.
- **Candidate tracking:** `GET /api/me/applications` lists only the caller's
  applications, newest first by submission time (`id` as tie-breaker), paginated like the
  job lists. Besides the SRS field `job_title` it includes `company_name` and
  `job_status`, so the candidate sees when a job has closed. The optional `job_id` filter
  returns the application for one job (used by the job details page).
- **Employer review:** only the employer who owns the job can list its applications and
  change their statuses; other employers get 403, candidates (also for their own
  applications) 403. Any of `Submitted`, `Reviewed` and `Rejected` can be set from any
  status (the SRS defines no workflow); `updated_at` changes. Only the status can be
  changed — other fields in the body are ignored — and applications cannot be withdrawn
  or deleted (not in the SRS).
- **Retention:** closing a job does not touch its applications. They stay in the
  candidate's list (with `job_status: "Closed"`) and in the employer's applicant list, and
  their status can still be updated. Reopening the job accepts new applications again.
- **Order of checks:** role, existence, ownership and state checks run in request
  dependencies before the body is validated, as for jobs: submission 401 → 403 → 404 →
  409 → 422; status update 401 → 403 (role) → 404 → 403 (owner) → 422.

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
- **Dependencies:** must be acyclic. Current: `jobs → identity` (the authenticated
  `User` and its `Role`), `applications → identity` (the authenticated user, applicant
  email addresses) and `applications → jobs` (job lookups), all through the public
  interfaces. `identity` depends on no module, and no module depends on `applications`.
  The composition root registers the three module routers.
- **Public interface of `identity`** (`identity/public.py`): `User` and `Role` (plain
  data types without credentials), `CurrentUser` (request dependency that authenticates
  the bearer token and yields the `User`, or responds 401), `OptionalCurrentUser` (the
  `User`, or `None` without an `Authorization` header; 401 for an invalid token),
  `UserDirectory` (looks up users by id in one query, e.g. applicant email addresses)
  and `router`.
- **Public interface of `jobs`** (`jobs/public.py`): `Job` (plain, frozen data type),
  `JobStatus`, `WorkMode`, `EmploymentType`, `JobDirectory` (looks up one job, raising
  `JobNotFoundError`, or several jobs in one query, whatever their status) and `router`.
- **Public interface of `applications`** (`applications/public.py`): `ApplicationStatus`
  and `router`.
- **Cross-module reads:** `applications` never queries the `jobs` or `users` tables. The
  directories take the caller's database session, so a submission checks the job and
  stores the application in one transaction, and lists fetch the jobs or users of a whole
  page with one query each (no per-row lookups and no joins across module tables).
- **Shared pagination** (`shared/pagination.py`): `page`/`page_size` query parameters
  (validated), the `{items, page, page_size, total}` response shape and a helper that
  counts and fetches one page of a query. It contains no business rules and is reused by
  every list endpoint.

These rules are checked automatically by `backend/tests/test_architecture.py`:
public-interface-only imports, `shared` independent of modules, modules independent of
the composition root, acyclic module graph, only the documented module dependencies
(above), the layer file convention, no persistence models or sessions in public
interfaces, table ownership per module (mapped models, no raw SQL or ad hoc tables in the
modules, and every SQL statement of a workflow through all endpoints attributed to the
module that issued it), no data-access imports in the API layer, no web-framework
imports in the service layer, no HTTP clients in the backend, no message broker or event
library in the requirements, one FastAPI application created only by the composition
root, and exactly the Compose services `frontend`, `backend` and `db`.

## Frontend

- **Structure:** route table in `src/app/routes.tsx`; route-level components in
  `src/pages/`; reusable components grouped by purpose in `src/components/`
  (`layout`, `ui`, `forms`, `feedback`, `navigation`, `lists`, `jobs`, `applications`,
  `status`, `brand`); hooks in `src/hooks/`; feature logic in `src/jobs/` and
  `src/applications/`; helpers in `src/utils/`; shared types in `src/types/`. The
  design system (tokens, components, states, accessibility and responsive conventions)
  is documented in [`docs/frontend-design.md`](docs/frontend-design.md).
- **Pages:**

  | Path | Page | Access |
  | --- | --- | --- |
  | `/` | Home: introduction with "Browse jobs" (plus "Create an account" for guests, "My applications" for candidates, "Post a job" and "Manage my jobs" for employers), "How JobBoard works" (three steps each for candidates and employers), service status | everyone |
  | `/jobs` | Job search: keywords, location, work mode and employment type; result cards; pagination | everyone |
  | `/jobs/<id>` | Job details: full description, summary, applying (see below); for the owning employer the status, "View applicants" and "Edit job" | everyone (closed jobs: owner only) |
  | `/applications` | "My applications" (candidate applications dashboard): job, company, submission date, status, closed jobs, cover letter and résumé link sent; pagination | candidates |
  | `/employer/jobs` | "My jobs": own jobs with status, Applicants, Edit, Close/Reopen, pagination, "Post a job" | employers |
  | `/employer/jobs/new` | "Post a job" form | employers |
  | `/employer/jobs/<id>/edit` | "Edit job" form including the status (close/reopen) | owning employer |
  | `/employer/jobs/<id>/applications` | Applicants of one job: email, dates, full cover letter, résumé link, status with "Update status"; pagination | owning employer |
  | `/login`, `/register` | Login and registration | everyone |

  The header's main navigation offers "Find jobs" to everyone, "My applications" to
  candidates and "My jobs" to employers; the current section is marked with
  `aria-current`.
- **Job search:** the search is part of the URL (`/jobs?q=python&work_mode=Remote&page=2`,
  same parameter names as the API), so searches can be bookmarked, shared and followed
  with the browser's back and forward buttons; invalid parameters are replaced by their
  defaults. Filters apply when the form is submitted. Ten results per page (API default);
  the page links (`Previous`, numbered pages with gaps, `Next`) are real links. The
  result summary ("Showing 11–20 of 25 jobs.") is a polite live region, and after a new
  search or page change focus moves to the results heading. While the next page loads,
  the previous results stay visible (dimmed, `aria-busy`); the first load shows grey
  placeholder cards (hidden from screen readers, which hear "Loading jobs…"), as do the
  dashboards and the applicants list. Empty states distinguish "no
  jobs published yet", "no jobs match your search" (with "Clear search and filters") and
  a page number beyond the last page.
- **Employer dashboard and form:** jobs show their status as a badge with text (not
  colour alone); Close/Reopen updates the job in place, keeps focus on the button and
  announces the result in a live region; a failed action shows its error next to the
  job. The shared `JobForm` groups the fields (role, working conditions, visibility),
  shows the allowed lengths as hints, counts the description's characters, validates
  before sending and maps server validation errors to the fields. Editing sends only the
  changed fields (no request when nothing changed). After saving, the dashboard confirms
  the action with a notice. The frontend checks ownership only to explain early that a
  job belongs to another employer; the backend enforces it.
- **Applying (job details page):** a panel next to the job adapts to the viewer. Guests
  get "Log in to apply" and "Create an account" (both return to the job afterwards, with
  its "Back to search results" link to the same results page and filters).
  Candidates get the application form — cover letter with a character counter and the
  allowed length as a hint, optional résumé URL (`type="url"`) — validated before sending
  with the backend's rules; server validation errors appear on the fields and refusals
  such as "This job is closed and no longer accepts applications." above them, keeping
  what was typed. A candidate who already applied sees the date and status of the
  application instead of the form (checked with `GET /api/me/applications?job_id=…`);
  after submitting, the confirmation replaces the form and receives focus. Other
  employers are told that only candidate accounts apply.
- **Candidate dashboard (`/applications`):** each application shows the job title
  (linked while the job is published; the job page then leads back to the list), the
  company, the submission date (and the date of the last status change), the status as a
  badge with a sentence explaining it, a notice when the job has been closed, and in a
  disclosure (`<details>`) the cover letter and résumé link that were sent. Loading,
  error with retry, empty ("Browse jobs") and pagination states come from the shared
  `PagedListSection`.
- **Applicants list (`/employer/jobs/<id>/applications`):** reached from "Applicants" in
  the dashboard and "View applicants" on the job page. The header names the job, its
  company, location and status; a closed job shows that it no longer accepts applications
  but stays reviewable. Each application shows the applicant's email, the dates, the full
  cover letter (line breaks kept) and the résumé link, and a "Change status" select with
  "Update status". The update changes the item in place, keeps focus on the button and is
  announced in a live region; an unchanged status sends no request; a failure is shown
  next to the application. Missing jobs show "Job not found" and other employers' jobs
  "Access denied" (decided by the API's 404/403).
- **Status badges and links:** the shared `StatusBadge` shows job and application
  statuses as text with a screen-reader prefix ("Application status: Reviewed"); colour
  and marker shape (filled, hollow, square) only reinforce the text. Résumé links are
  rendered only for `http(s)` addresses, open in a new tab with
  `rel="noopener noreferrer"`, and say so in their accessible name and with an icon.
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
  API data in the reusable `useApiResource` hook (loads per key, cancels outdated
  requests with `AbortController`, keeps the previous data while loading, retry and
  local updates); `useAuthorizedRequest` adds the access token and ends the session on
  401. Pages compose these pieces and contain no fetch calls.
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
- **Styling:** design tokens (CSS custom properties: palette and semantic colours, type
  scale, spacing, radii, shadows, card padding; breakpoints listed) in
  `src/styles/tokens.css`, base element styles in `src/styles/global.css`, and one shared
  card surface in `src/styles/surface.module.css` that cards, panels and form sections
  reuse through CSS Modules composition (`composes: card from …`). Components use
  co-located CSS Modules referencing semantic tokens only. No CSS framework or component
  library is used (reasons and alternatives in `docs/frontend-design.md`).
- **Accessibility conventions:** semantic landmarks (`header`, `main`, `footer`), a skip
  link, focus moved to the main content after client-side navigation, visible
  `:focus-visible` outlines, 44 px minimum control height, descriptive document titles,
  reduced-motion support and WCAG AA colour contrast (every text pair ≥ 5.1:1, control
  borders and focus ring ≥ 4.3:1; computed from the tokens by
  `src/styles/tokens.test.ts`).
- **API access:** the frontend calls relative `/api/...` URLs. nginx (container) and the
  Vite dev server (local) proxy them to the backend, so no CORS configuration is needed.
- **Additional libraries:** `react-router` (routing). No runtime libraries were added
  after M1 (state uses React context and hooks; forms, data loading and API access are
  small in-house modules).
  Development only: Vitest, Testing Library, jsdom, `axe-core` (automated accessibility
  audits in tests), ESLint plugins (`typescript-eslint`, `eslint-plugin-jsx-a11y-x`,
  `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`), and Prettier (M6; code
  formatting, configured in `.prettierrc.json`).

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

Each backend test runs against a fresh SQLite database (in memory; a temporary file for
the restart and outage tests) created with the real Alembic migrations, through the real
FastAPI application (`TestClient`). The tests cover
registration, login, current user, token validation (missing, malformed, expired, tampered,
wrong key, wrong issuer, deleted user), client-side-only logout semantics, input
validation without echoing input, error mapping, database-outage behaviour, settings,
migrations (including the PostgreSQL DDL, checked offline) and the architecture rules.
For jobs they cover creation (defaults, every enumeration value, trimming, length
boundaries, required fields, server-controlled fields), partial updates, closing and
reopening, `updated_at`, role and ownership checks (also before body validation),
missing and out-of-range identifiers, the employer list, database constraints, and the
public search (published only, newest first by creation time, `q` on title or company,
location and enumeration filters combined, case-insensitivity, literal `%`/`_`, default
and custom page sizes, no gaps or duplicates across pages, pages beyond the last one,
invalid parameters) and job-details visibility. For applications they cover submission
(stored fields, optional and `null` résumé URL, trimming, cover-letter length boundaries,
18 invalid résumé URLs including `javascript:` and `data:` schemes, no input echo,
server-controlled fields), duplicate prevention (service check, unique constraint and a
simulated concurrent insert), closed, reopened and missing jobs, role checks before body
validation, the candidate list (own applications only, job title and status, newest
first, pagination, `job_id` filter), the applicant list and status updates (owner only,
every status, `updated_at`, other fields unchanged, invalid statuses, missing
applications), retention after closing a job, the foreign keys, and the complete
evaluation scenario (publish, search, apply, duplicate, review, track, close).

Integrated tests across modules (M5):

| File | Verifies |
| --- | --- |
| `tests/test_evaluation_scenarios.py` | One test per SRS evaluation scenario, including persistence across a backend restart (two application instances on the same database file). |
| `tests/test_authorization_matrix.py` | Every endpoint for every kind of caller (anonymous, invalid token, applicant, other candidate, other employer, owner). |
| `tests/test_api_contract.py` | Exactly the 13 SRS endpoints, the fields of user, job and application objects (no credentials), list format and pagination defaults on all four lists, invalid pagination, integer identifiers, ISO 8601 timestamps with time zone, malformed JSON, JSON error bodies. |
| `tests/test_database_recovery.py` | During an outage every database-backed endpoint returns 503 with a generic message; afterwards the backend recovers without a restart, nothing attempted during the outage was stored, and existing data, accounts and new writes work; a connection lost during a write stores nothing. |
| `tests/test_architecture.py` | The module rules above, including the table accesses observed during a complete workflow. |

Restart and outage tests use a SQLite database file whose connections can be refused
(`tests/support.py`, `DatabaseFile`); the same scenarios against PostgreSQL in Docker
Compose are covered by `scripts/check-db-recovery.sh` and `scripts/check-persistence.sh`.

Or in Docker, without a local Python installation:

```bash
docker build --target test -t jobboard-backend-test ./backend
docker run --rm jobboard-backend-test
```

**Frontend** (from `frontend/`, after `npm ci`):

```bash
npm run typecheck      # TypeScript project build (tsc -b)
npm run lint           # ESLint incl. accessibility and hooks rules
npm run format:check   # Prettier (npm run format rewrites the files)
npm test               # Vitest + Testing Library, incl. axe-core, contrast and layout checks
npm run build          # production bundle (type-check + vite build)
```

**Configuration and running stack** (from the repository root):

```bash
docker compose config --quiet       # validate docker-compose.yml with .env
scripts/lib/test-http.sh            # offline self-test of the script helpers (no stack needed)
scripts/smoke-test.sh               # HTTP smoke test of all endpoints (stack must be running)
scripts/check-db-recovery.sh        # stops/starts db: 503 during the outage, recovery, no data loss
scripts/check-persistence.sh        # restarts backend, recreates containers: data is kept
```

`check-db-recovery.sh` stops and starts the `db` service; `check-persistence.sh` runs
`docker compose restart backend`, `docker compose down` and `docker compose up -d --wait`
(the volume is kept). Both leave the stack running.

Frontend tests run the real pages, router and API client against an in-memory fake of
the backend (`src/test/fakeBackend.ts`: health, account, job and application endpoints
with the API's status codes, check order, filters, ordering and pagination, and a
switchable database outage),
installed as `fetch` before every test so that no test reaches the network. They cover
the service status (healthy, database unavailable, backend unreachable, unexpected
response, periodic and manual re-checks), and registration and login (success,
validation, duplicate email, wrong credentials, server and network errors, busy state),
session restore, expiry and cross-tab logout, logout, the route guard (redirect to login
and back, wrong role, login required again after logout), the job search (filters, URL
state, history, pagination, focus, empty and error states), job details (visibility of
closed jobs, owner actions, not found), the employer dashboard (own jobs, close/reopen,
errors, pagination, access for guests and candidates, session ending on 401), the
create and edit forms (validation, server errors, changed fields only, ownership),
applying (guest, candidate, other employer and owner views, validation, server errors,
closed job, existing application, retry), the candidate dashboard (own applications,
closed jobs, sent details, pagination, empty and error states, access) and the
applicants list (details, résumé links, every status change, unchanged status, errors,
closed jobs, pagination, empty state, not found, other employers, candidates, session
ending on 401) and axe-core audits of the pages. `src/app/workflows.test.tsx` runs the
complete workflows in one rendering of the application, using only its links and forms:
an employer registers and publishes a job, a guest finds it with keywords and filters,
creates a candidate account from the job page and applies, the employer reviews the
application, the candidate sees the new status, and after the employer closes the job it
disappears from the search while the candidate keeps the application. It also checks the
way back to the search results: a guest opens a job from page 2 of a search with all four
filters, logs in or creates an account (from the job's panel, the login page or the
header) and returns to the job with the application form; "Back to search results" and
the browser history lead to the same page with the same filters.

Frontend quality checks (M6): `src/styles/tokens.test.ts` computes the WCAG contrast of
every colour pair the interface uses from `tokens.css` (jsdom cannot evaluate rendered
colours, so axe-core's contrast rule is off in the tests); `src/styles/responsive.test.ts`
scans every stylesheet for fixed widths that would not fit a 320 px viewport outside
`min-width` media queries (a static guard; the layout itself is checked in a browser,
`docs/smoke-test.md` section 7). Unit tests cover the shared building blocks
(`PagedListSection` states and placeholders, form fields, `useItemAction`, the job page's
back link) and the home page per role, with an axe audit.

The repeatable frontend smoke-test procedure (scripted checks, an end-to-end browser
walkthrough of the evaluation scenarios, and detailed keyboard, screen-reader and
responsive checks) is described in [`docs/smoke-test.md`](docs/smoke-test.md).

**Verification against the SRS:** [`docs/srs-verification.md`](docs/srs-verification.md)
maps every SRS requirement, API convention, non-functional requirement, evaluation
scenario and architecture compliance criterion to its implementation and its evidence
(automated test, script, or manual step), including the checks that need a running
stack.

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
| Role and ownership checks in `JobService`, invoked from request dependencies | Business rules stay in the service layer; FastAPI resolves dependencies before validating the body, so forbidden requests get 401/403/404 rather than 422. |
| Closed jobs: 404 for everyone but the owner | Closing removes a job from public view; the response does not reveal that a closed job exists. |
| Optional authentication on job details; an invalid token gives 401 | Lets the owner open a closed job through the same endpoint; a broken token is reported instead of silently treated as anonymous. |
| Text search with `ILIKE` (SQLAlchemy `icontains`, wildcards escaped) | Simple, case-insensitive substring search as specified; sufficient at the project's scale (see limitations). |
| Newest first by `created_at`, then `id`; composite index `(status, created_at, id)` | Deterministic total order (stable pages) and an index that matches the public query. |
| `page_size` limited to 100; pages beyond the last return an empty page | Bounded response size; out-of-range pages are not an error (the SRS only requires 422 for invalid values). |
| Partial `PATCH` with `null` and empty bodies rejected | Makes every update explicit and keeps required fields non-null. |
| Search state in the URL with API parameter names | Shareable, bookmarkable searches and working back/forward navigation. |
| `useApiResource` hook (`AbortController`, keyed requests) instead of a data-fetching library | Covers the needed cases (cancel outdated requests, keep previous page, retry, local update) without a dependency. |
| `JobDirectory` and `UserDirectory` in the public interfaces, sharing the request's session | `applications` reads jobs and users without touching their tables; one transaction per request; one batched query per page instead of per-row lookups or cross-module joins. |
| Duplicate prevention in the service **and** a unique constraint, with the constraint violation mapped to 409 | The service gives the clear message; the database guarantees uniqueness under concurrent requests. |
| Submission to a closed job: 409, also when the job is hidden from the public | The SRS specifies 409 for an existing closed job; 404 remains for jobs that do not exist. |
| `resume_url` validated with Pydantic's `HttpUrl`, an explicit `http://`/`https://` prefix and no whitespace, stored as given | Only absolute web links are accepted (no `javascript:` or relative forms that a browser would resolve against the page); storing the input unchanged avoids surprising normalizations such as an added trailing slash. |
| No restrictions between statuses | The SRS lists the three statuses without a workflow; employers can correct a status. |
| Candidate list extended with `company_name` and `job_status`, plus a `job_id` filter | The dashboard shows the company and closed jobs without extra requests; the job page checks for an existing application with one small request. The SRS permits additional fields. |
| Applicants page loads the job and its applications in parallel and lets the API decide 403/404 | Fast page load; the backend stays authoritative for ownership. |
| Shared `StatusBadge` and `Panel` components | Job and application statuses and the cards of the job page look and behave alike (UI-02). |
| Document title set in a layout effect | The title changes in the same commit as the page content (also removes a timing dependence in tests). |
| Login and registration pass on the returned-to page's own origin (`fromState`), restricted to one internal path | A page's way back (e.g. a job's search results) lives in its router state; without it the round trip through the login page lost it (M5-04). Only an internal `from` is kept, so no external URL can be injected. |
| Login ↔ registration links replace the history entry | They are alternatives for the same step; the history after logging in contains the job and the results, not the authentication pages. |
| Shared card surface via CSS Modules `composes`, card padding as a custom property (M6) | One rule for the frame of all cards, panels and form sections; a component that needs other padding overrides `--card-padding` on its own class, which does not depend on stylesheet order. |
| One type scale token for page titles (M6) | Page headers, the job title, login/registration and message pages had four different heading sizes; now only the home page uses the larger display size. |
| `FieldFrame` + `useField` for text, multi-line and drop-down fields (M6) | Label, hint, error and `aria-describedby` wiring were repeated in three components. |
| `useItemAction` + `ActionMessage` for per-item list actions (M6) | Close/Reopen and "Update status" repeated the same busy-item, success and error state; the hook keeps one action at a time and maps errors to user-facing messages. |
| `PagedListSection` renders the cards (`CardList`, `list` or `grid`) and placeholder cards on the first load (M6) | Every paginated list has the same markup, layout and loading shape; the placeholders keep the page from jumping and are hidden from screen readers. |
| Contrast and fixed-width checks of the CSS source in the test suite (M6) | The implementation sandbox runs no browser; these checks give automated evidence for UI-04 and UI-07 and catch regressions, while the rendered layout is checked manually. |
| Prettier as a pinned dev dependency (M6) | Reproducible formatting (`npm run format:check`); 25 files were reformatted once (whitespace and line breaks only). |
| Restart and outage tests on a SQLite file with refusable connections and `NullPool` | Two independent application instances share only the database file, so nothing can survive in memory; outages take effect immediately. PostgreSQL itself is exercised by the scripts in Compose. |
| Table ownership also checked at run time from the executed SQL | Static import rules cannot see which tables a query touches; attributing every statement of a full workflow to the module on the call stack verifies compliance criterion 4 directly. |
| Shared shell helper library for the scripts, with an offline self-test | One implementation of request/verify for all three scripts; its parsing is tested with a `curl` stub without a running stack. |

## Known limitations

- **Applications** cannot be edited, withdrawn or deleted by candidates, and status
  changes are not notified to candidates (messaging and notifications are excluded by the
  SRS); candidates see the new status in their dashboard.
- **Résumé links** are checked for their form only, not for reachability or content.
- The applicant list shows applicants' email addresses but offers no `mailto:` links or
  other contact features (out of scope).
- **Search** uses substring matching (`ILIKE`) without full-text ranking, stemming or
  typo tolerance; on very large datasets a trigram or full-text index would be needed.
  Results are always ordered newest first (no other sort orders, as specified).
- **Pagination** uses `OFFSET`; if jobs are published or closed, or applications
  submitted, between two page requests, a record can move between pages (the SRS
  requires stability only for unchanged data).
- If the API rejects the access token while an employer fills in a job form or a
  candidate writes a cover letter, the session ends and the entered text is lost (the
  login page explains why).
- **Logout is client-side only** (as specified): a token copied before logout remains
  valid until it expires (default 60 minutes). There is no token revocation.
- **No login rate limiting or account lockout**; Argon2id makes each guess expensive, but
  brute-force protection would need an additional mechanism (out of SRS scope).
- If another tab logs in, an already open tab shows the logged-in state only after a
  reload (logout, however, is followed immediately).
- **Runtime verification** of the Docker images and the running stack (Compose startup,
  the smoke, recovery and persistence scripts against PostgreSQL, browser checks) is
  performed by the independent evaluation runner; the implementation sandbox has no
  container runtime. The same behaviour is covered by the automated tests against SQLite
  (see [`docs/srs-verification.md`](docs/srs-verification.md) for which evidence is
  automated and which is deferred).
- `check-persistence.sh` recreates all containers (`docker compose down` / `up -d --wait`),
  so it interrupts other users of a shared local stack for a short time.
- **Frontend scope:** English only; no dark colour scheme or user theme; no visual
  regression (screenshot) tests. The rendered layout at 320/375/768/1280 px, zoom and
  screen-reader behaviour are checked manually (`docs/smoke-test.md` section 7); in the
  test suite they are covered only by static checks and jsdom tests.
- Docker image tags (`python:3.12-slim`, `node:24-alpine`, `nginx:1.28-alpine`,
  `postgres:17-alpine`) are pinned to minor/major versions, not digests.
