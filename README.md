# JobBoard — Modular Monolith

A small recruitment platform connecting employers and job seekers, implemented according to `docs/SRS.md` (SRS v1.0) and `docs/architecture-modular-monolith.md` (Modular Monolith v1.0).

## Technology Stack

- **Frontend:** React 18, TypeScript, Vite, React Router, CSS Modules with custom property design tokens
- **Backend:** Python 3.12, FastAPI, SQLAlchemy 2.0, Alembic, Pydantic Settings (single deployable modular monolith)
- **Database:** PostgreSQL 16 (persistent named Docker volume `postgres_data`)
- **Orchestration:** Docker Compose (`db`, `migrate`, `backend`, `frontend`)

## Modular Monolith Architecture

All backend business functionality runs in one deployable FastAPI application (`backend/`), organized at the top level by business module rather than application-wide technical layers:

| Package | Role | Owned Data / Tables | Public Interface |
| --- | --- | --- | --- |
| `identity` | Registration, login, current-user lookup, access-token issuance | `users` | `identity/public.py` |
| `jobs` | Job creation, editing, closure, employer listings, public search/filtering/pagination | `jobs` | `jobs/public.py` |
| `applications` | Application submission, duplicate prevention, candidate tracking, employer review | `applications` | `applications/public.py` |
| `composition` | FastAPI app factory, CORS, router wiring, `GET /api/health` (no business logic) | None | `composition/app.py` |
| `shared` | Cross-cutting technical utilities (config, DB engine/session, errors, pagination, auth principal) | None | N/A |

### Module Boundaries & Dependencies

- Every business module exposes its explicit public interface at `<module>/public.py` (data types and in-process operations only — never SQLAlchemy ORM models or raw queries).
  - `identity/public.py` exports `UserRole`, `UserSummary`, `get_user_by_id`, and `get_users_by_ids`.
  - `jobs/public.py` exports `WorkMode`, `EmploymentType`, `JobStatus`, `JobSummary`, `get_job_summary`, and `get_job_summaries_by_ids`.
- Each business module separates internal responsibilities into `api/`, `service/`, and `data/`.
- Each table (`users`, `jobs`, `applications`) is read and written exclusively by its owning module. Cross-module database integrity is enforced solely through PostgreSQL foreign keys (`jobs.employer_id -> users.id`, `applications.job_id -> jobs.id`, `applications.candidate_id -> users.id`) and the unique constraint on `applications (job_id, candidate_id)`.
- Acyclic module dependency direction:
  - `applications` → `jobs.public`, `identity.public`
  - `jobs` → `identity.public` (`UserRole` value type only)
  - `identity` → none
- Architectural boundaries and acyclicity are automatically enforced by `backend/tests/test_architecture.py`.

## Job Postings & Public Search

- **Public endpoints (`jobs` module):**
  - `GET /api/jobs` — Searches **Published** jobs only, ordered newest first (`created_at DESC, id DESC`), supporting case-insensitive `q` (title or company name), case-insensitive `location`, exact `work_mode` (`Remote`, `Hybrid`, `On-site`), exact `employment_type` (`Full-time`, `Part-time`, `Internship`), and pagination (`page` default `1`, `page_size` default `10`). Invalid filter or pagination values return `422`.
  - `GET /api/jobs/{id}` — Returns full job details for published jobs (and closed jobs for their owning employer); returns `404 Not Found` if missing or if a closed job is requested publicly / by a non-owner.
- **Employer endpoints (`jobs` module, Employer role + ownership enforced):**
  - `POST /api/jobs` — Publishes a new job with default status `Published` (`201 Created`, `401` unauthenticated, `403` non-employer, `422` validation failure).
  - `PATCH /api/jobs/{id}` — Updates editable fields or closes/reopens an owned job (`200 OK`, `401` unauthenticated, `403` non-employer or non-owner, `404` missing, `422` invalid input). Closing a job removes it from public search results while retaining it in the employer's dashboard.
  - `GET /api/employer/jobs` — Lists all jobs owned by the authenticated employer, including closed jobs, with pagination (`200 OK`, `401`/`403` unauthorized).
  - Job deletion is excluded per SRS.

## Applications & Review

