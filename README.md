# JobBoard

JobBoard supports Candidate and Employer registration, login, current-account lookup, and logout. From the service status page at `/`, choose **Register** or **Log in**. A successful login opens **My account**. Docker Compose runs the React frontend, FastAPI gateway, three business services, three PostgreSQL databases, and RabbitMQ.

## Configure and start

Install Docker Engine with the current Docker Compose plugin, or Docker Desktop with Compose. The static checks below used Compose 5.8.1. The first build needs registry access for the base images, Python packages, and npm packages. Run these commands from the repository root.

1. For a fresh install, copy the local configuration template. When upgrading from M1, keep the existing `.env` and database passwords.

   ```sh
   cp .env.example .env
   ```

2. Edit the git-ignored `.env` before first startup. Set a distinct value for each of `IDENTITY_DB_PASSWORD`, `JOBS_DB_PASSWORD`, `APPLICATIONS_DB_PASSWORD`, and `BROKER_PASSWORD`. Generate a signing key with `openssl rand -hex 32` and set `ACCESS_TOKEN_SECRET` to its output, replacing the public example value. Add that variable to an existing M1 configuration as well. The template contains development values. Change `FRONTEND_PORT` (default 3000) or `GATEWAY_PORT` (default 8000) if those ports are occupied.

3. Validate the configuration, build the five application images, and start the stack. Compose pulls the PostgreSQL and RabbitMQ images and waits for health checks.

   ```sh
   docker compose config --quiet
   docker compose build
   docker compose up -d --wait --wait-timeout 180
   docker compose ps
   ```

