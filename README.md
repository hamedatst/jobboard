# JobBoard — Layered Monolithic Architecture

Recruitment platform connecting employers and job seekers, implemented according to [`docs/SRS.md`](docs/SRS.md) and [`docs/architecture-monolith.md`](docs/architecture-monolith.md).

## Implemented Milestones

- **M1 — Local Startup:**
  - React + TypeScript (Vite + Nginx), Python 3.12 + FastAPI + SQLAlchemy 2.0 + Alembic, PostgreSQL 16, Docker Compose.
  - Persistent PostgreSQL volume (`pgdata`) and repeatable Alembic schema migrations (`0001_initial_schema`).
  - `GET /api/health` returning HTTP `200` when backend and database are available, HTTP `503` when PostgreSQL is unavailable, and automatic recovery.
- **M2 — Accounts and Access:**
  - Registration (`POST /api/auth/register`), login (`POST /api/auth/login`), current-user lookup (`GET /api/auth/me`), and client-side logout.
  - Role-based access control helpers (`Candidate`, `Employer`) in backend service/API layers and frontend route guards.
  - Account UI routes: `/register`, `/login`, and protected `/account`.
- **M3 — Job Postings and Search:**
  - Employer job management: `POST /api/jobs`, `PATCH /api/jobs/{id}`, `GET /api/employer/jobs` (including closed jobs), with strict Employer role and ownership checks (`403`).
  - Public job search and details: `GET /api/jobs` (case-insensitive `q`, `location`, `work_mode`, `employment_type`, newest-first ordering, `page`/`page_size` pagination defaulting to 10) and `GET /api/jobs/{id}` (HTTP `404` for closed jobs to public callers; `200` for owning employer).
  - Job UI routes: public search on `/`, job details on `/jobs/:id`, employer dashboard on `/employer/jobs`, and create/edit forms on `/employer/jobs/new` and `/employer/jobs/:id/edit`.
- **M4 — Applications and Review:**
  - Candidate application submission (`POST /api/jobs/{id}/applications`) and personal tracking (`GET /api/me/applications`), enforcing Candidate-only access, open-job checks (`409` when closed), duplicate application prevention (`409` + unique DB constraint), cover letter length (`20–1,000`), and optional absolute HTTP/HTTPS résumé URL validation.
  - Employer applicant review (`GET /api/jobs/{id}/applications`) and status updates (`PATCH /api/applications/{id}/status` to `Submitted`, `Reviewed`, or `Rejected`), enforcing job ownership (`403`) and retaining submitted applications after jobs close.
  - Application UI routes: apply form inside `/jobs/:id` for signed-in Candidates, candidate tracking dashboard at `/applications`, and employer applicant review at `/employer/jobs/:id/applicants`.

### Layered Monolithic Backend Structure

All backend capabilities live inside a single deployable FastAPI monolith (`backend/`):

- **API Layer (`backend/app/api/`):** HTTP routes (`health.py`, `auth.py`, `jobs.py`, `applications.py`), Pydantic schemas, bearer authentication/RBAC dependencies (`dependencies.py`), and HTTP error mapping.
- **Application / Service Layer (`backend/app/services/`):** Business rules and use cases (`HealthService`, `AuthService`, `JobService`, `ApplicationService`) plus domain exceptions (`exceptions.py`).
- **Data Access Layer (`backend/app/repositories/`, `backend/app/db/`):** Persistence queries (`HealthRepository`, `UserRepository`, `JobRepository`, `ApplicationRepository`), SQLAlchemy engine/session setup, and ORM schema models (`User`, `Job`, `Application`).
- **Core (`backend/app/core/`):** Environment configuration (`config.py`) and password/JWT security helpers (`security.py`).

### API Endpoints Summary

| Method | Path | Access | Purpose |
|---|---|---|---|
| `GET` | `/api/health` | Public | Application & database readiness (`200` / `503`) |
| `POST` | `/api/auth/register` | Public | Register Candidate or Employer (`201` / `409` / `422`) |
| `POST` | `/api/auth/login` | Public | Authenticate and issue Bearer JWT (`200` / `401`) |
| `GET` | `/api/auth/me` | Authenticated | Return current user profile (`200` / `401`) |
| `GET` | `/api/jobs` | Public | Search, filter, and paginate published jobs |
| `GET` | `/api/jobs/{id}` | Public / Owner | Published job details (`404` for closed jobs unless owner) |
| `POST` | `/api/jobs` | Employer | Publish a new job posting (`201`) |
| `PATCH` | `/api/jobs/{id}` | Owning Employer | Edit or close an owned job (`200` / `403` / `404`) |
| `GET` | `/api/employer/jobs` | Employer | List owned published & closed jobs |
| `POST` | `/api/jobs/{id}/applications` | Candidate | Apply to a published job (`201` / `409` if closed or duplicate) |
| `GET` | `/api/me/applications` | Candidate | List candidate's submitted applications |
| `GET` | `/api/jobs/{id}/applications` | Owning Employer | List applicants for an owned job |
| `PATCH` | `/api/applications/{id}/status` | Owning Employer | Update status (`Submitted`, `Reviewed`, `Rejected`) |

