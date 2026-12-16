# JobBoard

Guests and registered users can browse postings at `/jobs`. Employers can create, edit, and close their postings at `/employer/jobs`. Candidates can apply on a published job’s detail page and track submissions at `/me/applications`. Employers can open **View applicants** on any of their postings to review submissions and update statuses. Registration, login, account details, logout, and service status remain available.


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
| `identity` | Accounts, tokens, current-user lookup, and candidate registration events | `identity-db`, database `identity`, role `identity_owner` |
| `jobs` | Job management, public search, and job lifecycle publisher | `jobs-db`, database `jobs`, role `jobs_owner` |
| `applications` | Application submission, tracking and review, with local job and candidate read models | `applications-db`, database `applications`, role `applications_owner` |
| `identity-db`, `jobs-db`, `applications-db` | Separate PostgreSQL 17 instances | Each database shares a private network only with its owner |
| `broker` | RabbitMQ with persistent storage and a stable node name | AMQP on port 5672 on the internal events network shared with Identity, Jobs and Applications |

On first startup into empty volumes, the official PostgreSQL entrypoints initialize each cluster and create the configured database and bootstrap role. Before accepting requests, Identity initializes its users and candidate announcement records, Jobs initializes its postings and outbox, and Applications initializes submissions and its local event projections. Each runs its schema transaction against its own database. An advisory lock serializes concurrent initialization. This also runs against existing M1 volumes and retries while PostgreSQL is unavailable. No manual SQL or seed data is required. Each owner receives its own libpq connection settings. Gateway and frontend receive no database credentials. Recreating the containers under the same Compose project reuses the named volumes `identity-db-data`, `jobs-db-data`, `applications-db-data`, and `broker-data`. Removing volumes with `down -v` erases that data. On initialized volumes, rotating a password requires updating the stored PostgreSQL role or RabbitMQ user as well as the corresponding environment setting.

The backend Dockerfile builds a distinct image for each entrypoint from a shared Python 3.12 lockfile. Business images install psycopg, and the gateway installs HTTPX. The shared probe contains no domain models or cross-service data access. The gateway forwards the SRS routes to their owners, including job-specific application requests to Applications. Identity serves the account endpoints. Jobs and Applications enforce their role checks before dispatching protected operations. Applications uses its own database for submission and review. It receives job state and candidate email through RabbitMQ and validates access tokens locally.

## Accounts and access

| Gateway request | Input | Success | Rejections |
| --- | --- | --- | --- |
| `POST /api/auth/register` | `email`, `password`, `role` | 201 with `id`, `email`, `role` | 422 for invalid input, 409 for a duplicate email |
| `POST /api/auth/login` | `email`, `password` | 200 with `access_token` and bearer `token_type` | 401 for incorrect credentials, 422 for malformed input |
| `GET /api/auth/me` | `Authorization: Bearer <access_token>` | 200 with the signed-in user's `id`, `email`, `role` | 401 for missing, invalid, or expired credentials |

Identity validates email syntax and normalizes addresses to lowercase. A unique PostgreSQL index on `lower(email)` and an atomic insert enforce uniqueness across concurrent requests. Each account has a UUID, exactly one database-constrained role (`Candidate` or `Employer`), and a creation timestamp. Passwords must contain at least eight characters. Identity stores salted Argon2id hashes and omits credentials from user objects and validation errors.

Identity issues HS256 JWTs with a **30-minute lifetime**. The claims carry the UUID subject, role, issuer, audience, issued-at time, and expiration. All three business services verify the signature, algorithm, issuer, audience, required claims, and expiry locally. The shared signing secret must be at least 32 bytes. Keep it within those three trusted services. Recreating them with a new secret invalidates previously issued tokens. The gateway forwards the bearer header and holds no key.

Jobs restricts management requests to Employers. Applications restricts submission and personal tracking to Candidates, and applicant review and status changes to Employers. A missing or invalid token returns 401. A valid token with the wrong role returns 403. Identity resolves `/me` using the signed subject. Jobs checks updates against the locked posting’s employer ID. Applications uses the signed candidate ID to scope tracking. For review, it joins the application to its local job record and checks the signed employer ID before reading applicants or changing status.

