# M4 — Applications and review: implementation and verification record

- **Date:** 2026-12-23
- **Specifications:** `docs/SRS.md` (v1.0), `docs/architecture-microservices.md` (v1.0)
- **Goal:** candidate application submission, duplicate prevention, candidate application tracking,
  employer applicant listings and application status updates; the corresponding frontend
  interfaces; verified validation, role-based authorization, resource ownership, data integrity and
  the retention of applications when jobs are closed. M1–M3 workflows must keep working.

## 1. Scope delivered

| Area | Delivered in M4 |
| ---- | --------------- |
| Applications service API | `POST /api/jobs/{id}/applications` (201), `GET /api/me/applications` (the candidate's own applications with `job_title`, `company_name`, `job_status`; optional `job_id` filter), `GET /api/jobs/{id}/applications` (the owner's applicants with `candidate_email`), `PATCH /api/applications/{id}/status` (200). Layered as `api/applications.py` → `services/applications.py` → `repositories/applications.py` and `repositories/read_models.py`, with `schemas/applications.py` (validation, responses), `domain.py` (limits, value types) and `clock.py`. |
| Authorization | Endpoints only authenticate (`CurrentPrincipal`, `401` with `WWW-Authenticate`). `ApplicationService` enforces the rules: only candidates apply and list their applications; only employers list applicants and change statuses, and only for jobs whose snapshot names them as `employer_id`. Violations map to `403` with fixed messages. The M2 probe-only role guards (`require_role`, `CandidatePrincipal`, `EmployerPrincipal`) were removed, as in Jobs during M3. |
| Validation | Cover letter 20–1,000 characters after trimming (code points), no NUL; résumé URL optional (`null`/omitted), otherwise an absolute `http(s)` URL with a host, ≤ 2,048 characters, without whitespace or control characters, stored as entered; status one of `Submitted`, `Reviewed`, `Rejected`; ids positive BIGINT values; `page`/`page_size` as in the job lists; `job_id` filter positive. `422` bodies never echo input. |
| Data integrity | Unique `(job_id, candidate_id)` and the foreign key `applications.job_id → job_snapshots.job_id` (both from the M1 schema). Duplicate check before inserting plus the constraint as the guarantee under concurrency (both `409`). The job snapshot is read `FOR SHARE` during a submission, status updates lock the application row `FOR UPDATE`. No delete or replace routes. |
| Retention | Closing a job only updates its snapshot. Applications remain stored, listed for the candidate (with `job_status: "Closed"`) and the employer, and can still be reviewed. |
| Eventual consistency | *Identity, Jobs:* `OutboxRelay.flush()` — after committing a change the request wakes the relay and waits (≤ `OUTBOX_FLUSH_TIMEOUT_SECONDS`, 2 s; skipped while the relay is backing off, and after a timed-out flush until the stuck cycle ends) until the event is confirmed by the broker. *Applications:* the consumer applies deliveries one at a time in arrival order; `DeliveryTracker` — the consumer reports deliveries waiting or being applied, and a request first waits (≤ `READ_MODEL_WAIT_SECONDS`, 2 s; free when idle) until every delivery received before it has been applied. Details in the README section *Eventual consistency*. |
| Events | Applications publishes no events (no consumer exists in SRS v1.0). Jobs and Identity events are unchanged. |
| Database | No migration needed: the M1 schema already has `applications`, the constraints, `ix_applications_candidate_id`, and the read models `job_snapshots` and `user_snapshots`. |
| Gateway | Unchanged. It already routed `/api/jobs/{id}/applications`, `/api/me/applications` and `/api/applications/**` to Applications, and its tests cover these paths. |
| Frontend | *Apply* panel on *Job details* (guest prompt, application form, existing application, success, duplicate and closed-job outcomes, employer notes), *My applications* (`/applications`, candidates), *Applicants* (`/employer/jobs/:jobId/applications`, the job's owner) with per-application status forms, an *Applicants* link on each employer job card and on the owner's job page, "My applications" in the candidate navigation. New: `applicationsApi` client with its types, application validation mirroring the backend, `ApplicationStatusBadge`, `ResumeLink`, `ApplicationForm`, `ApplicationStatusForm`, the shared `PaginatedList`, `Panel` and `FormattedDate` components, shared list-page styles (the employer dashboard now uses them), `parse.ts` helpers shared by both API clients. |
| Documentation | README: milestone status, *Eventual consistency*, *Applications and review* (endpoints, messages, object, fields, behaviour, examples), configuration rows, authorization paragraph, frontend scope and structure, test coverage, smoke-test steps 26–35, technical decisions. This record. |

## 2. SRS traceability

Test names refer to `services/applications/tests/test_applications_api.py` unless a file is given.
Frontend tests are in `frontend/src`.

| SRS requirement | Implementation | Evidence (automated) |
| --------------- | -------------- | -------------------- |
| Authenticated candidates can apply for published jobs | `ApplicationService.submit`; *Apply* panel on *Job details* | `test_candidate_applies_for_a_published_job` (exact body, stored row), `test_candidates_apply_independently_and_to_several_jobs`; `JobDetailsPage.test.tsx` "submits an application and shows its status" |
| Application contents: job and candidate reference, cover letter 20–1,000, optional résumé URL, submission timestamp, status | `Application` model; `ApplicationCreateRequest`; `applicationValidation.ts` | `test_candidate_applies_for_a_published_job`, `test_the_resume_url_is_optional[omitted/null]`, `test_boundary_lengths_are_accepted`, `test_valid_resume_urls_are_stored_as_entered`; `applicationValidation.test.ts` |
| A supplied résumé URL must be an absolute HTTP(S) URL; omitted or null permitted | `_validate_resume_url`; `isHttpUrl` | `test_invalid_submissions_are_rejected` (21 cases: no scheme, relative, `ftp`, `javascript:`, no host, spaces, NUL, an invisible format character, too long, empty, wrong types, and cover-letter cases); `applicationValidation.test.ts` "requires an absolute http(s) address with a host", "refuses the invisible character %j, as the API does" |
| Candidates can apply only to published jobs; submission to an existing closed job returns 409 | `JobClosedError` → `409` (`code: "job_closed"`); unknown job → `404` | `test_a_closed_job_no_longer_accepts_applications` (nothing stored), `test_a_republished_job_accepts_applications_again`, `test_applying_for_an_unknown_job_returns_404`; `test_application_service.py::test_submission_waits_for_a_job_closure_that_is_being_applied`; `JobDetailsPage.test.tsx` "explains a job_closed conflict" |
| A candidate cannot apply twice for the same job (409) | Check + unique constraint → `DuplicateApplicationError` | `test_a_candidate_cannot_apply_twice_for_the_same_job` (one row), `test_applying_again_to_a_closed_job_reports_the_existing_application`; `test_application_service.py::test_a_concurrent_duplicate_is_rejected_by_the_unique_constraint`; `JobDetailsPage.test.tsx` "shows an existing application instead of the form", "explains a duplicate_application conflict" |
| Employers cannot submit applications | `CandidateRequiredError` → `403`; the panel shows employers a note instead of the form | `test_employers_cannot_apply` (nothing stored); `JobDetailsPage.test.tsx` "explains to other employers that only candidates can apply", "links the owning employer to the applicants instead" |
| The application is saved in PostgreSQL; initial status Submitted | `applications` table in `applications-db`; `submit` sets `Submitted` | `test_candidate_applies_for_a_published_job` (row read back); PostgreSQL runtime deferred (section 4) |
| Invalid submissions display an appropriate error | Sanitised `422`; client validation with focus on the first problem; server field errors mapped to the form | `test_invalid_submissions_are_rejected`, `test_a_request_without_a_json_body_is_rejected`, `test_validation_errors_do_not_echo_submitted_values`, `test_invalid_job_ids_are_rejected`; `JobDetailsPage.test.tsx` "validates the application in the browser before sending it", "shows the fields the API rejects"; `applicationsApi.test.ts` "maps rejected fields to the form fields" |
| Candidates can view their own applications with job title, submission date and current status | `list_own`; *My applications* | `test_candidates_see_their_own_applications_newest_first`, `test_candidates_without_applications_get_an_empty_page`, `test_listings_follow_job_changes`; `MyApplicationsPage.test.tsx` "lists the candidate’s applications with job, date and status" |
| Users cannot access another candidate's private applications | The candidate is always the token subject; no endpoint takes a candidate id; applicant lists only for the job owner | `test_candidates_see_their_own_applications_newest_first` (another candidate's application excluded), `test_only_candidates_have_an_application_list`, `test_only_the_owner_sees_a_jobs_applicants` |
| Employers can view applications for jobs they own, with the applicant's email, cover letter and optional résumé link | `list_for_job` (outer join to `user_snapshots`); *Applicants* page | `test_the_owner_sees_the_applicants_of_a_job`, `test_applicant_listings_are_paginated`, `test_a_job_without_applications_has_an_empty_applicant_list`, `test_the_email_is_null_until_the_account_is_replicated`, `test_listing_applicants_of_an_unknown_job_returns_404`; `JobApplicantsPage.test.tsx` "shows each applicant’s email, cover letter, résumé link and status", "explains a missing email while the account is not yet replicated" |
| Employers can update statuses to Submitted, Reviewed, Rejected (200, updated object) | `update_status`; `ApplicationStatusForm` | `test_the_owner_updates_an_application_status` (every transition), `test_setting_the_current_status_changes_nothing`, `test_invalid_statuses_are_rejected`, `test_updating_an_unknown_application_returns_404`, `test_invalid_application_ids_are_rejected`; `JobApplicantsPage.test.tsx` "updates an application status", "does not send a status that has not changed", "explains a failed status update and keeps the previous status" |
| Only the employer owning the job can update its applications; candidates cannot modify statuses | `EmployerRequiredError`, `NotJobOwnerError` → `403` | `test_only_the_job_owner_updates_statuses` (candidate, other employer, anonymous; status unchanged); `JobApplicantsPage.test.tsx` "does not show another employer’s applicants"; `routes.test.tsx` "shows %s only to %s accounts" |
| A candidate can see the updated status (evaluation scenario) | Both lists read the same row | `test_the_candidate_sees_the_updated_status` |
| Existing applications remain stored after closing a job | `job.closed` only updates the snapshot | `test_applications_remain_after_the_job_is_closed` (both lists, status update still possible); `JobApplicantsPage.test.tsx` "keeps the applications of a closed job available for review" |
| Unique application per (job_id, candidate_id); foreign-key integrity; ownership checked by the backend | M1 schema constraints; snapshot existence checked before insert; ownership from `job_snapshots.employer_id` | `test_migrations.py::test_migrations_enforce_application_constraints` (unique constraint, foreign key, status check in the PostgreSQL DDL), `test_models.py::test_candidate_cannot_apply_twice_to_the_same_job`; the duplicate and ownership tests above. The foreign key itself is exercised only on PostgreSQL (section 6). |
| Applications cannot be deleted (no route in the SRS) | No `DELETE`/`PUT` | `test_applications_cannot_be_deleted_or_replaced` (`405`, row unchanged) |
| Unauthenticated requests rejected | `CurrentPrincipal` → `401` | `test_applying_requires_authentication` (anonymous, invalid token), `test_access.py`; `routes.test.tsx` "sends guests from %s to the sign-in page" |
| List responses: `items`, `page`, `page_size`, `total`; 10 per page by default; invalid values `422`; no gaps or duplicates | `PageParams`, order `created_at DESC, id DESC` | `test_candidate_listings_are_paginated_without_gaps_or_overlaps`, `test_applicant_listings_are_paginated`, `test_invalid_listing_parameters_are_rejected` (8 cases) |
| Candidate listings contain `job_title`; employer listings contain `candidate_email` | `CandidateApplicationResponse`, `ApplicantResponse` | exact-body assertions in the listing tests |
| ISO 8601 timestamps with timezone | `AwareDatetime`, UTC | `test_candidate_applies_for_a_published_job` |
| `401` / `403` / `404` / `409` / `422` / `503`; no sensitive information | `api/errors.py`; the frontend shows its own messages | status and body assertions; `test_database_outage_returns_503`; `applicationsApi.test.ts` (HTTP status mapping) |
| A candidate can submit an application; a duplicate is rejected; an employer views applicants and marks one Reviewed; a closed job no longer accepts applications (evaluation scenarios) | All of the above | the tests above; end to end through Docker Compose deferred (section 4) |
| Frontend pages 3 (details with apply), 4 (candidate applications dashboard) and 7 (employer applicant review) | `JobDetailsPage`, `MyApplicationsPage`, `JobApplicantsPage` | page tests; axe-core (`accessibility.test.tsx`, 5 new states) |
| Data owned by another service stored as identifiers; no synchronous calls (architecture) | Read models fed by events; local token verification | `test_consumer.py`, `test_event_processing.py` (M1), the `Replication` helper in the API tests feeds real events through `EventProcessor` |