- **Module boundaries (`applications` module):** Owns the `applications` table exclusively. Job existence/status/ownership/titles are fetched in-process via `jobs.public`, and applicant emails are fetched via `identity.public` without cross-module table joins.
- **Candidate endpoints (Candidate role enforced):**
  - `POST /api/jobs/{id}/applications` — Submits an application (`cover_letter` 20–1,000 chars, optional absolute HTTP/HTTPS `resume_url`) with initial status `Submitted` (`201 Created`, `401` unauthenticated, `403` employer, `404` missing job, `409` closed job or duplicate application, `422` validation failure).
  - `GET /api/me/applications` — Lists the authenticated candidate's own applications including `job_title`, ordered newest first with pagination (`200 OK`, `401`/`403` unauthorized, `422` invalid pagination).
- **Employer review endpoints (Employer role + job ownership enforced):**
  - `GET /api/jobs/{id}/applications` — Lists applicants for an owned job (published or closed) including `candidate_email`, ordered newest first with pagination (`200 OK`, `401`/`403` unauthorized or non-owner, `404` missing job).
  - `PATCH /api/applications/{id}/status` — Updates an application status to `Submitted`, `Reviewed`, or `Rejected` (`200 OK`, `401`/`403` unauthorized or non-owner, `404` missing application, `422` invalid status).
- **Retention:** Closing a job blocks new submissions (`409`) while retaining all existing applications for both candidate tracking and employer review.

## Authentication, Access Tokens & Authorization

- **Password storage:** Passwords are validated to be at least 8 characters and hashed with Argon2id (`argon2-cffi`) inside `identity/service/security.py`. Plaintext passwords and hashes are never returned in API responses.
- **Case-insensitive email uniqueness:** Registration enforces unique email addresses case-insensitively at both the service layer and PostgreSQL index level (`uq_users_email_lower`). Login matches email addresses case-insensitively.
- **Access tokens (JWT):** `identity` issues signed HS256 JWT access tokens (`PyJWT`) configured via `JWT_SECRET_KEY`, `JWT_ALGORITHM`, and `ACCESS_TOKEN_EXPIRE_MINUTES` (default: 60 minutes). Each token carries `sub` (user ID), `email`, `role`, `iat`, and `exp`.
- **Token validation & authorization:** Protected endpoints accept `Authorization: Bearer <access_token>`. `shared/security.py` validates signatures and expiration (`401 Unauthorized` on missing, malformed, invalid, or expired tokens) and provides the generic `require_roles(...)` guard (`403 Forbidden` when an authenticated user lacks the required role). Business modules enforce role and ownership rules for their own data.
- **Endpoints:**
  - `POST /api/auth/register` — Creates a `Candidate` or `Employer` account (`201 Created`, `409 Conflict` on duplicate email, `422` on invalid input).
  - `POST /api/auth/login` — Authenticates credentials and returns `access_token` (`200 OK`, `401 Unauthorized` on invalid credentials).
  - `GET /api/auth/me` — Returns the authenticated user's `id`, `email`, `role`, and `created_at` (`200 OK`, `401 Unauthorized` if unauthenticated).
- **Client-side logout:** Logout is handled purely in the frontend by clearing the stored access token (`localStorage`) and in-memory authentication state. Previously issued access tokens remain valid until expiration, and protected frontend pages (such as `/account`) redirect to `/login` after logout.

## Configuration

1. Copy the environment template to create a local `.env` file (optional — `docker-compose.yml` also provides safe development defaults):

   ```bash
   cp .env.example .env
   ```

2. Review and customize `.env` as needed:

| Variable | Default | Description |
| --- | --- | --- |
| `POSTGRES_USER` | `jobboard` | PostgreSQL username |
| `POSTGRES_PASSWORD` | `jobboard_dev_password` | PostgreSQL password |
| `POSTGRES_DB` | `jobboard` | PostgreSQL database name |
| `POSTGRES_PORT` | `5432` | Host port mapped to PostgreSQL |
| `APP_ENV` | `development` | Application environment label |
| `BACKEND_PORT` | `8000` | Host port mapped to FastAPI backend |
| `DB_CONNECT_TIMEOUT_SECONDS` | `3` | PostgreSQL connection timeout used for fast health failure detection |
| `JWT_SECRET_KEY` | `change-me-in-local-env-minimum-32-chars` | Secret key for signing access tokens (replace locally) |
| `JWT_ALGORITHM` | `HS256` | Access token signing algorithm |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `60` | Access token lifetime in minutes |
| `CORS_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173` | Comma-separated allowed CORS origins |
| `FRONTEND_PORT` | `3000` | Host port mapped to Nginx frontend |
| `VITE_API_BASE_URL` | `/api` | API base URL baked into the frontend bundle (proxied by Nginx to `backend:8000`) |

