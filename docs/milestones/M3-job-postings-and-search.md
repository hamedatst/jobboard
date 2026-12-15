# M3 — Job postings and search: implementation and verification record

- **Date:** 2026-12-15
- **Specifications:** `docs/SRS.md` (v1.0), `docs/architecture-monolith.md` (v1.0)
- **Scope:** employer job creation, editing, and closing; the employer job list; public job
  browsing, job details, search, filtering, sorting, and pagination; the corresponding pages;
  verification of role-based authorization, resource ownership, and input validation.
- **Preserved workflows:** M1 (startup, schema, health endpoint, service-status home page,
  404/error pages) and M2 (registration, login, `/me`, logout, account page). There are no
  schema or migration changes and no new dependencies. All earlier tests pass unchanged. The
  home page gains a **Browse jobs** link, and the header gains **Find jobs** (everyone) and
  **My jobs** (employers).

## Delivered

| Area | Result |
| --- | --- |
| API | `GET /api/jobs` (search: `q`, `location`, `work_mode`, `employment_type`, `page`, `page_size`; `{items, page, page_size, total}`), `GET /api/jobs/{id}`, `POST /api/jobs` (201), `PATCH /api/jobs/{id}` (partial update, close/reopen via `status`), `GET /api/employer/jobs` (own jobs, all statuses). Status codes: 401 unauthenticated, 403 wrong role or not the owner, 404 unknown job, 422 invalid input. |
| Layers | API: `api/routes/jobs.py`, `schemas/jobs.py` (length limits with whitespace trimming, enumerations, partial update model). Service: `services/job_service.py` (employer role via `ensure_role`, ownership, editable-field allow-list, transactions). Data access: `repositories/job_repository.py` (published-only search, `ILIKE` with escaped wildcards, combined filters, `created_at DESC, id DESC`, limit/offset, counts). Domain: `domain/jobs.py`, `domain/pagination.py`, `JobNotFoundError` → 404 in the central mapping. |
| Frontend | Pages: **Find jobs** (`/jobs`, search form, result cards, result count, pagination, empty/no-match/error states, search kept in the URL), **Job details** (`/jobs/:id`, full description, closed notice, **Edit job** for the owner), **My jobs** (`/employer/jobs`, status badges, edit, close/reopen with confirmation, pagination, notices), **Post a job** / **Edit job** (`/employer/jobs/new`, `/employer/jobs/:id/edit`, shared validated form). `RequireRole` guard for employer pages; session ends on `401`. New reusable components: `SelectField`, `TextAreaField`, `Pagination`; `useRemoteData` hook; icons. |
| Documentation | README: new section "Job postings and search" (endpoints, fields, editing and closing, search parameters, ordering, pagination, examples, pages), tests, smoke test steps 17–29, technical decisions, frontend conventions. |

### Technical decisions

- **Closed jobs are private to their owner** (corrected in round 1, see below):
  `GET /api/jobs/{id}` returns 404 for a closed job to guests, candidates, and other employers.
  The owner (identified by an optional bearer token) still gets it with `status: "Closed"`
  and keeps it in `GET /api/employer/jobs`.
- **Partial `PATCH`** with at least one non-null field. `status` closes or reopens a job. An
  allow-list in the service prevents changes to `employer_id` and the timestamps.
- **New jobs are always published.** A `status` sent to `POST /api/jobs` is ignored, not
  rejected, as extra fields are elsewhere.
- **Pagination bounds:** `page` from 1 to 2,147,483,647 and `page_size` from 1 to 100; values
  outside these ranges return 422. The SRS asks for a "positive number" of records per page.
  The upper limit of 100 is an added protection against very large responses.
- **Sorting** is fixed to newest first (SRS). The id breaks ties between equal timestamps, so
  pages do not overlap or skip jobs.
- **Frontend search in the URL**, applied on submit only (no changes while typing; WCAG
  3.2.2). After a page change, focus moves to the results heading.

## Verification performed in the sandbox

| Command | Result |
| --- | --- |
| `cd backend && .venv/bin/ruff check . && .venv/bin/ruff format --check .` | All checks passed; all files formatted |
| `cd backend && .venv/bin/mypy` (strict) | Success: no issues found in 65 source files |
| `cd backend && .venv/bin/pytest -W error` | **226 passed**, 20 skipped: 19 PostgreSQL integration tests (`TEST_DATABASE_URL` not set; 3 new for jobs) and the frozen-server timeout test (local port binding not permitted) |
| `cd frontend && npm run check` (typecheck, ESLint `--max-warnings=0`, Prettier, Vitest, build) | All passed; **185 tests** in 16 files; build JS 376 kB (116 kB gzip), CSS 21.4 kB (4.5 kB gzip) |
| `docker-compose config --quiet` | Valid (Compose file unchanged in M3) |