### Frontend quality requirements (UI-01 … UI-13) for the M4 pages

| Requirement | How M4 addresses it | Verification |
| ----------- | ------------------- | ------------ |
| UI-01 Visual design, UI-02 Consistency | Existing tokens; the three dashboards share `PaginatedList` and the list-page styles; job details uses `Panel` for each section; application status badges (icon + text, new `info` tone) match the job badges; the same `PageHeader`/`BackLink`/`Alert` patterns | Token contrast tests; visual inspection deferred (section 4) |
| UI-03 Complete interfaces | Every M4 workflow works in the UI: apply, see the existing application, track applications, list applicants, change status; the M3 "no Apply button until M4" gap is closed | Page tests |
| UI-04 Responsive | Single-column lists; the job details sidebar (overview and *Apply* panel) stacks under the description below 64 rem; the status form row wraps; long URLs and emails break | CSS reviewed; viewport checks at 320/375/768/1280 px deferred (jsdom has no layout) |
| UI-05 Navigation and usability | Candidate navigation entry; *Applicants* links from the dashboard and the job page; back links to the originating list; sign-in prompt that returns to the job; confirmations after applying and saving a status | Page and routes tests |
| UI-06 States | Loading, empty, past the end, validation, duplicate, closed job, success, error with *Try again*, missing replicated email, closed-job notice | Page tests |
| UI-07 Accessibility | Labelled fields with hints, counters and errors (`aria-describedby`); focus to the first invalid field, to the outcome heading after submitting, to the list heading after paging; live regions for status changes; external résumé links announced as opening a new tab; per-applicant accessible names for status controls | axe-core on 5 new page states; focus and name assertions in page tests; screen-reader checks deferred |
| UI-08 Components, UI-09 Separation of concerns | API client, types, validation, feature components, generic UI components, pages and CSS Modules kept apart; rules stay in the Applications service (the UI mirrors them only for feedback) | Code structure; lint |
| UI-10 Styling | CSS Modules + tokens; no new libraries | — |
| UI-11 Code quality | Strict TypeScript, typescript-eslint strict, react-hooks 7, jsx-a11y strict | `npm run lint`, `tsc -b` |
| UI-12 Preservation | M1–M3 tests kept (the employer dashboard and job details tests extended, the candidate-navigation test updated for the new link) | Full suite |
| UI-13 Verification | Automated tests listed in section 3; manual procedure (README steps 26–35) | Section 3; manual steps deferred |

