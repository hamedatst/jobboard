# M3 — Job postings and search: implementation and verification record

- **Date:** 2026-12-23
- **Specifications:** `docs/SRS.md` (v1.0), `docs/architecture-microservices.md` (v1.0)
- **Goal:** employer job creation, editing and closure; the employer's job listing; public job
  browsing, job details, search, filtering, sorting and pagination; the corresponding frontend
  interfaces; verified role-based authorization, resource ownership and input validation. M1 and M2
  workflows must keep working.

## 1. Scope delivered

| Area | Delivered in M3 |
| ---- | --------------- |
| Jobs service API | `GET /api/jobs` (search, filters, pagination), `GET /api/jobs/{id}` (published jobs for everyone; closed jobs for their owner only), `POST /api/jobs` (201), `PATCH /api/jobs/{id}` (partial update including `status`), `GET /api/employer/jobs` (own published and closed jobs). Layered as `api/jobs.py` → `services/jobs.py` → `repositories/jobs.py`, with `schemas/jobs.py` (validation), `domain.py` (limits, value types), `clock.py` and `events/catalog.py`. |
| Authorization | `CurrentPrincipal` (401) and the new `OptionalPrincipal` (no token allowed; an invalid token is 401) in `api/dependencies.py`. The role rule (only employers manage jobs) and the ownership rule (only the owner changes a job) live in the service layer and map to `403` with fixed messages. Closed jobs answer `404` to everyone but their owner. The M2 probe-only role guards were removed from Jobs, because the real endpoints now carry the rules. |
| Validation | Title 3–120, company 2–100, description 30–5,000, location 2–100 characters after trimming; exact enum values; `null` rejected on update; `page` and `page_size` 1–2³¹−1, filters ≤ 200 characters, blank filters ignored; no NUL characters in text; job ids must be positive BIGINT values. `422` bodies never echo input. |
| Search | Case-insensitive substring on title **or** company (`q`) and on location, exact work mode and employment type, AND-combined, with `%`/`_` matched literally. Order `created_at DESC, id DESC`, offset pagination with `total`. |
| Events | `job.created`, `job.updated` (including reopening) and `job.closed`, written to the outbox in the same transaction. The payload matches the Applications consumer contract (`JobChangedPayload`). Updates lock the row and increment `version` once per real change; no-op updates emit nothing. |
| Database | No migration needed: the M1 schema already has every column, the `version` column and the indexes (`ix_jobs_public_listing`, `ix_jobs_employer_id`). |
| Gateway, Identity, Applications | Unchanged. The gateway already routed `/api/jobs/**` and `/api/employer/jobs`, and its tests cover these paths. |
| Frontend | *Job search* as the home page, *Job details*, *Your job postings* (employer dashboard), *Post a job* and *Edit job*. New: the main navigation, the *System status* page (`/status`, footer link; the M1 status panel moved there), `Pagination`, `SelectField`, `TextAreaField` (character counter), `PageHeader`, `BackLink`, `RetryAlert`, a job status badge, the `useResource` data-loading hook, `useAccessToken` (ends the session on a rejected token), the typed `jobsApi` client, job types and validation mirroring the backend. |
| Documentation | README: *Job postings and search* (endpoints, objects, field rules, search parameters, examples, events), milestone status, event table, authorization paragraph, frontend scope and structure, test coverage, smoke-test steps 16–25 (and updated steps 1–5), technical decisions. This record. |

## 2. SRS traceability

Test names refer to `services/jobs/tests/test_jobs_api.py` unless a file is given.

