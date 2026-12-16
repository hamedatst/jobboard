# JobBoard — Layered Monolith

JobBoard is a recruitment platform connecting employers and job seekers, implemented according to [`docs/SRS.md`](docs/SRS.md) and [`docs/architecture-monolith.md`](docs/architecture-monolith.md).

## Architecture Overview

The application follows a three-component deployment with a single layered monolithic backend:

- **Frontend (`frontend/`)**: React + TypeScript single-page application built with Vite and served via Nginx in Docker Compose. Nginx proxies `/api/*` requests to the backend service.
- **Backend (`backend/`)**: Single FastAPI application organized into three explicit layers:
  - **API Layer (`backend/app/api/`)**: HTTP route handlers, request/response schemas, dependency injection (`get_current_user`, `get_optional_current_user`, `require_roles`, `require_candidate`, `require_employer`), and domain-to-HTTP exception handlers. Route handlers delegate business operations to services and never query the database directly.
  - **Application / Service Layer (`backend/app/services/`)**: Business rules, registration/login/session logic, job management/search, application submission/tracking/review, role & ownership enforcement, and health coordination.
  - **Data Access Layer (`backend/app/db/`, `backend/app/repositories/`)**: SQLAlchemy 2.0 engine/sessions, ORM models (`User`, `Job`, `Application`), repositories (`HealthRepository`, `UserRepository`, `JobRepository`, `ApplicationRepository`), and Alembic schema migrations.
- **Database (`db` service)**: Persistent PostgreSQL 16 database backed by the named Docker volume `pgdata`.

## Authentication and Access-Token Design

Authentication follows a stateless, signed bearer access-token model matching `docs/SRS.md`:

- **Password hashing (`backend/app/core/security.py`)**: Passwords are never stored in plaintext. Each password is hashed with Python's OpenSSL-backed `hashlib.scrypt` (`N=16384`, `r=8`, `p=1`, 32-byte derived key, unique 16-byte random salt per password) and verified in constant time using `hmac.compare_digest`.
- **Email uniqueness**: Emails are normalized (trimmed and lowercased) and checked case-insensitively at both the service layer and PostgreSQL level via the functional unique index `ix_users_email_lower_unique`.
- **Access tokens (RFC 7519 HS256 JWT)**:
  - `POST /api/auth/login` verifies credentials and returns a signed `HS256` JWT containing `sub` (user ID), `role` (`Candidate` or `Employer`), `iat`, and `exp`.
  - Tokens are signed with `SECRET_KEY` (supplied via environment variable) and verified using constant-time HMAC-SHA256 comparison.
  - **Expiration policy**: Tokens expire after `ACCESS_TOKEN_EXPIRE_MINUTES` (default: `60` minutes). Expired, tampered, malformed, or missing tokens return HTTP `401 Unauthorized` with `WWW-Authenticate: Bearer`.
  - **Protected requests**: Clients pass `Authorization: Bearer <access_token>`. `GET /api/auth/me` validates the token and loads the user record, returning `id`, `email`, `role`, and `created_at` (never `password` or `password_hash`).
  - **Role-based authorization**: Backend dependencies (`require_roles`, `require_candidate`, `require_employer`) and service helpers (`AuthService.ensure_role`, `AuthService.ensure_owner`) return HTTP `403 Forbidden` when an authenticated user lacks the required role or resource ownership.
- **Client-side logout**: Per the SRS, logout has no backend API endpoint. Clicking **Log out** in the frontend removes the stored access token from `localStorage` and clears React authentication state, so protected frontend routes immediately require logging in again. Previously issued access tokens remain valid until expiration.

### Implemented API Endpoints