## 3. Verification performed in the development sandbox

All commands were run on macOS with Python 3.12.14, Node 26.5.1 and npm 11.17.

| # | Command | Result |
| - | ------- | ------ |
| 1 | `scripts/run-checks.sh` (all Python components, `npm ci`, frontend checks and build, Compose validation) | **Exit 0**, "All checks passed" |
| 2 | `ruff check .` and `ruff format --check .` in each Python component | All checks passed / all files formatted |
| 3 | `mypy` (strict, pydantic plugin) | No issues (identity 50, jobs 47, applications 52, gateway 13 source files) |
| 4 | `pytest -q` — identity | **112 passed** (M3: 107) |
| 5 | `pytest -q` — jobs | **134 passed** (M3: 128) |
| 6 | `pytest -q` — applications | **138 passed** (M3: 48) |
| 7 | `pytest -q` — gateway | **27 passed** (unchanged) |
| 8 | `npm run lint` | No problems |
| 9 | `npm run format:check` | All files formatted |
| 10 | `npm test` | **384 passed** (31 files; M3: 289) |
| 11 | `npm run build` (`tsc -b && vite build`) | Built: JS 403 kB (123 kB gzip), CSS 32 kB (6.0 kB gzip) |
| 12 | `docker-compose --env-file .env.example config --quiet` | Exit 0 (warning that `~/.docker/config.json` cannot be read in the sandbox) |

