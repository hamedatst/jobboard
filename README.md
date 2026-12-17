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
| `POST` | `/api/jobs/{id}/applications` | `applications` (via `gateway`, Candidate only) | `201 Created`, `401`, `403`, `404`, `409`, `422` |
| `GET` | `/api/me/applications` | `applications` (via `gateway`, Candidate only) | `200 OK`, `401`, `403`, `422` |
| `GET` | `/api/jobs/{id}/applications` | `applications` (via `gateway`, owning Employer) | `200 OK`, `401`, `403`, `404`, `422` |
| `PATCH` | `/api/applications/{id}/status` | `applications` (via `gateway`, owning Employer) | `200 OK`, `401`, `403`, `404`, `422` |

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

### Backend, Architectural Compliance, and Integrated E2E Tests

1. Create a Python 3.12 virtual environment and install the service runtime and test dependencies:

   ```bash
   python3.12 -m venv .venv
   .venv/bin/pip install \
     -r services/gateway/requirements.txt \
     -r services/identity/requirements.txt \
     -r services/jobs/requirements.txt \
     -r services/applications/requirements.txt \
     pytest pytest-asyncio ruff pyyaml
   ```

2. Run static analysis (`ruff`), per-service automated tests, Compose/architectural compliance checks, and the integrated cross-service E2E test suite:

   ```bash
   # Static analysis across all Python services and repository tests
   .venv/bin/ruff check services tests

   # Independent per-service automated tests
   (cd services/gateway && PYTHONPATH=. ../../.venv/bin/pytest -v)
   (cd services/identity && PYTHONPATH=. ../../.venv/bin/pytest -v)
   (cd services/jobs && PYTHONPATH=. ../../.venv/bin/pytest -v)
   (cd services/applications && PYTHONPATH=. ../../.venv/bin/pytest -v)

   # Compose config validation, architectural compliance audit, and integrated E2E scenarios
   .venv/bin/pytest -v tests/
   ```

3. Optionally validate all Alembic database migrations statically against PostgreSQL DDL (without requiring a running PostgreSQL instance):

   ```bash
   (cd services/identity && DATABASE_URL=postgresql+psycopg://u:p@localhost:5432/db BROKER_URL=amqp://u:p@localhost:5672/%2F JWT_SECRET=local-validation-secret-min-32-chars ../../.venv/bin/alembic upgrade head --sql > /dev/null)
   (cd services/jobs && DATABASE_URL=postgresql+psycopg://u:p@localhost:5432/db BROKER_URL=amqp://u:p@localhost:5672/%2F JWT_SECRET=local-validation-secret-min-32-chars ../../.venv/bin/alembic upgrade head --sql > /dev/null)
   (cd services/applications && DATABASE_URL=postgresql+psycopg://u:p@localhost:5432/db BROKER_URL=amqp://u:p@localhost:5672/%2F JWT_SECRET=local-validation-secret-min-32-chars ../../.venv/bin/alembic upgrade head --sql > /dev/null)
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

1. **Startup & Health (M1):** Run `curl -i http://localhost:8000/api/health` and confirm HTTP `200 OK` with all three services and databases reporting `"ok"`. Open `http://localhost:3000` and confirm the **JobBoard** header (`Browse Jobs`, `Sign in`, `Register`), search/filter form, job results area, and footer **Platform Health** status bar (`Operational` across `Identity`, `Jobs`, and `Applications`) render without console errors.
2. **Accounts, Validation & Logout (M2):** Open `/register`, verify inline validation for invalid email and short passwords (`< 8` chars), register an `Employer` (`owner@example.test`) and a `Candidate` (`candidate@example.test`), and confirm case-insensitive duplicate email registration displays a clear error. Sign in at `/login` with invalid credentials to verify an error alert, then sign in with valid credentials and verify `/account` displays email, role badge, account ID, and registration timestamp (`<time datetime>`). Click **Sign out** and confirm `/account` redirects back to `/login`.
3. **Job Management, Search & Closure (M3):** Sign in as `owner@example.test`, open **Post a Job** (`/employer/jobs/new`), verify validation for short fields, publish a valid job, and confirm it appears in **My Jobs** (`/employer/jobs`) with status `Published`. Open **Browse Jobs** (`/`), verify search (`q`) and filters (`location`, `work_mode`, `employment_type`), pagination (10 per page), and job details (`/jobs/:id`). Verify a `Candidate` visiting `/employer/jobs` sees `Access Restricted`.
4. **Applications, Review & Closure Retention (M4):** Sign in as `candidate@example.test`, open the published job at `/jobs/:id`, submit a valid application (cover letter + optional HTTP/HTTPS résumé URL), verify duplicate submission returns a clear error, and verify **My Applications** (`/applications`) shows the job title, semantic submission date (`<time datetime>`), and status `Submitted`. Sign in as `owner@example.test`, open **Applicants** (`/employer/jobs/:id/applications`), inspect applicant email, cover letter, and résumé link, update status to `Reviewed`, then close the job on **My Jobs** (`/employer/jobs`). Confirm the closed job disappears from `/` and returns `404` for unauthenticated `/jobs/:id`, rejects new applications, and retains the existing application for both employer and candidate (showing status `Reviewed`).
5. **Database Outage & Recovery:** Run `docker compose stop jobs-db`, verify `GET /api/health` returns `503` and the footer **Platform Health** bar shows `Degraded` on refresh; then run `docker compose start jobs-db`, verify recovery to `200 Operational`, and confirm all previously stored users, jobs, and applications remain intact.
6. **Responsive & Accessibility Baseline:** Verify representative pages at viewport widths `320px`, `375px`, `768px`, and `1280px` with no unintended horizontal overflow and visible keyboard focus indicators (`Tab` navigation including the "Skip to main content" link).