| Method | Endpoint | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Application and PostgreSQL health check (`200` / `503`) |
| `POST` | `/api/auth/register` | Public | Register a `Candidate` or `Employer` account (`201` / `409` / `422`) |
| `POST` | `/api/auth/login` | Public | Authenticate with email/password and issue bearer `access_token` (`200` / `401` / `422`) |
| `GET` | `/api/auth/me` | Bearer token | Retrieve currently authenticated user (`200` / `401`) |
| `GET` | `/api/jobs` | Public | Search, filter, sort (newest first), and paginate `Published` jobs (`200` / `422`) |
| `GET` | `/api/jobs/{id}` | Public (or Owning Employer for closed) | Retrieve complete details for a published job (`200` / `404`) |
| `POST` | `/api/jobs` | Employer | Create a new `Published` job posting (`201` / `401` / `403` / `422`) |
| `PATCH` | `/api/jobs/{id}` | Owning Employer | Edit fields or close an owned job posting (`200` / `401` / `403` / `404` / `422`) |
| `GET` | `/api/employer/jobs` | Employer | List authenticated employer's own `Published` and `Closed` jobs (`200` / `401` / `403` / `422`) |
| `POST` | `/api/jobs/{id}/applications` | Candidate | Submit an application for a published job (`201` / `401` / `403` / `404` / `409` / `422`) |
| `GET` | `/api/me/applications` | Candidate | List authenticated candidate's own applications with `job_title` (`200` / `401` / `403` / `422`) |
| `GET` | `/api/jobs/{id}/applications` | Owning Employer | List applicants for an employer-owned job with `candidate_email` (`200` / `401` / `403` / `404` / `422`) |
| `PATCH` | `/api/applications/{id}/status` | Owning Employer | Update application status to `Submitted`, `Reviewed`, or `Rejected` (`200` / `401` / `403` / `404` / `422`) |

## Prerequisites

- **Docker** and **Docker Compose** (v2, `docker compose`) for full local stack execution.
- Optional for local development/testing outside Docker:
  - **Python 3.12+** (and `pip` or `uv`)
  - **Node.js 22+** and **npm**

## 1. Configuration

Copy the shareable environment template before starting the stack:

```bash
cp .env.example .env
```

Review and adjust `.env` as needed (especially `SECRET_KEY` and `POSTGRES_PASSWORD`). Do not commit `.env` to version control.

| Variable | Default | Purpose |
| --- | --- | --- |
| `POSTGRES_DB` | `jobboard` | PostgreSQL database name |
| `POSTGRES_USER` | `jobboard` | PostgreSQL username |
| `POSTGRES_PASSWORD` | `jobboard_local_dev_password` | PostgreSQL password |
| `POSTGRES_PORT` | `5432` | Host port mapped to PostgreSQL |
| `BACKEND_PORT` | `8000` | Host port mapped to FastAPI backend |
| `FRONTEND_PORT` | `3000` | Host port mapped to Nginx frontend |
| `APP_ENV` | `development` | Application environment name |
| `LOG_LEVEL` | `INFO` | Backend logging verbosity |
| `SECRET_KEY` | `replace-with-a-random-local-secret-key` | HMAC signing key for HS256 access tokens (override locally) |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `60` | Access token lifetime in minutes |
| `DB_CONNECT_TIMEOUT` | `3` | PostgreSQL connection timeout in seconds (enables fast `503` reporting during outages) |
| `RUN_MIGRATIONS_ON_STARTUP` | `true` | Runs `alembic upgrade head` automatically when the backend container starts |
| `CORS_ORIGINS` | `http://localhost:3000,http://localhost:5173,...` | Comma-separated allowed CORS origins |
| `VITE_API_BASE_URL` | *(empty)* | Optional frontend API base URL override; leave empty to use the same-origin `/api` proxy |

## 2. Build, Initialize, and Start with Docker Compose

Build the images and start PostgreSQL, the FastAPI monolith, and the React frontend:

```bash
docker compose up --build
```

To run in detached mode:

```bash
docker compose up --build -d
```

Service endpoints once running:

