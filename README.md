# JobBoard · M1 local startup

M1 starts the [layered monolith](docs/architecture-monolith.md), initializes the [SRS](docs/SRS.md) database, and shows live connection status in the browser. The baseline contained only specifications. Registration, sign-in, job and application workflows belong to later milestones.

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

## Implementation decisions

- **Backend** uses Python 3.12, FastAPI, Uvicorn and Psycopg 3 in one deployable application. The [API](backend/app/api/health.py) handles JSON and HTTP status, the [service](backend/app/services/health.py) decides readiness, and the [data layer](backend/app/data/database.py) runs `SELECT 1` on a fresh connection with connection and statement timeouts. A failed probe returns HTTP 503 and `{"status":"unavailable"}` without driver details. The next request reconnects independently. Responses disable caching.
- **Frontend** uses strict TypeScript, React and Vite. Nginx serves the built files and forwards same-origin `/api/` requests to the backend using Docker DNS. The [API client](frontend/src/health.ts) separates failed requests from database outages. [React](frontend/src/App.tsx) manages the initial check, status announcements and manual retries. [CSS](frontend/src/styles.css) uses system fonts, shared colors, a visible keyboard focus ring, and a stacked layout on smaller screens. The SVG is local and decorative. There are no external fonts or UI component libraries.
- **Scope** includes one JSON route, one browser screen and one shared PostgreSQL database. Only database constraints are established for future domain operations. Role, ownership and credential checks will be needed when those operations are added.

## Verification

### Automated checks

Run the backend tests in a dedicated Docker build target. These tests replace the database connection and exercise the HTTP contract, query errors and recovery.

```sh
docker build --target test -t jobboard-backend-test ./backend
docker run --rm jobboard-backend-test
```

With Python 3.12 installed, run the end-to-end Compose smoke test from the repository root.

```sh
python3.12 tests/compose_smoke.py
```

It uses a random project name, generated credentials, ephemeral loopback ports and a separate volume. It checks the frontend entry point, direct and proxied HTTP 200 → 503 → 200 responses across a database outage, then recreates all containers and verifies related rows and defaults. Cleanup removes only that test project's containers and volume.

To run development checks outside Docker, use Python 3.12 and Node.js 24 with npm.

```sh
(cd backend && python3.12 -m venv .venv && .venv/bin/python -m pip install -r requirements-test.txt && .venv/bin/python -m unittest discover -s tests -v)
(cd frontend && npm test && npm install && npm run build)
```

The Node tests use the built-in test runner and mocked fetch responses. They can run offline before installation. The frontend image build also runs the strict TypeScript check and Vite build.

### Browser smoke test

1. Open the frontend at widths **320, 375, 768 and 1280 CSS pixels**. Check that the heading, illustration, text and button fit without overlap, clipping or horizontal scrolling. In the browser console, verify `document.documentElement.scrollWidth <= window.innerWidth`.
2. Throttle the network and reload. Verify a loading message followed by **All systems ready**. Tab to **Check again**, confirm a visible focus ring, and press Enter or Space. Verify that the status updates, focus stays on the button, and a screen reader announces the result.
3. Run `docker compose stop db`. Confirm direct and proxied health requests return 503. Use **Check again** and verify **Service unavailable** and a retry action, with no credentials or driver errors.
4. Run `docker compose up -d --wait db`. Choose **Try again**. Expect **All systems ready** and HTTP 200 without restarting the backend.
5. Set the browser network to offline while the page is open and recheck. Verify **Connection failed**. Restore connectivity, retry and verify success.

See [M1 verification results](docs/M1-verification.md) for the checks performed and outstanding runtime verification.