The frontend stores the bearer token in tab-scoped session storage and keeps the returned user in React state. On reload it fetches `/api/auth/me` before displaying account details. A temporary service failure offers a retry. **Log out** clears the token and user locally, and `/account` redirects to `/login` for a signed-out user. The UI also clears expired sessions. Logout makes no API call. A previously copied token remains valid until expiry under the same signing key. A new login is required after expiry.

### Health contract

`GET /api/health` concurrently requests each service's private `/internal/health`. Each probe opens a fresh connection to its database and executes `SELECT 1`. A successful check across all three returns HTTP 200. A failed database query, unreachable service, or upstream timeout returns HTTP 503 with `{"status":"unavailable"}`. The next request probes again, allowing recovery after a database restart. Compose checks RabbitMQ readiness separately. The public endpoint follows the service-and-database health contract in the architecture specification.

## Job postings and search

| Request | Behavior |
| --- | --- |
| `POST /api/jobs` | Employer only. Accepts title, company name, description, location, work mode and employment type. Returns 201 with a published job and the authenticated employer’s UUID. |
| `PATCH /api/jobs/{id}` | Owner only. Accepts a nonempty subset of descriptive fields and `status` (Published or Closed). Returns 200 with the updated job. The dashboard closes a posting by sending `{"status":"Closed"}`. |
| `GET /api/employer/jobs` | Lists the authenticated employer’s published and closed jobs. Supports `page` and `page_size`. |
| `GET /api/jobs` | Public published jobs. Optional `q` matches a literal substring in title or company. `location` matches a literal substring. Both are case-insensitive. Exact `work_mode` and `employment_type` filters combine with the text filters. |
| `GET /api/jobs/{id}` | Public details for a published job. A closed job is visible to its authenticated owner. Other callers receive 404. |

Text fields are trimmed before applying the SRS length limits. Jobs rejects unknown or immutable fields, nulls, invalid enum values and invalid pagination with 422. Editing someone else’s job returns 403. Closing retains the row and its identifiers. A partial edit locks the row, checks ownership and changes only the supplied fields.

Both lists return `items`, `page`, `page_size`, and `total`. They start at page 1 with 10 items per page. PostgreSQL orders by `created_at DESC, id DESC`, giving the required newest-first order and a stable tie breaker. Count and page queries share a repeatable-read snapshot. An out-of-range page returns an empty list and the matching total. Public search stores filters and pagination in the URL so detail navigation and browser history preserve the search.

### Job event catalogue

| Name | Jobs transaction |
| --- | --- |
| `job.created` | Inserts a published job at revision 1. |
| `job.updated` | Changes descriptive fields or transitions to Published. |
| `job.closed` | Transitions to Closed. Includes any fields edited in the same patch. |

Each event is a JSON object with `event_id` (UUID), `name`, `revision` (per-job positive integer), and `job` (the complete API job object, including both UUIDs and timezone-aware timestamps). A patch that repeats the current values returns the job at its current revision.

Jobs writes the snapshot to its PostgreSQL outbox in the same transaction as the change. A background worker locks one pending row and sends a persistent, mandatory message via RabbitMQ’s default exchange to the durable classic queue `applications.job-lifecycle.v1`. Both ends declare the queue. Jobs removes the row after broker confirmation. A crash between confirmation and removal can produce a duplicate.

Applications upserts each snapshot into its own PostgreSQL database and acknowledges delivery after commit. Its primary key is the job UUID, and an update requires a higher revision. This yields at-least-once delivery with idempotent effects, including out-of-order deliveries. Workers reconnect after broker or database outages. While delivery is delayed, Jobs can accept writes and its own public search reflects committed changes immediately. Recovery assumes the configured database and broker volumes are retained.

### Candidate events and job-feed progress

Identity records a candidate announcement in the registration transaction. On upgrade, it also records announcements for previously registered candidates. Its worker publishes persistent `candidate.registered` messages to the durable `applications.candidates.v1` queue. The JSON payload contains `name`, `candidate_id` and `email`. The candidate UUID identifies the message. Identity marks it published after broker confirmation. Applications inserts the email once per candidate UUID and acknowledges after commit. This preserves existing accounts, tokens and database volumes.