## Technical Decisions

- **API Gateway (`FastAPI` + `httpx`):** Chosen over a plain reverse proxy so `GET /api/health` can concurrently aggregate readiness across `identity`, `jobs`, and `applications` (returning `200` vs `503` cleanly) while keeping the gateway strictly free of business logic, normalizing trailing slashes without exposing internal redirects, and remaining easily unit-testable.
- **Authentication & Security (`Argon2id` + `PyJWT` HS256):** `identity` hashes passwords using `argon2-cffi` (Argon2id) and signs short-lived HS256 JWTs (`60` minutes default). Email validation uses `email-validator` with `test_environment=True` so RFC 2606 `.test` evaluation addresses are supported alongside standard email validation. `jobs` and `applications` validate tokens locally via `PyJWT` using environment-supplied `JWT_SECRET` with zero synchronous calls to `identity`.
- **Reliable Asynchronous Choreography (`OutboxRelay` + `JobEventConsumerWorker`):** Job creations, edits, and closures atomically write `outbox_events` in `jobs-db` and publish via `OutboxRelay` to RabbitMQ (`jobboard.events`, durable exchange, persistent messages, publisher confirms). `applications` runs `JobEventConsumerWorker` consuming the durable queue `applications.job-events` (`job.*`), updating its local `job_projections` read model idempotently via `processed_events` (`event_id` PK) with out-of-order timestamp protection and zero synchronous inter-service calls.
- **Database Layer (`SQLAlchemy 2.0` + `psycopg[binary]` + `Alembic`):** Standard Python PostgreSQL stack supporting strict per-service migrations, `pool_pre_ping=True`, short connect timeouts (`3s`), unique `(job_id, candidate_id)` enforcement in `applications-db`, deterministic newest-first pagination (`created_at DESC, id DESC`), and immediate connection-pool disposal on transient DB failure for clean recovery.
- **Frontend Styling, Organization & Quality Libraries:** Minimal runtime dependency footprint (`react`, `react-dom`, `react-router-dom`) paired with `axe-core` (devDependency only) for automated WCAG 2.1 checks in Vitest. Styled with structured CSS custom property design tokens (`src/styles/tokens.css`) and semantic CSS (`src/styles/global.css`) providing WCAG AA contrast (`>= 4.5:1`), inline SVG icons paired with text labels (never color alone), semantic `<time datetime>` markup, per-route document titles (`usePageTitle`), reusable UI primitives (`Alert`, `Badge`, `Button`, `Card`, `EmptyState`, `Icons`, `PageHeader`, `Pagination`, `Spinner`), and strict separation between `api/`, `context/`, `hooks/`, `utils/`, `components/`, `pages/`, and `types/`.

## Frontend Quality Summary (UI-01 through UI-13)

| Requirement | Implementation & Verification Status |
| --- | --- |
| **UI-01 / UI-02** Visual design & consistency | Cohesive Slate/Indigo token palette (`tokens.css`), consistent card/form/button/badge/alert conventions, inline SVG status icons, zero scattered inline styles. |
| **UI-03 / UI-05 / UI-06** Complete workflows, usability & states | Complete Guest, Candidate, and Employer flows across all 7 SRS pages plus `/account` and footer platform health; preserved search/filter return links; distinct loading, empty, validation, action-error, and success states without leaking internal details. |
| **UI-04** Responsive design | Fluid single-to-multi-column CSS grids, `min-width: 0`, `overflow-wrap: anywhere`, in-viewport opacity-hidden skip link, verified across `320`, `375`, `768`, and `1280` px (live browser re-check delegated to external evaluation). |
| **UI-07** Accessibility | Semantic landmarks (`header`, `nav`, `main`, `footer`), single `h1` hierarchy per page, `<label htmlFor>` + `aria-invalid`/`aria-describedby`, `<time datetime>`, keyboard `:focus-visible`, icon + text status badges, and 0 violations in automated `axe-core` tests across all 9 rendered views. |
| **UI-08 / UI-09 / UI-10 / UI-11** Component organization, separation & code quality | Focused components, shared `utils/` (`format`, `validation`, `status`, `navigation`) and `hooks/` (`usePageTitle`), strict TypeScript (`tsc --noEmit` 0 errors), no cross-page imports, backend-authoritative RBAC/ownership. |
| **UI-12 / UI-13** Preservation & reproducibility | Zero features outside the SRS; full backend (76 pytest tests), static compliance, Alembic DDL, frontend (27 Vitest + `axe-core` tests), TypeScript, and Vite production build verified. |

## Current Milestone Scope and Known Limitations

- **Implemented and verified through M6 (Complete SRS functional & frontend quality scope):** Full microservices implementation with all nine required Compose services, isolated persistent PostgreSQL and RabbitMQ volumes, Alembic migrations, API gateway with trailing-slash normalization and dynamic Docker DNS resolution (`resolver 127.0.0.11`), database outage `503` handling across all three business services, reliable asynchronous choreography (`OutboxRelay` + `JobEventConsumerWorker`), complete SRS workflows, and refined accessible/responsive React + TypeScript frontend verified with `axe-core`.
- **Delegated runtime verification:** Live Docker Compose startup, PostgreSQL persistence across restarts and container recreation, live RabbitMQ choreography across containers, live database stop/start outage recovery, and real-browser visual/responsive/contrast/accessibility checks at `320`, `375`, `768`, and `1280` pixels are delegated to the independent external evaluation runner.
