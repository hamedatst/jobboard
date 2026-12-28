# M3 — Job postings and search

- **Specifications:** `docs/SRS.md` v1.0, `docs/architecture-modular-monolith.md` v1.0
- **Date:** 2026-12-24
- **Base commit:** `5ee6dfe` (M2 round 1)

## Scope

Employers create, edit, close and reopen their job postings and list their own jobs
(published and closed). Everyone can browse published jobs with search, filters,
newest-first ordering and pagination, and open a page with the complete job description.
This milestone covers the backend `jobs` module, its migration, and the corresponding
frontend pages: public job search, job details, the employer job management dashboard and
the create/edit job form. Role-based authorization, resource ownership and input
validation are enforced by the backend and verified by automated tests. Applications (M4)
are not in scope; job pages therefore have no "Apply" action yet.

## Delivered

| Area | Result |
| --- | --- |
| Backend: `jobs` module | Layers `api.py`/`schemas.py` → `service.py` → `repository.py`/`models.py`, plus `domain.py` (plain frozen data types `Job`, `JobDetails`, `JobChanges`, `JobSearch`; enumerations `WorkMode`, `EmploymentType`, `JobStatus`; errors `JobNotFoundError` 404, `EmployerRoleRequiredError` 403, `NotJobOwnerError` 403). Public interface `jobs/public.py`: `Job`, `JobStatus`, `WorkMode`, `EmploymentType`, `router`. |
| Endpoints | `GET /api/jobs` (search, filters, pagination), `POST /api/jobs` (201), `GET /api/jobs/{id}` (optional token), `PATCH /api/jobs/{id}` (partial update incl. close/reopen), `GET /api/employer/jobs`. Contract and rules in the README ("Job postings and search"). |
| Authorization and ownership | `JobService.ensure_employer` and `JobService.get_owned_job` (404 missing, 403 not owner), invoked from request dependencies so that they run before body validation (401 → 403/404 → 422). Candidates: 403 on all employer endpoints. Closed jobs: 404 to everyone but the owner. |
| Validation | Trimmed text with SRS lengths (title 3–120, company 2–100, description 30–5,000, location 2–100), exact enumeration values, `null`/empty PATCH bodies rejected, server-controlled fields ignored; search text ≤ 200 characters; `page` ≥ 1, `page_size` 1–100; 422 responses never echo input. |
| Search | `q` (title **or** company) and `location`: case-insensitive substring (`ILIKE`, `%`/`_` escaped); `work_mode`, `employment_type`: exact; all conditions combined; blank parameters ignored; only published jobs; `created_at DESC, id DESC`. |
| Shared kernel | `shared/pagination.py`: validated `page`/`page_size` query dependency, `PageResponse[T]` (`items`, `page`, `page_size`, `total`), `fetch_page` (count + one page; never sends an offset beyond the total). |
| `identity` public interface | Added `OptionalCurrentUser` (no header → `None`, invalid token → 401) for the job details endpoint. |
| Database | Migration `7c2e4b9a1f35`: table `jobs` with foreign key to `users`, check constraints `ck_jobs_work_mode`, `ck_jobs_employment_type`, `ck_jobs_status`, `status` default `Published`, `created_at`/`updated_at` (`updated_at` refreshed on update), indexes `ix_jobs_status_created_at (status, created_at, id)` and `ix_jobs_employer_id_created_at`. |
| Composition root | Registers `jobs.public.router`; API version 0.3.0; `migrations/env.py` loads `jobs.models`. |
| Frontend: API and state | `src/api/jobs.ts` (typed endpoints, runtime decoding, camelCase ⇄ snake_case, field-error mapping), `src/api/page.ts`; `useApiResource` (keyed loading with cancellation, previous data while loading, retry, local update); `useAuthorizedRequest` (adds the token; a 401 ends the session via the new `AuthContext.expireSession`); `useFocusOnChange`. |
| Frontend: pages | `/jobs` (search form, result cards, summary live region, pagination, empty and error states, URL state), `/jobs/:jobId` (full description, summary, owner status and "Edit job", not-found and error states), `/employer/jobs` ("My jobs": status badges, Edit, Close/Reopen in place, pagination, empty state), `/employer/jobs/new` ("Post a job"), `/employer/jobs/:jobId/edit` ("Edit job" incl. status, changed fields only, not-owner and not-found pages). Employer pages are guarded by `RequireAuth` (employers only). |
| Frontend: navigation | Header main navigation ("Find jobs" for everyone, "My jobs" for employers, `aria-current`); home page actions "Browse jobs" (and "Post a job", "Manage my jobs" for employers). |
| Frontend: reusable pieces | `SelectField`, `TextAreaField` (character counter), `Pagination` + `pageWindow`, `PagedListSection` (title, live summary, error/empty/out-of-range states, pagination, focus), `EmptyState`, `PageHeader`, `BackLink`, `JobCard`, `JobFacts`, `JobStatusBadge`, `JobSearchForm`, `JobForm`; `Alert` gained `announce={false}` for use inside an existing live region. Feature logic in `src/jobs/` (search URL, validation, options, messages, paths). No new dependencies. |
| Tests | Backend: 257 tests (+124). Frontend: 245 tests (+107). See below. |
| Documentation | README (status, layout, URLs, migration history, "Job postings and search", architecture: dependencies and public interfaces, frontend pages and behaviour, testing, decisions, limitations); `docs/smoke-test.md` (37 automated checks, manual steps J1–J22); this report. |
| Scripts | `scripts/smoke-test.sh` extended with 22 job checks through the frontend proxy (see `docs/smoke-test.md`, section 2). |