A job may close between opening its detail page and submitting the form. To check a current job snapshot without a synchronous service call, Jobs sends short-lived `jobs.checkpoint` messages on the lifecycle queue. Each carries the ISO timestamp of a Jobs database query that observed an empty outbox. A session advisory lock selects one publisher. One exclusive consumer commits messages in queue order. Applications records the latest checkpoint in its own database. Checkpoints expire on the queue after five seconds and are regenerated while the publisher is caught up.

## Applications and review

| Request | Behavior |
| --- | --- |
| `POST /api/jobs/{id}/applications` | Candidate only. Supply a 20–1,000 character cover letter and an optional absolute HTTP(S) résumé URL. Omit the URL or send null to leave it blank. Returns 201 with a Submitted application. |
| `GET /api/me/applications` | Candidate only. Lists the authenticated candidate’s applications with job titles, submission timestamps and current statuses. |
| `GET /api/jobs/{id}/applications` | Owning Employer only. Returns the job title and a page of applications including each candidate’s email, cover letter and optional résumé URL. |
| `PATCH /api/applications/{id}/status` | Owning Employer only. Send `status` with Submitted, Reviewed or Rejected. Returns 200 with the saved application. Repeating the current status preserves its update timestamp. |

The two lists use the same page numbering, default size and newest-first ordering as job lists. Requests with invalid fields, URLs, statuses or pagination receive 422. Unknown resources receive 404. Missing credentials receive 401 and the wrong role or owner receives 403. The candidate ID comes from the signed token. The employer sees the email recorded by Identity.

Submission waits up to two seconds for the candidate record and a job checkpoint covering the start of the transaction, then locks the local job row while checking eligibility and inserting. The two PostgreSQL services use the local Compose host clock. A delayed or unavailable feed produces a retryable 503. A closed job and a duplicate submission each return 409 with distinct messages. PostgreSQL enforces one application per job and candidate, the cover-letter bounds, allowed statuses, and foreign keys to both local read models. Closure updates the job projection in place. Both dashboards retain existing applications and the owner can continue reviewing them.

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

| M4 verification, including M1–M3 regressions | Sandbox result |
| --- | --- |
| Backend and Compose topology tests | 135 passed |
| Ruff lint, format check, Python bytecode compilation | Passed |
| Frontend component and client tests, including account, job, submission and review workflows | 32 passed |
| PostgreSQL syntax (pglast, static parsing) | 15 schema statements and 36 distinct service queries parsed, including composed list and update SQL |
| Strict TypeScript check and Vite production build | Passed. Rollup ignored React Router’s client-module directives when bundling the browser app. |
| Compose model and build plan | Valid configuration, nine services, five application build targets |
| Container builds and startup, live database persistence and recovery, live concurrent submissions, ownership, retention, pagination, event delivery and replay, browser smoke and accessibility checks | Deferred to external evaluation |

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
5. The external runner can exercise simultaneous case-variant registration, login, current-user lookup, and cross-role denial through the live gateway. From `backend/` after installing the test dependencies, run the following against the disposable stack. The account tests create randomly named accounts. The job test creates its own accounts and postings. The M4 test submits concurrent applications through the gateway, closes the posting, and checks both dashboards and continued review. All four live test cases were collected in the sandbox for the external runner.

   ```sh
   JOBBOARD_EVAL_URL=http://localhost:8000 .venv/bin/python -m pytest -q integration
   ```

### Job and event smoke procedure

Use a disposable stack with the documented volumes. For the M4 upgrade, rebuild Identity, Jobs, Applications and the frontend together using the setup commands above. Keep the existing volumes. The M2/M3 `.env` already contains all required settings.

