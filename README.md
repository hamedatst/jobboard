# JobBoard — Microservices Implementation

Recruitment platform connecting employers and job seekers, implemented in the microservices architectural style according to [`docs/SRS.md`](docs/SRS.md) and [`docs/architecture-microservices.md`](docs/architecture-microservices.md).

## Architecture Overview

| Compose Service | Component | Port (Internal / Host) | Responsibility |
| --- | --- | --- | --- |
| `frontend` | React + TypeScript SPA (Nginx) | `80` / `${FRONTEND_PORT:-3000}` | User interface; proxies `/api/` exclusively to `gateway`. |
| `gateway` | FastAPI API Gateway | `8000` / `${GATEWAY_PORT:-8000}` | Single public `/api` entry point, path routing, and aggregated `GET /api/health`; contains no business logic. |
| `identity` | FastAPI Identity Service | `8001` / internal | Account registration, login, current-user lookup, and JWT access token issuance. |
| `jobs` | FastAPI Jobs Service | `8002` / internal | Job creation, editing, closure, employer job listings, public browsing/search/filtering/pagination, and publishing job lifecycle events. |
| `applications` | FastAPI Applications Service | `8003` / internal | Application submission, duplicate prevention, candidate tracking, employer applicant review, status updates, and consuming job lifecycle events. |
| `identity-db` | PostgreSQL 16 | `5432` / internal | Dedicated persistent database owned exclusively by `identity` (`identity_db_data`). |
| `jobs-db` | PostgreSQL 16 | `5432` / internal | Dedicated persistent database owned exclusively by `jobs` (`jobs_db_data`). |
| `applications-db` | PostgreSQL 16 | `5432` / internal | Dedicated persistent database owned exclusively by `applications` (`applications_db_data`). |
| `broker` | RabbitMQ 3.13 | `5672` / internal | Durable AMQP message broker for asynchronous choreography (`broker_data`). |

### Key Architectural Invariants

- **Strict data ownership:** Each business service connects exclusively to its own PostgreSQL instance using distinct credentials and schemas. No service accesses another service's database.
- **No synchronous inter-service calls:** Business services communicate cross-service state changes asynchronously via RabbitMQ domain events and maintain local read models (`job_projections` in `applications`).
- **Gateway without business logic:** `frontend` communicates only with `gateway` over `/api`; `gateway` routes requests by path and aggregates health checks without enforcing domain rules.
- **Layered internal structure:** Each business service separates `app/api/`, `app/services/`, `app/repositories/`, `app/db/`, and `app/events/`.

## Configuration

1. Copy the example environment template to `.env`:

   ```bash
   cp .env.example .env
   ```

2. Review and customize `.env` values as needed:
   - `FRONTEND_PORT` (default `3000`), `GATEWAY_PORT` (default `8000`)
   - `JWT_SECRET`, `JWT_ALGORITHM` (`HS256`), `JWT_EXPIRE_MINUTES` (`60`)
   - Separate database names, users, and passwords for `IDENTITY_DB_*`, `JOBS_DB_*`, and `APPLICATIONS_DB_*`
   - `BROKER_USER`, `BROKER_PASSWORD`, `BROKER_EXCHANGE` (`jobboard.events`)
   - `AUTO_RUN_MIGRATIONS` (default `true`)

`docker-compose.yml` provides local development fallback defaults matching `.env.example`, while Python service code requires secrets and connection strings to be supplied via environment variables (no hardcoded credentials in application source).

## Build, Initialize, and Start Locally (Docker Compose)

### Start the complete stack

```bash
docker compose up --build -d
```

On startup:
1. `identity-db`, `jobs-db`, `applications-db`, and `broker` start and become healthy.
2. Each business service (`identity`, `jobs`, `applications`) runs its own Alembic migrations (`alembic upgrade head`) against its own database before starting Uvicorn when `AUTO_RUN_MIGRATIONS=true`.
3. `gateway` starts once all business services report healthy and serves `http://localhost:8000/api/...`.
4. `frontend` serves the web application at `http://localhost:3000` and proxies `/api/` to `gateway`.

