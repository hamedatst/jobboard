# JobBoard

JobBoard runs a React and TypeScript frontend, one FastAPI backend, and a shared PostgreSQL 18 database. Anyone can browse published jobs. Candidates can apply and track their applications. Employers can publish jobs and review applicants for their postings. The home page retains the service status check, and **Browse jobs** opens the listings.

## Start locally

Install Docker Engine with Docker Compose v2.20 or newer, or Docker Desktop with Compose enabled. Start Docker and run these commands from the repository root.

```sh
docker compose version
cp .env.example .env
```

Set `POSTGRES_PASSWORD` in `.env` before the first startup. For example, `openssl rand -hex 24` generates a password you can paste into the file. Compose reads this ignored file automatically. Keep the existing file when restarting or upgrading. The first build needs network access to download the base images and locked dependencies.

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

Reuse the same Compose project and database credentials to reopen the stored data. The PostgreSQL image runs the baseline script only for an empty data directory. On backend startup, JobBoard applies `backend/app/data/002_access_tokens.sql` in a transaction to add the token table and its expiry index. This migration is safe to repeat and works with populated M1 volumes. To upgrade from M1, keep the same `.env` and run `docker compose up --build --wait`. Running `docker compose down --volumes` deletes the stored data.

## Accounts and access

| Request | JSON input or header | Success |
| --- | --- | --- |
| `POST /api/auth/register` | `email`, `password` (at least eight characters), `role` (`Candidate` or `Employer`) | 201 with `id`, `email`, `role`, and `created_at` |
| `POST /api/auth/login` | `email`, `password` | 200 with `access_token`, `token_type` (`bearer`), and an ISO 8601 `expires_at` timestamp |
| `GET /api/auth/me` | `Authorization: Bearer <access_token>` | 200 with the account associated with that token |

Registration validates the email syntax locally and stores the normalized lowercase address. PostgreSQL enforces case-insensitive uniqueness, including concurrent registrations. Each account stores one role and a salted Argon2id password hash. Invalid fields return 422 and duplicate emails return 409. Unknown emails and incorrect passwords produce the same 401 response.

Each successful login issues a fresh opaque token with 32 cryptographically random bytes and a one-hour lifetime. PostgreSQL stores the SHA-256 digest, the user ID, and the expiry time. For each protected request, the backend looks up the digest, checks expiry against the database clock, and reads the user's current identity and role. Missing, unknown, and expired tokens return 401. Subsequent logins remove expired token rows.

The browser keeps the token and its expiry in tab-scoped `sessionStorage`. The protected `/account` page fetches `/api/auth/me` on entry and refresh. **Log out** clears the stored token and displayed account, then returns to login. Expiry or a 401 also requires a fresh login. Logout is local to the tab. A previously issued token remains usable until its original expiry.

## Job postings and search

Guests and signed-in users can open `/jobs` and select a title for its full description. Employers can open **My account → Manage jobs** to create, edit, or close a posting. M3 uses the existing M1 jobs table. Rebuild with `docker compose up --build --wait` using the same project and volume to keep existing accounts, tokens, and records.

| API request | Behavior |
| --- | --- |
| `GET /api/jobs` | Lists published postings. `q` matches a literal substring in the title or company name. `location` matches a substring. `work_mode` and `employment_type` match their full values. All text filters are case-insensitive and combine with AND. |
| `GET /api/jobs/{id}` | Returns the full posting. A closed posting returns 404 unless the owner supplies a valid bearer token. |
| `POST /api/jobs` | Creates a posting for the authenticated employer and returns 201. Required fields are `title`, `company_name`, `description`, `location`, `work_mode`, and `employment_type`. Status defaults to `Published`. |
| `PATCH /api/jobs/{id}` | Updates the supplied fields on the owner's posting and returns 200. Send `{"status":"Closed"}` to close it. The job and its existing applications remain in PostgreSQL. |
| `GET /api/employer/jobs` | Returns only the authenticated employer's postings, including closed jobs. |

Both list endpoints accept `page` (starting at 1), `page_size` (1–100, default 10), and `sort` (`newest` by default or `oldest`). They return `items`, `page`, `page_size`, `total`, and `total_pages`. Results sort by creation time and then ID to break ties. A page beyond the last result has an empty item list and retains the matching total. This request searches the title and company name and applies all three filters.

```sh
curl 'http://localhost:8000/api/jobs?q=engineer&location=ferrara&work_mode=Hybrid&employment_type=Full-time&page=1'
```