No dependencies were added or changed (Python requirements, `package.json` and `package-lock.json`
are untouched).

Total automated tests: **795** (411 Python, 384 frontend), all passing. M3 had 599.

**Independent review.** See section 8.

## 4. Deferred to external evaluation

Runtime verification is delegated to the external evaluation runner. These checks were **not** run
here (no containers, databases or browsers were started):

- `docker compose up -d --build --wait`, then the application endpoints end to end through nginx →
  gateway → Applications with PostgreSQL: the unique constraint and the foreign key on PostgreSQL,
  `SELECT … FOR SHARE` on the job snapshot against a concurrent `job.closed`, `SELECT … FOR UPDATE`
  under concurrent status updates, `503` while `applications-db` is stopped, and recovery. A simple
  check of the duplicate race on PostgreSQL (the unique violation is answered `409`, not `500`):

  ```sh
  # C_TOKEN: a candidate's access token; 7: a published job the candidate has not applied for
  for i in 1 2 3; do
    curl -s -o /dev/null -w '%{http_code}\n' -X POST http://localhost:8000/api/jobs/7/applications \
      -H "Authorization: Bearer $C_TOKEN" -H 'Content-Type: application/json' \
      -d '{"cover_letter": "I would like to apply for this position."}' &
  done; wait   # expected: one 201 and two 409
  ```