| SRS requirement | Implementation | Evidence (automated) |
| --------------- | -------------- | -------------------- |
| An employer can create, edit, view and close their own jobs | `JobService.create/update/get_visible/list_own`; *Post a job*, *Edit job*, *Job details*, *Your job postings* | `test_employer_creates_a_published_job`, `test_owner_updates_some_fields`, `test_closed_jobs_are_visible_only_to_their_owner`, `test_closing_hides_the_job_and_emits_job_closed`, `test_employers_list_their_own_jobs_including_closed`; `JobFormPages.test.tsx`, `EmployerJobsPage.test.tsx`, `JobDetailsPage.test.tsx` |
| Field rules (lengths, work mode, employment type, status) | `schemas/jobs.py`; `features/jobs/jobValidation.ts` | `test_creation_rejects_invalid_fields` (16 cases, including NUL characters), `test_creation_requires_every_field` (6), `test_creation_accepts_the_boundary_lengths` (min/max), `test_updates_are_validated` (7); `jobValidation.test.ts` |
| New jobs are published by default | `create` sets `Published` and ignores a supplied `status` | `test_employer_creates_a_published_job`, `test_creation_trims_text_and_ignores_a_supplied_status` |
| Required fields are validated | `422` (sanitised); client validation with focus on the first problem | as above; `test_validation_errors_do_not_echo_submitted_values`; `JobFormPages.test.tsx` "validates every field…" |
| Employers can modify only their own jobs | `NotJobOwnerError` → `403`; the edit page checks ownership before offering the form | `test_only_the_owner_can_change_a_job[other-employer]` (title and status; job and outbox unchanged); `JobFormPages.test.tsx` "does not offer the form…", "shows the API’s ownership error…" |
| A candidate cannot publish jobs (evaluation scenario) | `EmployerRequiredError` → `403`; `RequireAuth roles={['Employer']}` | `test_only_employers_create_jobs[candidate]`, `test_only_the_owner_can_change_a_job[candidate]`, `test_employer_listing_requires_an_employer`; `JobFormPages.test.tsx`/`EmployerJobsPage.test.tsx` "is only available to employers / not available to candidates" |
| Unauthenticated requests rejected | `CurrentPrincipal` → `401` with `WWW-Authenticate` | `test_only_employers_create_jobs[anonymous/invalid-token]`, `test_only_the_owner_can_change_a_job[anonymous]`; `test_access.py` |
| Closing removes the job from public search | `search_published` filters on `Published`; details `404` for non-owners | `test_closing_hides_the_job_and_emits_job_closed`, `test_search_lists_published_jobs_newest_first`, `test_closed_jobs_are_visible_only_to_their_owner` |
| Existing applications remain stored after closing | Closing changes only the job row in `jobs-db`; applications live in `applications-db`, and `job.closed` only updates the Applications job snapshot | By construction (M1 consumer tests: a job event updates `job_snapshots` only). End-to-end evidence needs the application endpoints (M4/M5). |
| Job deletion is excluded | No delete route | `test_jobs_cannot_be_deleted` (`405`, job unchanged) |
| Guests and registered users browse published jobs | `GET /api/jobs` and `GET /api/jobs/{id}` need no token | `test_search_lists_published_jobs_newest_first`, `test_anyone_can_read_a_published_job`; `JobSearchPage.test.tsx` |
| Search by title or company name; case-insensitive | `q` → `title ILIKE` or `company_name ILIKE` (escaped) | `test_search_matches_title_or_company_case_insensitively`, `test_search_treats_wildcards_literally` |
| Optional filters: location, work mode, employment type; all must match | `JobFilters`, AND-combined | `test_filters_combine_with_and`, `test_each_filter_applies_on_its_own`, `test_blank_search_parameters_are_ignored` |
| Results newest first | `ORDER BY created_at DESC, id DESC` | `test_search_lists_published_jobs_newest_first`, `test_pagination_returns_every_job_exactly_once` |
| Paginated, 10 per page by default; `page`, `page_size`; invalid values → 422 | `PageParams` | `test_pagination_returns_every_job_exactly_once` (10/10/3, totals), `test_custom_page_size_and_pages_past_the_end`, `test_search_rejects_invalid_parameters` (13 cases), `test_any_positive_page_size_is_accepted`, `test_employer_listing_rejects_invalid_pagination` |
| Pagination never omits or duplicates records | Total order with `id` tie-break | `test_pagination_returns_every_job_exactly_once` (23 jobs, 3 pages, exact sequence) |
| List responses: `items`, `page`, `page_size`, `total` | `JobPageResponse` | exact-body assertions in the search and listing tests |
| Employer listings include their own published and closed jobs | `list_by_employer` | `test_employers_list_their_own_jobs_including_closed` (another employer's job excluded), `test_employer_listing_is_paginated` |
| Job object fields; ISO 8601 timestamps with timezone | `JobResponse` (`AwareDatetime`, UTC) | `test_employer_creates_a_published_job` (exact field set, aware timestamps) |
| `201` on create, `200` on update and published-job details | Route status codes | the create, update and details tests |
| `401` / `403` / `404` / `422`; no sensitive information in errors | `api/errors.py`; the frontend shows its own messages | status and body assertions; `jobsApi.test.ts` "explains HTTP …" |
| A page with the complete job description | *Job details* (`/jobs/:id`), line breaks kept | `JobDetailsPage.test.tsx` "shows the complete job description…" |
| Public users can find a job using search and filters (evaluation scenario) | *Job search* page | `JobSearchPage.test.tsx` "searches with keywords and filters…" |
| Frontend pages 1, 2, 5 and 6 (listings and search, details, employer dashboard, create/edit form) | `src/pages/*` | page tests and axe-core checks (`accessibility.test.tsx`) |
| Job events for other services (architecture) | Outbox + `events/catalog.py` | `test_creation_records_a_job_created_event`, `test_closing_hides_the_job_and_emits_job_closed`, `test_a_closed_job_can_be_published_again`, `test_versions_increase_with_every_change`, `test_updates_without_changes_emit_no_event` |

### Frontend quality requirements (UI-01 … UI-13) for the M3 pages

| Requirement | How M3 addresses it | Verification |
| ----------- | ------------------- | ------------ |
| UI-01 Visual design, UI-02 Consistency | The existing tokens (colour, type scale, spacing, radii, shadows); cards, buttons, badges, alerts and empty states reused on every new page; one `PageHeader` and `BackLink` pattern | Token contrast tests; visual inspection deferred (section 4) |
| UI-03 Complete interfaces | All M3 workflows end-to-end in the UI; no placeholder content; no *Apply* button until M4 rather than a dead control | Page tests |
| UI-04 Responsive | Single-column layouts that become two columns (cards, form fields) or a sidebar (details) at wider breakpoints; header navigation wraps; pagination collapses below 40 rem; long words wrap | CSS reviewed; viewport checks at 320/375/768/1280 px deferred (jsdom has no layout) |
| UI-05 Navigation and usability | Main navigation by role, back links to the originating list, URL-based search state, confirmations after saving, inline close confirmation | Page tests |
| UI-06 States | Loading, empty, no results, past the end, validation, error with *Try again*, and success on every page; messages without technical details | Page tests |
| UI-07 Accessibility | Landmarks, labelled fields and groups, `aria-describedby` hints/errors/counter, `aria-current` in navigation and pagination, `aria-expanded` on *Close job*, live result counts, focus moved to the results heading on page change and to the confirmation when closing, status as icon + text | axe-core on 11 new page states; focus and name assertions in page tests; screen-reader checks deferred |
| UI-08 Components, UI-09 Separation of concerns | API client, types, hooks, feature components, generic UI components, pages and CSS Modules kept apart; business rules stay in the Jobs service (the UI mirrors them only for feedback) | Code structure; lint |
| UI-10 Styling | CSS Modules + tokens; no new libraries | — |
| UI-11 Code quality | Strict TypeScript, typescript-eslint strict, react-hooks 7, jsx-a11y strict | `npm run lint`, `tsc -b` |
| UI-12 Preservation | M1/M2 tests kept; the status view moved to `/status` with its tests | Full suite |
| UI-13 Verification | Automated tests listed in section 3; manual procedure (README steps 16–25) | Section 3; manual steps deferred |

## 3. Verification performed in the development sandbox

All commands were run on macOS with Python 3.12.14, Node 26.5.1 and npm 11.17.

| # | Command | Result |
| - | ------- | ------ |
| 1 | `scripts/run-checks.sh` (all Python components, `npm ci`, frontend checks and build, Compose validation) | **Exit 0**, "All checks passed" |
| 2 | `ruff check .` and `ruff format --check .` in each Python component | All checks passed / all files formatted |
| 3 | `mypy` (strict, pydantic plugin) | No issues (identity 50, jobs 46, applications 43, gateway 13 source files) |
| 4 | `pytest -q` — identity | **107 passed** (unchanged) |
| 5 | `pytest -q` — jobs | **128 passed** (M2: 43) |
| 6 | `pytest -q` — applications | **48 passed** (unchanged) |
| 7 | `pytest -q` — gateway | **27 passed** (unchanged) |
| 8 | All Python suites with `-W error::DeprecationWarning` | Same results |
| 9 | `npm run lint` | No problems |
| 10 | `npm run format:check` | All files formatted |
| 11 | `npm test` | **289 passed** (27 files; M2: 149), no React warnings in the output |
| 12 | `npm run build` (`tsc -b && vite build`) | Built: JS 384 kB (119 kB gzip), CSS 29 kB (5.6 kB gzip). `dist/index.html` has one external module script and no inline script or style; the bundle has no `eval`/`new Function` (compatible with the CSP) |
| 13 | `docker-compose --env-file .env.example config --quiet` | Exit 0 |

No dependencies were added or changed (Python requirements, `package.json` and `package-lock.json`
are untouched), so the M2 Linux-wheel check still applies.

Total automated tests: **599** (310 Python, 289 frontend), all passing. M2 had 374.

**Independent review.** A separate reviewer read the M3 changes and ran the suites, without
starting containers, databases or browsers. It found no high- or medium-severity defect. It
reported five low-severity points; four were fixed with regression tests, and one was resolved by
correcting the documentation:

- **NUL characters (fixed).** Text containing `\u0000` passed validation, and PostgreSQL would
  have rejected it at insert or query time with an unmapped error (`500`). Every job text field and
  both text filters now reject NUL with `422` (new cases in `test_creation_rejects_invalid_fields`,
  `test_updates_are_validated`, `test_search_rejects_invalid_parameters`).
- **Over-long search text in the URL (fixed).** A shared link with more than 200 characters in `q`
  or `location` produced a `422` that *Try again* could not resolve, with a message about
  "highlighted fields". The frontend now shortens such values to the API limit, and a rejected
  search shows a search-specific message (`jobNavigation.test.ts`, `jobsApi.test.ts`,
  `JobSearchPage.test.tsx`).
- **Focus lost after *Try again*, *Clear search* and *Go to the first page* (fixed).** These
  controls disappear when activated. Focus now moves to the results or list heading, or on the
  details and edit pages to the main landmark (`JobSearchPage.test.tsx`, `EmployerJobsPage.test.tsx`,
  `JobDetailsPage.test.tsx`).
- **Saved-job confirmation repeated (fixed).** "Job published" / "Changes saved" travelled in the
  history state and reappeared after a reload or Back/Forward. The dashboard now keeps the notice
  in component state and replaces the history entry without it (`JobFormPages.test.tsx`).
- **`PATCH` reveals that a closed job exists (documentation corrected).** Another employer's
  `PATCH` returns `403` for any existing job and `404` for an unknown id, while `GET` hides closed
  jobs with `404`. `403` is kept because the SRS requires it for insufficient permissions, and ids are
  sequential anyway; the README rationale was reworded accordingly.

The reviewer also noted that `page_size` above 100 returned `422`, although the SRS calls every
positive page size valid. To match the SRS literally, the cap was removed: any page size up to
2³¹−1 is accepted (`test_any_positive_page_size_is_accepted`).

The reviewer checked and found correct: authorization and ownership (including that `employer_id`
cannot be changed through `PATCH`), validation limits counted in code points, search semantics and
wildcard escaping, ordering and pagination, UTC timestamps, the event payload against the
Applications contract, transactional outbox writes and version increments, request races and
state resets in the frontend, open-redirect safety of back links, and labels and ARIA.

## 4. Deferred to external evaluation

Runtime verification is delegated to the external evaluation runner. These checks were **not** run
here (no containers, databases or browsers were started):

- `docker compose up -d --build --wait`, then the job endpoints end to end through nginx → gateway →
  Jobs with PostgreSQL: `ILIKE`-equivalent matching (`lower(...) LIKE lower(...)` with the escape
  character) including non-ASCII letters, ordering and pagination on PostgreSQL, `SELECT … FOR
  UPDATE` under concurrent updates, `503` while `jobs-db` is stopped, and recovery.
- Delivery of `job.created` / `job.updated` / `job.closed` through RabbitMQ to the Applications read
  model (`job_snapshots`), including after a broker or consumer restart.
- Persistence of jobs across `docker compose restart jobs` and `down`/`up` (named volume).
- Browser checks: README smoke-test steps 16–25 (and the updated steps 1–5); layouts at
  320 / 375 / 768 / 1280 px; keyboard-only use; screen-reader announcements of the result count,
  the close confirmation and saved-change messages; visual quality and consistency of the new pages.

## 5. Technical decisions

The rationale is in the README (*Job postings and search*, *Frontend*, *Technical decisions*).

- **Rules in the service layer.** Endpoints only authenticate; `JobService` enforces "employers
  only" and "owner only" (architecture §6). The M2 role-guard dependencies in Jobs were replaced by
  these rules.
- **Closed jobs are `404` for non-owners**, so their existence is not revealed, while owners can
  still open and edit them.
- **Reopening allowed.** `status` is editable in both directions; reopening emits `job.updated`.
- **Partial updates with change detection.** Only real changes increment `version` and emit an
  event; `{}` is a valid no-op. The row lock keeps `version` gap-free under concurrency.
- **Search semantics.** Case-insensitive, escaped substring matching; AND-combined filters; blank
  parameters ignored; any positive `page_size` (as the SRS defines); total ordering by
  `created_at DESC, id DESC`.
- **Frontend.** The search criteria live in the URL. One `useResource` hook loads data (derived
  loading state, aborts, retry), and `useAccessToken` ends the session on `401`. The search form
  re-synchronises with the URL without remounting, so keyboard focus is kept. Pagination links keep
  the scroll position and move focus to the list heading. Status badges use icon + text. The edit
  form sends all fields and the status, and the API ignores unchanged values.
- **Home page.** The SRS's "public job listings and search" page is the home page; the M1 platform
  status view moved to `/status`.

## 6. Known limitations

- Substring search with a leading wildcard cannot use a B-tree index, so search scans the published
  jobs. This is fine for the expected data volume; large datasets would need trigram or full-text
  indexes.
- The total count and the page items are read by two queries without a shared snapshot. While jobs
  are being created concurrently, `total` can briefly disagree with the items; with unchanged data
  pagination is exact (SRS condition).
- There is no optimistic-concurrency check (`version` is not exposed): if the same employer edits a
  job in two tabs, the later save wins.
- The unit tests run on SQLite, whose `lower()` folds only ASCII letters; case-insensitive matching of
  non-ASCII text is therefore verified only on PostgreSQL (deferred, section 4).
- Another employer's `PATCH` returns `403` for an existing (even closed) job and `404` for an
  unknown id, so it can tell whether an id exists. This follows the SRS status codes; ids are
  sequential in any case.
- Any positive `page_size` is accepted (SRS). A very large value makes a single response contain
  every matching job.
- The job search page keeps the same document title for every search.
- jsdom does not compute layout or media queries, so responsive behaviour is covered only by the
  manual procedure.
- No *Apply* action and no applicant counts yet: these belong to M4 and M5.

## 7. Unmet criteria

None known within the M3 scope. Section 4 lists the runtime and browser checks that are deferred to
external evaluation. The SRS criterion "existing applications remain stored after closing a job" is
satisfied by construction but can only be demonstrated end to end once applications exist (M4/M5).
