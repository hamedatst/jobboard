# JobBoard

M1 establishes local startup for a React/TypeScript frontend, a single FastAPI backend and PostgreSQL. The home page checks connectivity from the browser through the API to the database. The repository began with the [SRS](docs/SRS.md) and [modular monolith specification](docs/architecture-modular-monolith.md). Account, job and application workflows belong to subsequent milestones.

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

M1 needs no domain tables, seed data or schema migration. Initialization runs once per empty volume. Reuse the same Compose project name and database settings on subsequent starts. Changing the environment file alone cannot rename the existing database or rotate an initialized role’s password.

```sh
docker compose down
docker compose up -d --wait
```

These commands retain the data volume. For a deliberate clean initialization of a disposable local installation, `docker compose down --volumes` **deletes its database**. The next startup creates a fresh one.

## Structure and decisions

- **Backend.** Uvicorn runs one FastAPI process from `backend/main.py`, the composition root. Each business area has a top-level package and reserves `public.py` for operations callable by other modules. At M1 these interfaces export no operations and there are no inter-module dependencies.
- **Health.** The composition root answers `GET /api/health`. The shared database probe opens a fresh psycopg connection, executes `SELECT 1` and closes it. A healthy request returns HTTP 200 with `{"status":"ok"}`. A connection failure, query error or timeout returns HTTP 503 with `{"status":"unavailable"}`. Each request retries independently, including after a database restart.
- **Frontend.** Vite builds static React/TypeScript assets. Nginx serves them and forwards same-origin `/api/` requests to the backend using Compose DNS. This keeps database credentials and Docker hostnames out of the browser. The status component owns request state, and `src/health.ts` handles HTTP and response validation.
- **Presentation.** A single responsive column, fluid spacing, system fonts and plain CSS keep the connection result readable on small screens. The status is conveyed in text and announced through a live region. The native retry button has a visible keyboard focus style. The page shows checking, connected and unavailable states.

| Business package | Public interface | Data ownership when implemented |
| --- | --- | --- |
| `identity` | `backend/identity/public.py` | Users |
| `jobs` | `backend/jobs/public.py` | Jobs |
| `applications` | `backend/applications/public.py` | Applications |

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

Backend tests call the ASGI app in process and substitute the psycopg connection. They exercise success, failure and recovery through the HTTP handler. Frontend component tests use Vitest, React Testing Library and jsdom to exercise loading, failure and retry with simulated fetch responses. The build runs strict TypeScript checking before bundling.

## External runtime smoke test

Use the example ports below or substitute the values configured in `.env`.

1. Start the stack using the startup command above. Verify all three services are healthy. Request `/api/health` on both published ports and expect HTTP 200 and the same JSON. Open the home page and verify **Connected**.
2. Run `docker compose stop db` while the backend stays up. Request the direct endpoint and expect HTTP 503. On the home page, activate **Check again** and verify **Service unavailable**. Run `docker compose up -d --wait db`. Repeat both checks and expect HTTP 200 and **Connected**.
3. Record the PostgreSQL cluster identifier with the command below. Run `docker compose down`, then `docker compose up -d --wait` in the same project. Repeat the command and verify the identifier is identical and the frontend check succeeds.

   ```sh
   docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT system_identifier FROM pg_control_system()"'
   ```

4. At **320, 375, 768 and 1280 CSS pixels**, verify the title, status and button fit without horizontal scrolling or overlap. Tab to **Check again**, confirm the focus ring is visible and activate it with the keyboard. Verify loading prevents repeated submissions, the accessible status updates and each result is understandable without color.

**Verification status for M1.** Compose configuration, dependency installation, backend linting and compilation, in-process health tests, UI component tests and the frontend production build were checked in the sandbox. Image builds, live service startup, PostgreSQL persistence and recovery, proxy connectivity, and browser layout and accessibility checks are **Deferred to external evaluation**. M1 has no business workflows, forms or authorization rules to exercise.