4. Open [JobBoard](http://localhost:3000). With the default ports, either request below should return HTTP 200 and `{"status":"ok"}`. The first URL follows the same path as the browser.

   ```sh
   curl -i http://localhost:3000/api/health
   curl -i http://localhost:8000/api/health
   ```

If startup times out, inspect `docker compose ps` and the affected component's logs, for example `docker compose logs jobs jobs-db`. Once the cause is resolved, repeat the startup command. Use `docker compose down` to stop and remove the containers while retaining their data. Start again with `docker compose up -d --wait`. Add `--build` after source changes.

## Components and data ownership

| Compose service | Responsibility | Connection |
| --- | --- | --- |
| `frontend` | Serves the Vite production build with Nginx | Loopback port 3000. Forwards same-origin `/api/` requests to `gateway`. |
| `gateway` | Routes the SRS API by path and method. Aggregates readiness. | Loopback port 8000 and the internal service network |
| `identity` | Account registration, authentication, token issuance and current-user lookup | `identity-db`, database `identity`, role `identity_owner` |
| `jobs` | Jobs service and its database readiness probe | `jobs-db`, database `jobs`, role `jobs_owner` |
| `applications` | Applications service and its database readiness probe | `applications-db`, database `applications`, role `applications_owner` |
| `identity-db`, `jobs-db`, `applications-db` | Separate PostgreSQL 17 instances | Each database shares a private network only with its owner |
| `broker` | RabbitMQ with persistent storage and a stable node name | AMQP on port 5672 on the internal events network shared with Jobs and Applications |

On first startup into empty volumes, the official PostgreSQL entrypoints initialize each cluster and create the configured database and bootstrap role. Identity then initializes the `users` table and unique index in a transaction before accepting requests. An advisory lock serializes concurrent initialization. This also runs against existing M1 volumes and retries while PostgreSQL is unavailable. No manual SQL or seed data is required. Each owner receives its own libpq connection settings. Gateway and frontend receive no database credentials. Recreating the containers under the same Compose project reuses the named volumes `identity-db-data`, `jobs-db-data`, `applications-db-data`, and `broker-data`. Removing volumes with `down -v` erases that data. On initialized volumes, rotating a password requires updating the stored PostgreSQL role or RabbitMQ user as well as the corresponding environment setting.

The backend Dockerfile builds a distinct image for each entrypoint from a shared Python 3.12 lockfile. Business images install psycopg, and the gateway installs HTTPX. The shared probe contains no domain models or cross-service data access. The gateway forwards the SRS routes to their owners, including job-specific application requests to Applications. Identity serves the account endpoints. Jobs and Applications enforce their role checks before dispatching protected operations. Authorized calls to job and application operations return 404 at this milestone pending the domain handlers.

## Accounts and access

| Gateway request | Input | Success | Rejections |
| --- | --- | --- | --- |
| `POST /api/auth/register` | `email`, `password`, `role` | 201 with `id`, `email`, `role` | 422 for invalid input, 409 for a duplicate email |
| `POST /api/auth/login` | `email`, `password` | 200 with `access_token` and bearer `token_type` | 401 for incorrect credentials, 422 for malformed input |
| `GET /api/auth/me` | `Authorization: Bearer <access_token>` | 200 with the signed-in user's `id`, `email`, `role` | 401 for missing, invalid, or expired credentials |

Identity validates email syntax and normalizes addresses to lowercase. A unique PostgreSQL index on `lower(email)` and an atomic insert enforce uniqueness across concurrent requests. Each account has a UUID, exactly one database-constrained role (`Candidate` or `Employer`), and a creation timestamp. Passwords must contain at least eight characters. Identity stores salted Argon2id hashes and omits credentials from user objects and validation errors.

Identity issues HS256 JWTs with a **30-minute lifetime**. The claims carry the UUID subject, role, issuer, audience, issued-at time, and expiration. All three business services verify the signature, algorithm, issuer, audience, required claims, and expiry locally. The shared signing secret must be at least 32 bytes. Keep it within those three trusted services. Recreating them with a new secret invalidates previously issued tokens. The gateway forwards the bearer header and holds no key.

Jobs restricts management requests to Employers. Applications restricts submission and personal tracking to Candidates, and applicant review and status changes to Employers. A missing or invalid token returns 401. A valid token with the wrong role returns 403. Identity resolves `/me` using the signed subject. Job and application ownership checks require the corresponding domain records and belong to their workflow milestones.

The frontend stores the bearer token in tab-scoped session storage and keeps the returned user in React state. On reload it fetches `/api/auth/me` before displaying account details. A temporary service failure offers a retry. **Log out** clears the token and user locally, and `/account` redirects to `/login` for a signed-out user. The UI also clears expired sessions. Logout makes no API call. A previously copied token remains valid until expiry under the same signing key. A new login is required after expiry.

### Health contract

`GET /api/health` concurrently requests each service's private `/internal/health`. Each probe opens a fresh connection to its database and executes `SELECT 1`. A successful check across all three returns HTTP 200. A failed database query, unreachable service, or upstream timeout returns HTTP 503 with `{"status":"unavailable"}`. The next request probes again, allowing recovery after a database restart. Compose checks RabbitMQ readiness separately. The public endpoint follows the service-and-database health contract in the architecture specification.

### Event catalogue

The startup and account milestones publish and consume no domain events. Account data belongs to Identity. The signed subject and role suffice for local access checks. Compose provisions the broker, event network, Jobs and Applications connection settings, and broker volume. The job creation, update, and closure workflows will require Jobs to publish committed changes and Applications to update its local read model. Event payloads, delivery guarantees, and duplicate handling belong to those workflows.

## Sandbox checks

Backend checks need Python 3.12 and uv (the image uses 0.13.6). The topology tests also use the Compose CLI to render the configuration. The service tests use in-process ASGI requests, a mocked database connection, and a mocked HTTP transport. They exercise success, dependency failure, recovery, private probe isolation, and routing to the correct owner.

```sh
cd backend
uv sync --locked --all-extras
.venv/bin/python -m pytest -q
.venv/bin/ruff check .
.venv/bin/ruff format --check .
.venv/bin/python -m compileall -q applications gateway identity jobs shared tests integration
```

For frontend checks, use Node.js 22.12 or newer within a supported Node LTS release and npm. The frontend image uses Node 22 to build the bundle.

```sh
cd frontend   # from the repository root
npm ci
npm test
npm run build
```

Validate Compose without a running stack from the repository root.

```sh
docker compose --env-file .env.example config --quiet
docker compose --env-file .env.example config --services
docker compose --env-file .env.example build --print
```

| M2 verification, including M1 regressions | Sandbox result |
| --- | --- |
| Backend and Compose topology tests | 54 passed |
| Ruff lint, format check, Python bytecode compilation | Passed |
| Frontend component and client tests, including both account roles and logout | 20 passed |
| Identity schema and repository SQL syntax (pglast, static parsing) | Two DDL statements and four repository statements parsed |
| Strict TypeScript check and Vite production build | Passed. Rollup ignored React Router’s client-module directives when bundling the browser app. |
| Compose model and build plan | Valid configuration, nine services, five application build targets |
| Container builds and startup, live database persistence and recovery, concurrent registration against PostgreSQL, RabbitMQ readiness, browser smoke and accessibility checks | Deferred to external evaluation |

Base-image availability remains unverified. The M1 sandbox check encountered a registry access restriction on `auth.docker.io`.

## External smoke procedure

Use a disposable local evaluation project. These steps assume the default host ports.

1. Start the stack using the setup commands. Confirm all nine services are healthy in `docker compose ps`. For RabbitMQ, `docker compose exec -T broker rabbitmq-diagnostics -q check_running` should succeed.
2. Open the frontend at widths of 320, 375, 768, and 1280 pixels. Confirm the page shows **Connected**, text wraps, and the control stays visible without horizontal scrolling. Tab to **Check again**, verify the focus indicator, and activate it with the keyboard. Use network throttling to observe the checking state. With a screen reader, verify the result is announced.
3. Run `docker compose stop jobs-db`. Request `/api/health` through the gateway and expect HTTP 503. Activate **Check again** and confirm **Service unavailable**. Run `docker compose start jobs-db` and retry until the endpoint returns 200 and the page shows **Connected**. Repeat for `identity-db` and `applications-db`. The services should recover without an application restart.
4. To check persistence, insert a marker in the evaluation database, recreate its container, and read it back. For example, run the following against Jobs. Repeat with the corresponding service, role, and database for Identity and Applications.

   ```sh
   docker compose exec -T jobs-db psql -v ON_ERROR_STOP=1 -U jobs_owner -d jobs \
     -c 'CREATE TABLE IF NOT EXISTS m1_probe (id integer PRIMARY KEY)' \
     -c 'INSERT INTO m1_probe VALUES (1) ON CONFLICT DO NOTHING'
   docker compose up -d --force-recreate --wait jobs-db
   docker compose exec -T jobs-db psql -U jobs_owner -d jobs -c 'TABLE m1_probe'
   ```

   The result should contain the stored row with ID 1.

### Accounts smoke procedure

1. On a disposable running stack, use **Register** to create a Candidate, then log in. Check that the account page shows the registered email and role. Refresh and verify that the account is restored. Repeat with an Employer.
2. Submit a malformed email or a seven-character registration password and check validation. Try registering the first address with different capitalization and verify the duplicate message. Try an incorrect password and verify the login error. Tab through each form and select a role with the keyboard. Repeat the layout checks at 320, 375, 768, and 1280 pixels.
3. Select **Log out**, navigate Back, and open `/account` directly. The login form should appear and the previous account details should be absent. Verify that session storage no longer contains `jobboard.accessToken`. With a disposable account, a bearer token copied before logout should still work with `/api/auth/me` until expiry.
4. Recreate Identity and its database with volumes retained. Log in using the original email and password. Run the existing health and database recovery checks above.
5. The external runner can exercise simultaneous case-variant registration, login, current-user lookup, and cross-role denial through the live gateway. From `backend/` after installing the test dependencies, run the following against the disposable stack. The suite creates two randomly named accounts per run.

   ```sh
   JOBBOARD_EVAL_URL=http://localhost:8000 .venv/bin/python -m pytest -q integration
   ```

## Frontend quality and milestone limits

The M1 page uses locally bundled DM Sans, a fluid single-column layout, native headings and button semantics, a visible keyboard focus style, and a polite live status message. Each state includes a text description. The React component displays the result, the application manages the request lifecycle, and a typed client owns communication with the gateway. Component and client tests cover checking, success, service failure, and connection failure. Visual layout and assistive-technology behavior are covered by the external smoke procedure.

The account pages use the same typography, palette, and panel layout as service status. React Router supports direct links, refresh and browser history. The forms use native email and password controls, password-manager autocomplete, a labeled radio group, pending-submission feedback and accessible status and error messages. Route changes move focus to the main content. Session handling, gateway requests and form presentation live in separate modules. Vitest and React Testing Library exercise the components with mocked requests in jsdom.

Job and application records, ownership enforcement, dashboards and event delivery remain scheduled for their workflow milestones. Live authentication against PostgreSQL and real-browser responsive and accessibility checks are deferred to external evaluation.

Requirements and architecture are specified in [docs/SRS.md](docs/SRS.md) and [docs/architecture-microservices.md](docs/architecture-microservices.md).