## Requirement coverage

| SRS requirement | Implementation | Verified by |
| --- | --- | --- |
| Employer can create, edit, view and close their own jobs | `JobService.create_job`/`update_job`/`get_visible_job`; `CreateJobPage`, `EditJobPage`, `EmployerJobsPage`, `JobDetailsPage` | `test_job_management.py`; `CreateJobPage.test.tsx`, `EditJobPage.test.tsx`, `EmployerJobsPage.test.tsx`, `JobDetailsPage.test.tsx` |
| Job fields with lengths and enumerations | `jobs/schemas.py` (trimmed, length-checked), enums; DB column sizes and check constraints; `src/jobs/validation.ts` mirrors the rules (code-point counting) | `test_job_management.py` (boundaries min−1/min/max/max+1 for each field, every enum value, invalid values, required fields, DB constraints), `test_migrations.py` (DDL), `validation.test.ts` |
| New jobs are published by default | `JobCreateRequest.status` default, DB `server_default` | `test_job_management.py`, `CreateJobPage.test.tsx` |
| Required fields are validated | Pydantic schemas (422), client-side validation with focus on the first error | `test_job_management.py`, `CreateJobPage.test.tsx`, `EditJobPage.test.tsx` |
| Employers can modify only their own jobs | `get_owned_job` (403 other employer, 403 candidate, 401 anonymous), checked before body validation | `test_job_management.py` (several bodies incl. invalid and empty), smoke script; frontend explains it on the edit page (`EditJobPage.test.tsx`) |
| Closing a job removes it from public search results | `search_published` filters `status = 'Published'`; closed details 404 except for the owner | `test_job_search.py`, `JobDetailsPage.test.tsx`, smoke script |
| Existing applications remain stored after closing | Closing is a status update; no deletion, no cascade | Structural (the `applications` table arrives in M4; to be tested there) |
| Job deletion excluded | No delete endpoint | `test_job_management.py` (`DELETE` → 405) |
| Guests and registered users can browse published jobs | `GET /api/jobs` and details without authentication | `test_job_search.py` (identical for all users), `JobSearchPage.test.tsx` |
| Search by title or company; filters for location, work mode, employment type; case-insensitive; all conditions combined | `JobRepository.search_published` | `test_job_search.py` (parametrized), `JobSearchPage.test.tsx`, smoke script |
| Newest first | `ORDER BY created_at DESC, id DESC` | `test_job_search.py` (order follows `created_at`, not `id`) |
| Paginated, 10 per page by default; `page`, `page_size`; `{items, page, page_size, total}`; invalid values 422; no gaps or duplicates | `shared/pagination.py` | `test_job_search.py` (25 jobs over 3 pages, custom size, filtered pagination, beyond last page, invalid values), `test_job_management.py` (employer list), `JobSearchPage.test.tsx` |
| Page with the complete job description | `JobDetailsPage` (`white-space: pre-line`, no truncation) | `test_job_search.py` (long multi-line description returned unchanged), `JobDetailsPage.test.tsx` (line breaks kept) |
| Employer job listings include their own published and closed jobs | `JobRepository.list_by_employer` | `test_job_management.py`, `EmployerJobsPage.test.tsx` |
| Job objects contain the 11 SRS fields; ISO 8601 timestamps with timezone | `JobResponse`, `UtcDateTime` | `test_job_management.py` |
| Frontend pages 1, 2, 5, 6 (job listings and search, job details, employer dashboard, create/edit form) | See "Delivered" | Page tests incl. axe-core audits; manual steps J1–J22 (deferred) |
| Modular monolith rules: public interfaces, table ownership, layers, acyclic and documented dependencies | `jobs/public.py`; `jobs → identity` only through `identity.public` | `test_architecture.py` (27 tests, incl. the new documented-dependency test) |
| UI-01…UI-13 for the new interfaces | Design tokens, shared components, loading/empty/validation/error/success states, keyboard and screen-reader support, responsive layouts | Frontend tests incl. axe-core audits; manual steps (deferred) |

