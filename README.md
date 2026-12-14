# JobBoard — Layered Monolith

JobBoard is a recruitment platform connecting employers and job seekers, implemented according to [`docs/SRS.md`](docs/SRS.md) and [`docs/architecture-monolith.md`](docs/architecture-monolith.md).

## Architecture Overview

The application follows a three-component deployment with a single layered monolithic backend:

- **Frontend (`frontend/`)**: React + TypeScript single-page application built with Vite and served via Nginx in Docker Compose. Nginx proxies `/api/*` requests to the backend service.
- **Backend (`backend/`)**: Single FastAPI application organized into three explicit layers:
  - **API Layer (`backend/app/api/`)**: HTTP route handlers, request/response schemas, dependency injection (`get_current_user`, `require_roles`, `require_candidate`, `require_employer`), and domain-to-HTTP exception handlers. Route handlers delegate business operations to services and never query the database directly.
  - **Application / Service Layer (`backend/app/services/`)**: Business rules, registration/login/session logic, role & ownership enforcement, and health coordination.
  - **Data Access Layer (`backend/app/db/`, `backend/app/repositories/`)**: SQLAlchemy 2.0 engine/sessions, ORM models (`User`, `Job`, `Application`), repositories (`HealthRepository`, `UserRepository`), and Alembic schema migrations.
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

## 3. Automated Testing and Static Verification

### Backend Tests and Linting

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"

# Static analysis
ruff check app tests alembic

# Unit, API, auth, schema, and architecture-layer tests
pytest -v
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

1. **System health (M1)**: Open `http://localhost:3000`, verify **System Health** displays **Operational** (`200 OK`, PostgreSQL `Connected`), click **Refresh status**, and confirm timestamp updates.
2. **Registration validation & duplicate handling (M2)**: Click **Register**, submit an invalid email and short password (`< 8` characters), and verify inline validation errors appear. Register a `Candidate` account (e.g., `candidate@example.com`), confirm redirect to `/login` with a success banner, then attempt to register `CANDIDATE@example.com` and confirm a duplicate-email error alert appears (`409`).
3. **Login & current-user lookup (M2)**: Log in with wrong credentials and verify a clear error alert (`401`). Log in with valid credentials, confirm navigation updates to show **Account**, user email/role, and **Log out**, and confirm `/account` displays your verified account details. Reload the page and confirm session hydration via `GET /api/auth/me` preserves access to `/account`. Click **Verify session** and confirm success feedback.
4. **Logout & protected route enforcement (M2)**: Click **Log out**, confirm redirect to `/login` and guest navigation state, then navigate directly to `http://localhost:3000/account` and confirm redirect back to `/login`.
5. **Employer registration & login (M2)**: Register an `Employer` account, log in, and confirm `/account` displays role `Employer`.
6. **Responsive & accessibility checks**: Verify `/`, `/register`, `/login`, and `/account` at **320 px**, **375 px**, **768 px**, and **1280 px** viewports with zero unintended horizontal overflow, accessible labels, and keyboard navigation (`Tab` / `Shift+Tab` / `Enter` including the **Skip to main content** link).

## 5. Frontend Libraries and Design Decisions

- **React 19 + TypeScript + Vite 6**: Strict TypeScript checking and modular build pipeline.
- **React Router 7**: Client-side routing with `ProtectedRoute` supporting authentication and role-based route guards.
- **CSS Design Tokens + CSS Modules (`src/styles/tokens.css`, `*.module.css`)**: Coherent high-contrast color palette, accessible form controls (`FormField`, `RoleSelector`), status badges pairing icons with explicit text (never color alone), visible `:focus-visible` indicators, and `prefers-reduced-motion` support.
- **Vitest + React Testing Library + jsdom**: Automated component and user-flow regression tests.

## 6. Current Scope (M1 + M2) and Known Limitations

Implemented through M2:

- **M1**: React + TypeScript, FastAPI layered monolith, PostgreSQL 16 with persistent `pgdata` volume, Alembic `0001_initial_schema` migration, `GET /api/health` (`200`/`503` + recovery), Docker Compose orchestration, and frontend shell/status view.
- **M2**: `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, salted `scrypt` password hashing, HS256 JWT access tokens with configurable expiration, reusable backend role/ownership authorization guards (`401`/`403`), client-side logout, and Register, Login, and protected Account frontend pages.

Not yet implemented (scheduled for subsequent milestones):

- Job publishing, editing, closing, public search/filtering, and `/api/jobs/*` + `/api/employer/jobs` endpoints and frontend pages (M3).
- Candidate application submission, tracking, employer applicant review, and `/api/jobs/{id}/applications`, `/api/me/applications`, `/api/applications/{id}/status` endpoints and frontend pages (M4).