### Verify health endpoint

```bash
curl -i http://localhost:8000/api/health
```

Expected response when all services and databases are available:
- HTTP `200 OK`
- JSON payload:
  ```json
  {
    "status": "ok",
    "services": {
      "identity": {"status": "ok", "database": "ok"},
      "jobs": {"status": "ok", "database": "ok"},
      "applications": {"status": "ok", "database": "ok"}
    }
  }
  ```

When any service database is unavailable (for example, after `docker compose stop jobs-db`), `GET /api/health` returns HTTP `503 Service Unavailable`. Once the database is started again (`docker compose start jobs-db`), connection pools recover automatically and `GET /api/health` returns HTTP `200 OK` without data loss.

### Manual database initialization (Alembic)

Migrations run automatically on container startup by default. To run or re-verify migrations manually per service:

```bash
docker compose run --rm identity alembic upgrade head
docker compose run --rm jobs alembic upgrade head
docker compose run --rm applications alembic upgrade head
```

### Stop and restart without losing persistent data

```bash
# Stop containers while retaining PostgreSQL and RabbitMQ named volumes
docker compose down

# Restart and preserve all stored data
docker compose up -d

# Full reset (destroys persistent volumes)
docker compose down -v
```

## Authentication and Access-Token Approach

- **Password security:** Passwords are validated (`>= 8` characters) and hashed with **Argon2id** (`argon2-cffi`) inside the `identity` service before persistence. Plaintext passwords and password hashes are never returned in any API response.
- **Email uniqueness:** Email addresses are normalized to lowercase and enforced as case-insensitively unique both in service logic and via the `uq_users_email_lower` unique index in `identity-db`. Duplicate registrations return HTTP `409 Conflict`.
- **Token issuance (`identity`):** `POST /api/auth/login` verifies credentials and issues a signed **JWT (HS256)** containing `sub` (user UUID), `email`, `role` (`Candidate` or `Employer`), `iss` (`jobboard-identity`), `jti`, `iat`, and `exp`.
- **Token expiration policy:** Tokens expire after `JWT_EXPIRE_MINUTES` (default **60 minutes**, `expires_in: 3600`). Token survival across backend restarts is not required.
- **Protected requests:** Clients send `Authorization: Bearer <access_token>`. Missing, malformed, tampered, or expired tokens return HTTP `401 Unauthorized`.
- **Stateless local verification (`jobs` and `applications`):** Business services verify JWT signatures, issuer, expiration, and role claims locally using `JWT_SECRET` and `JWT_ALGORITHM` supplied via environment variables—never calling `identity` synchronously during request handling. Insufficient roles return HTTP `403 Forbidden`.
- **Client-side logout:** Logging out clears `jobboard_access_token` from `localStorage` and resets authenticated React state without a backend logout endpoint. After logout, protected frontend pages (`/account` and upcoming role workspaces) redirect to `/login`. Previously issued tokens remain valid until expiration per the SRS.

### Implemented API Endpoints

| Method | Endpoint | Service | Status Codes |
| --- | --- | --- | --- |
| `GET` | `/api/health` | `gateway` (aggregates all services) | `200 OK`, `503 Service Unavailable` |
| `POST` | `/api/auth/register` | `identity` (via `gateway`) | `201 Created`, `409 Conflict`, `422 Unprocessable Entity` |
| `POST` | `/api/auth/login` | `identity` (via `gateway`) | `200 OK`, `401 Unauthorized`, `422 Unprocessable Entity` |
| `GET` | `/api/auth/me` | `identity` (via `gateway`) | `200 OK`, `401 Unauthorized` |
| `GET` | `/api/jobs` | `jobs` (via `gateway`) | `200 OK`, `422 Unprocessable Entity` |
| `GET` | `/api/jobs/{id}` | `jobs` (via `gateway`) | `200 OK`, `404 Not Found` |
| `POST` | `/api/jobs` | `jobs` (via `gateway`, Employer only) | `201 Created`, `401`, `403`, `422` |
| `PATCH` | `/api/jobs/{id}` | `jobs` (via `gateway`, owning Employer) | `200 OK`, `401`, `403`, `404`, `422` |
| `GET` | `/api/employer/jobs` | `jobs` (via `gateway`, Employer only) | `200 OK`, `401`, `403`, `422` |