- **Frontend**: `http://localhost:3000` (or `http://localhost:${FRONTEND_PORT}`)
- **Backend API (direct)**: `http://localhost:8000/api/health`
- **Backend API (via frontend proxy)**: `http://localhost:3000/api/health`
- **OpenAPI documentation**: `http://localhost:8000/docs`

### Database Initialization and Schema Migrations

The database schema (`users`, `jobs`, `applications`, foreign keys, check constraints, case-insensitive email uniqueness index, and unique `(job_id, candidate_id)` application constraint) is managed with **Alembic** (`backend/alembic/`).

- **Automatic initialization**: By default (`RUN_MIGRATIONS_ON_STARTUP=true`), the backend entrypoint runs `alembic upgrade head` automatically once PostgreSQL passes its health check. If PostgreSQL is intentionally unavailable during an outage test, the backend logs a warning and still starts so `GET /api/health` returns `503`.
- **Manual / explicit initialization**:

```bash
docker compose exec backend alembic upgrade head
```

Or run migrations in a one-off container before starting the web server:

```bash
docker compose up -d db
docker compose run --rm backend alembic upgrade head
```

### Stopping, Restarting, and Persistence

- **Restart backend only**: `docker compose restart backend`
- **Stop containers while preserving PostgreSQL data** (`pgdata` volume retained): `docker compose down`
- **Stop and wipe all database data** (destructive reset): `docker compose down -v`

### Verifying Health and Outage Recovery

1. Healthy state (`HTTP 200`): `curl -i http://localhost:8000/api/health`
2. Temporary database outage (`HTTP 503`): `docker compose stop db && curl -i http://localhost:8000/api/health`
3. Recovery (`HTTP 200`, data intact): `docker compose start db && curl -i http://localhost:8000/api/health`

### Local Development Outside Docker (Optional)

Run the backend locally against a PostgreSQL database (configured via `DATABASE_URL` in `.env`):

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

Run the frontend Vite dev server (proxies `/api/*` to `http://localhost:8000`):

```bash
cd frontend
npm ci
npm run dev
```

## 3. Automated Testing and Static Verification

### Backend Tests and Linting

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"

# Static analysis
ruff check app tests alembic

# Unit, API, auth, job, application, schema, architecture-layer, and integrated E2E tests
pytest -v

# Offline PostgreSQL DDL generation check for Alembic migrations
alembic upgrade head --sql
```

### Frontend Type-Checking, Linting, Unit Tests, and Build

```bash
cd frontend
npm ci

# TypeScript type-checking
npm run typecheck

# ESLint
npm run lint

# Vitest + React Testing Library unit/integration tests
npm test

# Production build
npm run build
```

### Docker Compose Static Validation

```bash
docker compose config
```

## 4. Repeatable Frontend Smoke-Test Procedure

After starting the application with `docker compose up --build`:

1. **System health (M1)**: Open `http://localhost:3000/status` (or click **System status** in the footer), verify **System Health** displays **Operational** (`200 OK`, PostgreSQL `Connected`), click **Refresh status**, and confirm timestamp updates.
2. **Registration, login, session & logout (M2)**:
   - Register a `Candidate` account and an `Employer` account via `/register`; verify validation errors on invalid inputs and `409` feedback on case-insensitive duplicate emails.
   - Log in via `/login`, verify `/account` shows verified details from `GET /api/auth/me`, reload the browser to confirm session persistence, then click **Log out** and verify `/account` redirects back to `/login`.
3. **Employer job creation, editing, closure & ownership (M3)**:
   - Log in as an `Employer`, click **Post a job** (`/employer/jobs/new`), verify validation feedback on short title/description, then publish a valid job.
   - Confirm the job appears on `/employer/jobs` with status `Published` and appears on the public job board `/` ordered newest-first.
   - Click **Edit** (`/employer/jobs/:id/edit`), update fields, and verify changes appear on `/jobs/:id`.
   - Click **Close job** on `/employer/jobs`, confirm status changes to `Closed`, confirm it remains listed on `/employer/jobs`, and confirm it no longer appears in public search results on `/`.
   - Confirm a `Candidate` visiting `/employer/jobs` or `/employer/jobs/new` sees **Access restricted**, and another `Employer` visiting `/employer/jobs/:id/edit` sees **Access restricted**.
