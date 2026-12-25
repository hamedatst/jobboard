# JobBoard

JobBoard runs a React/TypeScript frontend, a single FastAPI backend and PostgreSQL. The home page checks service connectivity. Guests can register as a Candidate or Employer, log in, view their account and log out. Choose **Find jobs** to browse published postings. Employers can create, edit and close postings from **My postings**. Application workflows belong to the next milestone. See the [SRS](docs/SRS.md) and [modular monolith specification](docs/architecture-modular-monolith.md).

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

The PostgreSQL image initializes the cluster once per empty volume. On each backend container start, `python -m identity.initialize` applies the identity schema, then `python -m jobs.initialize` applies `backend/jobs/schema.sql` before Uvicorn starts. Each initializer runs additive DDL in a transaction under a transaction-scoped advisory lock and can be repeated. The jobs table references the identity-owned users table through its employer foreign key. Upgrading from M1 or M2 uses the same `docker compose up --build -d --wait` command. No reset or seed data is required. Reuse the same Compose project name and database settings on subsequent starts. Changing the environment file alone cannot rename the existing database or rotate an initialized role’s password.

```sh
docker compose down
docker compose up -d --wait
```

These commands retain the data volume. For a deliberate clean initialization of a disposable local installation, `docker compose down --volumes` **deletes its database**. The next startup creates a fresh one.

## Structure and decisions

- **Backend.** Uvicorn runs one FastAPI process from `backend/main.py`, the composition root. Each business area has a top-level package and reserves `public.py` for operations callable by other modules. The composition root mounts the identity and jobs routers. Identity separates its HTTP schemas and routes (`api.py`), account operations (`service.py`), authorization dependencies (`access.py`) and PostgreSQL queries (`repository.py`). Jobs imports the authenticated user and employer role guard from `identity.public`. The applications package has no dependencies.
- **Health.** The composition root answers `GET /api/health`. The shared database probe opens a fresh psycopg connection, executes `SELECT 1` and closes it. A healthy request returns HTTP 200 with `{"status":"ok"}`. A connection failure, query error or timeout returns HTTP 503 with `{"status":"unavailable"}`. Each request retries independently, including after a database restart.
- **Frontend.** Vite builds static React/TypeScript assets. Nginx serves them and forwards same-origin `/api/` requests to the backend using Compose DNS. This keeps database credentials and Docker hostnames out of the browser. React Router handles navigation and direct visits to `/login`, `/register` and `/account`. The status component uses `src/health.ts`. Under `src/accounts/`, `api.ts` handles account requests and response validation, `useSession.ts` owns the session lifecycle, and the form and account components own presentation.
- **Presentation.** A single responsive column, fluid spacing, system fonts and plain CSS keep the connection result readable on small screens. The status is conveyed in text and announced through a live region. The native retry button has a visible keyboard focus style. The page shows checking, connected and unavailable states.

| Business package | Public interface | Data ownership |
| --- | --- | --- |
| `identity` | `backend/identity/public.py` | Users and access tokens |
| `jobs` | `backend/jobs/public.py` | Jobs |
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

## Job postings and search

| Request | Access and result |
| --- | --- |
| `GET /api/jobs` | Public, paginated published postings |
| `GET /api/jobs/{id}` | Public details including the full description. Closed and missing jobs return 404. |
| `POST /api/jobs` | Employer only. Creates a published job and returns it with HTTP 201. |
| `PATCH /api/jobs/{id}` | Owner only. Accepts one or more editable fields and returns the updated job with HTTP 200. |
| `GET /api/employer/jobs` | Employer only. Lists that employer’s published and closed jobs, paginated. |
| `GET /api/employer/jobs/{id}` | Owner only. Loads the edit form directly, including for a closed job. |

Create a job with `title` (3–120 characters), `company_name` (2–100), `description` (30–5,000), `location` (2–100), `work_mode` (Remote, Hybrid or On-site) and `employment_type` (Full-time, Part-time or Internship). Text lengths apply after trimming surrounding whitespace. PostgreSQL supplies the id, timestamps and initial Published status. The authenticated employer supplies ownership through the bearer. Updates accept the same descriptive fields and `status` (Published or Closed). Only supplied fields are updated. The write predicate includes the authenticated owner's id. Closing updates the existing row and preserves its id.