The backend derives the employer ID from the bearer token. Protected actions return 401 for missing or invalid credentials, 403 for a candidate or another employer attempting a change, and 404 for a missing job. Invalid fields, filters, or pagination values return 422.

## Applications and review

Candidates apply from a published job's detail page and track the job title, submission date, and status under **My account → My applications**. Employers select **View applicants** in **Manage jobs** to read cover letters, open optional résumé links, and save status changes. These screens use the existing PostgreSQL applications table and the bearer token issued at login.

| API request | Behavior |
| --- | --- |
| `POST /api/jobs/{id}/applications` | A candidate sends `cover_letter` (20–1,000 characters after trimming) and an optional absolute HTTP(S) `resume_url`. Omit the URL or send null or a blank string to apply without one. Returns 201 with the application ID, job and candidate IDs, content, timestamps, and initial status `Submitted`. |
| `GET /api/me/applications` | Returns the signed-in candidate's applications, including the job title and job status. |
| `GET /api/jobs/{id}/applications` | Returns the owning employer's applicants for this job, including each applicant's email, cover letter, optional résumé URL, submission date, and current status. |
| `PATCH /api/applications/{id}/status` | The job's owner sends `{"status":"Reviewed"}`. Allowed values are `Submitted`, `Reviewed`, and `Rejected`. Returns 200 with the saved application. |

Both lists use the same pagination parameters and metadata as job listings. A candidate's identity comes from the authenticated session. The employer's update query checks ownership against the job referenced by the application. Missing credentials return 401, insufficient permissions return 403, missing resources return 404, and invalid input returns 422.

Submitting twice or applying after closure returns 409. PostgreSQL enforces the unique candidate/job pair, and submission holds a shared lock on the job row until the insert commits. Closing the job preserves the application and its review status. The candidate can continue tracking it and the owner can continue reviewing it.

## Milestone checks

With the stack running, execute the backend integration tests, build the frontend, and check both routes to the API.

```sh
docker compose exec backend python -m pytest -q
docker compose exec frontend npm run build
curl --fail --silent --show-error http://localhost:8000/api/health
curl --fail --silent --show-error http://localhost:5173/api/health
```

Both requests should return HTTP 200 and `{"status":"ok"}`. The backend checks for the three baseline tables and `access_tokens` through a live PostgreSQL connection. A failed connection or missing table returns HTTP 503 and `{"status":"unavailable"}`. During a database outage, requests that need PostgreSQL, including search and login, return HTTP 503 with `{"detail":"Database unavailable. Please try again."}`. After PostgreSQL recovers, retry the request. An outage alone does not log users out.

The backend tests run against the project's PostgreSQL database. They use separate test accounts and remove their records on completion. Add `-T` after `docker compose exec` when running without a terminal.

### Automated integrated evaluation

For a repeatable browser run, install `uv` and Google Chrome on the host in addition to Docker Compose. From the repository root, run the following command. On first use, uv downloads the pinned Playwright package and obtains Python 3.12 if needed.

```sh
uv run --python 3.12 --script tests/evaluate.py
```

The script builds a separate Compose project using a generated database password, empty volume and automatically assigned loopback ports. It uses the repository's Compose file and `.env.example`. You can leave the development stack running. The script prints its project name, runs Chrome headlessly and removes the test containers, local application images and volume when it finishes.

The run exercises guest search, sorting and pagination, registration and login, publishing and editing, submission, duplicate rejection, review, ownership errors, closure and logout. It measures horizontal overflow at 320 and 1280 CSS pixels and runs the candidate workflow with mobile emulation at 375 pixels. It restarts the backend, stops and restores PostgreSQL, then recreates the containers with the same volume and signs in again to verify the closed job and application status. The backend suite above separately checks HTTP outcomes, permissions, concurrent writes and relational constraints.

The manual checks below use the current Compose project. Run the outage and restart steps only on a local stack where you can interrupt service.

### Frontend smoke test

1. Open the status page and select **Check again**. Confirm **Operational**.
2. Run `docker compose stop db` and select **Check again**. Confirm **Unavailable**. Use `curl -i http://localhost:8000/api/health` to inspect the 503 response.
3. Run `docker compose up --wait` and select **Check again**. Confirm **Operational**.

To verify volume reuse without creating test records, run the following before and after the documented `down` and `up` cycle. The cluster identifier should match and `\dt` should still list all four tables.

```sh
docker compose exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT system_identifier FROM pg_control_system()"'
```

