# JobBoard

JobBoard runs a React/TypeScript frontend, a single FastAPI backend and PostgreSQL. The home page checks service connectivity. Guests can register as a Candidate or Employer, log in, view their account and log out. Job and application workflows belong to later milestones. See the [SRS](docs/SRS.md) and [modular monolith specification](docs/architecture-modular-monolith.md).

## Configure and start

Install Docker Engine with Docker Compose v2.20 or newer, or Docker Desktop. Run these commands from the repository root. The first build needs access to the image and package registries.

```sh
cp .env.example .env
```

Set a local database password in `.env` before first startup. Compose reads these variables from the shell or the project’s `.env` file. Keep the latter private.

| Variable | Purpose | Example |
| --- | --- | --- |
| `POSTGRES_DB` | Database created on first startup | `jobboard` |
| `POSTGRES_USER` | Local database role | `jobboard` |
| `POSTGRES_PASSWORD` | Required password for that role | Choose a local value |
| `FRONTEND_PORT` | Loopback port for the web page and proxied API | `5173` |
| `BACKEND_PORT` | Loopback port for direct API access | `8000` |

```sh
docker compose config --quiet
docker compose up --build -d --wait
docker compose ps
curl -i http://127.0.0.1:8000/api/health
```

The startup command builds both application images, initializes PostgreSQL on first use and waits for the services to become healthy. To build separately, use `docker compose build` followed by `docker compose up -d --wait`. Open **http://127.0.0.1:5173** with the example ports. A successful request displays **Connected**. Use **Check again** to refresh the result. For startup diagnostics use `docker compose logs db backend frontend`.

### Database initialization and persistence

The official PostgreSQL 17 image initializes the role and database in an empty `postgres_data` named volume. Compose mounts the volume at `/var/lib/postgresql/data`. The backend connects to `db:5432` on the Compose network using libpq environment variables. Only the two HTTP services publish host ports.

The PostgreSQL image initializes the cluster once per empty volume. On each backend container start, `python -m identity.initialize` applies `backend/identity/schema.sql` before Uvicorn starts. The additive DDL runs in one transaction under a transaction-scoped advisory lock and can be repeated. It creates the identity-owned `users` and `access_tokens` tables and indexes on fresh databases and retained M1 volumes. Upgrading from M1 uses the same `docker compose up --build -d --wait` command. No reset or seed data is required. Reuse the same Compose project name and database settings on subsequent starts. Changing the environment file alone cannot rename the existing database or rotate an initialized role’s password.

```sh
docker compose down
docker compose up -d --wait
```

These commands retain the data volume. For a deliberate clean initialization of a disposable local installation, `docker compose down --volumes` **deletes its database**. The next startup creates a fresh one.

## Structure and decisions

- **Backend.** Uvicorn runs one FastAPI process from `backend/main.py`, the composition root. Each business area has a top-level package and reserves `public.py` for operations callable by other modules. The composition root mounts the identity router. Identity separates its HTTP schemas and routes (`api.py`), account operations (`service.py`), authorization dependencies (`access.py`) and PostgreSQL queries (`repository.py`). Job and application modules currently have no inter-module dependencies.
- **Health.** The composition root answers `GET /api/health`. The shared database probe opens a fresh psycopg connection, executes `SELECT 1` and closes it. A healthy request returns HTTP 200 with `{"status":"ok"}`. A connection failure, query error or timeout returns HTTP 503 with `{"status":"unavailable"}`. Each request retries independently, including after a database restart.
- **Frontend.** Vite builds static React/TypeScript assets. Nginx serves them and forwards same-origin `/api/` requests to the backend using Compose DNS. This keeps database credentials and Docker hostnames out of the browser. React Router handles navigation and direct visits to `/login`, `/register` and `/account`. The status component uses `src/health.ts`. Under `src/accounts/`, `api.ts` handles account requests and response validation, `useSession.ts` owns the session lifecycle, and the form and account components own presentation.
- **Presentation.** A single responsive column, fluid spacing, system fonts and plain CSS keep the connection result readable on small screens. The status is conveyed in text and announced through a live region. The native retry button has a visible keyboard focus style. The page shows checking, connected and unavailable states.

| Business package | Public interface | Data ownership |
| --- | --- | --- |
| `identity` | `backend/identity/public.py` | Users and access tokens |
| `jobs` | `backend/jobs/public.py` | Jobs (future) |
| `applications` | `backend/applications/public.py` | Applications (future) |

Identity exports `User` (immutable id, email and role), `Role`, the FastAPI dependency `current_user`, and the dependency factory `require_role(Role.EMPLOYER)` or `require_role(Role.CANDIDATE)`. Modules that own future protected operations can import these through `identity.public` and enforce ownership against their own data. A missing or invalid bearer yields 401, and an authenticated role mismatch yields 403.

## Accounts and access

| Request | Successful result | Rejections |
| --- | --- | --- |
| `POST /api/auth/register` with `email`, `password`, `role` | 201 with `id`, `email`, `role` | 422 for invalid input, 409 for a duplicate email |
| `POST /api/auth/login` with `email`, `password` | 200 with `access_token`, `token_type`, `expires_in` (seconds) | 401 for incorrect credentials, 422 for malformed input |
| `GET /api/auth/me` with `Authorization: Bearer <access_token>` | 200 with the token owner's `id`, `email`, `role` | 401 for missing, unknown or expired tokens |

