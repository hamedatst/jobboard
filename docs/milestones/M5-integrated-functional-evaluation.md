# M5 — Integrated functional evaluation: verification record

- **Date:** 2026-12-15 (round 0), 2026-12-16 (round 1: corrections for M5-04 and M5-24)
- **Specifications:** `docs/SRS.md` (v1.0), `docs/architecture-monolith.md` (v1.0)
- **Scope:** verify the complete functional application against the SRS: clean
  installation, end-to-end workflows, authentication, authorization, input validation, data
  integrity, persistence, database outage recovery, and architectural compliance. Review and
  finalize the automated backend tests, the frontend smoke-test procedure, and the
  documentation. Comprehensive frontend quality evaluation is M6.
- **Execution boundaries:** no Docker containers, PostgreSQL servers, or browsers were started.
  Checks that need them are listed as **Deferred to external evaluation**, with the exact
  commands to run.

## Summary

| Area | Result in the sandbox | Deferred to external evaluation |
| --- | --- | --- |
| Functional requirements | All SRS functional requirements are implemented. The traceability matrix below maps each one to evidence. | Runtime confirmation on PostgreSQL, the Compose stack, and in a browser |
| End-to-end workflows | The 12 SRS evaluation scenarios, plus health and outage recovery, pass through the HTTP API (in memory) | The same 13 scenarios against PostgreSQL and against the live stack; frontend smoke test (50 steps) |
| Authentication and authorization | Access-control matrix: 17 endpoint cases × 5 kinds of user, all as specified | — |
| Validation and data integrity | 422 cases, duplicate handling, schema drift check, constraint translation | Constraint, foreign-key, and race tests on PostgreSQL |
| Persistence and outage recovery | Restart and outage scenarios (in memory); every endpoint returns 503 without details when PostgreSQL is unreachable | Restart, container recreation, and real outage on PostgreSQL and the stack |
| Architecture | Automated compliance tests (layer imports, single application, SRS endpoints, no brokers) and an ESLint API-boundary rule | — |
| Clean installation | A fresh copy installs with `venv`/`pip` and `npm ci` and passes every check. Compose configuration is valid with and without `.env` | `docker compose up --build` from a fresh clone |
| Documentation | README status, testing section, complete verification runbook, smoke-test procedure, technical decisions | — |

No functional defects in the application were found in round 0, so no application code
changed then. One gap in the tests was found and closed (see "Mutation checks"). The external
evaluation of round 0 then found two frontend defects, corrected in round 1 (next section).

## Round 1 corrections (2026-12-16)

The external evaluation reported two failed criteria. Both were frontend defects; the backend
did not change.

### M5-04 — Candidate workflow: returning to the filtered results

- **Observed:** a guest opened a job from page 2 of a filtered search, registered, and got
  back to the job with the application form. **Back to jobs** then opened page 1 without
  filters.
- **Root cause:** a job page receives the search it was opened from as router state
  (`returnSearch`). The login and registration pages returned to the job with only its path
  (`from`), so the state was lost and **Back to jobs** fell back to `/jobs`. Also,
  **Create an account** in the job page's apply section passed no return target at all, so
  registering there led to **My account** instead of the job.
- **Fix:**
  - `features/auth/navigationState.ts`: `LoginPageState.fromState` carries the router state
    of the page to return to. `returnTo(location)` builds it. `readLoginPageState` accepts it
    only together with a valid internal `from`, and only as a plain object.
    `forwardReturnTarget` passes it on between the login and registration pages.
  - `features/applications/ApplySection.tsx`: **Log in to apply** and **Create an account**
    both pass `returnTo(location)`.
  - `pages/LoginPage.tsx`, `pages/RegisterPage.tsx`: return to `from` with the restored
    state; the registration welcome flag is merged in for the account page. The links
    between the two pages keep the target.
  - `features/auth/RequireAuth.tsx` is unchanged. It still returns to protected pages by path
    only, so one-time notices such as "Job published" are not shown again after a later
    login.