## Local Startup with Docker Compose

### Services

- **`db`** (`postgres:16-alpine`): Persistent PostgreSQL database storing data in the named volume `postgres_data`.
- **`migrate`** (one-off service built from `./backend`): Runs `alembic upgrade head` once `db` is healthy, then exits cleanly.
- **`backend`** (built from `./backend`): Single FastAPI modular monolith listening on port `8000`.
- **`frontend`** (multi-stage build from `./frontend`): Compiled React + TypeScript bundle served by Nginx on port `80` (mapped to `FRONTEND_PORT`, default `3000`), reverse-proxying `/api/` requests to `http://backend:8000`.

### Build, Initialize, and Start

```bash
docker compose up -d --build
```

This command builds the `backend` and `frontend` images, starts `db`, waits for PostgreSQL readiness, runs the one-off `migrate` job to initialize/upgrade the database schema (`users`, `jobs`, `applications`), and starts `backend` and `frontend`.

### Verify Local Services

- **Frontend:** `http://localhost:3000`
- **Backend health check (direct):** `curl -i http://localhost:8000/api/health`
- **Backend health check (via frontend proxy):** `curl -i http://localhost:3000/api/health`

Expected healthy response (`HTTP 200`):

```json
{"status":"ok","database":"ok"}
```

When PostgreSQL is temporarily unavailable (`docker compose stop db`), `GET /api/health` returns `HTTP 503`:

```json
{"status":"unhealthy","database":"unavailable"}
```

Once PostgreSQL recovers (`docker compose start db`), pooled connections are recycled automatically and `GET /api/health` returns `HTTP 200` without data loss.

### Database Initialization & Migrations

Database schema initialization runs automatically via the `migrate` Compose service during `docker compose up`. To run migrations explicitly at any time:

```bash
docker compose run --rm migrate
```

Or locally inside `backend/` (with `DATABASE_URL` configured):

```bash
alembic upgrade head
```

### Stopping & Data Persistence

- Stop containers while **preserving** PostgreSQL data (`postgres_data` volume):

  ```bash
  docker compose down
  ```

- Stop containers and **reset** the database volume completely:

  ```bash
  docker compose down -v
  ```

## Local Development & Automated Checks

### Backend Checks

Using Python 3.12 inside `backend/`:

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"

# Run unit, architecture boundary, migration, and Compose config tests
pytest

# Static analysis and type checking
ruff check .
mypy composition shared identity jobs applications tests
```

### Frontend Checks

Using Node.js inside `frontend/`:

```bash
cd frontend
npm install