For example, `GET /api/jobs?q=design&location=fer&work_mode=Hybrid&employment_type=Full-time&page=1&page_size=10` combines all four filters. The query matches a substring of the title or company. Location is also a case-insensitive substring match. Percent and underscore are ordinary search characters. Mode and type use exact enum values. Both lists default to page 1 with 10 jobs per page, and return `items`, `page`, `page_size` and `total`. Results use descending creation time with descending id as a tie-breaker. The count and page read one PostgreSQL snapshot. A page beyond the last result has an empty list and the matching total.

The jobs module owns its HTTP routes, validated input and response types, visibility and ownership checks, and SQL. Its public interface exports the `Job` response type and the in-process `published_job(job_id)` lookup. The module reads and writes only the jobs table.

The public pages are `/jobs` and `/jobs/:id`. Search and pagination state live in the URL so detail navigation, reload and browser Back preserve the search. Employers use `/employer/jobs`, `/employer/jobs/new` and `/employer/jobs/:id/edit`. To close a job, choose **Edit or close posting**, set **Posting status** to **Closed** and save. These pages reuse the M2 session and form styles. Search filters wrap into fewer columns on narrow screens. Cards show text labels for work mode, type and status. Read requests cancel on navigation, and failed requests provide retry or a way back. M3 adds no dependencies.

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

**Deferred to external evaluation** — the PostgreSQL contract test, image builds, live startup and persistence, end-to-end account and health workflows, and browser layout and accessibility checks at the four specified widths. Application permissions will be exercised when their owning module implements those operations.

## M3 verification

Run the sandbox check commands above. Backend coverage includes required fields, length and enum checks, partial updates, the employer role guard, ownership in the SQL write predicate, private reads, public visibility, combined filter SQL and pagination metadata. Component tests exercise public search, page navigation, details and restoration of filters, form validation, publication, editing, closure, role restrictions and failed requests.

For the external runner, from `backend/` with the dev dependencies and libpq environment pointing to its disposable PostgreSQL database, run `JOBBOARD_TEST_POSTGRES=1 .venv/bin/python -m pytest -q tests/test_jobs_postgres.py`. The test initializes both modules, repeats jobs initialization, registers two employers and a candidate, and exercises the HTTP contract against persisted data. It forces identical creation times for pagination checks and cleans up its own records.

### External smoke test for job postings

1. Start the stack on a retained M2 volume and log in with an existing employer account. Under **My postings**, publish two jobs. Edit one title, reload and confirm the change. Verify the dashboard shows only that employer’s postings.
2. As a guest, open **Find jobs**, combine mixed-case title/company and location searches with mode and type, and inspect the complete description. Use a search with no matches, then clear the filters. With more than ten matching jobs, follow **Next**, open a detail page and return to the same results. Check newest-first order.
3. Log in as a candidate and visit the new-job URL directly. Expect an employer-access message. For the API, verify guest and candidate writes return 401 and 403 respectively. As the second employer, verify that reading the private edit resource or patching the first employer’s job returns 403. A nonexistent job should return 404.
4. Close a posting from its edit form. Confirm the dashboard retains its Closed status, the public listing excludes it, and its public detail URL returns 404. Recreate the containers with the volume retained and check both employers’ lists again.
5. Repeat representative searches and edits at **320, 375, 768 and 1280 CSS pixels**. Check keyboard navigation, focus, form labels, validation feedback, loading and retry states, long titles, multiline descriptions, and page-level overflow.

The final sandbox run passed 61 backend tests and 16 frontend tests, including the M1 and M2 regressions. Backend lint, format, compilation, dependency checks, TypeScript, the frontend production build and static Compose validation passed. **Deferred to external evaluation** covers both opt-in PostgreSQL tests, live Compose startup and persistence, end-to-end workflows, and browser layout and accessibility checks. Application submission and tracking belong to a later milestone.