"Sorting" in the milestone request is covered by the SRS-mandated newest-first order of
every list; the SRS defines no other sort orders or sort parameter, so none was added.

## Verification performed in the implementation sandbox

| Command (working directory) | Result |
| --- | --- |
| `.venv/bin/python -m pytest -q -W error` (`backend/`) | **257 passed** (warnings treated as errors) |
| `.venv/bin/ruff check .` (`backend/`) | All checks passed |
| `.venv/bin/ruff format --check .` (`backend/`) | 43 files already formatted |
| `.venv/bin/mypy` (strict) (`backend/`) | No issues in 43 source files |
| `.venv/bin/pip check` (`backend/`) | No broken requirements |
| `POSTGRES_PASSWORD=x .venv/bin/alembic upgrade head --sql` (`backend/`) | PostgreSQL DDL for `jobs` with all constraints and indexes; `version_num` `3f9a1c2b7d10` → `7c2e4b9a1f35` |
| `npm run typecheck` (`frontend/`) | Passed |
| `npm run lint` (`frontend/`) | Passed (typescript-eslint strict type-checked, jsx-a11y strict, react-hooks incl. compiler rules) |
| `npm test` (`frontend/`) | **245 passed** (29 files), run twice; no React `act()` warnings |
| `npm run build` (`frontend/`) | Built: JS 118.00 kB gzip, CSS 5.18 kB gzip |
| `npm audit` (`frontend/`) | 0 vulnerabilities |
| `docker-compose --env-file .env.example config --quiet` | Valid (no Compose changes in M3) |
| `bash -n scripts/smoke-test.sh scripts/check-db-recovery.sh` | Syntax valid |
| Smoke-script helpers | The id and pagination patterns the script relies on (`{"id":<n>,`, `"page":1,"page_size":10`) were checked against real response bodies produced by the application under the test client; the script itself was not run (it needs the running stack). |

Test distribution — backend: job management 65, job search and details 51, architecture
27, registration 34, authentication 27, tokens 12, passwords 5, configuration 14, error
handling 10, health 7, migrations 5. Frontend (new or changed in M3): job search page
14, job details page 13, employer dashboard 10, create job page 7, edit job page 8, jobs
API 9, job validation 12, search URL 6, page window 10, `useApiResource` 5,
`useAuthorizedRequest` 5, text and formatting 5, routes/shell 12 (+3: axe audits of the
search and job-not-found pages, main navigation for guests).