4. **Public browsing, search, filters, details & pagination (M3)**:
   - As a guest on `/`, search by keyword (`q` matching title or company), filter by `location`, `work_mode`, and `employment_type`, clear filters, open a job detail page `/jobs/:id`, and paginate when more than 10 published jobs exist.
5. **Application submission, duplicate prevention, tracking, and review (M4)**:
   - Log in as a `Candidate`, open a published job `/jobs/:id`, verify client-side validation on short cover letters (`< 20` chars) and non-HTTP(S) résumé URLs, then submit a valid application.
   - Revisit `/jobs/:id` and attempt to apply again to confirm duplicate rejection (`409`).
   - Open **My applications** (`/applications`) and confirm the application appears with job title, submission date, and status `Submitted`.
   - Log in as the owning `Employer`, open **Manage jobs** (`/employer/jobs`) → **Applicants** (`/employer/jobs/:id/applicants`), confirm applicant email, cover letter, and résumé link are visible, and update status to `Reviewed`.
   - Log back in as the `Candidate` and confirm `/applications` now displays status `Reviewed`.
   - As the `Employer`, close the job on `/employer/jobs`, confirm new applications to that closed job return `409`, and confirm the existing application remains visible to both the candidate and the employer.
6. **Responsive & accessibility checks**: Verify `/`, `/jobs/:id`, `/register`, `/login`, `/account`, `/applications`, `/employer/jobs`, `/employer/jobs/new`, `/employer/jobs/:id/applicants`, and `/status` at **320 px**, **375 px**, **768 px**, and **1280 px** viewports with zero unintended horizontal overflow, accessible form labels, and keyboard navigation (`Tab` / `Shift+Tab` / `Enter` including the **Skip to main content** link).

## 5. Frontend Design System, Libraries, and UI Quality (UI-01–UI-13)

- **Stack & dependencies (UI-08, UI-11)**:
  - **React 19 + TypeScript 5.7 (strict mode) + Vite 6**: Fast compilation, zero `any` usage, strict unused-variable and null checking.
  - **React Router 7**: Client-side routing with `ProtectedRoute` (authentication + role guards) and preserved return-to-job / filtered-pagination navigation state (`src/utils/navigationState.ts`).
  - **Zero third-party UI/CSS framework bloat**: Uses standard CSS Custom Properties (`src/styles/tokens.css`, `src/styles/global.css`) + scoped CSS Modules (`*.module.css`) for deterministic builds, minimal bundle size, and full control over responsive behavior and contrast.
  - **Vitest + React Testing Library + jsdom**: Automated unit, accessibility, and user-flow regression tests (`src/test/uiQuality.test.tsx`, `AuthFlow.test.tsx`, `JobsFlow.test.tsx`, `ApplicationsFlow.test.tsx`, `App.test.tsx`, `SystemStatusCard.test.tsx`).
- **Component organization & separation of concerns (UI-08, UI-09, UI-10)**:
  - `src/components/ui/`: Shared design-system primitives (`Button`, `ButtonLink`, `Card`, `Alert`, `FormField`, `SelectField`, `TextAreaField`, `FieldError`, `RoleSelector`, `StatusBadge`, `Spinner`, `LoadingState`, `EmptyState`, `PageHeader`, `Pagination`).
  - `src/components/layout/`, `src/components/auth/`, `src/components/jobs/`, `src/components/applications/`, `src/components/health/`: Focused feature components.
  - `src/api/`, `src/context/`, `src/hooks/`, `src/types/`, `src/utils/`: Clean separation of API communication, auth session state, reusable hooks (`useAuth`, `useHealthStatus`, `usePageTitle`), TypeScript contracts, and pure validation/formatting helpers.