New backend tests: `test_jobs_api.py` 73, `test_job_service.py` 9, `test_job_repository.py` 4,
`integration/test_jobs.py` 3. New frontend tests: `api/jobs.test.ts` 10,
`features/jobs/jobValidation.test.ts` 40, `JobsPage.test.tsx` 8, `JobDetailsPage.test.tsx` 8,
`EmployerJobsPage.test.tsx` 9, `JobFormPages.test.tsx` 9.

Mutation checks (each change was reverted afterwards; all were detected):

| Mutation | Result |
| --- | --- |
| Service skips the ownership check on update | 2 backend tests fail |
| Service lets candidates create jobs | 2 backend tests fail |
| Repository search without the `Published` filter | 1 backend test fails (SQL test) |
| Repository order without the id tie-breaker | 1 backend test fails (SQL test) |
| Frontend role guard disabled | 2 frontend tests fail |

### Acceptance criteria covered by automated tests

| SRS criterion | Evidence |
| --- | --- |
| New jobs are published by default | API creation tests (also when another status is sent), service test |
| Required fields and limits validated | 15 invalid-field cases → 422 with the field location, 7 boundary cases accepted, frontend validation (11 invalid and 6 boundary cases) |
| Employers modify only their own jobs | other employer → 403 with the job unchanged, candidate → 403, guest → 401 (API and service); frontend edit page refuses other employers' jobs |
| Closing removes a job from public search | API, service, and integration tests; repository SQL contains the `Published` filter |
| Closed job: owner's list shows *Closed*, public details 404 (M3-07) | `test_closing_keeps_the_job_for_its_owner_and_hides_it_from_the_public`, `test_closed_job_details_are_hidden_from_everyone_but_the_owner`, service and integration tests; frontend owner/public tests |
| Existing applications remain stored after closing | integration test closes a job with an application and finds the application afterwards |
| Search by title or company, case-insensitive | API parameter cases (`acme`, `ENGINEER`), SQL test (`ILIKE` on both columns), integration test |
| Filters for location, work mode, employment type; all must match | API combination cases, SQL test, integration test |
| Newest first; 10 per page by default; no gaps or duplicates | ordering and pagination tests (API, SQL, integration with 12 jobs and pages of 5) |
| Invalid pagination → 422 | 10 invalid parameter cases |
| Complete job description page | `JobDetailsPage` tests (full text with line breaks) |
| Employer list includes published and closed jobs | API, service, and SQL tests; dashboard page test |
| Candidates cannot publish jobs (evaluation scenario) | API 403, service test, frontend role guard |
| One employer cannot modify another's jobs (evaluation scenario) | API 403 for title and status changes |

## Deferred to external evaluation

| Check | How | Expected |
| --- | --- | --- |
| PostgreSQL integration tests | `TEST_DATABASE_URL=postgresql://jobboard:jobboard_local_dev@localhost:5432/jobboard_test .venv/bin/pytest -m integration` (see README) | 19 passed |
| Stack starts with the M3 code | `docker compose up --build --detach --wait` | All three services healthy |
| Job API against the stack | `curl` examples in README "Job postings and search" | 201 → search finds the job → 200 updates → closed job missing from search |
| Jobs survive a backend restart | `docker compose restart backend`, then `GET /api/jobs` | Jobs still listed |
| Frontend smoke test steps 17–29 | README "Frontend smoke test" | As listed per step |
| Responsive layout of the new pages | Widths 320, 375, 768, 1280 px | No horizontal overflow or overlap |
| Browser accessibility audit of the new pages | axe DevTools or Lighthouse; keyboard and screen reader | No violations; results and confirmations announced |

## Frontend quality requirements (UI-01 – UI-13)