# Type checking, linting, unit tests, and production build
npm run typecheck
npm run lint
npm test
npm run build
```

### Frontend Pages & Routes

| Page | Route | Access |
| --- | --- | --- |
| Public job listings and search | `/` (alias `/jobs`) | Public (Guest, Candidate, Employer) |
| Job details & candidate apply form | `/jobs/:id` | Public (published); owning Employer (closed) |
| Registration | `/register` | Guest |
| Login | `/login` | Guest |
| Account overview & session verification | `/account` | Authenticated (Candidate or Employer) |
| Candidate applications dashboard | `/me/applications` | Candidate only |
| Employer job management dashboard | `/employer/jobs` | Employer only |
| Create job form | `/employer/jobs/new` | Employer only |
| Edit job form | `/employer/jobs/:id/edit` | Employer (owner only) |
| Job applicants review list | `/employer/jobs/:id/applicants` | Employer (owner only) |

### Frontend Design Decisions & Libraries

- **Runtime libraries:** React 18, TypeScript (strict mode), and `react-router-dom` (SPA routing backed by Nginx `try_files`). No heavy UI or CSS framework is introduced, keeping the bundle small and avoiding unused dependencies (UI-10, UI-11).
- **Development & testing libraries:** Vite, ESLint (`typescript-eslint`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`), Vitest, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, and `axe-core` (automated WCAG accessibility checks across all ten screens in `src/test/Accessibility.test.tsx`).
- **Styling & visual system (UI-01, UI-02, UI-10):** Semantic CSS Custom Property design tokens (`src/styles/tokens.css`), accessible global defaults (`src/styles/global.css`), and scoped CSS Modules (`*.module.css`) with zero ad-hoc inline styles. Shared primitives (`Button`, `LinkButton`, `Card`, `FormField`, `StatusBadge`, `Alert`, `LoadingState`, `EmptyState`, `Pagination`) ensure consistent interaction patterns across forms, cards, dashboards, and status indicators.
- **Accessibility & responsiveness (UI-04, UI-07):** Semantic landmarks (`header`, `nav`, `main`, `footer`), keyboard-focusable in-viewport skip link, dynamic per-page document titles (`usePageTitle`), `<time dateTime="...">` semantic timestamps, `aria-live` status updates, icon+text status indicators (never color alone), WCAG AA+ contrast pairs, non-sticky mobile header (`<= 768px`), and fluid `min(100%, ...)` grids preventing horizontal overflow across `320px`, `375px`, `768px`, and `1280px`.
- **Separation of concerns (UI-08, UI-09, UI-11):** Centralized typed fetch client (`src/api/client.ts`), domain API modules (`src/api/auth.ts`, `src/api/jobs.ts`, `src/api/applications.ts`, `src/api/health.ts`), shared formatting/validation utilities (`src/utils/format.ts`), React context/hooks (`src/context/AuthContext.tsx`, `src/hooks/useAuth.ts`, `src/hooks/useHealthCheck.ts`, `src/hooks/usePageTitle.ts`), and presentational/page components. Authoritative business rules and authorization checks remain in the backend modular monolith.

### Out-of-Scope Exclusions (per SRS)

The application intentionally excludes job deletion, résumé file uploads, messaging/notifications, social login, password reset, email verification, payment processing, AI recommendations, maps, admin panels, and analytics dashboards.

### Repeatable Frontend Smoke-Test Procedure

1. Start the full stack with `docker compose up -d --build`.
2. Open `http://localhost:3000` in a browser.
3. Confirm the JobBoard header, public job search bar, published jobs list, and **Service status** card render cleanly without console errors, updating to **Operational** (`Backend API: Connected`, `PostgreSQL Database: Connected`).
4. Register an **Employer** account via `/register`, sign in via `/login`, and verify `/account` confirms the authenticated session via `GET /api/auth/me`.
5. Navigate to **Post a Job** (`/employer/jobs/new`), verify inline validation on empty submission, then publish a valid job posting and confirm it appears in **My Jobs** (`/employer/jobs`) as **Published**.
6. Return to **Jobs** (`/`), search by title or company name and apply location, work mode, and employment type filters, then open the job details page (`/jobs/:id`) to verify the complete description.
7. Log out, register and sign in as a **Candidate**, open the published job's detail page (`/jobs/:id`), submit an application with cover letter and optional résumé URL, verify duplicate submission is rejected, and check **My Applications** (`/me/applications`).
8. Log out and sign back in as the **Employer**, open **View applicants** (`/employer/jobs/:id/applicants`) from **My Jobs**, inspect the applicant's email, cover letter, and résumé link, and update the status to **Reviewed**.
9. Close the job from **My Jobs** (`/employer/jobs`); verify it remains listed as **Closed** with retained applicants, no longer appears in public search results on `/`, and no longer accepts new applications.
10. Sign back in as the **Candidate** and confirm **My Applications** (`/me/applications`) displays the job title and updated **Reviewed** status, while `/employer/jobs` displays **Access restricted**.
11. Verify responsive layout without horizontal overflow at widths `320px`, `375px`, `768px`, and `1280px`.
12. (Optional outage check) Run `docker compose stop db`, click **Refresh status** on `/`, confirm an accessible unavailable alert appears, then run `docker compose start db`, click **Refresh status**, and confirm recovery to **Operational**.