## Event Catalogue

All domain events are published to the durable RabbitMQ topic exchange `jobboard.events` as UTF-8 JSON messages wrapped in a standard envelope:

```json
{
  "event_id": "uuid-v4",
  "event_type": "job.created",
  "event_version": 1,
  "occurred_at": "2026-12-16T20:00:00+00:00",
  "producer": "jobs",
  "payload": {}
}
```

| Event Name (Routing Key) | Producer | Consumer(s) | Payload Fields |
| --- | --- | --- | --- |
| `job.created` | `jobs` | `applications` (`applications.job-events`) | `job_id`, `employer_id`, `title`, `company_name`, `status` |
| `job.updated` | `jobs` | `applications` (`applications.job-events`) | `job_id`, `employer_id`, `title`, `company_name`, `status` |
| `job.closed` | `jobs` | `applications` (`applications.job-events`) | `job_id`, `employer_id`, `title`, `company_name`, `status` |
| `user.registered` *(reserved contract)* | `identity` | Optional future consumers | `user_id`, `email`, `role` |

### Delivery Guarantees

- **At-least-once delivery:** State changes in `jobs` are persisted alongside an `outbox_events` record in the same database transaction, and published to a durable RabbitMQ exchange (`durable=True`) with persistent messages (`delivery_mode=2`) and publisher confirms (`confirm_delivery`).
- **Durability across restarts:** RabbitMQ stores queues, exchanges, and persistent messages on the named volume `broker_data`.
- **Idempotent consumption:** `applications` binds a durable queue (`applications.job-events` with routing key `job.*`) and records every processed `event_id` in its `processed_events` table within the same transaction as updating `job_projections`, ensuring duplicate deliveries never duplicate effects.

## Testing and Verification Commands

### Backend & Static Configuration Tests

Each service is self-contained and tested independently using Python 3.12 and `pytest`:

```bash
# Gateway unit tests (routing, proxying, and /api/health aggregation)
pytest services/gateway/tests

# Business service unit tests (health checks, DB outage recovery, schemas, event contracts/projector)
pytest services/identity/tests
pytest services/jobs/tests
pytest services/applications/tests

# Static Docker Compose & architectural boundary validation
pytest tests/test_compose_config.py
```

### Frontend Verification

```bash
cd frontend
npm install
npm run typecheck
npm run test
npm run build
```

### Repeatable Frontend Smoke-Test Procedure

After starting the full stack with `docker compose up --build -d`:

1. Verify `curl -i http://localhost:8000/api/health` returns HTTP `200 OK`.
2. Open `http://localhost:3000` in a browser and confirm the **JobBoard** header (`Browse Jobs`, `Sign in`, `Register`), search/filter form, results section, and footer render without console errors.
3. Navigate to **Register** (`/register`), verify validation feedback for invalid email and short passwords (`< 8` characters), then register an `Employer` account and a `Candidate` account and confirm case-insensitive duplicate email submission returns a clear error.
4. Sign in as the `Employer` at `/login`, confirm navigation to `/account`, then open **Post a Job** (`/employer/jobs/new`). Verify validation for short titles/descriptions, then publish a valid job and confirm it appears in **My Jobs** (`/employer/jobs`) with status `Published`.
5. Return to **Browse Jobs** (`/`), search by title or company (`q`), filter by `location`, `work_mode`, and `employment_type`, open the job details page (`/jobs/:id`) to verify the complete description, and verify newest-first ordering and pagination when >10 jobs exist.
6. Return to **My Jobs** (`/employer/jobs`), edit the job via **Edit** (`/employer/jobs/:id/edit`), then close the job with **Close job** and verify it remains listed under **My Jobs** with status `Closed` while disappearing from public search results on `/`.
7. Sign out, verify `/employer/jobs` and `/account` redirect to `/login`, then sign in as the `Candidate` and verify `/employer/jobs` displays `Access Restricted`.
8. Verify responsive layout at widths `320px`, `375px`, `768px`, and `1280px` with no unintended horizontal overflow and visible keyboard focus indicators (`Tab` navigation including the "Skip to main content" link).