| Requirement | Status in M3 |
| --- | --- |
| UI-01 Visual design | Job cards with facts as chips, clear title/company hierarchy, status badges, consistent cards and spacing. Final visual inspection deferred (browser). |
| UI-02 Consistency | Same tokens, buttons, cards, alerts, focus ring; all inputs from the `FormField` family. |
| UI-03 Complete interfaces | Every new control works; no placeholder actions (application features are not shown until M4). |
| UI-04 Responsive | Filters in 1/2/4 columns, list items stack actions below the content on narrow screens, long text wraps (`overflow-wrap`); browser check deferred. |
| UI-05 Navigation and usability | Header links per role, bookmarkable searches, back to the previous search, clear filters, previous/next pages, notices after saving, cancel links. |
| UI-06 States | Loading, empty, no matches, page beyond the end, errors with retry, success notices, closed job notice, not found, wrong account type, session expiry. |
| UI-07 Accessibility | Search landmark (`role="search"`), labelled filters, results heading and polite result count, focus on results after paging, ordered result list, pagination landmark with descriptive link names, buttons named with the job title (`Close job Data Analyst`), the confirmation in a persistent live region, form errors linked to their fields with focus on the first one. Automated axe checks of the listing, details, dashboard, create (with errors), and edit pages. Browser audit deferred. |
| UI-08 Components | Reusable `SelectField`, `TextAreaField`, `Pagination`, `JobFacts`, `JobCard`, `JobForm`, `LoadFailure`, `RequireRole`. |
| UI-09 Separation of concerns | API functions and field mapping in `src/api/jobs.ts`; URL state, validation, and messages in `features/jobs`; data loading in `useRemoteData`; pages compose. |
| UI-10 Styling | CSS Modules and tokens only; no new dependencies. |
| UI-11 Code quality | Strict TypeScript, response type guards, ESLint without warnings. |
| UI-12 Preservation | M1/M2 pages and tests unchanged. |
| UI-13 Verification | 185 frontend tests, build, documented smoke test steps; browser checks deferred. |

## Round 1 correction — M3-07 job closure and retention

**Failed criterion.** After the owner closed a job (`PATCH /api/jobs/{id}` →
`{"status": "Closed"}`, HTTP 200), an unauthenticated `GET /api/jobs/{id}` returned 200. The
shared evaluation expects 404. Round 0 had deliberately kept closed jobs readable by id.
The checks that depend on it (M3-08 public listing after closure, M3-13 employer listing, the
public pagination browser case) were not run in that attempt.

**Changes.**

- Service: `JobService.get_job(job_id, viewer)` raises `JobNotFoundError` (404) for a closed
  job unless the viewer owns it.
- API: `GET /api/jobs/{id}` reads an optional bearer token (`get_optional_user`; a missing,
  invalid, or expired token means a guest) and passes the viewer to the service.
- Frontend: `fetchJob` accepts an access token. The details page waits for a stored login to be
  checked and then sends the token, so owners still see their closed jobs. The edit page always
  sends it. The closed notice now tells the owner that only they can see the page. Guests see
  "We could not find this job".
- Tests: the old round 0 tests that expected a public 200 were rewritten. New tests cover the
  M3-07 sequence (close → owner list *Closed* → public 404 → public search empty), 404 for
  guests, candidates, other employers, and expired tokens, 200 for the owner, reopening, and
  the frontend token handling.
- Docs: README endpoint table, closed-job rules, technical decision, test descriptions, and
  smoke test step 25.

**Re-run checks.**

| Command | Result |
| --- | --- |
| `cd backend && .venv/bin/ruff check . && .venv/bin/ruff format --check . && .venv/bin/mypy` | No issues (65 source files) |
| `cd backend && .venv/bin/pytest -W error` | **229 passed**, 20 skipped (19 PostgreSQL integration tests, 1 port-binding test) |
| `cd frontend && npm run check` | All passed; **187 tests** in 16 files; build succeeded |
| Mutation: closed jobs public again | 3 backend tests fail |
| Mutation: owner exception removed | 2 backend tests fail |
| Mutation: frontend omits the owner's token | 1 frontend test fails |

M3-07, M3-08, M3-13, and the public pagination browser case are **deferred to external
evaluation**. The integration test `test_editing_updates_timestamps_and_closing_keeps_applications`
now also checks the public 404 and the owner's *Closed* listing against PostgreSQL. Like all
integration tests here, it has not been run in the sandbox.

## Known limitations

- Runtime behaviour in Docker, against PostgreSQL, and in real browsers has not been verified
  in this sandbox (see the deferred checks). The three new integration tests have not been run.
- Text search uses `ILIKE '%…%'`, which cannot use the existing B-tree indexes. This is fine
  for the expected data size, but a large catalogue would need a trigram index (`pg_trgm`).
- `page_size` is capped at 100 (422 above). The SRS only requires a positive number.
- Candidates cannot open the page of a closed job they applied to (404). Their application
  records are unaffected; M4's candidate dashboard must show the job title from the
  application listing (`job_title`) rather than by loading the job.
- Offset pagination may show a job twice or skip one if jobs are published or closed while
  someone is paging. The SRS guarantee applies to unchanged data, and that case is covered.
- Closing a job has no confirmation dialog, because it can be undone with **Reopen job**.
- Edits are last-write-wins: two simultaneous edits of the same job are not detected.
- No independent review agent was run for M3. The implementer's own review, the automated
  checks, and the mutation checks above were completed.

## Unmet criteria

None known for the M3 scope. Runtime acceptance (Docker, PostgreSQL integration tests, browser
checks) is pending external evaluation.