Registration validates email syntax locally, normalizes and lowercases the address, requires an eight-character minimum password, and accepts exactly one of `Candidate` or `Employer`. The database enforces uniqueness with an index on `lower(email)` and constrains the role. Passwords are case- and whitespace-sensitive. Argon2id hashes each password with its own random salt.

At login, identity generates an opaque bearer with 32 bytes of cryptographically secure randomness. PostgreSQL stores its SHA-256 digest, user reference and absolute expiry. Every authenticated request checks the digest and expiry and reads the current role in PostgreSQL. The token lasts **one hour from login**, with no refresh or sliding expiry. Subsequent successful logins prune expired entries. Existing tokens survive backend restarts while the database volume is retained. The approach requires only the existing PostgreSQL credentials.

In the frontend, registration leads to login with the email prefilled. Successful login opens **My account**. Only the bearer and expiry are kept in tab-scoped `sessionStorage`. Reloading revalidates the token with `/me` before showing account details. A temporary service failure offers retry. Expiry or a 401 clears the session. **Log out** immediately clears the token and in-memory identity and returns to login. Visiting `/account` again, including via browser history, requires authentication. Logout is client-side, so a previously copied bearer is still accepted by the API until it expires.

## Checks that run without services

Run each block from the repository root. Host checks use Python 3.12 and Node.js 22.12 or newer with npm. Compose supplies the toolchains for image builds.

```sh
docker compose --env-file .env.example config --quiet
docker compose --env-file .env.example config --services
```

```sh
cd backend
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements-dev.txt
.venv/bin/python -m pip check
.venv/bin/ruff check .
.venv/bin/ruff format --check .
.venv/bin/python -m compileall -q main.py identity jobs applications shared tests
.venv/bin/python -m pytest -q
```

```sh
cd frontend
npm ci
npm test
npm run build
```

Backend tests call the ASGI app in process, substituting the health connection or the identity repository boundary. They exercise real request validation, password hashing and verification, bearer generation and role checks. Guard tests use test-only operations for each role. Frontend component tests use Vitest, React Testing Library and jsdom with simulated API responses to exercise both role flows, form constraints, errors, reload, logout, protected navigation and connection status. The build runs strict TypeScript checking before bundling.

## External runtime smoke test

Use the example ports below or substitute the values configured in `.env`.

1. Start the stack using the startup command above. Verify all three services are healthy. Request `/api/health` on both published ports and expect HTTP 200 and the same JSON. Open the home page and verify **Connected**.
2. Run `docker compose stop db` while the backend stays up. Request the direct endpoint and expect HTTP 503. On the home page, activate **Check again** and verify **Service unavailable**. Run `docker compose up -d --wait db`. Repeat both checks and expect HTTP 200 and **Connected**.
3. Record the PostgreSQL cluster identifier with the command below. Run `docker compose down`, then `docker compose up -d --wait` in the same project. Repeat the command and verify the identifier is identical and the frontend check succeeds.

   ```sh
   docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT system_identifier FROM pg_control_system()"'
   ```

4. At **320, 375, 768 and 1280 CSS pixels**, verify the title, status and button fit without horizontal scrolling or overlap. Tab to **Check again**, confirm the focus ring is visible and activate it with the keyboard. Verify loading prevents repeated submissions, the accessible status updates and each result is understandable without color.

5. Open **Register**. At the four viewport widths above, verify that each role, label, hint, input, message and button remains visible without horizontal overflow. Complete the form using the keyboard. An empty role, malformed email or short password must prevent registration. Register a Candidate, then try the same address with different casing and expect a duplicate message. Repeat successful registration for an Employer with another address.
6. On **Log in**, submit an incorrect password, correct it and log in. Check that **My account** displays only that user's email and role. Refresh and verify the account is restored. Log out, use Back, and directly revisit `/account`. Login must be required each time. Repeat for the other role. Verify the form and status announcements and keyboard focus throughout.
7. For API verification, use a test account to compare the three responses with the table above. Retain its token privately, log out in the UI and verify `/me` still accepts the same bearer before expiry. Verify missing and expired bearers return 401. Recreate the containers with the volume retained and log in again.

The external runner can additionally run the opt-in PostgreSQL contract test from `backend/` with the dev dependencies installed and libpq environment variables pointing to its disposable database. Run `JOBBOARD_TEST_POSTGRES=1 .venv/bin/python -m pytest -q tests/test_accounts_postgres.py`. It applies the schema twice, races registrations differing only in case, retrieves the authenticated user and moves that token's expiry into the past. It cleans up the generated account.

## M2 verification status

The sandbox suite passed backend lint, formatting, compilation and 20 backend tests, including the M1 health regressions. All 11 frontend tests passed, including the M1 status checks. TypeScript, the Vite production build and static Compose validation passed. Account forms use native labelled controls, a role fieldset, keyboard focus styles, text feedback and wrapping layouts. Frontend tests exercised their validation, submission and session states.

**Deferred to external evaluation** — the PostgreSQL contract test, image builds, live startup and persistence, end-to-end account and health workflows, and browser layout and accessibility checks at the four specified widths. Job ownership and application permissions will be exercised when their owning modules implement those operations.
