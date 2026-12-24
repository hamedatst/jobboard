# JobBoard — microservices implementation

JobBoard is a small recruitment platform connecting employers and job seekers, implemented in
the **microservices** architectural style defined in
[`docs/architecture-microservices.md`](docs/architecture-microservices.md) against the
requirements in [`docs/SRS.md`](docs/SRS.md) (SRS v1.0).

> **Milestone status — M6 (UI/UX and frontend quality).** All SRS functional requirements are
> implemented (M1–M4) and verified as a whole (M5); M6 reviews and refines the frontend against
> UI-01 to UI-13.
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
> - **M4:** candidates apply for published jobs (once per job) and track their applications;
>   employers list the applicants of their own jobs and set each application to *Submitted*,
>   *Reviewed* or *Rejected*. Applications are kept when a job is closed. The frontend adds the
>   application form on *Job details*, *Your applications* and the per-job *Applicants* page.
>
> - **M5:** system-level checks of the architecture, configuration, container builds,
>   documentation and the cross-service event contract (`system-tests/`); an automated
>   [end-to-end smoke test](#end-to-end-smoke-test-automated) of the evaluation scenarios, including
>   restarts and database outages; outage-recovery and restart tests in every service; the
>   complete SRS traceability and the consolidated limitations in the M5 record.
> - **M6:** a frontend review against UI-01 to UI-13: a shared design system (tokens, card
>   surfaces, control sizes), consolidated page, list and job-loading components, focus management
>   after page changes, ways back that keep the user's place, responsive fixes for the tablet header
>   and the narrowest screens, stronger control borders, and static style and accessibility tests.
>   No dependencies were added. See the [Frontend](#frontend) section.
>
> Verification records and known limitations:
> [`M1`](docs/milestones/M1-local-startup.md), [`M2`](docs/milestones/M2-accounts-and-access.md),
> [`M3`](docs/milestones/M3-job-postings-and-search.md),
> [`M4`](docs/milestones/M4-applications-and-review.md),
> [`M5`](docs/milestones/M5-integrated-functional-evaluation.md) (final SRS and architecture
> compliance record), [`M6`](docs/milestones/M6-ui-ux-frontend-quality.md) (UI-01 to UI-13
> evaluation).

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
- [Applications and review](#applications-and-review)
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
| `applications`    | Applications service | Submissions, duplicate prevention, tracking, applicant review, status updates.   |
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
│   └── milestones/            # verification record per milestone (M1–M6)
├── system-tests/               # system-level checks and the end-to-end smoke test (smoke_test.py)
├── gateway/                    # API gateway (FastAPI)
├── services/
│   ├── identity/               # Identity service (FastAPI + identity-db)
│   ├── jobs/                   # Jobs service (FastAPI + jobs-db)
│   └── applications/           # Applications service (FastAPI + applications-db)
└── frontend/                   # React + TypeScript app, nginx config, Dockerfile
```

The gateway and each business service contain `app/`, `tests/`, `Dockerfile`, `requirements.txt`
(runtime), `requirements-dev.txt` (tests and tooling) and `pyproject.toml` (tool configuration).
Business services additionally contain `alembic.ini`, `migrations/` and `docker-entrypoint.sh`.
`system-tests/` is not deployed: it holds `smoke_test.py` (run against the started system),
`tests/` (system-level checks run by `scripts/run-checks.sh`), `requirements-dev.txt` and
`pyproject.toml`.

## Prerequisites

- Docker Engine 24+ (or Docker Desktop) with the Compose v2 plugin (`docker compose`).
- Free host ports `3000` (frontend) and `8000` (gateway); both are configurable.
- For the [end-to-end smoke test](#end-to-end-smoke-test-automated): Python 3.10 or newer on the
  host (standard library only).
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
| `OUTBOX_POLL_INTERVAL_SECONDS` (1), `OUTBOX_FLUSH_TIMEOUT_SECONDS` (2) | identity, jobs | Outbox relay polling interval; how long a request waits for its event to reach the broker (`0` disables the wait). Not set by Compose, so the defaults apply. See [Eventual consistency](#eventual-consistency). |
| `READ_MODEL_WAIT_SECONDS` (2)                    | applications   | How long a request waits for events already received to be applied to the read models. Not set by Compose. |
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
Jobs emits the three job events since M3. A job update that changes nothing emits no event. The
Applications service publishes no events: no other service needs its data (SRS v1.0).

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

### Eventual consistency

The Applications service decides with its read models whether a job exists, is published and who
owns it, and which email belongs to a candidate. These copies trail the owning services by the time
an event needs to travel from the outbox to the read model. Two measures keep that window small, so
that a client that, for example, closes a job and immediately applies for it sees the closure:

- *Prompt publication (Identity, Jobs).* After committing a change, the request wakes the outbox
  relay and waits until a publishing cycle that started after the commit has finished, at most
  `OUTBOX_FLUSH_TIMEOUT_SECONDS` (2 s). Normally the event is therefore confirmed by the broker
  before the HTTP response is sent. The change succeeds whatever the outcome of the wait; an event
  that is not published in time is delivered by the regular cycles and retries. Requests do not
  wait while the relay is backing off after a failed cycle. When the broker has just become
  unresponsive, a cycle can take up to the 10 s publishing timeout before it fails; once a flush
  has timed out on such a cycle, later requests skip the wait until that cycle ends.
  Without a flush the relay still polls every `OUTBOX_POLL_INTERVAL_SECONDS` (1 s). The flush goes
  through the single relay loop, so events keep their commit order.
- *Catching up before deciding (Applications).* The consumer applies deliveries one at a time, in
  arrival order, and tracks those it has received but not finished applying (a failed delivery
  waiting for its redelivery is not counted, since it cannot change anything meanwhile). Before
  reading a read model, a request waits until every delivery received before it has been
  applied, at most `READ_MODEL_WAIT_SECONDS` (2 s). There is no wait when nothing is in progress.

Both waits are bounded and best effort; correctness does not depend on them. What remains (for
example while the broker is down) is documented as a limitation in the
[M4 record](docs/milestones/M4-applications-and-review.md): an application to a job whose
`job.created` event has not arrived yet is answered `404`, a closure that has not arrived yet does
not block an application, and an applicant's email is `null` until `user.registered` has arrived.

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
(see [Job postings and search](#job-postings-and-search)). Likewise, only candidates apply and
track applications, and only a job's owner sees and reviews its applications
(see [Applications and review](#applications-and-review)). Since M4 the Applications service no
longer has the M2 role-guard dependencies; its rules live in its service layer as well.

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

**Job object** (timestamps are ISO 8601 in UTC, written with the `Z` suffix):

```json
{
  "id": 7, "employer_id": 2,
  "title": "Backend Engineer", "company_name": "Acme Corp",
  "description": "Build and operate the services behind our platform…",
  "location": "Berlin, Germany", "work_mode": "Hybrid", "employment_type": "Full-time",
  "status": "Published",
  "created_at": "2026-12-23T09:30:00Z", "updated_at": "2026-12-23T09:30:00Z"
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

## Applications and review

The Applications service owns applications. Candidates apply for **published** jobs, once per job,
and see their own applications; the employer who owns a job sees its applications and sets their
status. Jobs and accounts are known to this service only through its read models (see
[Eventual consistency](#eventual-consistency)). Applications are never deleted.

### Endpoints

| Method | Path                            | Auth                 | Success                                                         | Errors |
| ------ | ------------------------------- | -------------------- | --------------------------------------------------------------- | ------ |
| POST   | `/api/jobs/{id}/applications`   | Bearer, Candidate    | `201` the new application (`status: "Submitted"`)               | `401`; `403` not a candidate; `404` unknown job; `409` already applied (`code: "duplicate_application"`) or job closed (`code: "job_closed"`); `422` invalid fields or id |
| GET    | `/api/me/applications`          | Bearer, Candidate    | `200` page of the caller's applications with `job_title`, newest first | `401`; `403` not a candidate; `422` invalid pagination or `job_id` |
| GET    | `/api/jobs/{id}/applications`   | Bearer, job owner    | `200` page of the job's applications with `candidate_email`, newest first | `401`; `403` not an employer, or another employer's job; `404` unknown job; `422` |
| PATCH  | `/api/applications/{id}/status` | Bearer, job owner    | `200` the updated application                                   | `401`; `403` not an employer (candidates included), or another employer's job; `404` unknown application; `422` invalid status or id |

Every endpoint returns `503` if the Applications database is unavailable. Errors use the common
format (`{"detail": ...}`; `422` lists only location, message and type, never the submitted values).
Fixed messages: `403` "Only candidate accounts can apply for jobs and track applications.", "Only
employer accounts can review applications." or "You can only review applications to your own job
postings."; `404` "Job not found." or "Application not found."; `409` "You have already applied for
this job." or "This job is closed and no longer accepts applications." The two `409` bodies also
carry a machine-readable `code`.

**Application object** (timestamps are ISO 8601 in UTC with the `Z` suffix; `created_at` is the
submission time):

```json
{
  "id": 31, "job_id": 7, "candidate_id": 1,
  "cover_letter": "I have built recruitment tools for five years...",
  "resume_url": "https://example.com/cv/ada.pdf",
  "status": "Submitted",
  "created_at": "2026-12-23T10:00:00Z", "updated_at": "2026-12-23T10:00:00Z"
}
```

- Candidate listing items add `job_title`, `company_name` and `job_status` (`Published`/`Closed`).
- Employer listing items add `candidate_email`. It is `null` only while the candidate's
  `user.registered` event has not reached the service yet.
- Both lists use the page object of the job lists (`items`, `page`, `page_size`, `total`) with the
  same `page`/`page_size` rules (default 10, any positive size up to 2,147,483,647), ordered by
  `created_at` descending, then `id` descending.
- `GET /api/me/applications?job_id={id}` returns only the caller's application to that job (or an
  empty page). The job page uses it to show an existing application instead of the form.

**Fields of a submission:**

| Field          | Rule |
| -------------- | ---- |
| `cover_letter` | Required; 20–1,000 characters after trimming surrounding whitespace; no NUL characters. |
| `resume_url`   | Optional; omitted or `null` means none. Otherwise an absolute `http://` or `https://` URL with a host, at most 2,048 characters, without spaces or control characters. It is stored as entered (after trimming). An empty string is invalid. |

**Behaviour.**

- *Published jobs only.* The job must be known and `Published` in the job read model; otherwise
  `404` (unknown) or `409` (closed). The snapshot row is read `FOR SHARE`, so a `job.closed` being
  applied at the same moment waits for the submission (or the submission waits for it).
- *One application per job and candidate.* Checked before inserting, and enforced by the unique
  constraint `(job_id, candidate_id)`. A concurrent duplicate that passes the check is rejected by
  the constraint and also answered `409`. Applying again to a job that has meanwhile closed reports
  the existing application (`duplicate_application`).
- *Roles from the token, ownership from the read model.* The candidate is the token's subject; the
  job owner is the job snapshot's `employer_id`. Checks run in the service layer.
- *Retention.* Closing a job only updates its snapshot. Its applications stay stored, remain in both
  listings (the candidate sees `job_status: "Closed"`) and can still be reviewed. A closed job that is
  published again accepts applications again.
- *Status updates.* Any of `Submitted`, `Reviewed`, `Rejected` can be set, in any order. Setting the
  current status changes nothing (`updated_at` is kept). The row is locked during the update.

```sh
C_TOKEN=...   # candidate access token;  E_TOKEN=...   # token of the job's employer
curl -s -X POST http://localhost:8000/api/jobs/1/applications -H "Authorization: Bearer $C_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"cover_letter": "I have built recruitment tools for five years.", "resume_url": null}'
# {"id":1,"job_id":1,"candidate_id":3,...,"status":"Submitted",...}

curl -s http://localhost:8000/api/me/applications -H "Authorization: Bearer $C_TOKEN"
# {"items":[{"id":1,...,"job_title":"Backend Engineer","company_name":"Acme Corp","job_status":"Published"}],...}

curl -s http://localhost:8000/api/jobs/1/applications -H "Authorization: Bearer $E_TOKEN"
# {"items":[{"id":1,...,"candidate_email":"ada@example.com"}],"page":1,"page_size":10,"total":1}

curl -s -X PATCH http://localhost:8000/api/applications/1/status -H "Authorization: Bearer $E_TOKEN" \
  -H 'Content-Type: application/json' -d '{"status": "Reviewed"}'
# {"id":1,...,"status":"Reviewed",...}
```

## Frontend

A React 19 + TypeScript (strict) single-page application built with Vite and served by nginx in
the `frontend` container. It talks only to the API gateway under `/api`; it holds no business
rules of its own beyond input checks that mirror the API, so that users get immediate feedback.
Authorisation, ownership and every business rule are enforced by the services. The frontend was
built page by page in M1–M4 and reviewed as a whole in M6 against UI-01 to UI-13 (see the
[M6 record](docs/milestones/M6-ui-ux-frontend-quality.md)).

### Design approach

- **A small custom design system: CSS Modules and design tokens, no CSS framework or component
  library.** The SRS leaves the choice open. With seven pages and about twenty reusable components, a
  token file plus co-located CSS Modules gives one source of truth for colours, type, spacing and
  shapes (UI-01, UI-02), class names scoped to their component (UI-10), no runtime styling cost and
  no extra dependencies (UI-11). Every component's markup and keyboard behaviour stay under our
  control, which keeps the accessibility work explicit. Alternatives considered: a utility
  framework (Tailwind) would move the conventions into long class lists in the markup and add build
  tooling; component libraries (e.g. MUI) bring their own design language, theming layer and a large
  bundle for a handful of controls; CSS-in-JS adds a runtime cost. **M6 added no dependencies.**
- **Visual language.** A cool light-grey page background with white "surfaces" (a 1px border, a
  16px radius and a soft shadow) for cards, panels, forms and empty states; one brand blue for
  primary actions, links, the current page and focus rings; semantic colours (success, warning,
  danger, info, neutral) only for feedback and statuses, always together with an icon and text.
  The system font stack keeps text native and avoids font downloads.
- **Hierarchy.** Each page has one `h1` (the dashboards, forms and account pages use a shared page
  header with an optional back link, description and primary actions), titled sections (`h2`) and
  cards (`h3`). Primary actions use
  the filled blue button, secondary ones the outlined button; destructive changes (closing a job)
  ask for confirmation inline.

### Design system

- **Tokens** (`src/styles/tokens.css`): colours (neutrals, brand, five feedback tones), a type scale
  (13–28px plus a fluid display size for the home page), weights and line heights, a 4px spacing
  scale, radii, two shadows, control heights (44px, compact 36px), the content width and the focus
  ring. `tokens.test.ts` checks the text/background pairs the components use
  against WCAG AA (4.5:1) and the border and focus colours against 3:1.
- **Shared surfaces** (`src/styles/card.module.css`): the surface, the list card and its header,
  title, subtitle and date rows. Components use these classes or `composes` them, so every card,
  panel, form section and empty state looks the same.
- **Global styles** (`src/styles/global.css`): element defaults, the focus ring, a
  `visually-hidden` utility and reduced-motion support.
- **Reusable components.**
  - `components/layout`: `AppLayout` (skip link, header, main landmark, footer, focus after page
    changes), `SiteHeader`, `MainNav`, `SiteFooter`, `PageHeader`.
  - `components/ui`: `Button` and `ButtonLink` (primary/secondary, medium/small, busy state that
    stays focusable), `Alert` (four tones; errors use `role="alert"`, others `role="status"`),
    `StatusBadge` (icon + text + colour), `Panel` (titled section), `ListSection` (titled list with
    a live summary) on top of `PaginatedList` (loading, error, empty and past-the-end states) and
    `Pagination`, `EmptyState`, `PageMessage` (a whole-page message: not found, access denied, failed
    to load), `PageLoading`, `LoadingIndicator`, `RetryAlert`, `SaveFeedback`, `BackLink`,
    `FormattedDate` and an inline SVG icon set.
  - `components/form`: `TextField`, `PasswordField` (with a *Show* toggle beside the input, never
    over it), `SelectField`, `TextAreaField` (character counter), `RadioCardGroup` and
    `FieldError`; `src/forms/useValidatedForm` holds the shared form behaviour.
- **Status indicators.** Jobs: *Published* (green, check) and *Closed* (grey, lock). Applications:
  *Submitted* (grey, clock), *Reviewed* (blue, eye) and *Rejected* (red, cross). The text is always
  shown, so colour is never the only cue.

### Pages and workflows

| Page | Route | Who | Main content and actions |
| ---- | ----- | --- | ------------------------ |
| Job search (home) | `/` | everyone | Keyword (title or company), location, work mode and employment type; result cards, live result count, *Clear search*, pagination. The criteria live in the URL (`?q=&location=&work_mode=&employment_type=&page=`, the API's names), so searches can be bookmarked and Back/Forward restore them. |
| Job details | `/jobs/:id` | everyone (closed jobs: owner only) | Full description and overview; back link to the list it was opened from. Application panel: guests get *Sign in to apply* / *Create an account* (and come back to the job afterwards), candidates the form or their existing application, other employers a note that only candidates apply. The owner gets *Edit job*, *View applicants* and *Manage your jobs* instead. |
| Sign in, Create account | `/login`, `/register` | guests | Validated forms; registration signs the user in and returns them to where they came from. |
| Your account | `/account` | signed-in users | Email, account type, session expiry, *Sign out*. |
| Your applications | `/applications` | candidates | Each application with job, company, dates and status; expandable cover letter and résumé link. |
| Your job postings | `/employer/jobs` | employers | Each job with status, dates, *Applicants*, *Edit*, *Close job* (with confirmation) / *Publish again*; *Post a job*. |
| Post a job, Edit job | `/employer/jobs/new`, `/employer/jobs/:id/edit` | employers (edit: owner only) | One shared form; the edit form adds the status. |
| Applicants | `/employer/jobs/:id/applications` | the job's employer | Each application with email, cover letter, résumé link and a status control. |
| System status | `/status` (*Platform status* in the footer) | everyone | Availability of the services (`GET /api/health`). |

The header shows *Find jobs* and, depending on the role, *My applications* or *My jobs*
(`aria-current` marks the current page), and the account area (*Sign in* / *Create account*, or
the account link and *Sign out*). Ways back keep the user's place: job pages lead back to the same
search results, dashboard page or applicants list; the employer's edit and applicants pages (and
saving a job) return to the same dashboard page; signing in, also after a session ended, returns to
the page the user was on.

### Application states

- **Loading:** a spinner with text in a live region; whole-page loads also name the page in the
  document title.
- **Empty:** an explanation and the next step (*Post your first job*, *Browse jobs*, *Show all
  jobs*), and a separate state for a page number past the end (*Go to the first page*).
- **Validation:** forms validate on submit, then live as fields change; each error is shown under
  its field and linked to it with `aria-describedby` (radio options included), and focus moves to
  the first invalid field. Server `422` responses are mapped to the same fields.
- **Errors:** plain-language messages that never show server details, with *Try again* where a
  retry can help; whole-page failures show a page message, and an unexpected rendering error shows
  *Something went wrong* with *Reload page*.
- **Success:** confirmations in live regions ("Job published", "Changes saved", "Status changed to
  Reviewed.", "Application submitted"), with focus moved to the result where the content changes.

### Accessibility

Semantic landmarks and headings; a skip link; visible `:focus-visible` rings on every control;
labels for all form controls and explicit accessible names for repeated actions (e.g. *Edit
Backend Engineer*); status conveyed by icon and text, never colour alone; `role="status"` and
`role="alert"` feedback; busy buttons that stay focusable (`aria-disabled`); focus moved to the main
content after a page change and to the updated content after pagination, retries and saves;
buttons, form controls and navigation links at least 36px high (44px for the main controls; inline
text links are exempt under WCAG 2.5.8); reduced-motion support; colour contrast checked on the
tokens. axe-core runs on 25 rendered pages and states in the tests.

### Responsive layout

Mobile first, with breakpoints at 30rem (480px: radio cards side by side), 40rem (640px: search
form in two columns, page numbers in the pagination), 48rem (768px: single-row header, two-column
result grid, roomier cards) and 64rem (1024px: job details in two columns, search form in one row,
the email in the header). Below 384px the pagination shows only its arrows (the links keep their
names); below 400px the brand shows only its mark. Long words (emails, titles) wrap instead of
widening the page. The header scrolls with the page rather than staying in place, so it never
covers content (for example the job overview when the page moves to an invalid form field). The representative pages are meant to be checked at **320, 375, 768 and 1280
px** (steps 6, 15, 25, 35 and 36–41 of the
[manual procedure](#frontend-smoke-test-procedure-manual-repeatable)). Static tests guard the CSS
conventions that keep layouts from overlapping (no absolutely positioned controls, nothing sticky
or fixed, no off-screen hiding) and contrast from being reduced (no opacity).

### Code organisation and state management

- `src/api`: the HTTP client (`httpClient.ts`), response parsing at the boundary
  (`responses.ts`) and one typed module per service (`authApi`, `jobsApi`, `applicationsApi`,
  `healthApi`). Responses are validated before use; errors become `ApiError`s with user-facing
  messages.
- `src/types`: the shared domain types. `src/utils`: small pure helpers. `src/hooks`:
  `useResource` (data for a key, with aborts of superseded requests, retry and in-place updates
  after a save) and `useFocusTarget`.
- `src/features/<feature>`: feature components, hooks and helpers. `features/auth` holds the
  session provider (React context), route guard, forms, account navigation, return targets and
  `useAuthorizedResource` (loads with the access token; a rejected token ends the session).
  `features/jobs` holds the job cards, search form and results, `JobLoader` (loads the job of a
  `:jobId` page with its loading and error states), `JobStatusControl`, the job form, validation and
  navigation helpers. `features/applications` holds the application form and panel, cards, status
  form and validation.
- `src/pages`: one component per route, composing features; `src/app`: the route table and the
  application's paths (`app/paths.ts`).
- **State.** Server data is loaded per page with `useResource` (no global cache is needed at this
  size); the session lives in one context; search criteria and page numbers live in the URL; return
  targets travel in the history state; forms keep local state through `useValidatedForm`.

### Dependencies

Runtime: `react`, `react-dom` and `react-router` (routing). Development only: Vite and its React
plugin, TypeScript, Vitest, Testing Library, jsdom, axe-core, ESLint (with typescript-eslint,
react-hooks, react-refresh and jsx-a11y) and Prettier. All versions are pinned in `package.json` and
`package-lock.json`.

### Local development

With the backend running in Docker:

```sh
cd frontend
npm ci
npm run dev      # http://localhost:5173, proxies /api to http://localhost:8000
```

## Testing and static checks

Run everything that does not require containers with one command (creates `.venv/`, needs
Python 3.12 and Node.js; installs the pinned dependencies, then lints, type-checks, tests and
builds every component and validates the Compose file):

```sh
scripts/run-checks.sh
```

Or per component:

```sh
# Python services, gateway and system tests (repeat for services/jobs, services/applications,
# gateway and system-tests)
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

What the automated tests cover (M1–M6):

| Component    | Coverage                                                                                         |
| ------------ | ------------------------------------------------------------------------------------------------ |
| identity     | **M5:** a database outage and recovery without a restart (health, registration, login and `/me` answer `503` meanwhile, also when connecting fails with an `OSError` such as an unresolvable host or a refused connection; nothing is lost and the failed requests change nothing), accounts and tokens survive a restart. **M4:** relay flush (publishes without waiting for the poll, returns at once while stopped or backing off, gives up after its timeout and publishes later, does not wait again for the same stuck cycle), registration flushes after commit and not for a rejected duplicate. Earlier: health 200/503, settings and secret handling, outbox relay (ordering, partial failure, retry loop), publisher (persistent messages, mandatory routing, unroutable/connection errors), migrations (offline PostgreSQL DDL), case-insensitive unique email, role check. **M2:** registration (201 for both roles, Argon2id hash stored, `user.registered` outbox event, duplicate email case-insensitively → 409 including a simulated concurrent race, 14 invalid inputs → 422 without echoing values, malformed JSON, DB down → 503); login (token + `expires_in` + user, case-insensitive/trimmed email, wrong password / unknown email → identical 401); `/me` (200, missing/malformed/Basic/expired/foreign-key/wrong-issuer/wrong-audience token and deleted account → 401 with `WWW-Authenticate`, token reuse after client-side logout); token claims, expiry and leeway, tampering, `none`/HS256 algorithm confusion, invalid claims; password hashing; key configuration and generator; the `.env.example` key pair matches |
| jobs         | **M5:** a database outage and recovery without a restart (health, search, details, creation, update and listing answer `503` meanwhile, also for an `OSError` while connecting; the update attempted during the outage has no effect), jobs survive a restart. **M4:** the same relay-flush tests; creation and changes flush after commit, no-op updates do not. Earlier: the same infrastructure tests, plus job defaults (`Published`, version 1) and enum constraints. **M2:** local token verification (valid token for each role, missing/malformed/expired/foreign/invalid-claim tokens → 401), public-key configuration. **M3:** creation (201, defaults, trimming, ignored `status`, `job.created` outbox payload; every field limit and enum → 422 at and beyond the boundaries; NUL characters; missing fields; values not echoed); anonymous/invalid token → 401, candidate → 403; details (published for everyone, closed → 404 except for the owner, invalid ids → 422, invalid token → 401); updates (partial, version and `updated_at`, `job.updated`/`job.closed` payloads, reopening, no-op without event, `null`/invalid values → 422, candidate/other employer → 403 with the job unchanged, unknown job → 404); search (published only, title-or-company and location case-insensitive, exact enums, combined filters, `%`/`_` literal, blank parameters ignored, newest first, 23 jobs over 3 pages without gaps or duplicates, any positive page size up to 2³¹−1, past the end, 13 invalid parameter cases → 422); employer listing (own published and closed jobs only, pagination, 401/403/422); deletion → 405; database down → 503 |
| applications | **M5:** a database outage and recovery without a restart (health, submission, both listings and status updates answer `503` meanwhile, also for an `OSError` while connecting; nothing is lost and a failed submission stores nothing), events that fail during the outage are applied when redelivered, applications and statuses survive a restart. Earlier: health, settings, migrations, unique `(job_id, candidate_id)`, event processing (read-model projection, duplicate delivery, out-of-order versions, unknown events, invalid payloads, rollback on failure), consumer acknowledgement policy (ack / dead-letter / requeue), queue topology. **M2:** the same token-verification tests as jobs. **M4:** submission (201 with trimmed values, stored row, optional/`null` résumé link, boundary lengths, URLs stored as entered; 21 invalid payloads → 422 without echoing values; invalid job ids → 422; employer → 403; anonymous/invalid token → 401; unknown job → 404; closed job → 409 `job_closed`; duplicate → 409 `duplicate_application` with one row, including a simulated concurrent race rejected by the unique constraint; reopened job accepts again); candidate listing (own only, newest first, `job_title`/`company_name`/`job_status`, `job_id` lookup, pagination without gaps, invalid parameters → 422, employer → 403, follows `job.updated`); retention after `job.closed` (both listings and review still work); applicant listing (owner only, emails, `null` email until `user.registered`, pagination, empty, other employer/candidate → 403, unknown job → 404); status updates (all transitions, no-op keeps `updated_at`, candidate/other employer → 403 with status unchanged, unknown → 404, invalid status/id → 422, candidate sees the new status); delete/put → 404/405; database down → 503; read-model catch-up (submission waits for a `job.closed` delivery in progress and then returns 409; bounded timeout); delivery tracker; the consumer applies deliveries one at a time in arrival order and reports them while they wait or run, but not while a failed one waits for redelivery |
| system-tests | **M5.** *Architecture* (§4–§7, §10): no HTTP client and no address of another component in the business services, no other service's database named, own migrations, read models instead of foreign tables, the layered packages, no database access in route modules, a service layer independent of HTTP and the broker, repositories independent of upper layers, events only through the outbox, local token verification with a pinned algorithm, no role or ownership rule in route modules, a gateway without data access, a frontend that calls only its own origin, nginx forwarding only `/api`. *Compose*: the nine required services and no others, one database per service on a private network, separate credentials, named volumes, only the frontend and the gateway published, health checks and health-based start order, secrets without defaults, a complete `.env.example`. *Containers*: every copied file present and not excluded by `.dockerignore`, versioned image tags (no `latest`) and exactly pinned dependencies, unprivileged users, migrations before start, Compose health checks that call each service's real health route on its server port. *Documentation*: links and anchors, required sections, every SRS endpoint, configuration variable, event and Compose service documented, scripts executable, the check script covers every component. *Event contract*: Identity's registration and Jobs' create/update/close, run through their real APIs, produce messages that Applications validates, applies (a redelivery is ignored) and enforces (closed job → `409`, ownership → `200`/`403`). *Smoke test*: passes against an in-memory stand-in of the documented API (also with delayed event replication, which exercises its waits), uses the configured URLs, detects a violated requirement and a crashed service during an outage, drives Docker Compose as documented with a timeout, always restarts a stopped database, reports an unreachable system and a failing Compose command |
| gateway      | (unchanged since M2; already covers the job and application paths) routing of every SRS endpoint, request/response forwarding (including `Authorization`), hop-by-hop header filtering, redirect `Location` rewriting, 404/503/504, `401` + `WWW-Authenticate` passed through, health aggregation (all up, database down, service unreachable, malformed payload) |
| frontend     | health API parsing, status panel loading/success/degraded/error/retry states, routing and landmarks, skip link, not-found navigation, button behaviour, axe-core checks of rendered pages, WCAG contrast of design tokens. **M2:** HTTP client and auth API (status mapping, no server details shown), session store (expiry, malformed/unavailable storage), client validation, redirect safety (no open redirects), session provider (restore + `/me` confirmation, 401 → session ended, offline tolerance, expiry timer, cross-tab sync, sign-out), sign-in and registration flows (validation, focus management, 401/409/422/network errors, pending state, auto sign-in, password toggle), protected account page (redirect and return, retry, rejected token), logout (storage cleared, header updated, pages protected again), role guard (403 view), axe-core checks of the new pages and states. **M3:** jobs API client (query building, response parsing, status and field-name mapping, headers), pagination helpers and component, text excerpts, job validation (boundaries, trimming, code points), URL criteria and safe back links, `useResource` (key changes, aborts, retry); job search (listing, search and filters → URL and request, page reset, Back/Forward, invalid and over-long URL values, pagination with focus, empty/no-results/past-the-end/error states, focus kept after *Try again* and *Clear search*, rejected criteria, opening a job and returning); job details (full description, overview, 404, malformed id, retry, owner actions for a closed job, none for candidates or other employers, rejected token → anonymous reload); employer dashboard (guest redirect, candidate 403 view, list with badges, close with confirmation and focus, cancel, publish again, failed change, rejected token, pagination, empty, retry); post/edit forms (role guard, guidance, client validation and focus, request body, success notice shown once, server 422/403, prefill, status change, other employer's job, unknown job); main navigation per role; status page; axe-core checks of every new page and state. **M4:** applications API client (request bodies and headers, both `409` conflicts, `422` field mapping, `403`/`404`/`401` messages, response validation), application validation (lengths in code points, trimming, URL rules), back links from the new pages; job details (guest prompt with return, other employer's note, owner's *View applicants*, client validation and focus, submission and success focus, existing application, both conflicts, server 422 on a field, lookup retry, rejected token); *Your applications* (list with status badges and dates, closed job without link, expandable letter and résumé link, back link from the job page, empty, pagination with focus, retry, rejected token); *Applicants* (emails, letters, résumé links, missing email, status update with request body and confirmation, unchanged status not sent, failed update, rejected token, closed job, empty, pagination without reloading the job, other employer's job, unknown job, retry); employer job card *Applicants* link; route guards and navigation for both roles; axe-core checks of the form (with errors), existing application, both dashboards and the empty state. **M5:** the guest journey from page 2 of a filtered search to a job, through *Sign in to apply* (signing in, or creating an account from the sign-in page or the job page) and back to the job with the application form, whose back link restores the same results page and filters; return targets and their history state (safe in-app paths only); the password toggle (behaviour, order, and a stylesheet check that it sits beside the input, not over it); the character counter in English **M6:** focus moves to the main content after a page change (not after query-string changes); *Sign in again* returns to the page; the edit and applicants pages (and saving) return to the same dashboard page; *Clear search* whenever criteria are active; document titles while loading and for searches; `useResource` in-place updates; radio-group errors announced with each option; static stylesheet conventions (colours and font sizes from tokens, no off-screen hiding, absolute positioning only for hidden text and stretched click targets); new contrast pairs; axe-core checks of four more states (another employer's job, a job that failed to load, a saved status change, a missing account type) |

### End-to-end smoke test (automated)

`system-tests/smoke_test.py` checks the running system end to end, mainly through the gateway, with
the SRS evaluation scenarios. It also checks that the frontend serves the application and forwards
`/api`. It needs only Python 3.10 or newer (standard library) on the host. Each run creates its own
accounts (`…@example.com`) and jobs (with a unique run tag in their titles), so it can be repeated
against the same data; it deletes nothing.

```sh
docker compose up -d --wait
python3 system-tests/smoke_test.py               # about 100 API checks, a few seconds
python3 system-tests/smoke_test.py --restart     # + persistence across a restart of the backend containers
python3 system-tests/smoke_test.py --recreate    # + persistence when all containers are recreated
python3 system-tests/smoke_test.py --outage      # + each database stopped and started: 503, recovery, no data loss
```

Options: `--gateway-url` (default `http://localhost:8000`), `--frontend-url` (default
`http://localhost:3000`), `--compose` (default `docker compose`) and `--wait` (how long to wait for a
healthy system, default 120 s). `--restart` (`docker compose restart gateway identity jobs
applications`), `--recreate` (`docker compose up -d --force-recreate --wait`) and `--outage`
(`docker compose stop`/`start` of each database in turn) run Docker Compose in the current
directory, so start them from the repository root. A stopped database is always started again,
even when a check fails. Each Compose command is stopped after `--wait` + 180 s, and a failing,
timed-out or missing `docker` command ends the run with a `FAILED` line like a failed check.

Events reach the Applications service asynchronously (normally within milliseconds). Where a check
depends on one, the smoke test waits for its effect instead of assuming it: an application to a
new job is repeated while it is answered `404` (the job is not yet known there), and the `409` for
a closed job is expected only after the candidate's list shows the job as `Closed`. These waits
last at most 45 s, because after an outage the outbox relay may back off for up to 30 s. The
applicant's email is awaited for up to 15 s.

Every check prints `ok` or `FAIL`. The run stops at the first failure, because later checks build
on earlier data, and prints `FAILED after N passed checks: <check>: <details>` with exit status 1.
A passing run ends with `All N checks passed.` and exit status 0.

| Section | Checks |
| ------- | ------ |
| Platform | `GET /api/health` → 200 with every service and database; the frontend serves the app, client-side routes and `/api` forwarding |
| Registration and authentication | two employers and two candidates register (201, user objects without passwords); duplicate email in other letter case → 409; short password, unknown role, invalid email → 422; login returns a token; wrong password → 401; `/api/auth/me` → 200, without or with an invalid token → 401 |
| Job management and permissions | an employer publishes three jobs (201, `Published`, owner, timestamps with timezone); candidate → 403; anonymous → 401; invalid jobs → 422; public details; unknown job → 404; another employer / a candidate / anonymous cannot modify the job (403/403/401) and it is unchanged; the owner edits it (200); invalid edit → 422; the employer listing holds exactly the employer's jobs; candidate → 403 |
| Public search | as a guest: newest first with `items`, `page`, `page_size` (default 10) and `total`; case-insensitive title and company search; location, work mode and employment type filters; all filters combined; no match; two pages without gaps or duplicates; invalid parameters → 422 |
| Applications and review | a candidate applies (201, `Submitted`); duplicate → 409 `duplicate_application`; employers → 403; anonymous → 401; invalid cover letter or résumé URL → 422; unknown job → 404; the résumé link is optional; candidates see job title, date and status of their own applications only; the owner sees email, cover letter and résumé link; another employer / a candidate → 403; status changes by a candidate / another employer → 403, invalid status → 422, unknown application → 404; the owner marks the application *Reviewed* (200) and the candidate sees it |
| Closing jobs | a closed job leaves the search, its details are 404 for others, it stays in the employer's listing; closing a job with applications reaches the Applications service and keeps the applications in both listings; another candidate's application then returns 409 `job_closed` |
| `--restart`, `--recreate` | the system is healthy again; every account signs in again; the application with its status, the employer's jobs and the public jobs are still stored |
| `--outage` | for `identity-db`, `jobs-db` and `applications-db` in turn: health 503, the service still answers and reports its database as `unavailable` (a crashed service would be reported as `unknown` and fail), the other services stay operational, the service's requests 503, health 200 once the database is back, requests succeed; then a new job is published and applied for (events flow again) and earlier data is intact |

The browser workflows, responsive layouts and accessibility are covered by the manual procedure
below.

### Frontend smoke-test procedure (manual, repeatable)

With the system running (`docker compose up -d --wait`). Run the steps in order: later steps reuse
the accounts and jobs created earlier. The job counts in steps 19 and 21 assume an empty jobs
database, and jobs cannot be deleted, so if earlier runs (including the automated smoke test above)
left jobs behind, start from fresh volumes first: `docker compose down -v`, then
`docker compose up -d --wait`. For the `curl` checks, take a token from the `access_token` of a
`POST /api/auth/login` response (see [Accounts and access](#accounts-and-access)) and send bodies with
`-H 'Content-Type: application/json'`; without that header the API answers `422` before it checks
roles or ownership.

1. Open http://localhost:3000 and choose **Platform status** in the footer (since M3 the home page
   is the job search). The *System status* page shows a *Platform status* panel reporting **All
   services are operational**, with three cards (Accounts, Jobs, Applications) showing "Operational"
   and "Database: Connected".
2. Press <kbd>Tab</kbd> once: a "Skip to main content" link appears. Press <kbd>Enter</kbd>; focus
   moves to the main content. Continue with <kbd>Tab</kbd>: the *Check again* button and then the
   footer link *Platform status* show a visible focus ring. Go back with
   <kbd>Shift</kbd>+<kbd>Tab</kbd> past the main content: the header links show one too.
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
   account…". You are signed in and taken to the home page, and the header shows your email (below
   1,024 px only the role), a *Candidate* badge and **Sign out**.
9. Open the header account link (it shows your email and role; screen readers announce it as *Your
   account*). The page shows your email, the account type and
   "Signed in until" (one hour from now with the default lifetime).
10. Reload the page: you stay signed in. Open a second tab on http://localhost:3000/account.
11. Choose **Sign out** in the first tab. The sign-in page appears with "You’ve signed out", and the
    header shows *Sign in* / *Create account*. The second tab switches to the sign-in page as well.
    In the browser's developer tools, *Application → Local Storage* no longer contains `jobboard.session`.
12. Open http://localhost:3000/account: you are redirected to sign in. Enter a wrong password: the
    alert "Incorrect email or password." appears. Sign in correctly: you return to *Your account*.
13. Choose **Sign out**, then **Create account**, and register again with the same email in
    different letter case (e.g. `ADA+1@Example.com`): the email field reports "An account with this
    email address already exists." (A signed-in user who opens `/register` is sent back instead.)
14. Expiry (optional): set `ACCESS_TOKEN_TTL_MINUTES=1` in `.env`, run `docker compose up -d identity`,
    sign in and wait one minute. The notice "Your session has ended" appears, and *Your account*
    redirects to sign in. Restore the value afterwards.
15. Sign out and repeat steps 7–12 with a fresh email at 320 px and 375 px widths and with the
    keyboard only (<kbd>Tab</kbd>, <kbd>Shift</kbd>+<kbd>Tab</kbd>, arrow keys,
    <kbd>Enter</kbd>/<kbd>Space</kbd>). Every control is reachable and shows a focus ring, and
    nothing overflows horizontally. On the sign-in and registration pages, the *Show* button sits
    beside the password field without covering it.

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
    mode* **Remote**, and choose **Search jobs** (filters apply when the form is submitted): only
    *Data Analyst*; *Clear search* appears beside the result count. Set **Employment type**
    *Internship* and search again: "No jobs match your search" with **Show all jobs**. Use the
    browser's Back button: the previous criteria and results return.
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
23. As *E1*, choose **Edit** on *Data Analyst* (not *Backend Engineer*, which later steps use),
    change the title to *Senior Data Analyst* and the status to *Closed*, and save: "Changes saved"
    appears and the new title is shown. Clear the title and save: "Enter a job title." appears.
24. Ownership and roles: sign in as *E2* and open `/employer/jobs/<id of Backend Engineer>/edit`:
    "You can’t edit this job". Sign in as *C*: the header has no *My jobs*, and `/employer/jobs` and
    `/employer/jobs/new` show "This page isn’t available to your account". With *E2*'s and *C*'s
    tokens, `curl -X PATCH .../api/jobs/<id of Backend Engineer>` with a valid JSON body (e.g.
    `-d '{"title":"Renamed"}'`) returns `403`, and `curl -X POST .../api/jobs` with a valid job body
    as *C* returns `403`.
25. Revisit the pages from steps 19–23 (search, job details, dashboard and job form; the counts now
    differ) at 320, 375, 768 and 1280 px: the search form has one column below 640 px, two at
    768 px and a single row at 1280 px; the cards form one or two columns; pagination collapses to
    "Previous · Page n of m · Next"; the header navigation wraps to its own row on narrow screens;
    and nothing overflows horizontally.

Applications and review (M4). Use *E1*'s published job *Backend Engineer*, the candidate *C* and a
second candidate *C2* (created in step 26):

26. As a guest, search with all four filters so that the results have two pages: keyword `engineer`,
    location `berlin`, *Hybrid* and *Full-time* match *Backend Engineer* and the step 21 jobs when
    they were posted with the values of the `curl` example (otherwise choose filter values that
    match at least 11 jobs). Go to page 2 and open a job there; the panel *Apply for this job*
    offers **Sign in to apply** and **Create an account**. Choose **Sign in to apply**, then
    **Create an account** on the sign-in page, and register *C2* as a Candidate: you return signed
    in to the same job page with the application form, and **Back to search results** shows page 2
    with the same four filters. Sign out, open *Backend Engineer* the same way, choose **Sign in to
    apply** and sign in as *C*: you return to the job page, and the panel shows the application
    form.
27. Submit the empty form: "Write a cover letter." appears and focus moves to *Cover letter*. Type
    `Too short`: the message changes to "Use 20 to 1,000 characters for the cover letter." and the
    counter reads "9 / 1,000 characters". Type `example.com/cv` as *Résumé link (optional)*: "Enter a complete
    web address starting with https:// or http://, or leave the field empty."
28. Write a cover letter of two lines, enter `https://example.com/cv.pdf` and choose **Submit
    application**. The panel shows "Application submitted", the date and a **Submitted** badge, and
    focus is on *Your application*. Reload the page: the panel shows the application, not the form.
29. Choose **View your applications** (or *My applications* in the header). The application is
    listed with job title, company, date and *Submitted*. Expand *Your cover letter and résumé link*:
    the line breaks are kept, and *View résumé* opens a new tab.
30. Duplicates and roles: `curl -X POST .../api/jobs/<id>/applications` with *C*'s token and a valid
    JSON body (as in [Applications and review](#applications-and-review)) returns `409` with
    `"code":"duplicate_application"`; with *E2*'s token it returns `403`.
31. Sign in as *E1*. On *My jobs*, choose **Applicants** on *Backend Engineer*. *C*'s email (a mail
    link), the cover letter, *View résumé* and the status *Submitted* are shown. Choose *Reviewed* and
    **Save status**: "Status changed to Reviewed." appears and the badge changes. Sign in as *C*:
    *Your applications* shows *Reviewed*.
32. Closing keeps applications: as *E1*, close *Backend Engineer*. Its *Applicants* page shows "This
    job is closed" and still lists *C*'s application; set it to *Rejected*. As *C2*, the job is no
    longer in the search results, and `curl -X POST .../api/jobs/<id>/applications` with a valid
    JSON body returns `409` with `"code":"job_closed"`. As *C*, *Your applications* still lists the
    application (without a link), with the note "This job has been closed" and the status
    *Rejected*.
33. Ownership: as *E2*, `/employer/jobs/<id of Backend Engineer>/applications` shows "This job isn’t
    available" (a closed job is hidden from everyone except its owner), and for one of *E1*'s
    published jobs from step 21 it shows "You can’t view these applicants". With *E2*'s token,
    `curl .../api/jobs/<id of Backend Engineer>/applications` and
    `curl -X PATCH .../api/applications/<application id>/status -H 'Content-Type: application/json' -d '{"status":"Reviewed"}'`
    return `403`; with *C*'s token the `PATCH` returns `403` too. As *C*,
    `/employer/jobs/<id>/applications` shows "This page isn’t available to your account"; as *E1*,
    `/applications` shows the same.
34. Persistence: run `docker compose down` and `docker compose up -d --wait` (without `-v`), then
    reload the browser tabs. Sign in again if the session has expired. As *C*, *Your applications*
    still lists the application with the status *Rejected*. As *E1*, *My jobs* still lists every job
    with its status. Both accounts sign in with their passwords.
35. At 320, 375, 768 and 1280 px and with the keyboard only, repeat steps 26–29 as *C2* on one of
    *E1*'s published jobs from step 21 (*Backend Engineer* is closed now), then step 31 as *E1* on
    that job's applicants. On narrow screens
    the application panel follows the description, the status select and *Save status* wrap, long
    emails wrap, and nothing overflows horizontally.

UI/UX and frontend quality (M6). Use the accounts and jobs from the steps above:

36. Keyboard and focus: as a guest on the home page, press <kbd>Tab</kbd> until a job title is
    focused and press <kbd>Enter</kbd>. On the job page, the next <kbd>Tab</kbd> continues inside
    the page content (focus moved to the main content), not in the header. Search for `engineer`,
    then go to page 2: focus is on the results heading, and the document title reads "Search
    results for “engineer”, page 2 · JobBoard". **Clear search** next to the result count shows
    all jobs and keeps focus on the results heading.
37. Keeping your place: as *E1*, open page 2 of *My jobs* (with more than 10 jobs; post more as in
    step 21 if needed), choose **Edit** on a job and save without changes: the dashboard returns on
    page 2 with "Changes saved". **Applicants** and the job title link lead back to page 2 as well,
    and so do *Edit job* and *Manage your jobs* on a job page opened from page 2.
38. Session end on a public page (optional, as in step 14 with a one-minute lifetime): sign in as
    *C*, open a published job and wait until "Your session has ended" appears. **Sign in again**
    and sign in: you return to the same job page.
39. Status indicators: on *My jobs*, *Your applications* and *Applicants*, every status badge shows
    an icon and its text (*Published*, *Closed*, *Submitted*, *Reviewed*, *Rejected*). In the
    browser's developer tools, emulate a greyscale or "achromatopsia" vision deficiency: every
    status stays distinguishable by its text and icon.
40. Responsive layout: at 320, 375, 768 and 1280 px, visit the home page (with results and
    pagination), a job page as a guest and as its employer, *Sign in*, *Create account* (submit it
    empty to show the errors), *Your account*, *Your applications*, *My jobs* (with a close
    confirmation open), *Post a job*, *Edit job* and *Applicants*. There is no horizontal scrolling,
    no control is cut off or covered by another, and the header keeps to one row from 768 px (two
    rows below, with the navigation on its own row). Below 384 px the pagination shows only its
    arrows; from 1,024 px the header shows the account's email.
41. Unexpected errors: open `/jobs/abc`: "This job isn’t available". Stop the jobs service
    (`docker compose stop jobs`) and open a job page: "We couldn’t load this job" with **Try again**
    and no technical details; start it again (`docker compose start jobs`) and choose **Try again**:
    the job appears.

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
| **Prompt outbox flush after commit** (Identity, Jobs) | Shrinks the replication window that a client can observe (close a job, then apply at once) without synchronous calls between services: the request waits, bounded, until the relay has handed its event to the broker. Waking the single relay loop instead of publishing from the request keeps commit order and the outbox's guarantees. See [Eventual consistency](#eventual-consistency). |
| **Read-model catch-up before deciding** (Applications) | Deliveries already received are applied before a request reads `job_snapshots` or `user_snapshots`. It costs nothing when idle and is bounded otherwise, so a slow or failing consumer never blocks requests for long. |
| **Events applied one at a time** (Applications consumer) | The client library hands every delivery to its own task; applying them in arrival order keeps events about the same job from racing (for example both inserting its snapshot, after which one would be retried 5 s later). The throughput of one transaction per event is ample here; a failed delivery waits for its retry outside the lock. |
| **Job snapshot read `FOR SHARE` on submission** | Serialises a submission with a concurrent `job.closed` in the same database: an application is accepted only while the job is published there. |
| **Duplicate check + unique constraint, both `409`** | The check gives a clear answer; the constraint is the guarantee under concurrency. A repeat application to a job that has since closed reports the existing application, which is more useful to the candidate than "closed". |
| **`code` in the two `409` bodies** | The SRS uses `409` for both duplicate and closed-job submissions; a stable code lets the frontend explain each case without parsing messages. Additional fields are permitted by the shared API contract. |
| **Optional `job_id` filter on `GET /api/me/applications`** | The job page must know whether the candidate has already applied, without loading every application. The filter is additive: without it the endpoint behaves exactly as the SRS describes. |
| **Status changes unrestricted; closed jobs can still be reviewed** | The SRS lists the three statuses without a workflow and requires applications to be kept after closing; reviewing them is the reason to keep them. Setting the current status is a no-op. |
| **Applicant email by outer join, `null` until replicated** | An application never disappears from the employer's list because an account event is late; the email appears as soon as `user.registered` is applied. |
| **Role checks in the service layer** (Applications) | As in Jobs. The M2 role-guard dependencies (`require_role`) were removed: the service layer is the single place for role and ownership rules. |
| **Résumé link validated strictly and stored as entered** | `http(s)` with a host and no spaces or control characters, so the link is safe to render; storing the submitted text (not a normalised URL) shows the candidate exactly what they entered. The frontend renders only `http(s)` addresses as links, with `rel="noopener noreferrer"`. |
| **Shared list, page and job components** (frontend) | The job search and the three dashboards share `ListSection`/`PaginatedList` (heading, live summary, states, pagination and focus); the three job pages share `JobLoader` (loading, not found, failed to load) and `isJobOwner`; whole-page messages share `PageMessage`. This keeps behaviour and appearance consistent and removes duplicated code (M6). |
| **CSS Modules + design tokens, no CSS framework** (frontend) | Consistent visuals from one token file, component-scoped styles, no runtime cost and no extra dependencies; full control over markup and accessibility. Alternatives and the trade-offs are described in [Design approach](#design-approach). |
| **Focus moves to the main content after a page change** (frontend) | A client-side navigation otherwise leaves focus on a link that may no longer exist; screen reader and keyboard users then continue from the new page. Query-string changes (pagination, searches) are excluded because those pages move focus to the updated list themselves. |
| **The header scrolls with the page** (frontend) | A sticky header covers the content scrolling beneath it; the M6 external layout check reported it overlapping the job overview after the page moved to an invalid field. Pages are short enough that scrolling up (or <kbd>Shift</kbd>+<kbd>Tab</kbd>) to the navigation is acceptable. |
| **Saved changes update the loaded list in place** (frontend) | After a status change the card shows the saved status without reloading the page, so the list keeps its order and the user's position; the next load shows the server's state. |
| **Applications publishes no events** | No other service needs application data in SRS v1.0; adding events without consumers would be unused complexity. |
| **TypeScript 6.0 and ESLint 9** (not the newest majors) | `typescript-eslint` supports TypeScript < 6.1, and `eslint-plugin-jsx-a11y` does not yet support ESLint 10. npm warns that ESLint 9 is deprecated; this is expected. |

## Stopping, logs and resetting data

```sh
docker compose logs -f gateway jobs      # follow logs of selected services
docker compose stop                      # stop containers, keep them and all data
docker compose down                      # remove containers and networks, keep volumes (data)
docker compose down -v                   # remove containers AND delete all databases and broker data
```
