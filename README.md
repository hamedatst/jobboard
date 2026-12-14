# JobBoard — Layered Monolith

JobBoard is a recruitment platform connecting employers and job seekers, implemented according to [`docs/SRS.md`](docs/SRS.md) and [`docs/architecture-monolith.md`](docs/architecture-monolith.md).

## Architecture Overview

The application follows a three-component deployment with a single layered monolithic backend:

- **Frontend (`frontend/`)**: React + TypeScript single-page application built with Vite and served via Nginx in Docker Compose. Nginx proxies `/api/*` requests to the backend service.
- **Backend (`backend/`)**: Single FastAPI application organized into three explicit layers:
  - **API Layer (`backend/app/api/`)**: HTTP route handlers, request/response schemas, dependency injection, and error handlers. Route handlers delegate operations to services and never query the database directly.
  - **Application / Service Layer (`backend/app/services/`)**: Business logic, coordination, and domain results.
  - **Data Access Layer (`backend/app/db/`, `backend/app/repositories/`)**: SQLAlchemy 2.0 engine/sessions, ORM models (`User`, `Job`, `Application`), repositories, and Alembic schema migrations.
- **Database (`db` service)**: Persistent PostgreSQL 16 database backed by the named Docker volume `pgdata`.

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

Review and adjust `.env` as needed. Do not commit `.env` to version control.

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
| `SECRET_KEY` | `replace-with-a-random-local-secret-key` | Application secret key (override locally) |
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

To run in the background (detached mode):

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
- **Manual / explicit initialization**: You can run migrations explicitly at any time (idempotent and repeatable):

```bash
docker compose exec backend alembic upgrade head
```

Or run migrations in a one-off container before starting the web server:

```bash
docker compose up -d db
docker compose run --rm backend alembic upgrade head
```

To check the current applied migration revision:

```bash
docker compose exec backend alembic current
```

### Stopping, Restarting, and Persistence

- **Restart backend only** (verifies data survives restarts):

  ```bash
  docker compose restart backend
  ```

- **Stop and remove containers while preserving PostgreSQL data** (`pgdata` volume is retained):

  ```bash
  docker compose down
  ```

- **Stop and wipe all database data** (destructive reset):

  ```bash
  docker compose down -v
  ```

### Verifying Health and Outage Recovery

1. Verify healthy state (`HTTP 200`):

   ```bash
   curl -i http://localhost:8000/api/health
   curl -i http://localhost:3000/api/health
   ```

2. Simulate a temporary database outage (`HTTP 503` without exposing credentials):

   ```bash
   docker compose stop db
   curl -i http://localhost:8000/api/health
   ```

3. Restore PostgreSQL and verify automatic recovery (`HTTP 200`, data intact):

   ```bash
   docker compose start db
   curl -i http://localhost:8000/api/health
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

# Unit, API, schema, and architecture-layer tests
pytest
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

1. Open `http://localhost:3000` in a browser.
2. Confirm the page loads with the **JobBoard** header, primary navigation, overview hero, and **System Health** card.
3. Confirm the **System Health** card displays **Operational**, backend service name `JobBoard API`, PostgreSQL status `Connected`, and HTTP response `200 OK`.
4. Click **Refresh status** and confirm the card briefly transitions through the checking state and updates the last-checked timestamp.
5. Simulate a database outage (`docker compose stop db`), click **Refresh status**, and confirm the UI displays **Database unavailable** with a clear warning banner and HTTP response `503 Service Unavailable`.
6. Restore the database (`docker compose start db`), click **Refresh status**, and confirm the UI recovers to **Operational**.
7. Navigate to an unknown route (e.g., `http://localhost:3000/nonexistent`), verify the 404 page renders cleanly, and click **Return to overview** to return to `/`.
8. Check responsive layouts at viewport widths **320 px**, **375 px**, **768 px**, and **1280 px** to confirm zero horizontal page overflow, readable typography, and accessible controls.
9. Test keyboard navigation (`Tab` / `Shift+Tab` / `Enter`) to verify the **Skip to main content** link and visible focus indicators across all interactive elements.

## 5. Frontend Libraries and Design Decisions

- **React 19 + TypeScript + Vite 6**: Fast builds, strict TypeScript checking, and clean separation of modules.
- **React Router 7**: Standard client-side routing prepared for all SRS workflows.
- **CSS Design Tokens + CSS Modules (`src/styles/tokens.css`, `*.module.css`)**: Minimal dependency footprint with high-contrast WCAG-conscious color tokens, consistent spacing/typography scales, visible focus rings, `prefers-reduced-motion` support, and status badges pairing icons with text labels (never color alone).
- **Vitest + React Testing Library + jsdom**: Fast, repeatable component and integration tests.

## 6. Current Scope (M1 — Local Startup) and Known Limitations

Implemented in M1:

- Full React + TypeScript, FastAPI layered monolith, PostgreSQL 16, and Docker Compose stack.
- Persistent PostgreSQL storage (`pgdata` named volume) and Alembic schema migration (`0001_initial_schema`) defining `users`, `jobs`, and `applications` with SRS constraints.
- `GET /api/health` endpoint returning `200` when PostgreSQL is reachable and `503` when unavailable, with automatic recovery.
- Frontend shell, design system, and live System Health view connected to `/api/health`.

Not yet implemented (scheduled for subsequent milestones):

- User registration, login, and `/api/auth/*` endpoints.
- Job publishing, editing, closing, public search/filtering, and `/api/jobs/*` endpoints.
- Candidate application submission, tracking, and employer review workflows.
