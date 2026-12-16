# M4 — Applications and review: implementation and verification record

- **Date:** 2026-12-15
- **Specifications:** `docs/SRS.md` (v1.0), `docs/architecture-monolith.md` (v1.0)
- **Scope:** candidate application submission, duplicate prevention, candidate application
  tracking, employer applicant listing, and application status updates; the corresponding
  pages; verification of validation, role-based authorization, resource ownership, data
  integrity, and retention of applications when jobs are closed.
- **Preserved workflows:** M1–M3, including the round 1 correction (closed job details →
  404 except for the owner). There are no schema or migration changes and no new
  dependencies, and all earlier tests pass. One refactor: shared route parameters moved from
  `api/routes/jobs.py` to `api/params.py`. The employer dashboard gains an **Applicants**
  button, job pages an **Apply for this job** section, and the header **My applications**
  for candidates.

## Delivered

| Area | Result |
| --- | --- |
| API | `POST /api/jobs/{id}/applications` (201 application; 401, 403 employer, 404 unknown job, 409 closed job or duplicate, 422), `GET /api/me/applications` (candidate's own; adds `job_title`, `job_company_name`, `job_status`), `GET /api/jobs/{id}/applications` (owner only; adds `candidate_email`), `PATCH /api/applications/{id}/status` (owner only; 200 updated application). Lists use `{items, page, page_size, total}`, newest first. |
| Layers | API: `api/routes/applications.py`, `schemas/applications.py` (cover letter 20–1,000 trimmed; résumé URL absolute http(s), ≤ 2,048, stored verbatim; status enumeration). Service: `services/application_service.py` (candidate role for applying and tracking, published-job rule, duplicate pre-check, employer role and job ownership for listing and status changes, transactions). Data access: `repositories/application_repository.py` (insert in a savepoint with unique-constraint translation, joins for job title and applicant email, counts, paging). Domain: `domain/applications.py`, new errors `JobClosedError` (409), `ApplicationAlreadyExistsError` (409), `ApplicationNotFoundError` (404) in the central mapping. |
| Frontend | **Apply for this job** section on published job pages (form for candidates with validation, conflict handling and focused confirmation; login prompt for visitors that returns to the job; hidden for employers and closed jobs). **My applications** (`/applications`, candidates: job title, company, submission date, status badge, closed jobs marked and not linked, expandable cover letter and résumé link, pagination). **Applicants** (`/employer/jobs/:id/applications`, owner: email, submission date, cover letter, résumé link, status, **Mark as reviewed** / **Reject** / **Move back to submitted** with confirmation, closed-job notice, pagination). New: `ResumeLink`, `StatusBadge` `info` tone, icons. |
| Documentation | README: new section "Applications and review" (endpoints, fields, validation, duplicates, closed jobs, status updates, examples, pages), tests, smoke test steps 30–40, technical decisions, frontend conventions. |

### Technical decisions

- **Duplicate prevention in two places.** The service checks first and returns 409. The
  insert runs in a savepoint, so the PostgreSQL constraint
  `uq_applications_job_id_candidate_id` turns a concurrent duplicate into the same 409 and
  not a 500.
- **Order of checks for submissions:** role (403) → job exists (404) → job published (409) →
  duplicate (409) → insert. Authentication (401) always comes before input validation (422).
- **Ownership failures are 403, unknown resources 404.** An employer who changes an
  application to another employer's job gets 403, an unknown application 404. Candidates get
  403 for any status change.
- **Status changes are unrestricted** between the three SRS statuses, so employers can undo
  mistakes. Applications to closed jobs can still be reviewed.
- **Résumé URLs:** validated with `urlsplit` plus Pydantic `HttpUrl` (scheme, host, port,
  characters) and stored exactly as submitted, because `HttpUrl` would normalise them. The
  frontend renders links only for `http(s)` addresses (`rel="noopener noreferrer"`, new tab,
  announced).
- **Extra listing fields:** `job_company_name` and `job_status` in candidate listings (allowed
  by the shared contract), so closed jobs, whose pages are private since M3 round 1, are not
  linked from the dashboard.
- **Telling 409 cases apart in the frontend:** after a 409, the job is loaded again. If it is
  closed or hidden (404), the form says "This job no longer accepts applications", otherwise
  "You have already applied". This does not depend on the API's message wording.
- **Status buttons, not a drop-down,** for status changes: each action is one explicit click
  (WCAG 3.2.2) with an accessible name that includes the applicant
  (`Mark as reviewed: application from …`).

### Fixed along the way: intermittent frontend test failures

Under load, page tests sometimes failed with `expected '' to be '… · JobBoard'`. This was the
"unexplained" one-off failure noted in M2. `useDocumentTitle` set the title in a passive
effect, which can run after a test has already found the new page's heading. The hook now
uses `useLayoutEffect`, so the title changes in the same commit as the page content. This is
also slightly better for users: the title is never out of date while a new page is shown.

## Verification performed in the sandbox

| Command | Result |
| --- | --- |
| `cd backend && .venv/bin/ruff check . && .venv/bin/ruff format --check .` | All checks passed; all files formatted |
| `cd backend && .venv/bin/mypy` (strict) | Success: no issues found in 75 source files |
| `cd backend && .venv/bin/pytest -W error` | **305 passed**, 24 skipped: 23 PostgreSQL integration tests (`TEST_DATABASE_URL` not set; 4 new for applications) and the frozen-server timeout test (local port binding not permitted) |
| `cd frontend && npm run check` (typecheck, ESLint `--max-warnings=0`, Prettier, Vitest, build) | All passed; **244 tests** in 21 files; build succeeded |
| Flaky-test diagnosis: two Vitest suites run concurrently, 8 rounds | Before the fix: a failure in round 3 (`document.title` still empty). After the fix: 16 of 16 runs passed |
| `docker-compose config --quiet` | Valid (Compose file unchanged in M4) |

New backend tests: `test_applications_api.py` 57, `test_application_service.py` 15,
`test_application_repository.py` 4, `integration/test_applications.py` 4. New frontend tests:
`api/applications.test.ts` 9, `features/applications/applicationValidation.test.ts` 22,
`ApplyForJob.test.tsx` 9, `MyApplicationsPage.test.tsx` 7, `JobApplicantsPage.test.tsx` 10.

Mutation checks (each change was reverted afterwards; all were detected):

| Mutation | Result |
| --- | --- |
| Employers may apply (role check removed) | 3 backend tests fail |
| Closed jobs accept applications | 2 backend tests fail |
| Any employer may change a status (ownership check removed) | 2 backend tests fail |
| Any employer may list applicants (ownership check removed) | 2 backend tests fail |
| Candidate list not filtered by candidate (SQL) | 1 backend test fails |
| Unique-constraint violation not translated into a duplicate | 1 backend test fails |
| Frontend offers the application form to employers | 1 frontend test fails |
| Frontend links résumé addresses that are not http(s) | 1 frontend test fails |

### Acceptance criteria covered by automated tests

| SRS criterion | Evidence |
| --- | --- |
| Candidates apply only to published jobs | closed job → 409 with nothing stored (API, service, integration); reopened job accepts again; unknown job → 404 |
| A candidate cannot apply twice | API 409 with one stored application; service pre-check; constraint path (repository unit test and PostgreSQL integration test bypassing the pre-check) |
| Employers cannot submit applications | API 403 (owner and other employer), service test, no form in the frontend |
| Saved in PostgreSQL; survives restarts | integration tests (review flow, restart with a new application instance) |
| Initial status Submitted | API (also when another status is sent), service, integration |
| Invalid submissions display an appropriate error | 14 invalid bodies → 422 with the field location; frontend validation messages, API field errors, conflict messages |
| Candidates see job title, submission date, status | API candidate list fields; dashboard page test |
| Employers see email, cover letter, résumé link | API applicant list fields; applicants page test |
| Only the owning employer updates statuses; candidates cannot | other employer → 403 and candidate → 403 with the status unchanged (API, service) |
| Applications remain after closing a job | API (candidate and employer lists), integration test |
| Evaluation scenarios: apply, duplicate rejected, view applicants, mark as Reviewed, candidate sees it, closed job refuses applications | `test_review_flow_against_postgresql`, `test_the_owner_marks_an_application_as_reviewed_and_the_candidate_sees_it`, frontend apply and applicants tests |

## Deferred to external evaluation

| Check | How | Expected |
| --- | --- | --- |
| PostgreSQL integration tests | `TEST_DATABASE_URL=postgresql://jobboard:jobboard_local_dev@localhost:5432/jobboard_test .venv/bin/pytest -m integration` | 23 passed |
| Stack starts with the M4 code | `docker compose up --build --detach --wait` | All three services healthy |
| Application API against the stack | `curl` examples in README "Applications and review" | 201 → duplicate 409 → applicants list → 200 Reviewed → candidate sees Reviewed |
| Applications survive a backend restart | `docker compose restart backend`, then `GET /api/me/applications` | Still listed |
| Frontend smoke test steps 30–40 | README "Frontend smoke test" | As listed per step |
| Responsive layout of the new pages | Widths 320, 375, 768, 1280 px | No horizontal overflow or overlap |
| Browser accessibility audit | axe DevTools or Lighthouse; keyboard and screen reader | No violations; confirmations announced |

## Frontend quality requirements (UI-01 – UI-13)

| Requirement | Status in M4 |
| --- | --- |
| UI-01 Visual design | Application cards consistent with job cards, status badges with icon and text, clear cover-letter typography. Final visual inspection deferred (browser). |
| UI-02 Consistency | Same tokens, cards, buttons, alerts, form fields, pagination, and messages as M1–M3. |
| UI-03 Complete interfaces | All seven SRS pages exist and every control works; no placeholders. |
| UI-04 Responsive | Headings and status badges wrap, action buttons wrap, long emails/URLs/text break (`overflow-wrap`); browser check deferred. |
| UI-05 Navigation and usability | Header link per role, **Applicants** per job, login prompt that returns to the job, links between the confirmation, dashboard, and job search. |
| UI-06 States | Loading, empty, error with retry, submitting, success, duplicate, closed job, validation, not found, not the owner, wrong account type, session expiry. |
| UI-07 Accessibility | Labelled fields with hints and errors, focus on the first invalid field, confirmation focused after submitting, status changes announced in a persistent live region, buttons named with the applicant, status text never conveyed by colour alone ("Application status: Reviewed" for screen readers), native `<details>` for the cover letter, new-tab links announced. Automated axe checks of the apply form (also with errors), dashboard, and applicants page. Browser audit deferred. |
| UI-08 Components | `ApplicationForm`, `ApplySection`, `ResumeLink`, status label/tone maps; reuse of `TextAreaField`, `Pagination`, `StatusBadge`, `LoadFailure`, `useRemoteData`. |
| UI-09 Separation of concerns | API functions in `src/api/applications.ts`, rules and messages in `features/applications`, pages compose. |
| UI-10 Styling | CSS Modules and tokens only; no new dependencies. |
| UI-11 Code quality | Strict TypeScript, response type guards, ESLint without warnings. |
| UI-12 Preservation | M1–M3 pages and tests unchanged except for the added links and section. |
| UI-13 Verification | 244 frontend tests, build, documented smoke test steps; browser checks deferred. |

## Known limitations

- Runtime behaviour in Docker, against PostgreSQL, and in real browsers has not been verified
  in this sandbox. The four new integration tests have not been run.
- Candidates cannot withdraw or edit applications, and employers cannot filter applicants by
  status. Neither is in the SRS.
- The candidate dashboard does not link applications for closed jobs, because those job pages
  return 404 to candidates (M3 round 1). The cover letter and status remain visible.
- Simultaneous status changes from two sessions of the same employer are last-write-wins.
- No independent review agent was run for M4. The implementer's own review, the automated
  checks, and the mutation checks above were completed.

## Unmet criteria

None known for the M4 scope. Runtime acceptance (Docker, PostgreSQL integration tests, browser
checks) is pending external evaluation.
