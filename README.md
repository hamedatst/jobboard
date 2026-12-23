# JobBoard — microservices implementation

JobBoard is a small recruitment platform connecting employers and job seekers, implemented in
the **microservices** architectural style defined in
[`docs/architecture-microservices.md`](docs/architecture-microservices.md) against the
requirements in [`docs/SRS.md`](docs/SRS.md) (SRS v1.0).

> **Milestone status — M3 (job postings and search).**
>
> - **M1:** the complete system starts with Docker Compose: frontend, API gateway, the three
>   business services with their own PostgreSQL databases, the message broker, migrations, the event
>   infrastructure and the aggregated health endpoint.
> - **M2:** registration, login, logout and current-user lookup. Access tokens are issued by the
>   Identity service and verified locally by every service. The frontend has *Sign in*,
>   *Create account* and *Your account* pages and header account navigation.
> - **M3:** employers create, edit, close and list their own jobs; everyone browses, searches,
>   filters and pages through published jobs and opens their details. The Jobs service now emits
>   `job.created`, `job.updated` and `job.closed`. The frontend has *Job search* (home page),
>   *Job details*, *Your job postings*, *Post a job* and *Edit job*.
>
> The application endpoints and pages are **not implemented yet** (M4/M5): the gateway already
> routes their paths, and the Applications service answers `404` for now.
>
> Verification records and known limitations:
> [`M1`](docs/milestones/M1-local-startup.md), [`M2`](docs/milestones/M2-accounts-and-access.md),
> [`M3`](docs/milestones/M3-job-postings-and-search.md).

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
- [Job postings and search](#job-postings-and-search)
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
| `identity`        | Identity service     | Registration, login, current user, access tokens.                                |
| `jobs`            | Jobs service         | Job lifecycle, employer listing, public browsing and search.                     |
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
│   └── milestones/            # verification record per milestone (M1–M3)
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

**Events.** The consumer side is implemented in M1. Identity emits `user.registered` since M2, and
Jobs emits the three job events since M3. A job update that changes nothing emits no event.

| Event type        | Producer | Consumer     | Payload (`data`)                                                                 | Emitted when                     |
| ----------------- | -------- | ------------ | -------------------------------------------------------------------------------- | -------------------------------- |
| `user.registered` | identity | applications | `user_id` (int), `email` (string), `role` (`Candidate`\|`Employer`)              | An account is created.           |
| `job.created`     | jobs     | applications | `job_id`, `employer_id`, `title`, `company_name`, `status`, `version` (int), `updated_at` (ISO 8601) | A job is created.  |
| `job.updated`     | jobs     | applications | same as `job.created`                                                            | A job's fields change, or a closed job is published again. |
| `job.closed`      | jobs     | applications | same as `job.created` with `status: "Closed"`                                    | A job is closed (other fields may change in the same update). |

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

Authorization uses the token's `role`. Each service authenticates requests with FastAPI
dependencies in `app/api/dependencies.py`: `CurrentPrincipal` (any valid token, otherwise `401`);
Jobs also has `OptionalPrincipal` for public endpoints that show more to a signed-in owner (no token
is fine, an invalid token is `401`). **Role and ownership rules are business rules** and are enforced
in the service layer (`app/services`) of the service that owns the data. For example, only employers
manage jobs, and only a job's owner may change it; both violations return `403`
(see [Job postings and search](#job-postings-and-search)). The Applications service keeps the M2
role guards (`CandidatePrincipal` / `EmployerPrincipal`) for its endpoints, which arrive in M4/M5.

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

## Job postings and search

The Jobs service owns job postings. Employers create, edit and close their **own** jobs; guests and
signed-in users browse and search **published** jobs. Jobs are never deleted (out of SRS scope).

### Endpoints

| Method | Path                 | Auth                   | Success                                                   | Errors |
| ------ | -------------------- | ---------------------- | --------------------------------------------------------- | ------ |
| GET    | `/api/jobs`          | –                      | `200` page of published jobs, newest first                | `422` invalid query parameters |
| GET    | `/api/jobs/{id}`     | optional Bearer        | `200` job: a published job, or a closed job for its owner | `404` unknown job, or closed and the caller is not its owner; `401` an invalid token was sent; `422` id not a positive integer |
| POST   | `/api/jobs`          | Bearer, Employer       | `201` the new job (`status: "Published"`)                 | `401`; `403` not an employer; `422` invalid fields |
| PATCH  | `/api/jobs/{id}`     | Bearer, job owner      | `200` the updated job                                     | `401`; `403` not an employer, or another employer's job; `404` unknown job; `422` invalid fields |
| GET    | `/api/employer/jobs` | Bearer, Employer       | `200` page of the caller's jobs, published and closed, newest first | `401`; `403` not an employer; `422` invalid pagination |

Every endpoint returns `503` if the Jobs database is unavailable. Errors use the same format as the
Identity service (`{"detail": ...}`; `422` lists only location, message and type, never the submitted
values). Fixed messages: `403` "Only employer accounts can manage job postings." or "You can only change
your own job postings."; `404` "Job not found.".

**Job object** (timestamps are ISO 8601 in UTC with an offset):

```json
{
  "id": 7, "employer_id": 2,
  "title": "Backend Engineer", "company_name": "Acme Corp",
  "description": "Build and operate the services behind our platform…",
  "location": "Berlin, Germany", "work_mode": "Hybrid", "employment_type": "Full-time",
  "status": "Published",
  "created_at": "2026-12-23T09:30:00+00:00", "updated_at": "2026-12-23T09:30:00+00:00"
}
```

**Page object** (both list endpoints): `{"items": [...], "page": 1, "page_size": 10, "total": 23}`.
`total` counts all matching jobs before pagination. A page past the end returns `200` with
`items: []` and the real `total`.

**Fields** (the backend is authoritative; the frontend applies the same rules for immediate feedback):

| Field             | Rule |
| ----------------- | ---- |
| `title`           | 3–120 characters after trimming surrounding whitespace. |
| `company_name`    | 2–100 characters after trimming. |
| `description`     | 30–5,000 characters after trimming. Line breaks are kept. |
| `location`        | 2–100 characters after trimming. |
| `work_mode`       | Exactly `Remote`, `Hybrid` or `On-site`. |
| `employment_type` | Exactly `Full-time`, `Part-time` or `Internship`. |
| `status`          | Exactly `Published` or `Closed`. Update only. |

Text fields must not contain NUL characters (`\u0000`), which PostgreSQL cannot store; they are
rejected with `422` like other invalid input.

- **Create** requires the six descriptive fields. Other fields are ignored: a new job is always
  `Published`, and its `employer_id` is the caller.
- **Update** is partial: send any subset of the six fields and `status`. `null` values are rejected
  (`422`), and `{}` returns the job unchanged. Values equal to the current ones are not counted as
  changes. If nothing changes, no event is emitted. Every real change increments the job's `version`
  and sets `updated_at`.
- **Closing** is `PATCH {"status": "Closed"}`. The job disappears from search, and its details
  return `404` to everyone except its owner. Existing applications are untouched: they live in the
  Applications service, which only updates its job snapshot from the `job.closed` event. A closed job
  can be published again with `{"status": "Published"}`, because `status` is an editable field.

### Search and pagination

| Parameter         | Meaning |
| ----------------- | ------- |
| `q`               | Case-insensitive substring of the title **or** the company name. |
| `location`        | Case-insensitive substring of the location. |
| `work_mode`       | Exact work mode (`Remote`, `Hybrid`, `On-site`). |
| `employment_type` | Exact employment type (`Full-time`, `Part-time`, `Internship`). |
| `page`            | Page number, 1–2,147,483,647. Default `1`. |
| `page_size`       | Records per page: any positive whole number up to 2,147,483,647. Default `10`. |

- All supplied filters must match (AND). Empty values (`?work_mode=`) count as "not supplied", as
  HTML forms send them. Text filters are trimmed and limited to 200 characters. `%` and `_` match
  literally (they are escaped in the SQL `LIKE`). Unknown parameters are ignored.
- Invalid values return `422`: `page` or `page_size` below 1, above 2,147,483,647 or not a whole
  number; an unknown `work_mode`/`employment_type` (the values are case-sensitive); a filter longer
  than 200 characters or containing a NUL character.
- Order: `created_at` descending, then `id` descending. The tie-break makes the order total, so
  consecutive pages never omit or duplicate jobs while the data is unchanged.
- `/api/employer/jobs` accepts `page` and `page_size` with the same rules.

```sh
TOKEN=...   # access token of an employer (see Accounts and access)
curl -s -X POST http://localhost:8000/api/jobs -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"title": "Backend Engineer", "company_name": "Acme Corp", "location": "Berlin, Germany",
       "work_mode": "Hybrid", "employment_type": "Full-time",
       "description": "Build and operate the services behind our recruitment platform."}'
# {"id":1,"employer_id":2,"title":"Backend Engineer",...,"status":"Published",...}

curl -s 'http://localhost:8000/api/jobs?q=ENGINEER&location=berlin&work_mode=Hybrid&page_size=5'
# {"items":[{"id":1,...}],"page":1,"page_size":5,"total":1}

curl -s -X PATCH http://localhost:8000/api/jobs/1 -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"status": "Closed"}'
# {"id":1,...,"status":"Closed",...}

curl -s http://localhost:8000/api/employer/jobs -H "Authorization: Bearer $TOKEN"
# {"items":[{"id":1,...,"status":"Closed",...}],"page":1,"page_size":10,"total":1}
```

**Events.** Each successful creation or change writes its event (`job.created`, `job.updated` or
`job.closed`) to the outbox in the same transaction (see
[Messaging and event catalogue](#messaging-and-event-catalogue)). Updates lock the job row
(`SELECT … FOR UPDATE`), so concurrent changes are applied one after the other and `version`
increases by exactly one per change.

## Frontend

- **M1 scope.** The application shell (header, skip link, main landmark, footer), the home route
  with the **platform status** view (backed by `GET /api/health`, demonstrating frontend → gateway →
  services connectivity), a not-found page and a route error page. The seven SRS pages follow in
  later milestones together with their endpoints. Since M3 the status view is the *System status*
  page (`/status`, linked in the footer), and the home page shows the job listings.
- **M2 scope.** *Sign in* (`/login`), *Create account* (`/register`) and the protected *Your
  account* page (`/account`, the interface for `GET /api/auth/me`). Header account navigation shows
  *Sign in* / *Create account* for guests, or the account (email and role) and *Sign out*. A
  "session ended" notice appears after expiry. Forms validate on submit, then live as fields change.
  Each field shows its error under it (linked with `aria-describedby`), and focus moves to the first
  invalid field. Server errors are mapped to friendly messages, and raw server text is never shown.
  Buttons show their progress while a request runs. The password field has a *Show* toggle, and the
  account type is chosen with radio cards. There is no "confirm password" field: the *Show* toggle
  lets users check what they typed instead.
- **M3 scope.**
  - *Job search* is the home page (`/`). It has a keyword field (title or company), a location
    field, and work mode and employment type selects. Results are cards (title, company, location,
    work mode, employment type, a short excerpt and the posting date), newest first, with a live
    result count ("Showing 11–20 of 35 jobs.") and pagination. Pagination shows previous/next and
    page numbers, collapsing to "Page n of m" on narrow screens; changing page moves focus to the
    results heading. The page has loading, empty ("No jobs match your search" with *Clear search*),
    error (with *Try again*) and past-the-end states. The criteria live in the URL
    (`?q=&location=&work_mode=&employment_type=&page=`, the API's names), so searches can be
    bookmarked and shared, and Back/Forward restore them; invalid values are ignored.
  - *Job details* (`/jobs/:id`) shows the complete description (line breaks kept) and an overview.
    The back link returns to the list the job was opened from. The owning employer also sees the
    status, *Edit job*, and a notice when the job is closed. Unknown or closed jobs show "This job
    isn’t available".
  - *Your job postings* (`/employer/jobs`, employers only) lists the employer's jobs, published and
    closed, with status badges (icon + text), dates, *Edit*, *Close job* and *Publish again*.
    Closing asks for confirmation inline and states that applications are kept. Focus moves to the
    confirmation and back. The list is paginated, has an empty state with *Post your first job*,
    and confirms each saved change.
  - *Post a job* (`/employer/jobs/new`) and *Edit job* (`/employer/jobs/:id/edit`) share one form,
    which applies the backend's rules. The description has a character counter, and the edit form
    adds the status. Server errors are mapped to the fields, as in M2. The edit page loads the job
    and offers the form only to its owner.
  - The header has a main navigation: *Find jobs*, plus *My jobs* for employers. Current pages are
    marked with `aria-current`.
  - No *Apply* button is shown yet: applications arrive in M4.
- **Structure.** `src/api` (HTTP client and typed API functions), `src/types` (shared types),
  `src/features/<feature>` (feature components and hooks; `features/auth` holds the session
  provider, guard, forms and account navigation), `src/components/ui` and `src/components/form`
  (reusable presentational components), `src/forms` (form state, validation flow and server-error
  mapping), `src/hooks` (`useResource`: loading data for a key, aborting superseded requests,
  retry), `src/components/layout`, `src/pages`, `src/app` (routes), `src/styles` (design tokens
  and global styles), `src/utils`. `features/jobs` holds the job cards, search form, results, job
  form, status badge, validation and URL/navigation helpers.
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

What the automated tests cover (M1–M3):

| Component    | Coverage                                                                                         |
| ------------ | ------------------------------------------------------------------------------------------------ |
| identity     | health 200/503, settings and secret handling, outbox relay (ordering, partial failure, retry loop), publisher (persistent messages, mandatory routing, unroutable/connection errors), migrations (offline PostgreSQL DDL), case-insensitive unique email, role check. **M2:** registration (201 for both roles, Argon2id hash stored, `user.registered` outbox event, duplicate email case-insensitively → 409 including a simulated concurrent race, 14 invalid inputs → 422 without echoing values, malformed JSON, DB down → 503); login (token + `expires_in` + user, case-insensitive/trimmed email, wrong password / unknown email → identical 401); `/me` (200, missing/malformed/Basic/expired/foreign-key/wrong-issuer/wrong-audience token and deleted account → 401 with `WWW-Authenticate`, token reuse after client-side logout); token claims, expiry and leeway, tampering, `none`/HS256 algorithm confusion, invalid claims; password hashing; key configuration and generator; the `.env.example` key pair matches |
| jobs         | the same infrastructure tests, plus job defaults (`Published`, version 1) and enum constraints. **M2:** local token verification (valid token for each role, missing/malformed/expired/foreign/invalid-claim tokens → 401), public-key configuration. **M3:** creation (201, defaults, trimming, ignored `status`, `job.created` outbox payload; every field limit and enum → 422 at and beyond the boundaries; NUL characters; missing fields; values not echoed); anonymous/invalid token → 401, candidate → 403; details (published for everyone, closed → 404 except for the owner, invalid ids → 422, invalid token → 401); updates (partial, version and `updated_at`, `job.updated`/`job.closed` payloads, reopening, no-op without event, `null`/invalid values → 422, candidate/other employer → 403 with the job unchanged, unknown job → 404); search (published only, title-or-company and location case-insensitive, exact enums, combined filters, `%`/`_` literal, blank parameters ignored, newest first, 23 jobs over 3 pages without gaps or duplicates, any positive page size up to 2³¹−1, past the end, 13 invalid parameter cases → 422); employer listing (own published and closed jobs only, pagination, 401/403/422); deletion → 405; database down → 503 |
| applications | health, settings, migrations, unique `(job_id, candidate_id)`, event processing (read-model projection, duplicate delivery, out-of-order versions, unknown events, invalid payloads, rollback on failure), consumer acknowledgement policy (ack / dead-letter / requeue), queue topology. **M2:** the same token-verification and role-guard tests as jobs |
| gateway      | (unchanged in M3; already covers the job paths) routing of every SRS endpoint, request/response forwarding (including `Authorization`), hop-by-hop header filtering, redirect `Location` rewriting, 404/503/504, `401` + `WWW-Authenticate` passed through, health aggregation (all up, database down, service unreachable, malformed payload) |
| frontend     | health API parsing, status panel loading/success/degraded/error/retry states, routing and landmarks, skip link, not-found navigation, button behaviour, axe-core checks of rendered pages, WCAG contrast of design tokens. **M2:** HTTP client and auth API (status mapping, no server details shown), session store (expiry, malformed/unavailable storage), client validation, redirect safety (no open redirects), session provider (restore + `/me` confirmation, 401 → session ended, offline tolerance, expiry timer, cross-tab sync, sign-out), sign-in and registration flows (validation, focus management, 401/409/422/network errors, pending state, auto sign-in, password toggle), protected account page (redirect and return, retry, rejected token), logout (storage cleared, header updated, pages protected again), role guard (403 view), axe-core checks of the new pages and states. **M3:** jobs API client (query building, response parsing, status and field-name mapping, headers), pagination helpers and component, text excerpts, job validation (boundaries, trimming, code points), URL criteria and safe back links, `useResource` (key changes, aborts, retry); job search (listing, search and filters → URL and request, page reset, Back/Forward, invalid and over-long URL values, pagination with focus, empty/no-results/past-the-end/error states, focus kept after *Try again* and *Clear search*, rejected criteria, opening a job and returning); job details (full description, overview, 404, malformed id, retry, owner actions for a closed job, none for candidates or other employers, rejected token → anonymous reload); employer dashboard (guest redirect, candidate 403 view, list with badges, close with confirmation and focus, cancel, publish again, failed change, rejected token, pagination, empty, retry); post/edit forms (role guard, guidance, client validation and focus, request body, success notice shown once, server 422/403, prefill, status change, other employer's job, unknown job); main navigation per role; status page; axe-core checks of every new page and state |

### Frontend smoke-test procedure (manual, repeatable)

With the system running (`docker compose up -d --wait`):

1. Open http://localhost:3000 and choose **Platform status** in the footer (since M3 the home page
   is the job search). The *System status* page shows a *Platform status* panel reporting **All
   services are operational**, with three cards (Accounts, Jobs, Applications) showing "Operational"
   and "Database: Connected".
2. Press <kbd>Tab</kbd> once: a "Skip to main content" link appears. Press <kbd>Enter</kbd>; focus
   moves to the main content. Continue tabbing: the header links and the *Check again* button show a
   visible focus ring.
3. Run `docker compose stop jobs-db`, then activate *Check again*. The panel shows **Some services are
   unavailable**, and the Jobs card reads "Unavailable" / "Database: Unavailable".
4. Run `docker compose start jobs-db`, wait a few seconds, then activate *Check again*. All services are
   operational again.
5. Open http://localhost:3000/does-not-exist. A *Page not found* page appears; *Go to the home
   page* returns to the job search.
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

Job postings and search (M3). Use two employer accounts (*E1*, *E2*) and one candidate (*C*),
created as in step 8:

16. Sign in as *E1*. The header shows **Find jobs** and **My jobs**. Open *My jobs*: "You haven’t
    posted any jobs yet" with **Post your first job**.
17. Choose **Post a job** and submit the empty form: six messages appear and focus moves to *Job
    title*. Type 10 characters into *Job description*: the counter reads "10 / 5,000 characters".
18. Fill in a valid job (e.g. *Backend Engineer*, *Acme Corp*, *Berlin, Germany*, *Hybrid*,
    *Full-time*, a description of two paragraphs) and choose **Publish job**. The dashboard shows
    "Job published" and the job with a **Published** badge. Post a second job (*Data Analyst*,
    *Remote*, *Part-time*, location *Lisbon*).
19. Sign out and open the home page as a guest. Both jobs are listed, newest first ("2 jobs found.").
    Search `ENGINEER`: only *Backend Engineer* remains, and the URL contains `?q=ENGINEER`. Search
    `acme` (company name): the job is found. Clear the keyword, set *Location* `lisbon` and *Work
    mode* **Remote**: only *Data Analyst*. Choose **Employment type** *Internship*: "No jobs match
    your search" with **Clear search**. Use the browser's Back button: the previous criteria and
    results return.
20. Open *Backend Engineer*. The full description shows its paragraphs; the overview lists company,
    location, work mode, employment type and posting date; there is no *Edit job*. **Back to search
    results** returns to the same search.
21. Pagination: as *E1*, post 11 more jobs (or use `curl` as shown in
    [Search and pagination](#search-and-pagination)). The home page shows "Showing 1–10 of 13
    jobs." and page links; **Next** shows 11–13, the URL contains `page=2`, and keyboard focus is on
    the results heading. No job appears on both pages.
22. As *E1*, on *My jobs*, choose **Close job** on *Data Analyst*: a confirmation explains that
    applications are kept; **Keep it open** cancels, **Yes, close job** closes it, and the badge
    changes to **Closed**. As a guest, the job is no longer in the search results, and its address
    (`/jobs/<id>`) shows "This job isn’t available". As *E1*, the same address shows the job with
    "This job is closed". Choose **Publish again** on the dashboard: the job is searchable again.
23. As *E1*, choose **Edit** on a job, change the title and the status, and save: "Changes saved"
    appears and the new title is shown. Clear the title and save: "Enter a job title." appears.
24. Ownership and roles: sign in as *E2* and open `/employer/jobs/<id of E1's job>/edit`: "You can’t
    edit this job". Sign in as *C*: the header has no *My jobs*, and `/employer/jobs` and
    `/employer/jobs/new` show "This page isn’t available to your account". With *E2*'s and *C*'s
    tokens, `curl -X PATCH .../api/jobs/<id>` returns `403`, and `curl -X POST .../api/jobs` as *C*
    returns `403`.
25. Repeat steps 19–23 at 320, 375, 768 and 1280 px: the search form stacks into one or two
    columns, the cards form one or two columns, pagination collapses to "Previous · Page n of m ·
    Next", the header navigation wraps to its own row on narrow screens, and nothing overflows
    horizontally.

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
| **Role and ownership checks in the service layer** (Jobs) | Architecture §6 places permissions with the business service; the API layer only authenticates. The rules are therefore enforced the same way for every endpoint and tested independently of HTTP. |
| **Closed jobs: details `404` for everyone except their owner** | The SRS removes closed jobs from public listings, but the owner must still view and edit them; for everyone else a closed job's page behaves like a missing one. Changing another employer's job is always `403` ("insufficient permissions" in the SRS), whatever its status; this tells that employer that the id exists, which sequential ids reveal anyway. |
| **Order `created_at DESC, id DESC`** | "Newest first" as the SRS requires; the `id` tie-break makes the order total, so offset pagination neither omits nor duplicates jobs while the data is unchanged. |
| **Any positive `page_size`** | The SRS defines every positive page size as valid, so only the 32-bit integer range is enforced (it keeps `LIMIT`/`OFFSET` within PostgreSQL's `BIGINT`). A large page size returns at most the matching jobs; the frontend always requests 10. |
| **Escaped, case-insensitive `LIKE` substring search** | Matches the SRS definition (substring, case-insensitive) exactly; `%` and `_` typed by users match literally. No full-text engine is needed at this scale (see the M3 limitations). |
| **Closed jobs can be published again** | The SRS lists `status` among the editable fields without restricting the transition; reopening emits `job.updated`. |
| **Timestamps set by the Jobs service, row lock on update** | The event payload carries exactly the stored `updated_at`; `SELECT … FOR UPDATE` serialises concurrent edits so `version` increases by one per change, which the consumer's version check relies on. |
| **Search criteria in the URL** (frontend) | Searches can be bookmarked and shared, Back/Forward work, and the URL uses the API's parameter names. Invalid values in a hand-edited URL are ignored instead of producing a `422`. |
| **One data-loading hook (`useResource`)** | All pages load data the same way: superseded requests are aborted, the loading state is derived from the request key (no synchronous state updates in effects, as the React 19 lint rules require), and every error state offers a retry. No data-fetching library is needed. |
| **Native `<select>` for work mode and employment type** | Built-in keyboard, screen-reader and mobile support with no extra dependency; styled to match the other fields. |
| **TypeScript 6.0 and ESLint 9** (not the newest majors) | `typescript-eslint` supports TypeScript < 6.1, and `eslint-plugin-jsx-a11y` does not yet support ESLint 10. npm warns that ESLint 9 is deprecated; this is expected. |

## Stopping, logs and resetting data

```sh
docker compose logs -f gateway jobs      # follow logs of selected services
docker compose stop                      # stop containers, keep them and all data
docker compose down                      # remove containers and networks, keep volumes (data)
docker compose down -v                   # remove containers AND delete all databases and broker data
```