1. As an Employer, open **My job postings**, choose **Create job**, and publish a valid posting. Try a short description first to check validation. Open the posting, edit its title, and confirm the change appears in public search. As a second Employer, confirm that your dashboard excludes it and a direct edit URL denies access.
2. As a guest and as a Candidate, use **Find a job**. Combine a mixed-case title/company search, partial location and both enum filters. Check an empty result, clear filters, open a detail page, and return using **Back to jobs**. The live gateway suite above creates 11 matching jobs and checks both pages, sorting, role denial and closure.
3. Close the job as its owner. Confirm the dashboard retains its Closed status, the public search omits it, and guests cannot open its detail URL. Recreate Jobs and its database while retaining volumes and confirm the owner can still view it.
4. To check asynchronous recovery, stop `broker` and `applications` on the disposable stack. Create, edit, and close another posting and record its ID. Restart `jobs`, then start `broker` and `applications`. Once delivery catches up, expect a Closed snapshot at revision 3 with the final title and owner, and an empty outbox. Inspect each service’s own database with the commands below.

   ```sh
   docker compose exec -T applications-db psql -U applications_owner -d applications \
     -c 'SELECT job_id, employer_id, title, status, revision FROM job_read_model'
   docker compose exec -T jobs-db psql -U jobs_owner -d jobs -c 'SELECT count(*) FROM job_outbox'
   ```

5. At 320, 375, 768 and 1280 pixels, check search, details, management and both editor modes. Tab through filters, results, pagination, editing, and the closure confirmation. Verify labels, focus, announcements, long text wrapping, and absence of page-level horizontal overflow.

### Application smoke procedure

1. Publish a job. Open its detail page as a guest and choose **Log in to apply**. Log in as a Candidate and verify that the same job opens with the application form. Try a short cover letter and an invalid URL, then submit a valid letter and résumé link. Confirm that **My applications** shows the title, date and Submitted status.
2. Revisit the job and submit again. Expect a duplicate message and one stored record. Log in as another Candidate and confirm that their dashboard is empty. The live gateway test includes simultaneous requests using the same account.
3. As the owning Employer, open **View applicants**. Confirm the email, letter and résumé link. Set Reviewed and verify the candidate dashboard reflects the update on the next visit. As another Employer, try the same applicant URL and verify access is denied.
4. Close the job. A fresh Candidate submission through the API should receive 409. Confirm existing submissions are still available to the candidate and employer, including after `docker compose restart applications`. Review the retained application and confirm its new status appears in both dashboards.
5. On the disposable stack, stop the broker before closing another job. Attempt submission after closure and expect a retryable failure during the outage. Start the broker, allow the workers to reconnect, then repeat. Expect a closed-job conflict and no stored application.
6. Repeat the form and review workflows at 320, 375, 768 and 1280 pixels. Check keyboard navigation, labels, focus, error and success announcements, readable status text, long email and cover-letter wrapping, and the optional résumé link. After logout, directly revisit each protected dashboard and verify it requires login.

## Frontend quality and milestone limits

The M1 page uses locally bundled DM Sans, a fluid single-column layout, native headings and button semantics, a visible keyboard focus style, and a polite live status message. Each state includes a text description. The React component displays the result, the application manages the request lifecycle, and a typed client owns communication with the gateway. Component and client tests cover checking, success, service failure, and connection failure. Visual layout and assistive-technology behavior are covered by the external smoke procedure.

The account pages use the same typography, palette, and panel layout as service status. React Router supports direct links, refresh and browser history. The forms use native email and password controls, password-manager autocomplete, a labeled radio group, pending-submission feedback and accessible status and error messages. Route changes move focus to the main content. Session handling, gateway requests and form presentation live in separate modules. Vitest and React Testing Library exercise the components with mocked requests in jsdom.

The job pages share labeled controls, visible keyboard focus, job metadata, loading and retry states, and pagination controls. Search filters and editor fields stack on small viewports. The editor sends only changed values. Closing requires an inline confirmation, and the dashboard displays the resulting status in text. The M3 frontend uses the existing React, TypeScript, Router and CSS stack.

The candidate form preserves input on failure and announces successful submission on the tracking dashboard. Applicant cards show status in text, preserve line breaks in cover letters, and offer a labeled status selector for each candidate. The selected status is displayed after a successful server response. Protected pages reuse the session guard, and application lists reuse the loading, retry and pagination controls. Component tests cover form validation, submission conflicts, guest login and return, role-restricted navigation, and reviewing a closed posting. Real-browser visual, keyboard and assistive-technology checks are deferred to external evaluation.

Requirements and architecture are specified in [docs/SRS.md](docs/SRS.md) and [docs/architecture-microservices.md](docs/architecture-microservices.md).
