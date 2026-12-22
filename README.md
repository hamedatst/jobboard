# JobBoard — microservices implementation

JobBoard is a small recruitment platform connecting employers and job seekers, implemented in
the **microservices** architectural style defined in
[`docs/architecture-microservices.md`](docs/architecture-microservices.md) against the
requirements in [`docs/SRS.md`](docs/SRS.md) (SRS v1.0).

> **Milestone status — M2 (accounts and access).**
>
> - **M1:** the complete system starts with Docker Compose: frontend, API gateway, the three
>   business services with their own PostgreSQL databases, the message broker, migrations, the event
>   infrastructure and the aggregated health endpoint.
> - **M2:** registration, login, logout and current-user lookup. Access tokens are issued by the
>   Identity service and verified locally by every service. The frontend has *Sign in*,
>   *Create account* and *Your account* pages and header account navigation.
>
> The job and application endpoints and their pages are **not implemented yet**: the gateway
> already routes their paths, and the services answer `404` for now.
>
> Verification records and known limitations:
> [`M1`](docs/milestones/M1-local-startup.md), [`M2`](docs/milestones/M2-accounts-and-access.md).

## Contents

- [Architecture](#architecture)
- [Technology stack](#technology-stack)
- [Repository layout](#repository-layout)
- [Prerequisites](#prerequisites)
- [Configuration](#configuration)
- [Build and start](#build-and-start)
- [Database initialization](#database-initialization)
- [Health check](#health-check)
- [Messaging and event catalogue](#messaging-and-event-catalogue)
- [API gateway routing](#api-gateway-routing)
- [Accounts and access](#accounts-and-access)
- [Frontend](#frontend)
- [Testing and static checks](#testing-and-static-checks)
- [Technical decisions](#technical-decisions)
- [Stopping, logs and resetting data](#stopping-logs-and-resetting-data)

## Architecture

```
                 Browser
                    │  http://localhost:3000
          ┌─────────▼─────────┐
          │     frontend      │  nginx: static React app; forwards /api/* unchanged
          └─────────┬─────────┘
                    │  /api/*                     (also published at http://localhost:8000)
          ┌─────────▼─────────┐
          │      gateway      │  FastAPI reverse proxy, path-based routing, aggregated health
          └──┬──────┬──────┬──┘
     HTTP    │      │      │    (internal "services" network)
   ┌─────────▼┐ ┌───▼────┐ ┌▼─────────────┐
   │ identity │ │  jobs  │ │ applications │   FastAPI business services
   └────┬─────┘ └───┬────┘ └──────┬───────┘
        │           │             │           each on a private network with its own database
 ┌──────▼─────┐ ┌───▼────┐ ┌──────▼──────────┐
 │identity-db │ │jobs-db │ │ applications-db │  PostgreSQL 17, one named volume each
 └────────────┘ └────────┘ └─────────────────┘
        │           │             ▲
        └──outbox───┴──outbox──►  broker (RabbitMQ) ──► applications consumer (read models)
```

| Compose service   | Component            | Responsibility                                                                   |
| ----------------- | -------------------- | -------------------------------------------------------------------------------- |
| `frontend`        | Frontend             | React + TypeScript UI served by nginx; talks only to the gateway (`/api`).       |
| `gateway`         | API gateway          | Single public entry point for `/api`; routes by path; no business logic.         |
| `identity`        | Identity service     | Registration, login, current user, access tokens (endpoints: later milestone).   |
| `jobs`            | Jobs service         | Job lifecycle, employer listing, public search (endpoints: later milestone).     |
| `applications`    | Applications service | Submissions, tracking, applicant review (endpoints: later milestone).            |
| `identity-db`     | PostgreSQL           | Owned exclusively by `identity`.                                                 |
| `jobs-db`         | PostgreSQL           | Owned exclusively by `jobs`.                                                     |
| `applications-db` | PostgreSQL           | Owned exclusively by `applications`.                                             |
| `broker`          | RabbitMQ 4           | Asynchronous event delivery between services.                                    |

There are no additional Compose services: database migrations run in each service's container
entrypoint (see [Database initialization](#database-initialization)).

**Data ownership.** Each business service is the only component that connects to its database.
Databases have separate names, users and passwords, and each sits on its own internal Docker
network that only its owning service joins, so other containers cannot reach it at the network level.
References to data owned by another service (`employer_id`, `job_id`, `candidate_id`) are stored
as plain identifiers.

**Communication.** The browser reaches the backend only through the gateway. The gateway forwards
requests to services over HTTP. Services never call each other synchronously; state that another
service needs is published as events through RabbitMQ (choreography, no orchestrator).

**Service internal structure** (identical in every business service):

| Package             | Responsibility                                                    |
| ------------------- | ----------------------------------------------------------------- |
| `app/api`           | Endpoints, request validation, HTTP responses (no DB access).     |
| `app/services`      | Use cases, business rules, permissions.                           |
| `app/repositories`  | Data access (SQLAlchemy queries).                                 |
| `app/db`            | ORM models, engine/session setup.                                 |
| `app/events`        | Event publishing (outbox relay) or consuming (consumer, handlers). |
| `migrations`        | Alembic schema migrations owned by the service.                   |

## Technology stack

| Concern              | Choice                                                                          |
| -------------------- | ------------------------------------------------------------------------------- |
| Business services    | Python 3.12, FastAPI 0.168, Uvicorn, Pydantic 2, pydantic-settings              |
| Persistence          | PostgreSQL 17 (`postgres:17-alpine`), SQLAlchemy 2.1 (async, asyncpg), Alembic   |
| Message broker       | RabbitMQ 4 (`rabbitmq:4-alpine`), aio-pika 10                                    |
| API gateway          | FastAPI + httpx reverse proxy                                                   |
| Frontend             | React 19, TypeScript 6.0, Vite 8, React Router 8, CSS Modules                   |
| Frontend serving     | nginx 1.28 (`nginx:1.28-alpine`), multi-stage build on `node:24-alpine`          |
| Tests                | pytest + pytest-asyncio; Vitest + Testing Library + axe-core (jsdom)            |
| Static analysis      | ruff, mypy (strict); ESLint (typescript-eslint strict, jsx-a11y strict), Prettier |
| Orchestration        | Docker Compose                                                                  |

All dependency versions are pinned (`requirements*.txt`, `package-lock.json`).

## Repository layout

```
.
├── docker-compose.yml          # complete local system
├── .env.example                # configuration template (copy to .env)
├── scripts/run-checks.sh       # all static checks and automated tests
├── docs/
│   ├── SRS.md, architecture-microservices.md
│   └── milestones/            # verification record per milestone (M1, M2)
├── gateway/                    # API gateway (FastAPI)
├── services/
│   ├── identity/               # Identity service (FastAPI + identity-db)
│   ├── jobs/                   # Jobs service (FastAPI + jobs-db)
│   └── applications/           # Applications service (FastAPI + applications-db)
└── frontend/                   # React + TypeScript app, nginx config, Dockerfile
```

Each Python component contains `app/`, `tests/`, `Dockerfile`, `requirements.txt` (runtime),
`requirements-dev.txt` (tests and tooling) and `pyproject.toml` (tool configuration). Business
services additionally contain `alembic.ini`, `migrations/` and `docker-entrypoint.sh`.

## Prerequisites

- Docker Engine 24+ (or Docker Desktop) with the Compose v2 plugin (`docker compose`).
- Free host ports `3000` (frontend) and `8000` (gateway); both are configurable.
- Only for running checks outside Docker: Python 3.12 and Node.js ≥ 22.12 with npm.

## Configuration

All configuration is supplied through environment variables. Docker Compose reads them from a
`.env` file in the repository root (git-ignored):

```sh
cp .env.example .env
# edit .env: replace every change-me-* password and generate your own token keys
```

| Variable                                    | Default        | Purpose                                     |
| ------------------------------------------- | -------------- | ------------------------------------------- |
| `FRONTEND_PORT`                             | `3000`         | Host port of the web frontend.              |
| `GATEWAY_PORT`                              | `8000`         | Host port of the API gateway.               |
| `LOG_LEVEL`                                 | `INFO`         | Log level of gateway and services.          |
| `IDENTITY_DB_NAME` / `IDENTITY_DB_USER`     | `identity`     | Identity database name / user.              |
| `IDENTITY_DB_PASSWORD`                      | **required**   | Identity database password.                 |
| `JOBS_DB_NAME` / `JOBS_DB_USER`             | `jobs`         | Jobs database name / user.                  |
| `JOBS_DB_PASSWORD`                          | **required**   | Jobs database password.                     |
| `APPLICATIONS_DB_NAME` / `APPLICATIONS_DB_USER` | `applications` | Applications database name / user.      |
| `APPLICATIONS_DB_PASSWORD`                  | **required**   | Applications database password.             |
| `RABBITMQ_USER`                             | `jobboard`     | Broker user.                                |
| `RABBITMQ_PASSWORD`                         | **required**   | Broker password.                            |
| `JWT_PRIVATE_KEY`                           | **required**   | Access-token signing key (Identity only); see [Access tokens](#access-tokens). |
| `JWT_PUBLIC_KEY`                            | **required**   | Matching verification key (Jobs, Applications). |
| `ACCESS_TOKEN_TTL_MINUTES`                  | `60`           | Access-token lifetime in minutes (1–1440).  |

Secrets have no defaults: `docker compose` refuses to start and names the missing variable if one is
not set. Database **and broker** credentials are only applied on the **first** start, when the
volume is created. If you change them later, the services can no longer authenticate. A wrong broker
password does not affect `/api/health`, which checks only the gateway, services and databases;
instead, events stop flowing and the service logs show authentication errors. To change credentials,
reset the volumes (see [Stopping, logs and resetting data](#stopping-logs-and-resetting-data)).

**Upgrading an M1 `.env`.** M2 adds `JWT_PRIVATE_KEY`, `JWT_PUBLIC_KEY` and
`ACCESS_TOKEN_TTL_MINUTES`. Copy these lines from `.env.example`, or generate a key pair (see
[Access tokens](#access-tokens)). Until both keys are set, `docker compose` stops with
"Set JWT_PRIVATE_KEY in .env". Existing data volumes are unaffected: M2 adds no migration.

Service-level settings (read by each container; Compose sets them from the variables above):

| Setting                                          | Used by        | Meaning                                         |
| ------------------------------------------------ | -------------- | ----------------------------------------------- |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | services | Connection to the service's own database.   |
| `RABBITMQ_HOST`, `RABBITMQ_PORT`, `RABBITMQ_USER`, `RABBITMQ_PASSWORD` | services | Broker connection.          |
| `EVENTS_EXCHANGE`                                | services       | Topic exchange name (`jobboard.events`).        |
| `RUN_MIGRATIONS`                                 | services       | `true` (default) applies migrations at start.   |
| `JWT_PRIVATE_KEY`, `ACCESS_TOKEN_TTL_MINUTES`    | identity       | Token signing key and lifetime.                 |
| `JWT_PUBLIC_KEY`                                 | jobs, applications | Token verification key (Identity derives it from its private key). |
| `JWT_ISSUER` (`jobboard-identity`), `JWT_AUDIENCE` (`jobboard-api`) | services | Expected token `iss` / `aud`; the defaults need no change. |
| `IDENTITY_SERVICE_URL`, `JOBS_SERVICE_URL`, `APPLICATIONS_SERVICE_URL` | gateway | Upstream base URLs.     |
| `UPSTREAM_TIMEOUT_SECONDS` (15), `HEALTH_TIMEOUT_SECONDS` (3) | gateway | Upstream timeouts.                     |
| `GATEWAY_URL`                                    | frontend       | Where nginx forwards `/api` (`http://gateway:8000`). |

## Build and start

```sh
cp .env.example .env                 # once; then set the passwords
docker compose build                 # build frontend, gateway and service images
docker compose up -d --wait          # start everything and wait until all containers are healthy
docker compose ps                    # every service should be "running (healthy)"
```

(`docker compose up -d --build --wait` combines the build and start steps.)

| URL                                | What                                           |
| ---------------------------------- | ---------------------------------------------- |
| http://localhost:3000              | Web frontend (includes the platform status view) |
| http://localhost:3000/api/health   | Health check through the frontend's `/api` forwarding |
| http://localhost:8000/api/health   | Health check directly on the API gateway        |

Start-up order is enforced with health-based `depends_on`: each database and the broker become
healthy → services apply migrations and start → gateway → frontend.

## Database initialization

Database initialization is automatic. When a business service container starts, its entrypoint
runs `alembic upgrade head` against **its own** database (retrying for up to 60 s while the
database becomes reachable) and then starts the API. Migrations are idempotent, so restarts are safe.

| Database          | Tables created by `0001_initial_schema`                                     |
| ----------------- | --------------------------------------------------------------------------- |
| `identity`        | `users` (unique `lower(email)`), `outbox_events`                             |
| `jobs`            | `jobs` (status/work mode/employment type checks, listing index), `outbox_events` |
| `applications`    | `applications` (unique `(job_id, candidate_id)`), `job_snapshots`, `user_snapshots`, `processed_events` |

Useful commands:

```sh
docker compose exec identity alembic current                    # applied revision
docker compose exec jobs alembic history                        # available revisions
docker compose run --rm applications alembic upgrade head       # apply migrations manually
docker compose exec jobs-db psql -U jobs -d jobs -c '\dt'       # inspect tables
```

To render the SQL without a database (used by the automated tests):

```sh
cd services/jobs
DATABASE_URL=postgresql+asyncpg://user:pass@localhost/jobs EVENTS_ENABLED=false \
  alembic upgrade head --sql
```

**Persistence.** Each database (and the broker) stores its data in a named volume
(`identity-db-data`, `jobs-db-data`, `applications-db-data`, `broker-data`). Data survives
`docker compose restart`, `docker compose down` / `up` and container recreation; only
`docker compose down -v` deletes it.

## Health check

`GET /api/health` is answered by the gateway, which polls every service's internal `GET /health`
endpoint concurrently (3 s timeout). Each service's endpoint runs `SELECT 1` against its own database.

- **200** — the gateway, all three services and all three databases are available.
- **503** — the gateway is reachable but at least one service or database is not.

```sh
curl -i http://localhost:8000/api/health
```

```json
{
  "status": "ok",
  "gateway": "ok",
  "services": [
    { "name": "identity", "status": "ok", "database": "ok" },
    { "name": "jobs", "status": "ok", "database": "ok" },
    { "name": "applications", "status": "ok", "database": "ok" }
  ]
}
```

Outage and recovery check:

```sh
docker compose stop jobs-db
curl -i http://localhost:8000/api/health     # 503, jobs: {"status":"unavailable","database":"unavailable"}
docker compose start jobs-db
curl -i http://localhost:8000/api/health     # 200 again once PostgreSQL accepts connections
```

Services recover without restarting: the connection pool discards broken connections
(`pool_pre_ping`), and the event relay and consumer retry with backoff.

## Messaging and event catalogue

**Broker topology.**

| Object                       | Type                 | Owner          | Purpose                                         |
| ---------------------------- | -------------------- | -------------- | ----------------------------------------------- |
| `jobboard.events`            | durable topic exchange | all services | Carries every domain event; routing key = event type. |
| `applications.events`        | durable queue        | applications   | Bound to `user.registered`, `job.created`, `job.updated`, `job.closed`. |
| `applications.events.dlx`    | durable fanout exchange | applications | Dead-letter exchange of `applications.events`.  |
| `applications.events.dlq`    | durable queue        | applications   | Messages that can never be processed (malformed). |

**Envelope** (JSON, `content_type: application/json`, persistent delivery, AMQP `message_id` = `event_id`):

```json
{
  "event_id": "4f3c6a1e-9a43-4e1e-8c1e-6a8f1f0b2c3d",
  "event_type": "job.created",
  "event_version": 1,
  "occurred_at": "2026-12-20T10:15:00.123456Z",
  "producer": "jobs",
  "data": { "...": "event-specific payload" }
}
```

**Events.** The consumer side is implemented in M1. Identity emits `user.registered` since M2. The
job events are emitted once the job operations exist (later milestones).

| Event type        | Producer | Consumer     | Payload (`data`)                                                                 | Emitted when                     |
| ----------------- | -------- | ------------ | -------------------------------------------------------------------------------- | -------------------------------- |
| `user.registered` | identity | applications | `user_id` (int), `email` (string), `role` (`Candidate`\|`Employer`)              | An account is created.           |
| `job.created`     | jobs     | applications | `job_id`, `employer_id`, `title`, `company_name`, `status`, `version` (int), `updated_at` (ISO 8601) | A job is created.  |
| `job.updated`     | jobs     | applications | same as `job.created`                                                            | A job's fields change (not closing). |
| `job.closed`      | jobs     | applications | same as `job.created` with `status: "Closed"`                                    | A job is closed.                 |

The Applications service keeps local read models built from these events: `job_snapshots` (owner,
status, title, company, version) and `user_snapshots` (email and role, for applicant listings).

**Delivery guarantees.**

- *Transactional outbox (producers).* An event is written to `outbox_events` in the same database
  transaction as the state change, so committed changes always produce their event. A background
  relay publishes pending events in commit order.
- *At-least-once publishing.* The relay uses publisher confirms and marks an event as published
  only after the broker has confirmed it. Messages are persistent, the exchange and queues are
  durable, and the broker stores its data on a volume. Undelivered events therefore survive restarts
  of the producer, the consumer or the broker.
- *No silent loss before a consumer exists.* Messages are published as `mandatory`. If no queue is
  bound yet (for example, the consumer has never started), the broker returns the message, it stays
  in the outbox, and the relay retries with backoff (up to 30 s).
- *Idempotent consumption.* The consumer acknowledges manually. Each event's `event_id` is recorded
  in `processed_events` in the same transaction as its effect, so duplicates are acknowledged
  without being applied twice.
- *Ordering.* Job events carry a monotonically increasing `version`; a snapshot is updated only by a
  newer version, so re-delivered or out-of-order events cannot overwrite newer state.
- *Failure handling.* Transient failures (for example, the database being down) lead to a
  negative acknowledgement with re-queueing after 5 s, so nothing is lost during an outage.
  Malformed messages or payloads that violate the contract go to the dead-letter queue.

## API gateway routing

The gateway forwards requests unchanged (method, path, query, body, `Authorization` and other
end-to-end headers) and returns the service's response unchanged. A service it cannot reach yields
`503`, a timeout yields `504`, and an unknown `/api` path yields `404`.

| Public path                                                   | Service      |
| ------------------------------------------------------------- | ------------ |
| `/api/health`                                                 | gateway (aggregated) |
| `/api/auth/**`                                                | identity     |
| `/api/jobs/{id}/applications`                                 | applications |
| `/api/me/applications`, `/api/applications/**`                | applications |
| `/api/jobs`, `/api/jobs/**`, `/api/employer/jobs`             | jobs         |

## Accounts and access

The Identity service owns accounts. It registers users, checks credentials and issues **access
tokens**. Every service verifies these tokens **locally**, without calling the Identity service.

### Endpoints

| Method | Path                 | Auth   | Success                                                                    | Errors |
| ------ | -------------------- | ------ | -------------------------------------------------------------------------- | ------ |
| POST   | `/api/auth/register` | –      | `201` `{"id", "email", "role"}`                                            | `422` invalid input, `409` email already registered |
| POST   | `/api/auth/login`    | –      | `200` `{"access_token", "token_type": "bearer", "expires_in", "user": {"id", "email", "role"}}` | `422` missing fields, `401` incorrect email or password |
| GET    | `/api/auth/me`       | Bearer | `200` `{"id", "email", "role"}`                                            | `401` missing, malformed, expired or foreign token, or deleted account |

Every endpoint returns `503` if the Identity database is unavailable. Logout has no endpoint
(see [Logout](#logout)). Responses never contain passwords or password hashes.

```sh
curl -i -X POST http://localhost:8000/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email": "ada@example.com", "password": "correct horse battery", "role": "Candidate"}'
# HTTP/1.1 201 Created
# {"id":1,"email":"ada@example.com","role":"Candidate"}

curl -s -X POST http://localhost:8000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email": "ADA@example.com", "password": "correct horse battery"}'
# {"access_token":"eyJhbGciOiJFZERTQSIs...","token_type":"bearer","expires_in":3600,
#  "user":{"id":1,"email":"ada@example.com","role":"Candidate"}}

curl -s http://localhost:8000/api/auth/me -H "Authorization: Bearer <access_token>"
# {"id":1,"email":"ada@example.com","role":"Candidate"}
```

**Validation** (the backend is authoritative; the frontend applies the same rules for immediate feedback):

| Field      | Rule |
| ---------- | ---- |
| `email`    | Trimmed. At most 254 characters. Must match the browser `type="email"` syntax (WHATWG) and have a dot in the domain. Stored as entered, but compared **case-insensitively**: a unique index on `lower(email)` enforces this even under concurrent registrations. |
| `password` | 8–128 characters (registration). Never trimmed, logged or returned. |
| `role`     | Exactly `Candidate` or `Employer`. |

**Error format.** Errors use `{"detail": "<message>"}`. Validation errors (`422`) list only the location,
message and type of each problem. Submitted values (for example a rejected password) are never echoed:

```json
{"detail": [{"loc": ["body", "password"], "msg": "String should have at least 8 characters", "type": "string_too_short"}]}
```

`401` responses carry `WWW-Authenticate: Bearer`. Login does not reveal whether the email or the
password was wrong. A login with an unknown email also runs a password-hash verification, so response
times do not reveal which emails are registered. Registration necessarily does, because the SRS
requires `409` for duplicate emails.

**Passwords** are hashed with **Argon2id** (argon2-cffi defaults, the RFC 9106 low-memory profile:
3 iterations, 64 MiB, 4 lanes; random salt per hash). Hashing runs in a worker thread so it does not
block other requests.

**Events.** A successful registration writes `user.registered` to the outbox in the same transaction
as the account (see [Messaging and event catalogue](#messaging-and-event-catalogue)).

### Access tokens

| Aspect       | Policy |
| ------------ | ------ |
| Format       | JSON Web Token (RFC 7519) signed with **EdDSA / Ed25519** (RFC 8037). |
| Claims       | `sub` (user id, as a string), `role` (`Candidate`\|`Employer`), `iat`, `exp`, `iss` = `jobboard-identity`, `aud` = `jobboard-api`. |
| Lifetime     | `ACCESS_TOKEN_TTL_MINUTES`, default **60 minutes** (allowed 1–1440). The login response returns it as `expires_in` (seconds). |
| Renewal      | None: there are no refresh tokens. When a token expires, the user signs in again. |
| Transport    | `Authorization: Bearer <access_token>` on protected requests. |
| Signing      | Only the Identity service holds the private key (`JWT_PRIVATE_KEY`). |
| Verification | Every service holds the public key and checks, locally: the signature with the algorithm pinned to EdDSA (`none` and HMAC tokens are rejected), `exp` (10 s clock-skew allowance), `iss`, `aud`, that all claims are present, a positive integer `sub`, and a known `role`. `GET /api/auth/me` additionally requires the account to still exist. |
| Restarts     | Verification is stateless, so tokens stay valid across restarts while the key pair is unchanged (the SRS allows this but does not require it). |

Authorization uses the token's `role`. Each service exposes FastAPI dependencies in
`app/api/dependencies.py`: `CurrentPrincipal` (any valid token, otherwise `401`) and
`CandidatePrincipal` / `EmployerPrincipal` (otherwise `403`). Jobs and Applications already verify
tokens and test these rules. The protected job and application endpoints that use them come in later
milestones. Ownership rules (an employer's own jobs, a candidate's own applications) are enforced by
the service that owns the data.

**Keys.** Both keys are base64-encoded raw 32-byte Ed25519 keys, and they must form a pair. The
Identity service refuses to start without a valid `JWT_PRIVATE_KEY`; Jobs and Applications refuse to
start without a valid `JWT_PUBLIC_KEY`. `.env.example` ships a **development-only** pair. It is
public in this repository, so anyone can forge tokens with it. For any shared environment, generate
your own pair and put both lines into `.env`:

```sh
docker compose run --rm --no-deps -e RUN_MIGRATIONS=false identity python -m app.security.keygen
# JWT_PRIVATE_KEY=...
# JWT_PUBLIC_KEY=...
```

To **rotate** the keys, replace both values and run `docker compose up -d`, which recreates the
three services. Existing tokens then fail verification: users see "Your session has ended" and sign
in again.

### Logout

Logout is **client-side only**, as the SRS specifies. The frontend deletes the access token and the
user state from memory and from `localStorage`, in every open tab, and then shows the sign-in page.
Protected pages then require signing in again. There is no server-side session to end, so a token
that was already issued stays valid until its `exp`. The short default lifetime limits this window.

### Frontend session handling

- **Storage.** After login, the session `{accessToken, expiresAt, user}` is kept in
  `localStorage` (`jobboard.session`). It survives page reloads and is shared by all tabs.
  `expiresAt` is computed from `expires_in` using the browser's clock, so a clock difference with the
  server does not matter.
- **Restore.** On page load, a stored session is used immediately and confirmed once with
  `GET /api/auth/me`. A `401` ends the session with the notice "Your session has ended". A network
  error keeps the session, because the API still authorizes every request itself.
- **Expiry.** A timer ends the session when the token expires. Protected pages then redirect to
  sign-in, and the user returns to the same page after signing in again.
- **Tabs.** Signing in or out in one tab updates the others (the `storage` event).
- **Guards.** `RequireAuth` (optionally role-restricted) protects pages, for user experience only.
  Authorization is always enforced by the backend.
- **Why `localStorage`.** Any script running on the same origin can read it. The exposure is
  limited because React escapes all output, the frontend loads no third-party scripts, nginx sends a
  strict `Content-Security-Policy` (same-origin scripts only, no inline code), and tokens are
  short-lived. `HttpOnly` cookies would require CSRF protection and a server-side logout endpoint,
  which the SRS API contract does not include.

## Frontend

- **M1 scope.** The application shell (header, skip link, main landmark, footer), the home route
  with the **platform status** view (backed by `GET /api/health`, demonstrating frontend → gateway →
  services connectivity), a not-found page and a route error page. The seven SRS pages follow in
  later milestones together with their endpoints. The status view is transitional and will move
  out of the home page when the job listings take its place.
- **M2 scope.** *Sign in* (`/login`), *Create account* (`/register`) and the protected *Your
  account* page (`/account`, the interface for `GET /api/auth/me`). Header account navigation shows
  *Sign in* / *Create account* for guests, or the account (email and role) and *Sign out*. A
  "session ended" notice appears after expiry. Forms validate on submit, then live as fields change.
  Each field shows its error under it (linked with `aria-describedby`), and focus moves to the first
  invalid field. Server errors are mapped to friendly messages, and raw server text is never shown.
  Buttons show their progress while a request runs. The password field has a *Show* toggle, and the
  account type is chosen with radio cards. There is no "confirm password" field: the *Show* toggle
  lets users check what they typed instead.
- **Structure.** `src/api` (HTTP client and typed API functions), `src/types` (shared types),
  `src/features/<feature>` (feature components and hooks; `features/auth` holds the session
  provider, guard, forms and account navigation), `src/components/ui` and `src/components/form`
  (reusable presentational components), `src/forms` (form state, validation flow and server-error
  mapping), `src/components/layout`, `src/pages`, `src/app` (routes),
  `src/styles` (design tokens and global styles), `src/utils`.
- **Styling.** CSS Modules co-located with components, plus a single design-token file
  (`src/styles/tokens.css`) for colours, typography, spacing, radii and shadows. No CSS framework or
  component library is used, which keeps dependencies minimal. System fonts are used, so no external
  font requests are made.
- **Accessibility.** Semantic landmarks, a skip link, visible `:focus-visible` rings, status
  communicated with icon + text (never colour alone), `role="status"`/`role="alert"` feedback,
  busy buttons that stay focusable (`aria-disabled`), reduced-motion support. Token colour pairs
  are checked automatically against WCAG AA contrast ratios.
- **Additional libraries.** `react-router` (routing). Development only: Vitest, Testing Library,
  jsdom, axe-core, ESLint plugins, Prettier.
- **Local development** (with the backend running in Docker):

  ```sh
  cd frontend
  npm ci
  npm run dev      # http://localhost:5173, proxies /api to http://localhost:8000
  ```

## Testing and static checks

Run everything that does not require containers with one command (creates `.venv/`, needs
Python 3.12 and Node.js):

```sh
scripts/run-checks.sh
```

Or per component:

```sh
# Python services and gateway (repeat for services/jobs, services/applications, gateway)
cd services/identity
python3.12 -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
ruff check . && ruff format --check .
mypy
pytest

# Frontend
cd frontend
npm ci
npm run lint && npm run format:check
npm test
npm run build      # includes the TypeScript type-check (tsc -b)

# Compose file
docker compose --env-file .env.example config --quiet
```

What the automated tests cover (M1 and M2):

| Component    | Coverage                                                                                         |
| ------------ | ------------------------------------------------------------------------------------------------ |
| identity     | health 200/503, settings and secret handling, outbox relay (ordering, partial failure, retry loop), publisher (persistent messages, mandatory routing, unroutable/connection errors), migrations (offline PostgreSQL DDL), case-insensitive unique email, role check. **M2:** registration (201 for both roles, Argon2id hash stored, `user.registered` outbox event, duplicate email case-insensitively → 409 including a simulated concurrent race, 14 invalid inputs → 422 without echoing values, malformed JSON, DB down → 503); login (token + `expires_in` + user, case-insensitive/trimmed email, wrong password / unknown email → identical 401); `/me` (200, missing/malformed/Basic/expired/foreign-key/wrong-issuer/wrong-audience token and deleted account → 401 with `WWW-Authenticate`, token reuse after client-side logout); token claims, expiry and leeway, tampering, `none`/HS256 algorithm confusion, invalid claims; password hashing; key configuration and generator; the `.env.example` key pair matches |
| jobs         | the same infrastructure tests, plus job defaults (`Published`, version 1) and enum constraints. **M2:** local token verification and role guards (valid token for each role, missing/malformed/expired/foreign/invalid-claim tokens → 401, wrong role → 403), public-key configuration |
| applications | health, settings, migrations, unique `(job_id, candidate_id)`, event processing (read-model projection, duplicate delivery, out-of-order versions, unknown events, invalid payloads, rollback on failure), consumer acknowledgement policy (ack / dead-letter / requeue), queue topology. **M2:** the same token-verification and role-guard tests as jobs |
| gateway      | routing of every SRS endpoint, request/response forwarding (including `Authorization`), hop-by-hop header filtering, redirect `Location` rewriting, 404/503/504, `401` + `WWW-Authenticate` passed through, health aggregation (all up, database down, service unreachable, malformed payload) |
| frontend     | health API parsing, status panel loading/success/degraded/error/retry states, routing and landmarks, skip link, not-found navigation, button behaviour, axe-core checks of rendered pages, WCAG contrast of design tokens. **M2:** HTTP client and auth API (status mapping, no server details shown), session store (expiry, malformed/unavailable storage), client validation, redirect safety (no open redirects), session provider (restore + `/me` confirmation, 401 → session ended, offline tolerance, expiry timer, cross-tab sync, sign-out), sign-in and registration flows (validation, focus management, 401/409/422/network errors, pending state, auto sign-in, password toggle), protected account page (redirect and return, retry, rejected token), logout (storage cleared, header updated, pages protected again), role guard (403 view), axe-core checks of the new pages and states |

### Frontend smoke-test procedure (manual, repeatable)

With the system running (`docker compose up -d --wait`):

1. Open http://localhost:3000. The page shows "Connecting employers and job seekers" and a
   *Platform status* panel reporting **All services are operational**, with three cards (Accounts,
   Jobs, Applications) showing "Operational" and "Database: Connected".
2. Press <kbd>Tab</kbd> once: a "Skip to main content" link appears. Press <kbd>Enter</kbd>; focus
   moves to the main content. Continue tabbing: the JobBoard logo link and the *Check again* button
   show a visible focus ring.
3. Run `docker compose stop jobs-db`, then activate *Check again*. The panel shows **Some services are
   unavailable**, and the Jobs card reads "Unavailable" / "Database: Unavailable".
4. Run `docker compose start jobs-db`, wait a few seconds, then activate *Check again*. All services are
   operational again.
5. Open http://localhost:3000/does-not-exist. A *Page not found* page appears; *Go to the home
   page* returns to the home page.
6. Resize the window (or use device emulation) to widths of 320, 375, 768 and 1280 px. There is no
   horizontal scrolling, the status cards reflow into one or more columns, and the *Check again* button
   wraps below the heading on narrow screens.

Accounts and access (M2). Use a fresh email address each time, e.g. `ada+1@example.com`:

7. In the header, choose **Create account**. Submit the empty form: three errors appear under the
   fields, focus moves to *Email address*, and the role cards are outlined. Enter `ada@localhost` and
   `short`: the messages change to "Enter a valid email address…" and "Use at least 8 characters."
8. Enter a valid email and the password `correct horse battery`. Choose *Show* to check it, choose
   **Candidate** (click the card, or use the arrow keys), and submit. The button reads "Creating
   account…". You are signed in and taken to the home page, and the header shows your email (on narrow
   screens only the role), a *Candidate* badge and **Sign out**.
9. Open the header account link (*Your account*). The page shows your email, the account type and
   "Signed in until" (one hour from now with the default lifetime).
10. Reload the page: you stay signed in. Open a second tab on http://localhost:3000/account.
11. Choose **Sign out** in the first tab. The sign-in page appears with "You’ve signed out", and the
    header shows *Sign in* / *Create account*. The second tab switches to the sign-in page as well.
    In the browser's developer tools, *Application → Local Storage* no longer contains `jobboard.session`.
12. Open http://localhost:3000/account: you are redirected to sign in. Enter a wrong password: the
    alert "Incorrect email or password." appears. Sign in correctly: you return to *Your account*.
13. Register again with the same email in different letter case (e.g. `ADA+1@Example.com`): the
    email field reports "An account with this email address already exists."
14. Expiry (optional): set `ACCESS_TOKEN_TTL_MINUTES=1` in `.env`, run `docker compose up -d identity`,
    sign in and wait one minute. The notice "Your session has ended" appears, and *Your account*
    redirects to sign in. Restore the value afterwards.
15. Repeat steps 7–12 at 320 px and 375 px widths and with the keyboard only (<kbd>Tab</kbd>,
    <kbd>Shift</kbd>+<kbd>Tab</kbd>, arrow keys, <kbd>Enter</kbd>/<kbd>Space</kbd>). Every control
    is reachable and shows a focus ring, and nothing overflows horizontally.

## Technical decisions

| Decision | Rationale |
| -------- | --------- |
| **RabbitMQ** as broker | Mature open-source broker with durable topic exchanges, persistent messages, publisher confirms, manual acks and dead-lettering: exactly the guarantees the architecture requires. Classic durable queues are used rather than quorum queues because a quorum queue's delivery limit would dead-letter events during a long database outage. |
| **Transactional outbox + idempotent inbox** | Gives "committed change ⇒ event eventually delivered" and "duplicates have no effect" without distributed transactions. |
| **Mandatory publishing** instead of pre-declared queues | Producers do not need to know consumer queues; events stay in the outbox until a consumer's queue is bound. |
| **Per-aggregate `version` on jobs** | Lets the read model ignore stale or re-ordered events. |
| **Candidate email via `user.registered` read model** | The Applications service must list applicant emails (owned by Identity) without synchronous calls; a local read model fed by events satisfies the architecture's data-propagation rule. |
| **FastAPI gateway** (not nginx) | The gateway must aggregate health across services; a small FastAPI/httpx proxy does that, is testable, and keeps routing declarative with no business logic. Its own OpenAPI UI is disabled. |
| **Frontend nginx forwards `/api` to the gateway** | Same-origin requests (no CORS); the gateway remains the only component that routes to services. The Docker DNS resolver is re-queried so a restarted gateway is found again. |
| **Self-contained services** (no shared Python package) | Each service builds and deploys independently. The small infrastructure modules (settings, DB session, envelope) are intentionally duplicated rather than coupled through a shared library. |
| **Migrations in the container entrypoint** | No extra one-off Compose services; every start converges the schema; retry loop tolerates a slow database. |
| **Network isolation per database** | Enforces data ownership at the network level in addition to separate credentials. |
| **Integer identifiers** | Simple, consistent JSON representation (`BIGSERIAL`), as allowed by the SRS. Event ids are UUIDs. |
| **Async SQLAlchemy + asyncpg; SQLite in unit tests** | Fits FastAPI and the async broker client. Unit tests use SQLite (no database server may be started in the development sandbox); PostgreSQL-specific DDL is verified by rendering the migrations offline. |
| **EdDSA (Ed25519) JWT access tokens** | Asymmetric signing means only Identity can issue tokens, while every service verifies them locally (architecture §7) and holds no signing secret. Ed25519 keys are small and fast and have no unsafe parameter choices. The verifier pins the algorithm, which rules out `alg: none` and HMAC key-confusion attacks. |
| **No refresh tokens; 60-minute default lifetime** | The SRS asks for a simple, documented token approach with client-side logout. A short lifetime bounds how long a discarded token stays valid; refresh tokens would add server-side state the SRS does not ask for. |
| **Argon2id** for passwords | Current OWASP recommendation; memory-hard. argon2-cffi defaults (RFC 9106 low-memory profile). |
| **Email syntax = browser `type="email"` rule + dotted domain** (no `email-validator`) | Frontend and backend accept exactly the same addresses. `email-validator` would reject special-use test domains such as `.test`, which evaluation fixtures commonly use. Ownership of an address is not verified (email verification is out of SRS scope). |
| **Session in `localStorage`** | Survives reloads and syncs tabs; risks and mitigations are described in [Frontend session handling](#frontend-session-handling). |
| **Token verification duplicated in Jobs/Applications** | Consistent with "self-contained services": a small verifier module per service instead of a shared library. The claim contract is documented above and covered by each service's tests. |
| **TypeScript 6.0 and ESLint 9** (not the newest majors) | `typescript-eslint` supports TypeScript < 6.1, and `eslint-plugin-jsx-a11y` does not yet support ESLint 10. npm warns that ESLint 9 is deprecated; this is expected. |

## Stopping, logs and resetting data

```sh
docker compose logs -f gateway jobs      # follow logs of selected services
docker compose stop                      # stop containers, keep them and all data
docker compose down                      # remove containers and networks, keep volumes (data)
docker compose down -v                   # remove containers AND delete all databases and broker data
```
