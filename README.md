# JobBoard

M1 brings up a React and TypeScript status page, one FastAPI backend, and a shared PostgreSQL 18 database. The page calls `GET /api/health` to check whether the backend can reach the initialized database.

## Start locally

Install Docker Engine with Docker Compose v2.20 or newer, or Docker Desktop with Compose enabled. Start Docker and run these commands from the repository root.

```sh
docker compose version
cp .env.example .env
```

Set `POSTGRES_PASSWORD` in `.env` before the first startup. For example, `openssl rand -hex 24` generates a password you can paste into the file. Compose reads this ignored file automatically.

| Setting | Purpose | Default |
| --- | --- | --- |
| `POSTGRES_PASSWORD` | Password for the local database role | Required |
| `POSTGRES_USER` | PostgreSQL role created on first startup | `jobboard` |
| `POSTGRES_DB` | Database created on first startup | `jobboard` |
| `FRONTEND_PORT` | Frontend port on the host | `5173` |
| `BACKEND_PORT` | API port on the host | `8000` |

```sh
docker compose config --quiet
docker compose up --build --wait
docker compose ps
```

Open [JobBoard](http://localhost:5173) and look for **Operational**. The browser calls its own origin and Vite forwards `/api` to FastAPI over the Compose network. The API is also available directly at [the health endpoint](http://localhost:8000/api/health) and [the API docs](http://localhost:8000/api/docs). If you change either host port, use that port in the corresponding URL. Both published ports bind to loopback. PostgreSQL is reachable inside the Compose network as `db:5432`.

## Database initialization and persistence

On an empty volume, the PostgreSQL image creates the configured role and database, then executes `db/001_initial.sql` in one transaction. It creates the `users`, `jobs`, and `applications` tables, their foreign keys, a case-insensitive unique email index, and a unique job/candidate pair. List the tables with the following command.

```sh
docker compose exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "\dt"'
```

The project-scoped `pgdata` volume mounts at `/var/lib/postgresql`. These commands stop and restart the same local installation.

```sh
docker compose down
docker compose up --wait
```

Reuse the same Compose project and database credentials to reopen the stored data. The image runs initialization scripts only for an empty data directory. Changes to an initialized database require an explicit migration or, for a credential change, a matching PostgreSQL role update. Running `docker compose down --volumes` deletes the stored data.

## Milestone checks

With the stack running, execute the backend integration tests, build the frontend, and check both routes to the API.

```sh
docker compose exec backend python -m pytest -q
docker compose exec frontend npm run build
curl --fail --silent --show-error http://localhost:8000/api/health
curl --fail --silent --show-error http://localhost:5173/api/health
```

Both requests should return HTTP 200 and `{"status":"ok"}`. The backend checks for all three baseline tables through a live PostgreSQL connection. A failed connection or missing table returns HTTP 503 and `{"status":"unavailable"}`.

### Frontend smoke test

1. Open the status page and select **Check again**. Confirm **Operational**.
2. Run `docker compose stop db` and select **Check again**. Confirm **Unavailable**. Use `curl -i http://localhost:8000/api/health` to inspect the 503 response.
3. Run `docker compose up --wait` and select **Check again**. Confirm **Operational**.

To verify volume reuse without creating test records, run the following before and after the documented `down` and `up` cycle. The cluster identifier should match and `\dt` should still list the three tables.

```sh
docker compose exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT system_identifier FROM pg_control_system()"'
```

If startup fails, inspect `docker compose ps -a` and `docker compose logs db backend frontend`. For a database that accepts connections but fails the API check, verify the configured credentials and list its tables.

### M1 verification record

On November 22, 2026, Docker Compose built the application from an empty project volume and reported all three services healthy. Both backend tests passed, and the TypeScript and Vite build succeeded. Direct and proxied health requests returned 200 while ready and 503 during a database outage. In Chrome, **Check again** showed **Unavailable** during the outage and **Operational** after recovery.

After a full `docker compose down` and `docker compose up --wait`, the database retained its cluster identifier and the linked employer, candidate, job, and application written before shutdown. All M1 criteria passed.

## Backend structure

The HTTP route in `backend/app/api` maps the result of the in-process health service to JSON and an HTTP status. The service in `backend/app/services` calls the PostgreSQL probe in `backend/app/data`. All three layers run in one FastAPI application.
