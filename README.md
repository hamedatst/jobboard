# JobBoard · M2 accounts and access

JobBoard runs a React and TypeScript frontend, one [layered FastAPI monolith](docs/architecture-monolith.md), and a persistent PostgreSQL database. M2 adds [SRS](docs/SRS.md) account registration, login, authenticated account lookup and client-side logout. The M1 connection screen remains the home page. Job and application workflows belong to later milestones.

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

3. Open [JobBoard](http://127.0.0.1:5173) and look for **All systems ready**. Check the backend directly and through the frontend proxy.

   ```sh
   curl -i http://127.0.0.1:8000/api/health
   curl -i http://127.0.0.1:5173/api/health
   ```

Both requests should return HTTP 200 and `{"status":"ok"}`. For subsequent builds and starts, use `docker compose up -d --build --wait --wait-timeout 120`. To diagnose startup failures, run `docker compose logs --tail=100 db backend frontend`.

Existing M1 installations can keep their `.env` and volume. Run `docker compose up -d --build --wait --wait-timeout 120` to rebuild both applications. M2 reuses the original users table and unique index. No migration or additional environment variable is needed.

### Configuration

Compose reads the root `.env`. Exported shell variables override it. Substitute your chosen ports in the URLs above if you change them.

| Variable | Default | Purpose |
| --- | --- | --- |
| `POSTGRES_PASSWORD` | Required | Initial PostgreSQL password, also passed to the backend as `PGPASSWORD` |
| `POSTGRES_USER` | `jobboard` | Initial database role |
| `POSTGRES_DB` | `jobboard` | Initial database name |
| `BACKEND_PORT` | `8000` | Loopback port for FastAPI |
| `FRONTEND_PORT` | `5173` | Loopback port for the web interface and proxied API |

PostgreSQL is reachable only inside Compose at `db:5432`. The backend receives individual libpq environment variables, so passwords need no URL encoding. The frontend receives no credentials. Keep the same Compose project name and database settings when reusing data. Editing initial credentials in `.env` does not change an existing PostgreSQL role. Restore the original settings or update the role in PostgreSQL before changing the backend configuration.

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
- Each authenticated request resolves the token and loads the current identity and role from PostgreSQL. Both roles may access their own `/me` response. The service enforces role checks and the API maps insufficient permissions to 403. A test-only route exercises the role dependency. Ownership rules for jobs and applications apply when those workflows are introduced.
- The React client keeps the token and expiry in tab-scoped `sessionStorage` and the user only in memory. Reload requests `/me` again before showing account details. If storage is unavailable, the session lasts only in memory. The client clears the session on expiry or an authentication failure. A temporary connectivity problem allows retry or logout.
- **Logout is client-side only.** It removes the saved session, clears the in-memory identity and returns to login. Revisiting the protected page requires authentication. No logout request is sent. An independently retained token remains valid until expiry or server restart. Keep tokens private. Same-origin scripts can access session storage.

## Implementation decisions

- **Backend** uses Python 3.12, FastAPI, Uvicorn and Psycopg 3 in one deployable application. The [API](backend/app/api/health.py) handles JSON and HTTP status, the [service](backend/app/services/health.py) decides readiness, and the [data layer](backend/app/data/database.py) runs `SELECT 1` on a fresh connection with connection and statement timeouts. A failed probe returns HTTP 503 and `{"status":"unavailable"}` without driver details. The next request reconnects independently. Responses disable caching.
- **Frontend** uses strict TypeScript, React and Vite. Nginx serves the built files and forwards same-origin `/api/` requests to the backend using Docker DNS. The [API client](frontend/src/health.ts) separates failed requests from database outages. [React](frontend/src/App.tsx) manages the initial check, status announcements and manual retries. [CSS](frontend/src/styles.css) uses system fonts, shared colors, a visible keyboard focus ring, and a stacked layout on smaller screens. The SVG is local and decorative. There are no external fonts or UI component libraries.
- **Accounts** use a [FastAPI router](backend/app/api/auth.py) for validation and bearer dependencies, an [account service](backend/app/services/accounts.py) for identity and permissions, [security helpers](backend/app/services/security.py) for passwords and tokens, and [parameterized queries](backend/app/data/users.py) for storage. Registration uses an atomic insert with conflict handling against the existing lowercased email index.
- **Account screens** use hash navigation with no new frontend dependencies. A shared [form](frontend/src/accounts/AccountForm.tsx) uses labeled fields, native radio controls, linked errors and submission feedback. [Session handling](frontend/src/accounts/useAccount.ts) and [API communication](frontend/src/accounts/api.ts) are separate. The M1 illustration yields space to the forms on narrow screens.

## Verification

### Automated checks

Run the backend tests in a dedicated Docker build target. These tests use an in-memory account store and simulated database connections. They exercise registration, validation, credentials, role dependencies, token expiry, safe errors and M1 health recovery.

```sh
docker build --target test -t jobboard-backend-test ./backend
docker run --rm jobboard-backend-test
```

With Python 3.12 installed, run the end-to-end Compose smoke test from the repository root.

```sh
python3.12 tests/compose_smoke.py
```

It uses a random project name, generated credentials, ephemeral loopback ports and a separate volume. It registers both roles, checks validation, duplicate emails, password storage, login and bearer identity, and exercises direct and proxied HTTP 200 → 503 → 200 health responses across a database outage. It also checks account recovery and persistence after container recreation. Cleanup removes only that test project's containers and volume.

For an automated browser run, install Google Chrome and the optional Python Playwright package. The following commands use a dedicated virtual environment in the repository root. The browser test runs against the disposable Compose project and covers both roles, all four viewport widths, keyboard focus, reload and logout.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install playwright==1.56.0
.venv/bin/python tests/compose_smoke.py --browser
```

To run development checks outside Docker, use Python 3.12 and Node.js 24 with npm.

```sh
(cd backend && python3.12 -m venv .venv && .venv/bin/python -m pip install -r requirements-test.txt && .venv/bin/python -m unittest discover -s tests -v)
(cd frontend && npm test && npm install && npm run build)
```

The Node tests use the built-in test runner, mocked fetch responses and simulated session storage. They can run offline before installation. The Python account service tests can also run offline with `(cd backend && python3.12 -m unittest discover -s tests -p test_accounts.py -v)`. The frontend image build also runs the strict TypeScript check and Vite build.

### Account browser smoke test

1. Use a local test installation. At **320, 375, 768 and 1280 CSS pixels**, visit the home page, registration, login and account screens. Verify readable, unclipped content, keyboard order, visible focus, field labels, radio navigation, and screen-reader feedback for errors and status changes.
2. Try a malformed email and a seven-character password. Check the inline errors and focus on the first invalid field. Register a Candidate using a fresh address and an eight-character or longer password. Try registration again with different email capitalization and expect a duplicate message.
3. Try a wrong password, then log in with the correct password. Verify the displayed email and role. Reload and verify the login persists. Confirm the network panel shows a bearer-authenticated `GET /api/auth/me`.
4. Choose **Log out**. Confirm the saved `jobboard.session` is gone and no logout request was made. Press Back and reopen `/#/account`. The login screen should appear without private details. Repeat with an Employer account.
5. Log in again, run `docker compose restart backend`, wait for health to recover and reload the account page. Verify the expired session is cleared and a new login works with the original credentials.

### Connection browser smoke test

1. Open the frontend at widths **320, 375, 768 and 1280 CSS pixels**. Check that the heading, illustration, text and button fit without overlap, clipping or horizontal scrolling. In the browser console, verify `document.documentElement.scrollWidth <= window.innerWidth`.
2. Throttle the network and reload. Verify a loading message followed by **All systems ready**. Tab to **Check again**, confirm a visible focus ring, and press Enter or Space. Verify that the status updates, focus stays on the button, and a screen reader announces the result.
3. Run `docker compose stop db`. Confirm direct and proxied health requests return 503. Use **Check again** and verify **Service unavailable** and a retry action, with no credentials or driver errors.
4. Run `docker compose up -d --wait db`. Choose **Try again**. Expect **All systems ready** and HTTP 200 without restarting the backend.
5. Set the browser network to offline while the page is open and recheck. Verify **Connection failed**. Restore connectivity, retry and verify success.

See the [M2 verification results](docs/M2-verification.md) and [M1 verification results](docs/M1-verification.md) for recorded outcomes and remaining limitations.