## Technical Decisions

- **API Gateway (`FastAPI` + `httpx`):** Chosen over a plain reverse proxy so `GET /api/health` can concurrently aggregate readiness across `identity`, `jobs`, and `applications` (returning `200` vs `503` cleanly) while keeping the gateway strictly free of business logic and easily unit-testable.
- **Authentication & Security (`Argon2id` + `PyJWT` HS256):** `identity` hashes passwords using `argon2-cffi` (Argon2id) and signs short-lived HS256 JWTs (`60` minutes default). `jobs` and `applications` validate tokens locally via `PyJWT` using environment-supplied `JWT_SECRET` with zero synchronous calls to `identity`.
- **Reliable Job Choreography (`OutboxEvent` + `OutboxRelay`):** Job creations, edits, and closures atomically write an `outbox_events` record in the same PostgreSQL transaction in `jobs-db`. A background `OutboxRelay` thread publishes events (`job.created`, `job.updated`, `job.closed`) to the durable RabbitMQ topic exchange `jobboard.events` with publisher confirms and retries across broker or service restarts.
- **Database Layer (`SQLAlchemy 2.0` + `psycopg[binary]` + `Alembic`):** Standard Python PostgreSQL stack supporting strict per-service migrations, `pool_pre_ping=True`, short connect timeouts (`3s`), deterministic newest-first pagination (`created_at DESC, id DESC`), and immediate connection-pool disposal on transient DB failure for clean recovery.
- **Frontend Styling & Libraries:** Minimal dependency footprint (`react`, `react-dom`, `react-router-dom`) styled with structured CSS custom property design tokens (`src/styles/tokens.css`) and semantic CSS (`src/styles/global.css`) for WCAG AA contrast, responsive grids down to `320px`, and zero UI-framework bloat.

## Current Milestone Scope and Known Limitations

- **Implemented through M3:** Full microservices topology, Docker Compose configuration with all nine required services, persistent PostgreSQL and RabbitMQ volumes, per-service Alembic schemas, FastAPI API gateway with path routing and aggregated `GET /api/health`, Identity authentication endpoints (`/api/auth/register`, `/api/auth/login`, `/api/auth/me`) with Argon2id hashing and HS256 JWTs, local JWT validation and RBAC in `jobs` and `applications`, Jobs management & public search endpoints (`POST /api/jobs`, `PATCH /api/jobs/{id}`, `GET /api/employer/jobs`, `GET /api/jobs`, `GET /api/jobs/{id}`) with transactional outbox relay to RabbitMQ, and accessible React + TypeScript pages for public job listings/search, job details, registration/login, account profile, employer job management dashboard, and create/edit job form.
- **Upcoming milestones:** Application submission (`POST /api/jobs/{id}/applications`), candidate application tracking (`GET /api/me/applications`), employer applicant review (`GET /api/jobs/{id}/applications`, `PATCH /api/applications/{id}/status`), live RabbitMQ consumer worker in `applications`, and the corresponding frontend pages (application submission form on job details, candidate applications dashboard, and applicants list for employer-owned jobs) will be implemented in subsequent milestones.