If startup fails, inspect `docker compose ps -a` and `docker compose logs db backend frontend`. For a database that accepts connections but fails the API check, verify the configured credentials and list its tables.

### Account smoke test

1. In a fresh tab open `/account`. Confirm that JobBoard opens the login form.
2. Select **Create account**. Try submitting an invalid email, a seven-character password, or an empty role. Correct the fields, select **Candidate**, and submit. Confirm that the login page reports account creation.
3. Try registering the same email with different capitalization. Confirm that the form reports the duplicate. On the login page, try a wrong password, then log in with the correct password and a different capitalization of the email.
4. Confirm **My account** shows the expected email and role, including after a refresh. Select **Log out**, revisit `/account` directly, and try the browser Back button. Viewing the account again requires login.
5. Repeat registration and login with a different email and the **Employer** role. Open the public status page and confirm **Operational**.

### Job posting smoke test

1. Log in as an employer. Open **My account → Manage jobs → Create job**. Enter a distinctive title and company plus a description of at least 30 characters. Publish the job and confirm it is listed as **Published**.
2. Select **Edit job**, change the title, and save. In a guest tab, open **Browse jobs**, search for part of the company name using different capitalization, and combine the location, work mode, and employment type filters. Select the title and check the full description.
3. With multiple postings, switch **Sort by** and select **Search**. With more than ten matches, follow **Next** and **Previous**. Check that the filters persist in the URL.
4. As a candidate, visit `/employer/jobs/new` and check that employer access is required. A second employer should see only their own postings and should be denied access to the first employer's edit form.
5. As the owner, close the posting. Confirm it remains in **Manage jobs** as **Closed**. Refresh the guest search and reopen its detail URL. The listing should disappear and the detail page should report **Job not found**. After logout, revisiting the management URL should open the login form.

### Application smoke test

1. As an employer, publish a job. Open its detail page in a guest tab and select **Log in to apply**. Log in or register as a candidate and confirm the application form opens for the same job.
2. Try a short cover letter, then enter 20–1,000 characters and an optional HTTP(S) résumé URL. Submit, open **My applications**, and check the title, date, and **Submitted** status. Revisit the job and try submitting again to see the duplicate error.
3. As the owner, open **Manage jobs → View applicants**, check the applicant's email, letter, and résumé link, then select **Reviewed** and **Save status**. Refresh the candidate dashboard and confirm the status. Run `docker compose restart backend` and check again after the backend is healthy.
4. In a separate session, a second candidate should see an empty dashboard. Leave the second candidate's application form open while the owner closes the job, then submit it. Confirm the closed-job error and the absence of a new application.
5. Reopen the closed job's applicant list as its owner, change the status to **Rejected**, and confirm the candidate can still see the job title and saved status. A different employer opening the same applicant-list URL should receive an ownership error. Logging out and revisiting either private list should open the login form.

### M1 verification record

On November 22, 2026, Docker Compose built the application from an empty project volume and reported all three services healthy. Both backend tests passed, and the TypeScript and Vite build succeeded. Direct and proxied health requests returned 200 while ready and 503 during a database outage. In Chrome, **Check again** showed **Unavailable** during the outage and **Operational** after recovery.

After a full `docker compose down` and `docker compose up --wait`, the database retained its cluster identifier and the linked employer, candidate, job, and application written before shutdown. All M1 criteria passed.

### M2 verification record

On December 1, 2026, `docker compose up --build --wait` upgraded a populated M1 test volume. All three services became healthy. `docker compose exec -T backend python -m pytest -q` passed all 17 tests, including both M1 health tests. The account tests covered both roles, registration validation, concurrent duplicate emails, password and token storage, login failures, current-user lookup, and token expiry. `docker compose exec -T frontend npm run build` passed TypeScript checking and built the frontend.

The Chrome smoke test passed for both roles. Refreshing the page retained the signed-in account. Logout cleared the tab's session, and direct navigation and browser Back required a new login to view the account. A saved copy of the token still authenticated after logout. Container recreation preserved a signed-in account, its token, and the linked M1 records. The public status page also reported the database outage and recovery. All M2 criteria passed.

### M3 verification record

In an isolated Compose project, `docker compose config --quiet` and `docker compose up --build --wait` succeeded. All 20 backend integration tests passed with `docker compose exec -T backend python -m pytest -q`. Coverage included M1 health, M2 accounts, job field limits, guest and candidate restrictions, employer ownership, concurrent edits, search, ordering, and pagination. A PostgreSQL check confirmed that closing a job retained its linked application. `docker compose exec -T frontend npm run build` passed TypeScript checking and built the frontend.