- **Accessibility & responsiveness (UI-04, UI-06, UI-07)**:
  - Semantic landmarks (`<header>`, `<nav>`, `<main id="main-content">`, `<footer>`), single `<h1>` per page, dynamic per-route `document.title`, semantic `<time dateTime="...">` elements for all timestamps, in-bounds keyboard-focusable skip link, non-overlapping flex password visibility controls, icon + text status badges (never color alone), high-contrast WCAG AA/AAA tokens, `:focus-visible` outlines, `prefers-reduced-motion` support, and fluid layouts designed for **320 px, 375 px, 768 px, and 1280 px** viewports without horizontal overflow.

## 6. Architecture Compliance and Scope Summary

Architecture compliance ([`docs/architecture-monolith.md`](docs/architecture-monolith.md)):

- All backend business functionality runs within one FastAPI application (`backend/app/`).
- HTTP route handlers (`backend/app/api/routes/`) delegate business operations to the service layer (`backend/app/services/`) and do not import SQLAlchemy, ORM models, or repositories directly.
- Service modules do not depend on FastAPI/Starlette HTTP primitives.
- Database access is encapsulated in `backend/app/db/` and `backend/app/repositories/`, backed by a single shared PostgreSQL database (`db` service with persistent `pgdata` volume).
- No separate backend microservices or message brokers are introduced.
- Automated architectural checks in `backend/tests/test_architecture_layers.py` enforce these boundaries continuously.

Implemented functional scope (complete SRS v1.0 functional requirements):

- **M1**: React + TypeScript, FastAPI layered monolith, PostgreSQL 16 with persistent `pgdata` volume, Alembic `0001_initial_schema` migration, `GET /api/health` (`200`/`503` + recovery), Docker Compose orchestration, and System Health status view (`/status`).
- **M2**: `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, salted `scrypt` password hashing, HS256 JWT access tokens with configurable expiration, reusable backend role/ownership authorization guards (`401`/`403`), client-side logout, and Register, Login, and protected Account frontend pages.
- **M3**: `GET /api/jobs` (public search, case-insensitive title/company and location filters, exact work mode and employment type filters, newest-first sorting, deterministic pagination), `GET /api/jobs/{id}` (returns `404` to public/non-owners when closed), `POST /api/jobs`, `PATCH /api/jobs/{id}` (edit & close with ownership enforcement, no deletion), `GET /api/employer/jobs`, and complete frontend pages for public job browsing, job details, employer job management dashboard, and create/edit job forms.
- **M4**: `POST /api/jobs/{id}/applications` (published-only, duplicate prevention via DB unique constraint + service check, `409` on duplicate or closed job), `GET /api/me/applications`, `GET /api/jobs/{id}/applications`, `PATCH /api/applications/{id}/status`, and frontend interfaces for applying on job details, Candidate applications dashboard (`/applications`), and Employer applicants review page (`/employer/jobs/:id/applicants`).
- **M5**: Integrated end-to-end SRS evaluation suite (`backend/tests/test_e2e_evaluation.py`), HTTP `503` database-outage handling across all DB-dependent endpoints, strengthened architectural/Compose compliance checks, verified one-off Alembic execution in `backend/scripts/entrypoint.sh`, and finalized documentation.
- **M6**: Frontend quality refactor and UI-01–UI-13 verification — unified reusable UI primitives (`ButtonLink`, `FieldError`, `LoadingState`, `EmptyState`, `PageHeader`), dynamic WCAG page titles (`usePageTitle`), active filter summary chips on public job search, refined 320 px responsive spacing, inline SVG favicon, and dedicated UI/accessibility automated tests (`frontend/src/test/uiQuality.test.tsx`).

Explicit SRS exclusions (not implemented by design):

- Job deletion (`DELETE /api/jobs/{id}`), résumé file uploads, messaging/notifications, social login/password reset/email verification, payment processing, AI recommendations, maps, admin panels, analytics dashboards, and cloud production deployment.