---

## Authentication and Access-Token Design

1. **Password Hashing & Validation:**
   - Passwords must be at least 8 characters and non-blank (`RegisterRequest`).
   - Passwords are hashed with **Argon2id** (`pwdlib` + `argon2-cffi`) before persistence and are never stored or returned in API responses.
   - Emails are trimmed, normalized to lowercase, and enforced case-insensitively unique at both service and database levels (`uq_users_email_lower`). Duplicate emails return HTTP `409`.
   - Roles are restricted to `Candidate` and `Employer`. Invalid inputs return HTTP `422` (with submitted `password` values redacted from validation error details).

2. **Access Tokens (Stateless Bearer JWT):**
   - `POST /api/auth/login` verifies credentials case-insensitively by email and returns HTTP `200` with `access_token`, `token_type: "bearer"`, `expires_in`, and the public `user` object.
   - Access tokens are signed with **HMAC-SHA256 (`HS256`)** via `PyJWT` using `JWT_SECRET_KEY` supplied through environment variables.
   - Token claims include `sub` (string user ID), `role` (`Candidate` or `Employer`), `iat` (issued-at timestamp), and `exp` (expiration timestamp).
   - **Expiration policy:** Tokens expire after `ACCESS_TOKEN_EXPIRE_MINUTES` (default `60` minutes). Expired, tampered, malformed, or missing tokens return HTTP `401` (`WWW-Authenticate: Bearer`).
   - Protected backend endpoints (`GET /api/auth/me` and role-guarded endpoints) read `Authorization: Bearer <access_token>` and resolve the active user record from PostgreSQL. Insufficient role permissions return HTTP `403`.

3. **Client-Side Logout & Session Restoration:**
   - The frontend stores the bearer token in `localStorage` (`jobboard_access_token`) and validates active sessions on page load via `GET /api/auth/me`.
   - Logging out removes the stored token from `localStorage` and clears in-memory authenticated user state.
   - In accordance with [`docs/SRS.md`](docs/SRS.md), logout is client-side only; no backend logout endpoint is required, and previously issued tokens remain valid until `exp`.
   - After logout (or a `401` expiry response), protected routes such as `/account` redirect unauthenticated users back to `/login`.

---

## Configuration

Copy the environment template before starting the stack:

```bash
cp .env.example .env
```

Review and customize `.env` if needed (especially `JWT_SECRET_KEY` and `POSTGRES_PASSWORD`):

| Variable | Default | Purpose |
|---|---|---|
| `APP_ENV` | `local` | Application environment name |
| `POSTGRES_HOST` | `db` | PostgreSQL hostname (`db` inside Docker Compose) |
| `POSTGRES_PORT` | `5432` | Host/PostgreSQL port |
| `POSTGRES_DB` | `jobboard` | PostgreSQL database name |
| `POSTGRES_USER` | `jobboard` | PostgreSQL user |
| `POSTGRES_PASSWORD` | `jobboard_local_dev_password` | PostgreSQL password |
| `DATABASE_URL` | *(empty)* | Optional explicit SQLAlchemy URL; built from `POSTGRES_*` when omitted |
| `DB_CONNECT_TIMEOUT_SECONDS` | `3` | PostgreSQL connection timeout used by SQLAlchemy |
| `BACKEND_PORT` | `8000` | Host port exposed for FastAPI |
| `FRONTEND_PORT` | `3000` | Host port exposed for the frontend Nginx server |
| `JWT_SECRET_KEY` | *(required in backend)* | Secret key for signing JWT access tokens (`>= 16` chars) |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `60` | Access token lifetime in minutes |
| `CORS_ORIGINS` | `http://localhost:3000,...` | Allowed browser origins (comma-separated or JSON list) |

---

## Build and Start with Docker Compose

Build the images and start PostgreSQL, the FastAPI backend, and the React frontend:

```bash
docker compose up -d --build
```

Verify container status:

```bash
docker compose ps
```

Service endpoints once running:

- **Frontend UI:** `http://localhost:3000` (proxies `/api/*` requests to the backend service)
- **Backend Health Endpoint:** `http://localhost:8000/api/health` (also reachable via `http://localhost:3000/api/health`)
- **Backend OpenAPI Docs:** `http://localhost:8000/docs`
- **PostgreSQL:** `localhost:5432`

Inspect logs if needed:

```bash
docker compose logs -f
```

---

## Database Initialization and Persistence

Database schema management uses **Alembic** (`backend/alembic/`):

- On container startup, `backend/scripts/entrypoint.sh` runs `alembic upgrade head` automatically (with bounded retries while PostgreSQL finishes initializing).
- To run or verify schema initialization manually at any time (idempotent):

```bash
docker compose exec backend alembic upgrade head
```

- Check current migration revision:

```bash
docker compose exec backend alembic current
```

- Stop containers while preserving persistent PostgreSQL data (`pgdata` volume):

```bash
docker compose down
```

- Remove containers **and** delete persistent database storage (destructive reset):

```bash
docker compose down -v
```

---

## Health Endpoint and Outage Recovery Verification

1. With all services running, verify normal health status (expects HTTP `200`):

   ```bash
   curl -i http://localhost:8000/api/health
   ```

2. Simulate a temporary PostgreSQL outage:

   ```bash
   docker compose stop db
   curl -i http://localhost:8000/api/health
   ```

   Expected response: HTTP `503` with `{"status":"degraded","service":"jobboard-backend","database":"unavailable",...}`.

3. Restore PostgreSQL and verify automatic recovery without restarting `backend`:

   ```bash
   docker compose start db
   curl -i http://localhost:8000/api/health
   ```

   Expected response: HTTP `200` with `{"status":"ok","service":"jobboard-backend","database":"available",...}`.

---

## Local Development and Automated Tests

### Backend (`backend/`)

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"

pytest
ruff check app tests alembic/env.py alembic/versions/0001_initial_schema.py
mypy app tests
```

To run the backend outside Docker against a local PostgreSQL instance, ensure `.env` sets `POSTGRES_HOST=localhost` (or `DATABASE_URL`), apply migrations (`alembic upgrade head`), and run:

```bash
uvicorn app.main:create_app --factory --reload --host 0.0.0.0 --port 8000
```

### Frontend (`frontend/`)

```bash
cd frontend
npm install

npm run typecheck
npm run lint
npm test
npm run build
```

For local Vite dev mode (`http://localhost:5173`, proxying `/api` to `http://localhost:8000`):

```bash
npm run dev
```

### Frontend Design Decisions and Smoke-Test Procedure

- **Styling and libraries:** Uses React 18, TypeScript (`strict: true`), `react-router-dom`, and CSS custom properties (`src/styles/tokens.css`) paired with CSS Modules rather than heavy UI component libraries, keeping bundle size small and accessibility/contrast directly auditable.
- **Repeatable frontend smoke-test procedure:**
  1. Run `npm test` to execute automated component/API smoke tests covering M1 readiness states (`200`, `503`, unreachable, refresh recovery), M2 account workflows (validation, registration, duplicate `409`, login, `401` handling, session restore via `/api/auth/me`, protected route redirects, role authorization guards, and client-side logout), M3 job workflows (public search/filtering/pagination, job details, employer job creation/editing/closure, and role/ownership guards), and M4 application workflows (submission, duplicate `409`, candidate tracking dashboard, employer applicant review, and status updates).
  2. With Docker Compose running (`docker compose up -d --build`), open `http://localhost:3000` in a browser and confirm:
     - Layout renders cleanly without horizontal overflow at `320px`, `375px`, `768px`, and `1280px`.
     - Platform Readiness displays **Operational** with Backend API and PostgreSQL Database marked **Available** (and transitions to **Degraded** / back to **Operational** across `docker compose stop db` / `start db`).
     - Registering a new Candidate or Employer on `/register`, signing in on `/login`, viewing `/account` (persisting across page reload), and clicking **Log out** returns to Guest navigation and requires login again when revisiting `/account`.
     - Signing in as an Employer, posting a new job on `/employer/jobs/new`, finding it via `/` search/filters, opening `/jobs/:id`, editing it on `/employer/jobs/:id/edit`, and closing it removes it from `/` public search (and returns `404` for public `/jobs/:id`) while retaining it as `Closed` on `/employer/jobs`.
     - Signing in as a Candidate, applying on `/jobs/:id`, confirming duplicate submission is rejected (`409`), viewing the application on `/applications`, updating status to `Reviewed` on `/employer/jobs/:id/applicants` as the owning Employer, and observing the updated status on `/applications` (including after closing the job).