In Chrome, an employer published, edited, and closed a job. Guests searched eleven matching postings, navigated pages, switched sort order, combined filters, and opened the full description. The closed job disappeared from public listings and remained accessible to its owner after container recreation. The candidate and second employer were denied access to the owner's edit form. The M1 status page recovered after a database outage. All M3 criteria passed.

### M4 verification record

In an isolated Compose project, `docker compose config --quiet` and `docker compose up --build --wait` succeeded. All 37 tests passed with `docker compose exec -T backend python -m pytest -q`, including the M1–M3 suite. The M4 tests covered validation, role and ownership checks, private pagination, allowed status changes, and retention after closure. Two concurrent submissions produced one 201 and one 409. A submission waiting on a closure succeeded after rollback and returned 409 after commit. `docker compose exec -T frontend npm run build` passed TypeScript checking and built the frontend.

In Chrome, a candidate registered from a job page, submitted a letter and résumé link, saw the duplicate error, and tracked the owner's review. A second candidate saw only their own empty list, and a different employer could not read the applicants. After closure, the owner could still review the original application, and an open form for the second candidate received the closed-job error. The application and saved status survived both `docker compose restart backend` and a full `docker compose down` followed by `docker compose up --wait`. All M4 criteria passed.

### M5 integrated verification record

On December 3, 2026, the backend suite and Chrome evaluation together passed all 12 [SRS evaluation scenarios](docs/SRS.md#evaluation-scenarios). The following checks used isolated Compose projects on macOS with Compose v5.7.0 and PostgreSQL 18.

| Area | Observed result |
| --- | --- |
| Clean setup and documentation (NFR-04, NFR-07) | Compose rejected an empty password. With a generated password and alternate host ports, `docker compose config --quiet`, `docker compose build --no-cache` and `docker compose up --build --wait` succeeded from a clean source copy. All three services became healthy. Direct and proxied health checks returned 200. |
| Tests and access controls (NFR-03, NFR-05) | `docker compose exec -T backend python -m pytest -q` passed 39 tests. Coverage included Argon2id hashes, token digests and expiry, invalid inputs, guest and role restrictions, ownership, candidate privacy, duplicate submissions, concurrent writes, uniqueness and foreign keys. The TypeScript and Vite build passed. |
| Browser workflows | The automated evaluation passed registration, failed and successful logins, posting and editing, combined filters, both sort orders, navigation across 11 results, application submission and duplicate rejection. The owner marked the application Reviewed, the candidate saw the update, and closing the job blocked a pending submission. The owner could still review the retained application. Logout cleared local state and protected pages required login. |
| Persistence and recovery (NFR-02) | The application survived a backend restart. With PostgreSQL stopped, health, search and login returned JSON 503 responses. The status page and signed-in dashboard recovered after `docker compose up --wait`. Recreating containers with the same volume preserved the cluster identifier, four tables, account, closed job and final application status. |
| Architecture and maintainability (NFR-01, NFR-06) | All 13 HTTP method and path pairs in the live OpenAPI schema matched the SRS. Review against the [seven architecture criteria](docs/architecture-monolith.md#9-architecture-compliance-criteria) found one FastAPI deployment, in-process service calls, backend authorization, SQL confined to the data layer, HTTP access from React and one shared database. No broker, extra backend service or architectural deviation was found. |

The initial outage check exposed plain-text 500 responses from search and login. The data layer now translates PostgreSQL operational failures to a shared error, and the HTTP layer returns JSON 503. Both simulated and real outages passed after the fix.

**Limitations.** Browser testing used headless Chrome 158 with desktop and emulated phone viewports. The tested pages fit at 320 and 1280 CSS pixels. A separate 320-pixel check covered maximum-length job fields and saving a review. Physical phones and other browser engines were not tested. Clean installation used an existing Docker installation with an empty project volume. No unmet SRS criteria were identified in these checks.

## Backend structure

HTTP routes and the bearer authentication dependency live in `backend/app/api`. Account, job, and application services in `backend/app/services` enforce authentication, role permissions, posting visibility, submission rules, and ownership. Modules in `backend/app/data` own SQL and schema management. Submission checks the locked job and writes the application in one transaction. Review updates include the authenticated employer ID in the SQL predicate. The health check uses the same three layers in the same FastAPI application.