## Deferred to external evaluation

Per the execution boundaries, no containers, PostgreSQL instances or browsers were started.

| Check | How to run |
| --- | --- |
| Docker image builds and Compose startup with the new module | `docker compose up -d --build --wait && docker compose ps` |
| Migration `7c2e4b9a1f35` applied to PostgreSQL by the entrypoint | `docker compose exec backend alembic current` → `7c2e4b9a1f35 (head)`; `\d jobs` in `psql` |
| Job API against PostgreSQL (incl. `ILIKE` search, constraints, timestamps), directly and through nginx | `scripts/smoke-test.sh` (37 checks, 22 for jobs) |
| Jobs persist across restarts and container recreation | `docs/smoke-test.md`, section 4 (with a job instead of an account) |
| Browser workflows: search, filters, pagination, history, details, employer dashboard, create, edit, close/reopen, ownership and role restrictions, keyboard and screen-reader use, responsive widths 320/375/768/1280, colour contrast | `docs/smoke-test.md`, section 5 (J1–J22) |
| Regression of M1/M2 browser workflows (service status, registration, login, logout, reload) | `docs/smoke-test.md`, F1–F13 and A1–A17 |
| Backend test suite inside the Docker test image | `docker build --target test -t jobboard-backend-test ./backend && docker run --rm jobboard-backend-test` |

## Technical decisions

See the README sections "Job postings and search", "Backend architecture", "Frontend" and
"Technical decisions". In short:

- Role and ownership checks live in `JobService` and are invoked from FastAPI
  dependencies, so permission errors take precedence over validation errors.
- Closed jobs return 404 to everyone but their owner; an invalid token on the optional
  authentication of job details returns 401 instead of being ignored.
- Partial `PATCH` (close and reopen are status updates); `null` values and empty bodies
  are rejected; `updated_at` is refreshed by the database on every update.
- `ILIKE` substring search with escaped wildcards; total order `created_at DESC, id
  DESC` backed by a composite index; offset pagination with `page_size` ≤ 100 and empty
  pages beyond the last one.
- Frontend: search state in the URL with the API's parameter names; a small
  `useApiResource` hook instead of a data-fetching library; a generic
  `PagedListSection` shared by the search results and the dashboard; Close/Reopen
  updates the list in place and announces the result; the edit form sends only changed
  fields; a 401 from the API ends the session. No new dependencies.

## Known limitations

- No "Apply" action on job pages yet: applications are delivered in M4. The requirement
  that applications remain stored after closing a job can only be tested once the
  `applications` table exists.
- Search is substring matching without ranking, stemming or typo tolerance; very large
  datasets would need a trigram or full-text index.
- Offset pagination: if jobs are published or closed between two page requests, a record
  can shift between pages (the SRS requires stability only for unchanged data).
- If the API rejects the access token while a job form is being filled in, the session
  ends and the entered data is lost (the login page explains why). With the default
  configuration this only happens if `ACCESS_TOKEN_SECRET` changes, because the
  interface already ends sessions at token expiry.
- The edit page loads the job through the public details endpoint; for a published job
  of another employer it explains that the job cannot be edited (the backend would
  answer 403 on saving), for a closed one it shows "Job not found" (the backend does not
  reveal closed jobs of other employers).
- Database-specific behaviour (PostgreSQL `ILIKE` with `ESCAPE`, check constraints,
  `now()` defaults) is verified on SQLite in tests and by offline DDL inspection;
  verification on PostgreSQL is deferred to the external evaluation.

## Unmet or unverified criteria

- No M3 criterion is known to be unmet.
- **Unverified locally (deferred to external evaluation):** all runtime checks against the
  running stack and PostgreSQL, the smoke script, and all browser checks listed above,
  including responsive layouts at 320/375/768/1280 px, colour contrast in a real browser
  and screen-reader behaviour. jsdom-based tests cannot measure layout, overflow or
  rendered colours.
