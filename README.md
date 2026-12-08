# JobBoard · M4 applications and review

JobBoard runs a React and TypeScript frontend, one [layered FastAPI monolith](docs/architecture-monolith.md), and a persistent PostgreSQL database. Guests and registered users can browse and search published jobs. Candidates can apply and track submissions. Employers can manage their own postings and review applicants. The account and connection screens are available from the shared navigation and footer. [SRS](docs/SRS.md)

## Start locally

Install Docker Desktop or Docker Engine with Docker Compose v2.20 or newer. Start the engine and run the commands from the repository root. The first build needs access to Docker Hub, PyPI, and npm. No host database, Python, or Node.js installation is required to run the stack.

1. Copy the template once with `cp .env.example .env`. Replace `POSTGRES_PASSWORD` in the ignored `.env` with a private local value before first startup. For example, generate one with `openssl rand -hex 24`.
2. Validate the configuration, build the two application images, and start all three services.

   ```sh
   docker compose config --quiet
   docker compose build
   docker compose up -d --wait --wait-timeout 120
   docker compose ps
   ```

3. Open [JobBoard](http://127.0.0.1:5173) to browse jobs. Choose **Connection status** in the footer and look for **All systems ready**. Check the backend directly and through the frontend proxy.

   ```sh
   curl -i http://127.0.0.1:8000/api/health
   curl -i http://127.0.0.1:5173/api/health
   ```

Both requests should return HTTP 200 and `{"status":"ok"}`. For subsequent builds and starts, use `docker compose up -d --build --wait --wait-timeout 120`. To diagnose startup failures, run `docker compose logs --tail=100 db backend frontend`.

Existing M1–M3 installations can keep their `.env` and volume. Rebuild both applications with the command above. M4 uses the original database schema and environment variables.

### Configuration

Compose reads the root `.env`. Exported shell variables override it. Substitute your chosen ports in the URLs above if you change them.

| Variable | Default | Purpose |
| --- | --- | --- |
| `POSTGRES_PASSWORD` | Required | Initial PostgreSQL password, also passed to the backend as `PGPASSWORD` |
| `POSTGRES_USER` | `jobboard` | Initial database role |
| `POSTGRES_DB` | `jobboard` | Initial database name |
| `BACKEND_PORT` | `8000` | Loopback port for FastAPI |
| `FRONTEND_PORT` | `5173` | Loopback port for the web interface and proxied API |

PostgreSQL is reachable only inside Compose at `db:5432`. The backend receives individual libpq environment variables, so passwords need no URL encoding. The frontend receives no database credentials. Keep the same Compose project name and database settings when reusing data. Editing initial credentials in `.env` does not change an existing PostgreSQL role. Restore the original settings or update the role in PostgreSQL before changing the backend configuration.

### Initialization and persistence

On the first start with an empty `postgres_data` volume, the PostgreSQL 18 image creates the database and executes [001_initial.sql](database/001_initial.sql) in a transaction. This creates empty users, jobs, and applications tables with foreign keys, case-insensitive email uniqueness, and a unique job/candidate pair. No seed data is required. The PostgreSQL 18 volume mounts at `/var/lib/postgresql`. Compose waits for TCP readiness before starting FastAPI.

Inspect the tables and recreate the containers while retaining the database with the following commands.

```sh
docker compose exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "\dt"'
docker compose down
docker compose up -d --wait --wait-timeout 120
```

Use `docker compose stop` and `docker compose start` to pause and resume existing containers. Use `docker compose down` to remove containers and retain storage. **`docker compose down --volumes` permanently deletes the project's database.** Use it only to intentionally reset a disposable installation. The next start initializes a new volume.

The SQL file is a first-install baseline. The image skips initialization on a populated volume. For future schema changes, add a numbered migration, back up existing data, and apply that migration once to existing installations. Editing the baseline alone will leave existing databases unchanged.

## Posting and finding jobs

**Find jobs** opens the public list. Search by title or company and combine location, work mode and employment type. **Search** applies all fields and returns to page one. Select a title to read the entire description. **Back to jobs** restores the filters and page from the URL. **Clear filters** restores all published jobs. [Public listings](http://127.0.0.1:5173/#/jobs)

Employers can open **My jobs**, select **Post a job**, complete the six fields and select **Publish job**. Each posting has an expandable description and an **Edit job** form. **Close job** asks for confirmation before hiding the posting from public browsing. The employer retains the closed record, its description and any existing applications. [Employer dashboard](http://127.0.0.1:5173/#/employer/jobs)

| Endpoint | Access | Behavior |
| --- | --- | --- |
| `GET /api/jobs` | Public | Published jobs, optional search and pagination |
| `GET /api/jobs/{id}` | Public | Published detail, HTTP 404 for missing or closed postings |
| `POST /api/jobs` | Employer | HTTP 201 with the new published job |
| `GET /api/employer/jobs` | Employer | The current employer’s published and closed jobs |
| `PATCH /api/jobs/{id}` | Owning employer | HTTP 200 with the updated job. Send `{"status":"Closed"}` to close it |

Creation takes `title` (3–120 characters), `company_name` and `location` (2–100 each), `description` (30–5,000), `work_mode` (Remote, Hybrid or On-site) and `employment_type` (Full-time, Part-time or Internship). Validation trims outer whitespace. A patch accepts one or more supplied fields and also supports `status` (Published or Closed). Invalid fields, null values and empty patches return 422. Missing authentication returns 401, role or ownership violations return 403 and missing jobs return 404.

Both lists accept positive `page` and `page_size` values, defaulting to 1 and 10. Responses include `items`, `page`, `page_size` and the full matching `total`. Newest first is the SRS sort order. Descending ID breaks ties on creation time. The public API combines literal, case-insensitive substring searches for `q` (title or company) and `location` with exact `work_mode` and `employment_type` filters.

```sh
curl -G http://127.0.0.1:8000/api/jobs --data-urlencode 'q=engineer' --data-urlencode 'location=Ferrara' --data-urlencode 'work_mode=Hybrid' --data-urlencode 'employment_type=Full-time' --data-urlencode 'page=1'
```

## Applying and reviewing

As a **Candidate**, open a published job and use **Apply for this job**. Enter a cover letter of 20–1,000 characters, optionally add a full HTTP or HTTPS résumé link, and select **Submit application**. A guest can follow the login link on a posting to return to it after signing in. [My applications](http://127.0.0.1:5173/#/me/applications) shows the job title, submission date and current status. Reopen or refresh the page to see changes made by an employer.

As the **Employer** who posted the job, open **My jobs** and select **View applicants** on the posting. Each entry shows the candidate email, submission date, letter, status and any résumé link. Choose **Submitted**, **Reviewed** or **Rejected** and select **Save status**. Closing a job ends new submissions. Both parties retain access to their records, and the employer can continue reviewing them.

| Bearer-authenticated request | Access | Successful response |
| --- | --- | --- |
| `POST /api/jobs/{id}/applications` | Candidate | 201 with the new application in `Submitted` status |
| `GET /api/me/applications` | Candidate | 200 with the signed-in candidate’s applications, each including `job_title` |
| `GET /api/jobs/{id}/applications` | Owning employer | 200 with the job title and a page of applications, each including `candidate_email` |
| `PATCH /api/applications/{id}/status` | Owning employer | 200 with the updated application |

Submit JSON such as `{"cover_letter":"I design accessible public services.","resume_url":"https://example.test/cv.pdf"}`. Outer letter whitespace is trimmed. Omit `resume_url` or send `null` for no link. JobBoard stores the link without fetching it. A status change accepts only `{"status":"Reviewed"}` or one of the other supported status values. Candidate identity comes from the bearer token. Successful private responses use `Cache-Control: no-store`.

Both lists accept positive `page` and `page_size` values (defaults 1 and 10), with the same envelope and newest-first ordering as jobs. Submission to a closed job returns 409 with `detail` set to `job_closed`. A duplicate on a published job returns 409 with `already_applied`. Missing credentials or an invalid token return 401, the wrong role or owner returns 403, missing resources return 404, and invalid input returns 422.

## Accounts and access

Open [Create account](http://127.0.0.1:5173/#/register), choose **Candidate** or **Employer**, and enter an email address and a password of at least eight characters. Registration takes you to [Log in](http://127.0.0.1:5173/#/login) with the email filled in. A successful login opens [My account](http://127.0.0.1:5173/#/account), which displays the email and role returned by the backend. **Log out** returns to login. All screens link back to [Connection status](http://127.0.0.1:5173/#/status).

### HTTP contract

Use JSON through the frontend proxy or the backend port. Each user response contains only `id`, `email` and `role`.

| Request | Input | Success | Errors |
| --- | --- | --- | --- |
| `POST /api/auth/register` | `email`, `password`, `role` | 201 with the created user | 422 invalid fields, 409 duplicate email |
| `POST /api/auth/login` | `email`, `password` | 200 with `access_token`, `token_type` and `expires_in` | 422 invalid fields, 401 incorrect credentials |
| `GET /api/auth/me` | `Authorization: Bearer <access_token>` | 200 with the current user | 401 missing, malformed, unknown or expired credentials |

PostgreSQL failures return a generic 503. Validation responses omit submitted values. The API uses `email-validator` for syntax and normalization without DNS or email verification. Local `.test` addresses are supported. Email matching ignores case and surrounding whitespace. Passwords retain whitespace and are stored using PBKDF2-HMAC-SHA256 with 600,000 iterations, random 16-byte salts and constant-time digest comparison.

### Token lifecycle and authorization

- The backend issues a fresh random 256-bit opaque bearer token after each successful login. The default single Uvicorn process holds only SHA-256 token digests, user IDs and expiration times. Tokens expire after **3,600 seconds** without sliding renewal. Expired entries are purged on access or issuance. Restarting the process invalidates outstanding tokens. Accounts persist in PostgreSQL. This local design requires one worker and no signing key.
- Each authenticated request resolves the token and loads the current identity and role from PostgreSQL. Both roles may access their own `/me` response. The service enforces role checks and the API maps insufficient permissions to 403. Employer endpoints use this role dependency. Updates check the authenticated employer against the stored owner and constrain the SQL update to that owner.
- The React client keeps the token and expiry in tab-scoped `sessionStorage` and the user only in memory. Reload requests `/me` again before showing account details. If storage is unavailable, the session lasts only in memory. The client clears the session on expiry or an authentication failure. A temporary connectivity problem allows retry or logout.
- **Logout is client-side only.** It removes the saved session, clears the in-memory identity and returns to login. Revisiting the protected page requires authentication. No logout request is sent. An independently retained token remains valid until expiry or server restart. Keep tokens private. Same-origin scripts can access session storage.

## Implementation decisions

- **Backend** uses Python 3.12, FastAPI, Uvicorn and Psycopg 3 in one deployable application. The [API](backend/app/api/health.py) handles JSON and HTTP status, the [service](backend/app/services/health.py) decides readiness, and the [data layer](backend/app/data/database.py) runs `SELECT 1` on a fresh connection with connection and statement timeouts. A failed probe returns HTTP 503 and `{"status":"unavailable"}` without driver details. The next request reconnects independently. Responses disable caching.
- **Frontend** uses strict TypeScript, React and Vite. Nginx serves the built files and forwards same-origin `/api/` requests to the backend using Docker DNS. The [API client](frontend/src/health.ts) separates failed requests from database outages. [React](frontend/src/App.tsx) manages the initial check, status announcements and manual retries. [CSS](frontend/src/styles.css) uses system fonts, shared colors, a visible keyboard focus ring, and a stacked layout on smaller screens. The SVG is local and decorative. There are no external fonts or UI component libraries.
- **Accounts** use a [FastAPI router](backend/app/api/auth.py) for validation and bearer dependencies, an [account service](backend/app/services/accounts.py) for identity and permissions, [security helpers](backend/app/services/security.py) for passwords and tokens, and [parameterized queries](backend/app/data/users.py) for storage. Registration uses an atomic insert with conflict handling against the existing lowercased email index.
- **Account screens** use hash navigation with no new frontend dependencies. A shared [form](frontend/src/accounts/AccountForm.tsx) uses labeled fields, native radio controls, linked errors and submission feedback. [Session handling](frontend/src/accounts/useAccount.ts) and [API communication](frontend/src/accounts/api.ts) are separate. The M1 illustration yields space to the forms on narrow screens.
- **Job postings** use the existing FastAPI role dependency and service-layer ownership checks. The data layer binds values as parameters, quotes validated patch column names, and reads rows and totals from one PostgreSQL snapshot. [Router](backend/app/api/jobs.py) · [Service](backend/app/services/jobs.py) · [Data access](backend/app/data/jobs.py)
- **Job screens** reuse the M2 palette, focus treatment and form controls. Responsive search fields, shared job summaries and pagination, form validation, API requests and loading states are organized in [frontend/src/jobs](frontend/src/jobs). The frontend image uses `npm ci` and the checked-in lockfile.
- **Applications** use a [router](backend/app/api/applications.py), [service](backend/app/services/applications.py) and [PostgreSQL queries](backend/app/data/applications.py) in the same backend. A single statement locks the job with `FOR SHARE`, checks publication and inserts the application. This orders submissions against concurrent closure. The existing unique job/candidate constraint handles competing submissions through `ON CONFLICT DO NOTHING`. Review writes repeat the owner check in SQL and update only status and modification time.
- **Application screens** share the job card, pagination, request handling and focus styles. [Application components](frontend/src/applications) separate forms, list views, data validation and API calls. Text identifies each status alongside its color. No additional libraries, migrations or configuration are required.

## Verification

### Automated checks

Run the backend tests in a dedicated Docker build target. These tests use an in-memory account store and simulated database connections. They exercise registration, validation, credentials, role dependencies, token expiry, safe errors, M1 health recovery, job input boundaries, application submission, duplicate and closed-job responses, candidate privacy, review permissions and ownership.

```sh
docker build --target test -t jobboard-backend-test ./backend
docker run --rm jobboard-backend-test
```

With Python 3.12 installed, run the end-to-end Compose smoke test from the repository root.

```sh
python3.12 tests/compose_smoke.py
```

It uses a random project name, generated credentials, ephemeral loopback ports and a separate volume. It registers both roles, checks validation, duplicate emails, password storage, login and bearer identity, and exercises direct and proxied HTTP 200 → 503 → 200 health responses across a database outage. It also checks account recovery and persistence after container recreation. The jobs scenario checks two employers, candidate restrictions, existing application retention, filtering and stable pagination with tied timestamps. The [application scenario](tests/applications_smoke.py) covers two candidates and two employers, simultaneous duplicate attempts, pagination, status changes, privacy and retention after closure. The suite also reads an API-created application after a database outage and after recreating the containers. Cleanup removes only that test project's containers and volume.

For an automated browser run, install Google Chrome and the optional Python Playwright package. The following commands use a dedicated virtual environment in the repository root. The browser test runs against the disposable Compose project and covers both roles, job creation through closure, public search and pagination, candidate submission and tracking, review after closure, all four viewport widths, keyboard focus, reload and logout.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install playwright==1.56.0
.venv/bin/python tests/compose_smoke.py --browser
```

To run development checks outside Docker, use Python 3.12 and Node.js 24 with npm.

```sh
(cd backend && python3.12 -m venv .venv && .venv/bin/python -m pip install -r requirements-test.txt && .venv/bin/python -m unittest discover -s tests -v)
(cd frontend && npm ci && npm test && npm run build)
```

The Node tests use the built-in test runner, mocked fetch responses and simulated session storage. They can run offline before installation. The Python account service tests can also run offline with `(cd backend && python3.12 -m unittest discover -s tests -p test_accounts.py -v)`. The frontend image build also runs the strict TypeScript check and Vite build.

### Applications browser smoke test

1. Check the form, validation errors, candidate dashboard and applicant cards at **320, 375, 768 and 1280 CSS pixels**. Verify focus, keyboard navigation, readable labels, status text, long emails and letters, and that controls fit without clipping or overlap.
2. As a candidate, check the empty dashboard. Open a job, try a short letter and a relative URL, and verify focus on the first invalid field. Submit a valid letter and link, then check **My applications** for the title, date and **Submitted**. Revisit the job and retry to verify the duplicate message and single entry.
3. As another candidate, verify a separate dashboard and apply without a link. As a different employer, verify that opening the first employer’s applicant URL is denied. A candidate should have no status controls.
4. As the owner, inspect both entries and change one status. Close the job and reopen **View applicants**. Confirm that both records remain and that a further change to **Reviewed** appears when the candidate refreshes. A new submission from a stale detail page should show the closed-job message.

### Jobs browser smoke test

1. At **320, 375, 768 and 1280 CSS pixels**, check public results, job details, the employer list, the form and validation errors. Verify keyboard access, visible focus, readable content and no clipped controls, overlap or horizontal scrolling.
2. Log in as an employer. Open **My jobs**, submit an empty form and verify validation and focus. Publish a valid posting, edit its title and read the full description.
3. As a guest, search by mixed-case title and company substrings, then add location and both selection filters. Verify exact matches, the empty state, clearing filters, and the return link from a detail page. With more than ten matches, check both pages for stable newest-first ordering.
4. As a candidate, visit `/#/employer/jobs` and verify the restriction. As another employer, verify that the first employer’s jobs are absent from **My jobs**.
5. As the owner, cancel a closure, then confirm it. Verify the closed status in **My jobs**, removal from search and the unavailable state on the old public detail link. Log out and confirm that revisiting the employer dashboard requires login.

### Account browser smoke test

1. Use a local test installation. At **320, 375, 768 and 1280 CSS pixels**, visit the home page, registration, login and account screens. Verify readable, unclipped content, keyboard order, visible focus, field labels, radio navigation, and screen-reader feedback for errors and status changes.
2. Try a malformed email and a seven-character password. Check the inline errors and focus on the first invalid field. Register a Candidate using a fresh address and an eight-character or longer password. Try registration again with different email capitalization and expect a duplicate message.
3. Try a wrong password, then log in with the correct password. Verify the displayed email and role. Reload and verify the login persists. Confirm the network panel shows a bearer-authenticated `GET /api/auth/me`.
4. Choose **Log out**. Confirm the saved `jobboard.session` is gone and no logout request was made. Press Back and reopen `/#/account`. The login screen should appear without private details. Repeat with an Employer account.
5. Log in again, run `docker compose restart backend`, wait for health to recover and reload the account page. Verify the expired session is cleared and a new login works with the original credentials.

### Connection browser smoke test

1. Open **Connection status** from the footer at widths **320, 375, 768 and 1280 CSS pixels**. Check that the heading, illustration, text and button fit without overlap, clipping or horizontal scrolling. In the browser console, verify `document.documentElement.scrollWidth <= window.innerWidth`.
2. Throttle the network and reload. Verify a loading message followed by **All systems ready**. Tab to **Check again**, confirm a visible focus ring, and press Enter or Space. Verify that the status updates, focus stays on the button, and a screen reader announces the result.
3. Run `docker compose stop db`. Confirm direct and proxied health requests return 503. Use **Check again** and verify **Service unavailable** and a retry action, with no credentials or driver errors.
4. Run `docker compose up -d --wait db`. Choose **Try again**. Expect **All systems ready** and HTTP 200 without restarting the backend.
5. Set the browser network to offline while the page is open and recheck. Verify **Connection failed**. Restore connectivity, retry and verify success.

See the [M4 verification results](docs/M4-verification.md), [M3 verification results](docs/M3-verification.md), [M2 verification results](docs/M2-verification.md) and [M1 verification results](docs/M1-verification.md) for recorded outcomes and remaining limitations.