- Replication through RabbitMQ with real timing: the outbox flush in Jobs and Identity (event
  confirmed before the response), the consumer catch-up in Applications, and behaviour while the
  broker or consumer is restarting.
- Persistence of applications across `docker compose restart applications` and `down`/`up`
  (evaluation scenario "the application remains available after restarting the backend").
- Browser checks: README smoke-test steps 26–35; layouts at 320 / 375 / 768 / 1280 px;
  keyboard-only use; screen-reader announcements of the application outcome and status changes;
  visual quality and consistency of the new pages.

## 5. Technical decisions

The rationale is in the README (*Eventual consistency*, *Applications and review*, *Frontend*,
*Technical decisions*).

- **Rules in the service layer.** Endpoints only authenticate; `ApplicationService` enforces roles
  and job ownership, using the job snapshot's `employer_id` (architecture §6). The M2 role guards
  were removed from Applications.
- **Bounded consistency measures instead of synchronous calls.** The relay flush (Identity, Jobs)
  and the read-model catch-up (Applications) shrink the replication window that a client can observe,
  without coupling the services at request time. Both are best effort and time-limited.
- **Sequential event processing in Applications.** The client library runs every delivery as its
  own task (up to the prefetch count of 10). The consumer now applies them one at a time in arrival
  order, so two events about a new job no longer race to insert its snapshot (the loser used to be
  retried 5 s later). The retry delay of a failed delivery is spent outside this lock.
- **Duplicate before closed.** Applying again to a job that has meanwhile closed reports the
  existing application (`409 duplicate_application`), which is more useful to the candidate.
- **Machine-readable `code` on both `409` responses.** The SRS uses `409` for both cases; the code
  lets the frontend explain each without parsing messages.
- **Optional `job_id` filter on `GET /api/me/applications`.** Lets the job page show an existing
  application without loading all of them; without the filter the endpoint behaves as specified.
- **Unrestricted status changes; closed jobs remain reviewable.** The SRS defines no workflow;
  setting the current status is a no-op that keeps `updated_at`.
- **Applicant email by outer join.** An application never disappears from the employer's list
  because an account event is late; `candidate_email` is `null` until it arrives.
- **Résumé link validated strictly and stored as entered;** only `http(s)` links are rendered, with
  `rel="noopener noreferrer"`.
- **Frontend.** One `PaginatedList` for the three dashboards, a shared `Panel` on job details, and an
  `ApplyPanel` whose state follows the candidate's existing application. Status changes are saved per
  application with an explicit *Save status* button (no change on select), and an unchanged status
  is not sent.

## 6. Known limitations

- **Replication windows remain.** The consistency measures are bounded (2 s each) and best effort:
  - while the broker is unreachable, or a flush times out, changes in Jobs and Identity are published
    later by the relay's retries;
  - an event that is published but not yet delivered to the consumer is not known to the catch-up;
  - in these windows an application to a job whose `job.created` has not arrived is answered `404`,
    a closure that has not arrived does not block an application, the employer's applicant list for
    such a job is also `404`, and an applicant's email is `null` until `user.registered` arrives.