- **Tests:**
  - `src/pages/ReturnToSearch.test.tsx` covers three routes: registering with **Create an
    account** on the job page; **Log in to apply** followed by **Create an account** on the
    login page (the evaluator's path); and **Log in to apply** with a login. Each checks the
    job page with the application form, then page 2 with all four filters in the address and
    in the search form.
  - Without the fix, all 3 tests fail. With only the job page's **Create an account** link
    lacking a return target, 1 fails.
  - `src/features/auth/navigationState.test.ts` has 11 cases, including external `from`
    values being rejected.

### M5-24 — Responsive interface: the Show password control

- **Observed:** at 320 px, the layout check reported overlap between the password input and
  **Show password** on the login and registration pages.
- **Root cause:** the toggle was positioned absolutely inside the input's box, with padding
  reserving space for it. The two element boxes therefore always intersected, which
  box-based layout checks report as overlap.
- **Fix:** in `components/ui/FormField.module.css`, the input and the toggle are now two flex
  items with a gap.
  - The input shrinks (`flex: 1 1 0; min-width: 0`).
  - The bordered 44 × 44 px button keeps its size (`flex: none`), its accessible name
    "Show password", `aria-pressed`, and `aria-controls`.
  - Each control keeps its own focus ring, and the gap is wider than the ring.
- **Audit of other CSS:** no other control is laid over another. The remaining
  `position: absolute` uses are the visually hidden helper, the skip link (shown only on
  focus), and the job card link's stretched `::after` pseudo-element on cards without other
  controls.
- **Tests:** `src/components/ui/PasswordField.test.tsx` checks the keyboard order (input,
  then toggle) and that <kbd>Enter</kbd> on the toggle reveals the password. jsdom cannot
  measure layout, and Vitest serves CSS modules only as class-name maps, so a style-level
  test was not possible. The layout itself is **Deferred to external evaluation**.

### Smoke-test procedure (README)

- New section **I. Pagination and returning to the search** (steps 37–40):
  - Publish 11 jobs with a `curl` loop. The snippet's shell syntax is valid, and all 11
    payloads pass the backend's job validation.
  - Open page 2 of a search that uses all four filters, register from a job page, and check
    that **Back to jobs** returns to page 2 with the filters.
  - Repeat with **Log in to apply**.
  - The round-0 rewrite of the procedure had dropped its pagination step; this section
    restores it.
- Step 47 checks the **Show password** button at 320 px explicitly. The later sections are
  now J–L (steps 41–50).
- README "Job postings and search" documents the return to the search after logging in.

### Commands and results (round 1)

| Command | Result |
| --- | --- |
| `cd frontend && npm run check` (typecheck, ESLint, Prettier, Vitest, build) | All passed; **259 tests** in 24 files (15 new); build succeeded |
| `cd backend && .venv/bin/ruff check . && .venv/bin/ruff format --check . && .venv/bin/mypy && .venv/bin/pytest -W error` | Backend code unchanged; all checks pass; 431 passed, 55 skipped (PostgreSQL, live stack, port binding) |
| `docker-compose config --quiet` | Valid |
| Mutations: router state not carried back / no return target on **Create an account** | 3 of 3 and 1 of 3 return-to-search tests fail; files restored |

### Remaining failures and deferred checks

- Re-checking M5-04 and M5-24 in a browser is **Deferred to external evaluation**: smoke
  steps 38–40 and 47, and the shared browser steps.
- Round 0 skipped the dependent browser checks: candidate dashboard, logout and private
  routes, and the employer screens with their layout checks. They were not run here either
  (**Deferred to external evaluation**). No defects are known in them, and the CSS audit
  found no other overlaid controls.

## Changes made

| File | Change |
| --- | --- |
| `backend/tests/scenarios.py` (new) | The SRS evaluation scenarios, plus health and outage recovery, written once against the HTTP API and a `Stack` interface (client, restart backend, stop/start database). Each run uses unique accounts and jobs. |
| `backend/tests/test_evaluation_scenarios.py` (new) | In-memory target. "Restart" builds a new application over the same stores. "Outage" removes the stand-ins so that requests reach an unreachable PostgreSQL through the real data access layer. |
| `backend/tests/integration/test_evaluation_scenarios.py` (new) | PostgreSQL target. "Restart" creates a new application instance (new engine and pool). "Outage" sets `ALLOW_CONNECTIONS false` on the test database, terminates its connections, and then allows them again, all on the same running application. |
| `backend/tests/e2e/test_live_stack.py` (new) | Live-stack target over real HTTP (`E2E_BASE_URL`). Restart and outage use the commands in `E2E_RESTART_COMMAND`, `E2E_DB_STOP_COMMAND`, and `E2E_DB_START_COMMAND`. Also checks that nginx serves each page with its security headers and that unknown API routes reach the backend. |
| `backend/tests/test_access_control.py` (new) | Access matrix (85 cases), private applications, refused changes leave data unchanged, every endpoint has rules |
| `backend/tests/test_database_outage.py` (new) | Every endpoint returns `503` without details while PostgreSQL is unreachable; every endpoint is covered |
| `backend/tests/test_architecture.py` (new) | AST-based layer import rules, no database session in route handlers, exactly one FastAPI application, no message-broker packages, the API exposes exactly the 13 SRS endpoints |
| `backend/tests/support.py` | `api_endpoints(app)` helper (from the OpenAPI document, because this FastAPI version mounts included routers lazily) |
| `backend/pyproject.toml` | `e2e` marker registered |
| `frontend/eslint.config.js` | Only `src/api/client.ts` may call `fetch`, `XMLHttpRequest`, `WebSocket`, or `EventSource` |
| `README.md` | Status line for M5. New testing section: overview table, complete verification from a fresh clone, coverage per area, integration and end-to-end instructions. Smoke test reworked into 46 steps in sections A–K with fixed test data (50 steps, A–L, after round 1). Stale "protected pages (currently My account)" fixed. Compliance checks noted under Architecture; three technical decisions added. |
| `docs/milestones/M5-integrated-functional-evaluation.md` (new) | This record |

### Technical decisions

- **One scenario suite, three targets.** The same code runs in memory (always), against
  PostgreSQL, and against the live stack. The deferred runs therefore execute exactly the
  checks that already pass here, and a failure there points to the environment (SQL,
  configuration, proxy, containers) rather than to different test logic.
- **Unique test data per scenario** (`uuid`-based tokens in emails, titles, and companies),
  so the end-to-end suite can run repeatedly against a stack that already holds data, with
  no clean-up step.
- **Outage simulation on real PostgreSQL** without stopping the server: `ALLOW_CONNECTIONS`
  plus `pg_terminate_backend`. This exercises the `503` mapping and the `pool_pre_ping`
  recovery of the same application instance. PostgreSQL refuses to disallow connections to
  the database a session is using, so the statements run from the `postgres` maintenance
  database.
- **Restart and outage on the live stack are opt-in commands**, so the tests never run
  Docker unless explicitly asked to, and they work with any orchestration.
- **Architecture as tests.** The rules of `docs/architecture-monolith.md` are checked on import
  statements, not by convention. The OpenAPI document is used as the authoritative endpoint
  list.
- **The frontend smoke test stays manual**, as the SRS requires ("repeatable frontend
  smoke-test procedure"). No browser automation was added: the boundaries forbid running
  browsers, and comprehensive frontend evaluation is M6.

## Verification performed in the sandbox

| Command | Result |
| --- | --- |
| `cd backend && .venv/bin/ruff check . && .venv/bin/ruff format --check .` | All checks passed; 83 files formatted |
| `cd backend && .venv/bin/mypy` (strict) | Success: no issues found in 83 source files |
| `cd backend && .venv/bin/pytest -W error` | **431 passed**, 55 skipped: 36 PostgreSQL integration tests (`TEST_DATABASE_URL` not set; 13 new), 18 end-to-end tests (`E2E_BASE_URL` not set; all new), 1 frozen-server test (local port binding not permitted) |
| `cd frontend && npm run check` (typecheck, ESLint `--max-warnings=0`, Prettier, Vitest, build) | All passed; **244 tests** in 21 files; build succeeded |
| ESLint rule probe: `fetch('/api/jobs')` added temporarily to `src/pages/HomePage.tsx` | `no-restricted-globals` error reported; file restored |
| Live-stack helpers: `_required`, `_run('true')`, repository root path | Work as intended (skip message names the missing variables; commands run from the repository root) |
| Frontend smoke-test texts | Every quoted UI text in the README procedure was compared with `frontend/src`. All exist, either literally or as composed messages (e.g. "Showing 1–2 of 2 jobs", "This page is for employers") |

### Clean installation (fresh copy of the working tree, following the README)

The tracked files plus the new test files (269 files; no `.venv`, `node_modules`, `dist`, or
`.env`) were copied to an empty directory, and the README commands were run there:

| Step | Result |
| --- | --- |
| `python3.12 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt` | Installed from PyPI; `pip check`: no broken requirements |
| `ruff`, `mypy`, `pytest -W error` | Same results as above (431 passed, 55 skipped) |
| `DATABASE_URL=… alembic upgrade head --sql` (offline) | SQL generated: 4 tables (`users`, `jobs`, `applications`, `alembic_version`) |
| `npm ci && npm run check` | Installed from the lockfile; all checks passed; 244 tests; build succeeded. npm reported that `fsevents` (optional, macOS-only file watcher) has an install script not covered by `allowScripts`. This is informational and does not affect the build or Linux images. |
| `docker-compose config --quiet` without `.env` | Valid; services `db`, `backend`, `frontend`; volume `postgres-data` |
| `cp .env.example .env && docker-compose config` | Valid and **identical** to the configuration without `.env` (the template matches the defaults) |

### Mutation checks

Each change was applied temporarily and reverted (verified with `diff`):

| Mutation | Result |
| --- | --- |
| Database errors (`OperationalError`) no longer mapped to `503` | 13 tests fail (outage tests and the outage scenario) |
| Any employer may edit any job | 3 tests fail (access matrix, scenario) |
| Candidate application list not limited to the candidate | 7 tests fail |
| A route module imports a repository | 1 test fails (architecture) |
| An extra endpoint outside the SRS (`DELETE /api/jobs/{id}`) | 3 tests fail (architecture, access-rule coverage, outage coverage) |
| Status updates without the employer role check | **Survived the whole suite at first.** The ownership check still refuses candidates, but a candidate could probe application ids (404 instead of 403). Unknown-id rows were added to the access matrix; the mutation now fails 2 tests. |

## SRS traceability matrix

"Verified" means passing automated tests in this sandbox. "Deferred" means the evidence needs
PostgreSQL, the Compose stack, or a browser; those checks are listed at the end. Test names
are pytest node names (backend) or test files (frontend). "Scenario" refers to the shared
evaluation scenarios in `backend/tests/scenarios.py`.

### Registration

| Criterion | Evidence | Status |
| --- | --- | --- |
| Unique email, case-insensitive | `test_register_rejects_a_duplicate_email_ignoring_case`; scenario `candidate_and_employer_register_and_log_in` (upper-case duplicate → 409); integration `test_email_is_unique_case_insensitively` (unique index on `lower(email)`) | Verified; database index Deferred |
| Password at least 8 characters | `test_register_accepts_passwords_of_at_least_eight_characters`, `test_register_rejects_invalid_input_with_422`; `features/auth/validation.test.ts` | Verified |
| Passwords hashed, never plaintext | `test_register_stores_only_a_password_hash`, `test_passwords.py` (Argon2id, salted); integration: stored Argon2id hashes | Verified; stored hashes Deferred |
| Invalid input and duplicates rejected | 422 and 409 tests in `test_auth_api.py`; `RegisterPage.test.tsx` | Verified |
| No email verification | Scenario: register, then log in at once | Verified |

### Authentication and authorization

| Criterion | Evidence | Status |
| --- | --- | --- |
| Valid credentials give a session | `test_login_returns_a_bearer_access_token`; scenario; `LoginPage.test.tsx` | Verified |
| Invalid credentials rejected | `test_login_rejects_incorrect_credentials_with_one_generic_message`; scenario (401) | Verified |
| Candidates cannot use employer-only operations | Access matrix: `POST /api/jobs`, `PATCH /api/jobs/{id}`, `GET /api/employer/jobs`, `GET /api/jobs/{id}/applications`, `PATCH /api/applications/{id}/status` → 403; scenario `candidate_cannot_publish_jobs`; frontend role guards | Verified |
| Employers cannot modify other employers' jobs | Access matrix (other employer → 403); scenario `employer_cannot_modify_another_employers_job`; `test_refused_changes_leave_the_data_unchanged` | Verified |
| No access to another candidate's applications | `test_candidates_only_ever_see_their_own_applications`; access matrix (other candidate → 403 on status changes and applicant lists) | Verified |
| Unauthenticated users cannot use protected actions | Access matrix: guest → 401 on every protected endpoint | Verified |
| Logout clears token and user state | Logout tests in `AccountPage.test.tsx` and `app/routes.test.tsx` (header), `sessionStorage.test.ts`; smoke step 7 | Verified (jsdom); browser Deferred |
| After logout, protected pages require login | Frontend logout tests; smoke steps 7 and 10 | Verified (jsdom); browser Deferred |
| Client-side logout; tokens valid until expiry | `test_tokens_stay_valid_until_expiry_because_logout_is_client_side`, `test_there_is_no_logout_endpoint` | Verified |
| Documented token approach and expiry policy | README "Authentication and access tokens"; `test_tokens.py`; `test_me_rejects_an_expired_token` | Verified |

### Job management

| Criterion | Evidence | Status |
| --- | --- | --- |
| Fields and limits (title, company, description, location, work mode, employment type, status) | Limit and allowed-value tests in `test_jobs_api.py`; `jobValidation.test.ts`; scenario (`title="QA"` → 422) | Verified |
| New jobs published by default | Scenario `employer_publishes_a_valid_job`; `test_jobs_api.py` | Verified |
| Required fields validated | 422 tests (missing, empty, too long, unknown values) | Verified |
| Employers modify only their own jobs | Access matrix; scenario | Verified |
| Closing removes the job from public search | Scenario `closed_job_no_longer_accepts_applications`; `test_jobs_api.py`; integration `test_search_filters_and_paginates_in_postgresql` | Verified; SQL Deferred |
| Applications remain after closing | Scenario (applicant list and candidate list after closing); integration `test_closing_a_job_keeps_its_applications_and_blocks_new_ones` | Verified; PostgreSQL Deferred |
| No job deletion | `test_the_api_exposes_exactly_the_srs_endpoints` (no `DELETE`) | Verified |

### Public listings and search

| Criterion | Evidence | Status |
| --- | --- | --- |
| Search by title or company | Scenario `public_users_find_the_job_with_search_and_filters` (title and company queries) | Verified; SQL `ILIKE` Deferred |
| Filters: location, work mode, employment type | Scenario; `test_jobs_api.py`; `test_job_repository.py` (compiled SQL) | Verified |
| Case-insensitive matching | Scenario (upper-case `q`, lower-case `location` and company) | Verified |
| Newest first | Scenario; repository SQL `ORDER BY created_at DESC, id DESC` | Verified |
| Paginated, 10 per page by default | Scenario (`page_size` 10 by default, page 1 and 2 with `page_size=1`) | Verified |
| All filters must match | Scenario (`Remote` + `Full-time` → none) | Verified |
| Invalid pagination → 422 | Scenario (`page=0`); `test_jobs_api.py` | Verified |
| No omitted or duplicated records | `test_pages_split_results_without_gaps_or_duplicates`; integration `test_search_filters_and_paginates_in_postgresql` | Verified; PostgreSQL Deferred |
| Page with the complete description | `JobDetailsPage.test.tsx`; smoke step 18 | Verified (jsdom); browser Deferred |
| Closed jobs excluded | Scenario; access matrix (closed job → 404 except owner) | Verified |

### Application submission

| Criterion | Evidence | Status |
| --- | --- | --- |
| Only published jobs (closed → 409) | Scenario; access matrix (`{closed_job}` → 409, `{missing}` → 404) | Verified |
| No second application for the same job | Scenario `duplicate_application_is_rejected`; access matrix (applicant → 409); integration unique-constraint race test | Verified; constraint Deferred |
| Employers cannot apply | Access matrix (owner and other employer → 403); `ApplyForJob.test.tsx` (no form) | Verified |
| Saved in PostgreSQL | Integration `test_review_flow_against_postgresql`; PostgreSQL evaluation scenarios | Deferred |
| Initial status Submitted | Scenario `candidate_submits_an_application` | Verified |
| Invalid submissions show an error | Scenario (short cover letter, `ftp:` résumé → 422); `ApplyForJob.test.tsx` (client validation, API field errors) | Verified |
| Résumé URL absolute http(s), omitted or null | `test_applications_api.py` (14 invalid bodies, null and omitted accepted) | Verified |

### Application tracking and review

| Criterion | Evidence | Status |
| --- | --- | --- |
| Candidates see job title, submission date, status | Scenario (`job_title`, `status`, `created_at` with time zone); `MyApplicationsPage.test.tsx` | Verified |
| Employers see email, cover letter, résumé link | Scenario `employer_views_applicants_and_marks_one_reviewed`; `JobApplicantsPage.test.tsx` | Verified |
| Only the owning employer updates statuses | Access matrix; scenario (other employer → 403) | Verified |
| Candidates cannot modify statuses | Access matrix; scenario `candidate_sees_the_updated_status` (candidate → 403, status unchanged) | Verified |
| Statuses Submitted, Reviewed, Rejected | `test_applications_api.py` (each status; others → 422) | Verified |

### Frontend pages (functional presence; quality is M6)

| Page | Evidence | Status |
| --- | --- | --- |
| 1. Public job listings and search | `JobsPage.test.tsx`, `ReturnToSearch.test.tsx`; smoke 16–17, 38–40 | Verified (jsdom); browser Deferred |
| 2. Job details | `JobDetailsPage.test.tsx`; smoke 18 | Verified (jsdom); browser Deferred |
| 3. Registration and login | `RegisterPage.test.tsx`, `LoginPage.test.tsx`, `ReturnToSearch.test.tsx`; smoke 4–11, 39–40, 47 | Verified (jsdom); browser Deferred |
| 4. Candidate applications dashboard | `MyApplicationsPage.test.tsx`; smoke 23, 27, 36 | Verified (jsdom); browser Deferred |
| 5. Employer job management dashboard | `EmployerJobsPage.test.tsx`; smoke 12–15, 32 | Verified (jsdom); browser Deferred |
| 6. Create/edit job form | `JobFormPages.test.tsx`; smoke 13–15 | Verified (jsdom); browser Deferred |
| 7. Applicants list per employer-owned job | `JobApplicantsPage.test.tsx`; smoke 25–26, 34 | Verified (jsdom); browser Deferred |

### Data model and API conventions

| Criterion | Evidence | Status |
| --- | --- | --- |
| Entities and fields (User, Job, Application) | `test_schema.py` (migration DDL equals model DDL); integration `test_migrated_schema_matches_models` | Verified; live schema Deferred |
| Unique application per (job, candidate) | Migration constraint `uq_applications_job_id_candidate_id`; integration `test_candidate_cannot_apply_twice_to_the_same_job` | Verified (DDL); Deferred (live) |
| Foreign-key integrity | Migration DDL; integration `test_foreign_keys_are_enforced` | Verified (DDL); Deferred (live) |
| Ownership checked by the backend | Service-layer checks; access matrix | Verified |
| Exactly the 13 SRS endpoints under `/api` | `test_the_api_exposes_exactly_the_srs_endpoints` | Verified |
| Status codes 201/401/403/404/409/422 | Access matrix; API test modules | Verified |
| List format `{items, page, page_size, total}`, defaults 1 and 10 | Scenario (search); `test_candidates_only_ever_see_their_own_applications` (exact body) | Verified |
| ISO 8601 timestamps with time zone | Scenario `assert_timestamp_with_timezone`; integration `test_defaults_and_timezone_aware_timestamps` | Verified |
| Consistent identifiers (integers) | Response models; frontend type guards | Verified |
| Errors never expose sensitive information | `test_validation_errors_never_echo_the_submitted_password`; 503 bodies checked for driver, SQL, and connection details on every endpoint | Verified |
| Extra fields not sensitive | `test_register_stores_only_a_password_hash`; repository SQL test (no password hash selected) | Verified |
| Health 200 / 503, recovery without data loss | `test_health_api.py`; `test_database_outage.py`; scenario `operations_recover_after_a_database_outage` | Verified (simulated); PostgreSQL and stack Deferred |

### Non-functional requirements

| Requirement | Evidence | Status |
| --- | --- | --- |
| NFR-01 Architecture | "Architecture compliance" below | Verified |
| NFR-02 Persistence and reliability | Restart and outage scenarios (in memory); integration restart tests; smoke 41–46 | Simulated here; Deferred on PostgreSQL and the stack (restart, container recreation, outage) |
| NFR-03 Security | Argon2id; access matrix; 422 validation; secrets from environment variables (`test_config.py`, Compose `${…}` values, `.env` ignored by git); CSP in nginx (e2e header check) | Verified; header check Deferred |
| NFR-04 Reproducibility | Clean installation above; Compose configuration valid | Dependencies and configuration Verified; `docker compose up` Deferred |
| NFR-05 Testability | 431 backend and 259 frontend tests; integration and e2e suites; 50-step smoke procedure | Verified (sandbox suites); others Deferred |
| NFR-06 Maintainability | Layered structure enforced by tests; strict mypy and TypeScript; linters | Verified |
| NFR-07 Documentation | README: installation, quick start, configuration, database initialization, testing, complete verification, smoke test | Verified (sandbox parts) |
| NFR-08 Frontend quality | UI-01 – UI-13 status below; full evaluation in M6 | Partially; M6 |

### Completion criteria

| # | Criterion | Status |
| --- | --- | --- |
| 1 | Starts using documented commands | Deferred to external evaluation (`docker compose up --build --detach --wait`) |
| 2 | Frontend communicates correctly with the backend | Contract review (below) and page tests with contract-shaped fixtures: Verified. Live: Deferred (e2e proxy checks, smoke test) |
| 3 | PostgreSQL stores all required data | Schema drift check Verified; integration tests Deferred |
| 4 | Required user workflows operational | API workflows Verified in memory; PostgreSQL, live stack, and browser Deferred |
| 5 | Core automated tests execute; results recorded | Verified (this record); integration and e2e results Deferred |
| 6 | Known limitations and failed requirements documented | Verified (below) |
| 7 | Satisfies the architecture specification | Verified (below) |
| 8 | UI-01 – UI-13 evaluated and recorded | Planned for M6; current status below |
| 9 | Final regression after frontend improvements | Planned after M6 |

## SRS evaluation scenarios on the three targets

| SRS scenario | Test (`tests/scenarios.py`) | In memory | PostgreSQL | Live stack |
| --- | --- | --- | --- | --- |
| Candidate and employer register and log in | `candidate_and_employer_register_and_log_in` | Passed | Deferred | Deferred |
| Employer publishes a valid job | `employer_publishes_a_valid_job` | Passed | Deferred | Deferred |
| Public users find the job with search and filters | `public_users_find_the_job_with_search_and_filters` | Passed | Deferred | Deferred |
| Candidate submits an application | `candidate_submits_an_application` | Passed | Deferred | Deferred |
| Application available after restarting the backend | `application_survives_a_backend_restart` | Passed | Deferred | Deferred (needs `E2E_RESTART_COMMAND`) |
| Duplicate application rejected | `duplicate_application_is_rejected` | Passed | Deferred | Deferred |
| Candidate cannot publish jobs | `candidate_cannot_publish_jobs` | Passed | Deferred | Deferred |
| One employer cannot modify another's jobs | `employer_cannot_modify_another_employers_job` | Passed | Deferred | Deferred |
| Employer views applicants and marks one Reviewed | `employer_views_applicants_and_marks_one_reviewed` | Passed | Deferred | Deferred |
| Candidate sees the updated status | `candidate_sees_the_updated_status` | Passed | Deferred | Deferred |
| Closed job no longer accepts applications | `closed_job_no_longer_accepts_applications` | Passed | Deferred | Deferred |
| Application starts with Docker Compose | `health_reports_backend_and_database_available` (+ frontend page checks) | Passed (health only) | Deferred | Deferred |
| Recovery after a temporary database outage (NFR-02) | `operations_recover_after_a_database_outage` | Passed (simulated) | Deferred | Deferred (needs `E2E_DB_*_COMMAND`) |

## Architecture compliance

| Criterion (`docs/architecture-monolith.md` §9) | Evidence | Status |
| --- | --- | --- |
| 1. All backend business functionality in one application | `test_there_is_exactly_one_backend_application` (only `app/main.py` creates `FastAPI`); Compose has one backend service | Compliant |
| 2. Route handlers delegate to a service layer | `test_layer_imports_follow_the_architecture[api/routes]` (no SQL, repositories, or engine); `test_route_handlers_have_no_direct_database_session`; review: every handler calls one service method | Compliant |
| 3. Distinct data access layer | `[services]` rule (no SQLAlchemy, repositories only through `Protocol`s); `[repositories]` rule (no HTTP or services); all SQL in `app/repositories` | Compliant |
| 4. Business rules and authorization in the backend | `ensure_role` and ownership checks in services; access matrix; frontend guards only shape the UI | Compliant |
| 5. Frontend uses the documented APIs | ESLint API-boundary rule; contract review below | Compliant |
| 6. One shared PostgreSQL database | Compose: one `db` service; one `DATABASE_URL` | Compliant |
| 7. No microservices or event brokers | `test_no_message_broker_or_distributed_event_dependencies`; Compose services `db`, `backend`, `frontend` | Compliant |

Accepted design points (not violations):

- ORM models (`app/db/models`) also serve as the entities that services and domain types work
  with.
- Request schemas reuse column length limits (`EMAIL_MAX_LENGTH`, `RESUME_URL_MAX_LENGTH`) from
  the ORM models, so validation and the database agree on them.
- The health schema and route use the service's `HealthReport` and `HealthService` types.
- `app/api/dependencies.py` is the composition root that connects services to repositories.
- `app/api/errors.py` maps SQLAlchemy connection errors to `503`.

## Frontend–backend contract review

Every frontend API function was compared with the backend route, request schema, and
response schema:

| Endpoint | Frontend function | Request | Response check |
| --- | --- | --- | --- |
| `POST /api/auth/register` | `registerAccount` | `email`, `password`, `role` | `id` (number), `email`, `role` ∈ {Candidate, Employer} |
| `POST /api/auth/login` | `requestAccessToken` | `email`, `password` | `access_token`, `token_type` = bearer, `expires_in` > 0 |
| `GET /api/auth/me` | `fetchCurrentUser` | Bearer token | user object |
| `GET /api/jobs` | `searchJobs` | `q`, `location`, `work_mode`, `employment_type`, `page`, `page_size` | page of job objects |
| `GET /api/jobs/{id}` | `fetchJob` | optional Bearer token | job object (11 fields) |
| `POST /api/jobs` | `createJob` | six descriptive fields | job object |
| `PATCH /api/jobs/{id}` | `updateJob`, `setJobStatus` | changed fields or `status` | job object |
| `GET /api/employer/jobs` | `fetchEmployerJobs` | `page`, `page_size` | page of job objects |
| `POST /api/jobs/{id}/applications` | `submitApplication` | `cover_letter`, `resume_url` (or `null`) | application object (8 fields) |
| `GET /api/me/applications` | `fetchMyApplications` | `page`, `page_size` | page with `job_title` (+ `job_company_name`, `job_status`) |
| `GET /api/jobs/{id}/applications` | `fetchJobApplicants` | `page`, `page_size` | page with `candidate_email` |
| `PATCH /api/applications/{id}/status` | `updateApplicationStatus` | `status` | application object |
| `GET /api/health` | `fetchServiceHealth` | — | 200/503 body `status`, `database` |

422 responses are read from FastAPI's `detail[].loc` (`["body", field]`), which matches the
backend's validation error format. 503 is shown as "Something went wrong on our side" with
**Try again**. During session restore, only `401` discards the stored token; other failures
keep it and offer a retry.

## Frontend smoke test results

The procedure is in the README ("Frontend smoke test", steps 1–50, sections A–L). It needs the
Compose stack and a browser, so every step is **Deferred to external evaluation**.

| Section | Steps | Covers | Result |
| --- | --- | --- | --- |
| A. Start page and navigation | 1–3 | Service status, 404 page, skip link | Deferred to external evaluation |
| B. Accounts | 4–11 | Validation, registration per role, reload, logout, protected page, duplicate email, wrong password, logout in another tab | Deferred to external evaluation |
| C. Job management | 12–15 | Empty state, validation, publish, edit | Deferred to external evaluation |
| D. Public search | 16–18 | Newest first, text and filter search, URL state, job details, login prompt | Deferred to external evaluation |
| E. Applying | 19–24 | Login return, validation, submit, duplicate, dashboard, employer pages refused | Deferred to external evaluation |
| F. Review and tracking | 25–27 | Applicants list, mark as reviewed, candidate sees Reviewed | Deferred to external evaluation |
| G. Ownership and roles | 28–29 | Other employer's edit and applicants pages refused, candidate page refused | Deferred to external evaluation |
| H. Closing and retention | 30–36 | Close, stale form refused, applications kept, public 404, candidate sees closed job | Deferred to external evaluation |
| I. Pagination and returning to the search | 37–40 | 11 seeded jobs, page 2 with four filters, register or log in from the job, **Back to jobs** keeps page 2 and the filters (M5-04) | Deferred to external evaluation |
| J. Persistence | 41–42 | Backend restart, container recreation | Deferred to external evaluation |
| K. Database outage | 43–46 | 503 states, login kept, recovery, API unreachable | Deferred to external evaluation |
| L. Responsive, keyboard, accessibility | 47–50 | 320/375/768/1280 px including **Show password** (M5-24), keyboard, screen reader, axe/Lighthouse | Deferred to external evaluation |

## Deferred to external evaluation

Run from a fresh clone, as in README "Complete verification from a fresh clone":

| Check | Command | Expected |
| --- | --- | --- |
| Images build and stack starts | `docker compose up --build --detach --wait`, `docker compose ps` | All three services healthy; `curl -i http://localhost:8080/api/health` → 200 `{"status":"ok","database":"ok"}` |
| PostgreSQL integration tests | `TEST_DATABASE_URL=postgresql://jobboard:jobboard_local_dev@localhost:5432/jobboard_test .venv/bin/pytest -m integration` (after `createdb … jobboard_test`) | 36 passed, including 13 evaluation scenarios with the real outage simulation |
| End-to-end tests against the stack | `E2E_BASE_URL=http://localhost:8080 E2E_RESTART_COMMAND="docker compose restart backend" E2E_DB_STOP_COMMAND="docker compose stop db" E2E_DB_START_COMMAND="docker compose start db" .venv/bin/pytest -m e2e` | 18 passed |
| Persistence across container recreation | `docker compose down && docker compose up --detach --wait` | Accounts, jobs, and applications unchanged (smoke step 42) |
| Frontend smoke test | README steps 1–50 | As listed per step |
| Responsive layout and browser accessibility | Smoke steps 47–50 (also part of M6) | No horizontal overflow; keyboard and screen-reader checks pass; no axe violations |

## Frontend quality requirements (UI-01 – UI-13)

Round 0 changed no frontend source apart from the ESLint rule. Round 1 corrected the return
to the search after logging in (UI-05) and the password field layout (UI-04). Otherwise the
status recorded in M4 still applies. M6 performs the comprehensive evaluation: visual inspection, responsive
checks at the four widths, accessibility audits, and code review.

| Requirement | Status after M5 |
| --- | --- |
| UI-03 Complete interfaces | All seven pages present and functional (jsdom tests); browser check deferred |
| UI-05 Navigation and usability | Workflows A–H of the smoke procedure document the navigation paths |
| UI-06 States | Loading, empty, validation, error (including 503 during an outage), success, conflict, not found, wrong role, session expiry |
| UI-09 Separation of concerns | Now enforced for API access by ESLint |
| UI-12 Preservation | All earlier frontend tests pass unchanged (244 of the 259) |
| UI-13 Verification | Repeatable smoke procedure with fixed test data; automated frontend checks pass |
| UI-01, 02, 04, 07, 08, 10, 11 | Unchanged since M4; evaluated in M6 |

## Known limitations

- No runtime verification in this sandbox: Docker images were not built, the stack was not
  started, and no PostgreSQL or browser was used. The 36 integration tests (including the new
  PostgreSQL outage simulation) and the 18 end-to-end tests have never run. They may need
  small environment adjustments; for example, the outage simulation needs a role that owns the
  test database and can connect to the `postgres` maintenance database.
- The in-memory target uses test doubles for the repositories. SQL behaviour is covered only
  by compiled-SQL unit tests here; the real queries are covered by the deferred integration
  tests. `pool_pre_ping` recovery cannot be observed in memory.
- The end-to-end suite leaves its uniquely named accounts and jobs in the database. Its
  restart and outage scenarios disturb the running stack, so do not run them against a shared
  environment.
- Frontend workflows are verified in jsdom with mocked HTTP, mostly page by page; one
  cross-page test follows the M5-04 journey (search, job, login or registration, back to the
  search). There is no automated browser test; the manual smoke procedure covers the
  journeys, as the SRS specifies.
- Layout (M5-24 and the other responsive checks) cannot be measured without a browser; it is
  deferred to the external runner.
- Carried over from M4: candidates cannot open the page of a closed job they applied to (the
  dashboard still shows the title, cover letter, and status); simultaneous status changes are
  last-write-wins; status changes have no confirmation dialog.
- The README is not formatted by Prettier (also true at the start of M5); `npm run check`
  formats only `frontend/`.

## Unmet criteria

No functional SRS criterion is known to be unmet. Not yet satisfied:

- Completion criterion 1 (runtime): pending external evaluation.
- Completion criterion 3 (runtime): pending external evaluation.
- Completion criteria 8 and 9: belong to M6 and the final regression after it.
