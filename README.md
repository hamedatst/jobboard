# JobBoard — Layered Monolithic Architecture

Recruitment platform connecting employers and job seekers, implemented according to [`docs/SRS.md`](docs/SRS.md) and [`docs/architecture-monolith.md`](docs/architecture-monolith.md).

## Current Milestone Scope (M1 — Local Startup)

- **Technology stack:** React + TypeScript (Vite + Nginx), Python 3.12 + FastAPI + SQLAlchemy 2.0 + Alembic, PostgreSQL 16, Docker Compose.
- **Layered monolithic backend:** Single FastAPI application organized into:
  - **API Layer (`backend/app/api/`):** HTTP routes, Pydantic schemas, dependency wiring, and response status handling (`GET /api/health`).
  - **Application / Service Layer (`backend/app/services/`):** Business use cases and readiness evaluation (`HealthService`).
  - **Data Access Layer (`backend/app/repositories/`, `backend/app/db/`):** Database connectivity checks (`HealthRepository`), SQLAlchemy engine/session setup, and ORM schema models (`User`, `Job`, `Application`).
- **Persistent PostgreSQL service:** Configured with a named Docker volume (`pgdata`) and repeatable Alembic schema migrations (`0001_initial_schema`).
- **Health endpoint & recovery:** `GET /api/health` returns HTTP `200` when the backend and PostgreSQL are available, HTTP `503` when PostgreSQL is unavailable, and recovers automatically once PostgreSQL returns.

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
| `JWT_SECRET_KEY` | *(required in backend)* | Secret key for token signing (`>= 16` chars) |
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
  1. Run `npm test` to execute automated component/API smoke tests covering loading, `200` operational, `503` degraded, network error, manual refresh recovery, semantic landmarks, and `404` routing.
  2. With Docker Compose running (`docker compose up -d --build`), open `http://localhost:3000` in a browser and confirm:
     - The header, main readiness card, and footer render cleanly without horizontal overflow at `320px`, `375px`, `768px`, and `1280px`.
     - Platform Readiness displays **Operational** with both Backend API and PostgreSQL Database marked **Available**.
     - Stopping PostgreSQL (`docker compose stop db`) and clicking **Refresh status** transitions the UI to **Degraded** (Backend API **Available**, PostgreSQL Database **Unavailable**).
     - Restarting PostgreSQL (`docker compose start db`) and clicking **Refresh status** transitions the UI back to **Operational**.