- **SQLite in the unit tests.** SQLite ignores `FOR SHARE`/`FOR UPDATE` and the test engine does not
  enforce foreign keys. The concurrent-duplicate and concurrent-closure paths are tested by forcing
  the interleaving (monkeypatched check, tracker), but the locks themselves and the foreign key are
  verified only on PostgreSQL (deferred, section 4).
- **One delivery at a time.** Sequential processing caps the consumer's throughput at one
  event per database transaction, which is ample for this platform. A delivery that fails is
  retried after 5 s without blocking the others, so retried events can still be applied out of
  order; the version guard keeps the snapshots correct.
- **The catch-up is per process.** It covers deliveries received by the consumer in the same
  Applications process, which is the deployed topology (one replica). Several replicas would need a
  shared mechanism.
- **Total and items are read by two queries** without a shared snapshot, as in M3.
- **No optimistic concurrency** on status updates: when two people review the same application at
  once, the later save wins (the page shows the status it saved).
- **No notifications or status history.** Candidates see the current status only (SRS scope).
- **The candidate dashboard lists closed jobs without a link** to the job, because their details
  page is `404` for everyone but the owner.
- jsdom does not compute layout or media queries, so responsive behaviour is covered only by the
  manual procedure.

## 7. Unmet criteria

None known within the M4 scope. Section 4 lists the runtime and browser checks that are deferred to
external evaluation, including the PostgreSQL-specific locking and foreign-key behaviour and the
replication timing through RabbitMQ.

## 8. Independent review

A separate reviewer read the M4 changes and ran the suites, without starting containers, databases
or browsers. It found no high-severity defect. It reported two medium and four low findings:

- **Missing M4 record (medium, fixed).** The README linked to this record before it was written;
  the eventual-consistency limitations it refers to are in section 6.
- **A failed delivery slowed every request by 2 s (medium, fixed).** The tracker covered the whole
  message handling, including the 5 s wait before a failed delivery is requeued, so each request
  waited the full catch-up timeout for a delivery that could not change anything; a message failing
  repeatedly would have slowed requests indefinitely. Only waiting for and running the processing
  are tracked now (`test_failed_deliveries_waiting_for_redelivery_are_not_tracked`). The reviewer's
  scenario also showed that deliveries were processed concurrently, so `job.created` and a following
  event for the same job could race to insert the snapshot; the consumer now applies deliveries one
  at a time in arrival order (`test_deliveries_are_applied_one_at_a_time_in_arrival_order`).
- **The README overstated when the flush wait is skipped (low, fixed).** Right after the broker
  becomes unresponsive, a publishing cycle can run up to the 10 s publishing timeout before it fails,
  and every request in that time would have waited the full 2 s. A timed-out flush now makes later
  flushes return at once until that cycle ends, and the README describes the behaviour exactly
  (`test_flush_gives_up_after_its_timeout_and_the_event_is_published_later`, extended, in Jobs and
  Identity).
- **Timestamp examples (low, fixed).** The API writes UTC timestamps with the `Z` suffix; the README
  examples showed `+00:00`. The job and application examples were corrected (both forms are ISO 8601
  with a timezone, as the SRS requires).
- **Concurrency not tested on PostgreSQL (low, documented).** The unit tests run on SQLite, where
  `FOR SHARE` has no effect and the duplicate race is simulated. Running PostgreSQL is outside the
  sandbox boundaries; the check is listed in section 4 with a reproducible command, and the gap in
  section 6.
- **Client accepted résumé links with invisible characters (low, fixed).** The browser check refused
  whitespace and control characters, but not format characters such as U+202E, which the API
  rejects. Both now refuse the same characters (`applicationValidation.test.ts`, new
  `format-character` case in `test_invalid_submissions_are_rejected`).

The reviewer checked and found correct: status codes and their order (`401` before validation,
role before ownership), the duplicate check and unique-constraint handling, closed-job rejection and
the absence of a deadlock between the `FOR SHARE` read and the consumer's `FOR UPDATE`, retention and
permissions, response fields and pagination, validation on client and server, the flush and
tracker synchronisation (no lost wake-ups, bounded waits, cancellation), safe rendering of résumé
links, back-link handling, role-gated routes and navigation, and the accessibility of the new forms.
