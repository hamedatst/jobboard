# M4 — Applications and review

- **Specifications:** `docs/SRS.md` v1.0, `docs/architecture-modular-monolith.md` v1.0
- **Date:** 2026-12-24
- **Base commit:** `f4537c8` (M3 round 0)

## Scope

Candidates apply for published jobs with a cover letter and an optional résumé link, and
follow the status of their applications. Employers list the applicants of their own jobs
and set each application's status to Submitted, Reviewed or Rejected. A candidate cannot
apply twice for the same job, and closing a job keeps its applications. This milestone
covers the backend `applications` module, its migration, the job and user lookups it
needs in the public interfaces of `jobs` and `identity`, and the frontend interfaces:
applying on the job details page, the candidate applications dashboard and the
applicants list of each employer-owned job. Validation, role-based authorization,
resource ownership, data integrity and retention after closing are enforced by the
backend and verified by automated tests.

## Delivered

| Area | Result |
| --- | --- |
| Backend: `applications` module | Layers `api.py`/`schemas.py` → `service.py` → `repository.py`/`models.py`, plus `domain.py` (plain frozen data types `Application`, `ApplicationSubmission`, `CandidateApplication`, `Applicant`, `JobSummary`; `ApplicationStatus`; errors `CandidateRoleRequiredError` 403, `EmployerRoleRequiredError` 403, `NotJobOwnerError` 403, `ApplicationNotFoundError` 404, `JobClosedError` 409, `DuplicateApplicationError` 409). Public interface `applications/public.py`: `ApplicationStatus`, `router`. |
| Endpoints | `POST /api/jobs/{id}/applications` (201), `GET /api/me/applications` (optional `job_id`), `GET /api/jobs/{id}/applications`, `PATCH /api/applications/{id}/status`. Contract and rules in the README ("Applications and review"). |
| Authorization, ownership, state | `ApplicationService.check_can_apply` (403 non-candidate → 404 job → 409 closed → 409 duplicate), `get_owned_job` (403 role → 404 → 403 not owner), `get_reviewable_application` (403 role → 404 application → 403 not owner); invoked from request dependencies, so they precede body validation (422). |
| Validation | Cover letter 20–1,000 characters after trimming; `resume_url` optional (`null`/omitted), otherwise an absolute `http://`/`https://` URL (Pydantic `HttpUrl`, explicit prefix, no whitespace) of at most 2,048 characters, stored as given; status one of the three values; `job_id` filter 1…2³¹−1; server-controlled fields ignored; 422 responses never echo input. |
| Data integrity | Migration `b5d8e3f0a2c6`: table `applications` with foreign keys to `jobs` and `users` (no cascades), unique constraint `uq_applications_job_id_candidate_id`, check constraint `ck_applications_status`, `status` default `Submitted`, `created_at`/`updated_at` (`updated_at` refreshed on update), indexes `(candidate_id, created_at)` and `(job_id, created_at)`. A unique-constraint violation from a concurrent duplicate is mapped to 409. |
| Retention | Closing a job only changes its status; applications stay in both lists (`job_status: "Closed"` for the candidate) and remain reviewable. Jobs and users cannot be deleted while referenced (foreign keys). |
| `jobs` public interface | Added `JobDirectory` (`get` → `JobNotFoundError`, `get_many` in one `IN` query; any status) and `JobNotFoundError`; `JobRepository.get_many`. |
| `identity` public interface | Added `UserDirectory` (`get_many` in one query, for applicant email addresses); `UserRepository.get_many`. |
| Composition root | Registers `applications.public.router`; API version 0.4.0; `migrations/env.py` loads `applications.models`. |
| Frontend: API and logic | `src/types/application.ts`; `src/api/applications.ts` (typed endpoints, runtime decoding incl. nullable `resume_url`, field-error mapping); `src/applications/` (validation mirroring the backend, paths, status options, messages); `src/utils/url.ts` (`isHttpUrl`, shared by validation and résumé links). |
| Frontend: pages | Job details: `JobApplicationPanel` (guest prompt with login/register and return, candidate form or existing application, confirmation with focus, other-employer note) and "View applicants" for the owner. `/applications` ("My applications", candidates): `MyApplicationsPage` + `CandidateApplicationItem`. `/employer/jobs/:jobId/applications` (owning employer): `JobApplicantsPage` (load, 404/403 states) + `JobApplicantsView` (header, closed notice, list, status updates with live announcement) + `ApplicantItem`. Dashboard items gained "Applicants". |
| Frontend: navigation | Main navigation "My applications" for candidates; home page action "My applications" for candidates; job pages opened from the dashboards lead back to them ("Back to my applications", "Back to applicants"). |
| Frontend: reusable pieces | `StatusBadge` (text + tone + marker shape; `JobStatusBadge` now uses it), `ApplicationStatusBadge`, `ApplicationForm`, `ApplicationStatusForm`, `ApplicationDetails`/`ApplicationDates`, `ResumeLink`, `Panel` (titled card, now also used for the job description and summary); shared `cardList`/`messages` styles in `Page.module.css`. No new dependencies. |
| Tests | Backend: 378 tests (+121). Frontend: 321 tests (+76). See below. |
| Documentation | README (status, layout, URLs, migration history, "Applications and review", architecture: dependencies, public interfaces and cross-module reads, frontend pages and behaviour, testing, decisions, limitations); `docs/smoke-test.md` (60 automated checks, manual steps AP1–AP20, persistence of applications); this report. |
| Scripts | `scripts/smoke-test.sh` extended with 23 application checks through the frontend proxy. |

## Requirement coverage

| SRS requirement | Implementation | Verified by |
| --- | --- | --- |
| Authenticated candidates can apply for published jobs | `submit_application` + `ApplicationService.submit`; `JobApplicationPanel`/`ApplicationForm` | `test_application_submission.py`; `JobApplicationPanel.test.tsx`; smoke script |
| Application contains job, candidate, cover letter (20–1,000), optional résumé URL, submission timestamp, status | `ApplicationRecord`, `ApplicationResponse` (8 SRS fields) | `test_application_submission.py` (stored fields, boundaries 19/20/1000/1001, optional/`null` URL, 18 invalid URLs), `test_migrations.py` (DDL), `validation.test.ts`, `url.test.ts` |
| Candidates can apply only to published jobs; submission to an existing closed job returns 409 | `check_can_apply` | `test_application_submission.py` (closed → 409, also before validation; reopened → 201; missing → 404), `JobApplicationPanel.test.tsx` (job closed meanwhile), smoke script |
| A candidate cannot apply twice for the same job (409) | Service check + unique constraint + `IntegrityError` → 409 | `test_application_submission.py` (duplicate, duplicate after rejection, DB constraint, concurrent insert via the repository), `JobApplicationPanel.test.tsx` (existing application shown), smoke script |
| Employers cannot submit applications | `ensure_candidate` (403) | `test_application_submission.py` (three bodies incl. invalid), smoke script; employers see a note instead of a form (`JobApplicationPanel.test.tsx`) |
| The application is saved in PostgreSQL; initial status Submitted | Insert in the request transaction; DB default and response | `test_application_submission.py` (row in the database), offline PostgreSQL DDL; runtime on PostgreSQL deferred |
| Invalid submissions display an appropriate error | 422 with field locations; client validation; server errors on the fields; 409 messages above the form | `test_application_submission.py`, `JobApplicationPanel.test.tsx`, `applications.test.ts` |
| Candidates view their own applications with job title, submission date, current status | `GET /api/me/applications`; `MyApplicationsPage` | `test_application_tracking.py` (own only, fields, order, pagination, filter, status changes), `MyApplicationsPage.test.tsx` |
| Employers view applications for jobs they own, with applicant email, cover letter, optional résumé link | `GET /api/jobs/{id}/applications`; `JobApplicantsPage` | `test_application_review.py` (fields, order, pagination, other employer/candidate/anonymous refused, missing job), `JobApplicantsPage.test.tsx` |
| Employers update statuses to Submitted, Reviewed, Rejected; only the owning employer | `PATCH /api/applications/{id}/status`; `ApplicationStatusForm` | `test_application_review.py` (every status, repeated changes, `updated_at`, other fields unchanged, invalid statuses, other employer, missing application), `JobApplicantsPage.test.tsx`, smoke script |
| Candidates cannot modify application statuses | `ensure_employer` (403) | `test_application_review.py` (also for their own application), smoke script |
| Existing applications remain stored after closing a job (M3 requirement, now testable) | No deletion or cascade; lists include closed jobs | `test_application_review.py` (closed job: listed, updatable, row count), `test_application_tracking.py` (`job_status: "Closed"`), `MyApplicationsPage.test.tsx`, `JobApplicantsPage.test.tsx`, smoke script |
| Unique application per (job_id, candidate_id); foreign-key integrity; ownership checked by the backend | DB constraints; service checks | `test_application_submission.py` (unique, foreign keys, status check), `test_application_review.py` (job with applications cannot be deleted), `test_migrations.py` |
| Lists: items + pagination, newest first, default 10, invalid values 422 | `shared/pagination.py`, `created_at DESC, id DESC` | `test_application_tracking.py`, `test_application_review.py` |
| Evaluation scenarios: apply, duplicate rejected, employer views applicants and marks Reviewed, candidate sees the status, closed job rejects applications | Whole module | `test_application_review.py::test_complete_application_workflow`, smoke script; persistence across restarts deferred |
| Frontend pages 4 (candidate applications dashboard) and 7 (applicants list per employer-owned job); applying on page 2 | See "Delivered" | Page tests incl. axe-core audits; manual steps AP1–AP20 (deferred) |
| Modular monolith rules: `applications → identity, jobs` only through public interfaces; table ownership; layers | `JobDirectory`, `UserDirectory`; no access to `jobs`/`users` tables | `test_architecture.py` (31 tests: documented dependencies, public-interface imports, table ownership, layer rules, acyclic graph) |
| UI-01…UI-13 for the new interfaces | Shared components and tokens; loading, empty, validation, error and success states; keyboard and screen-reader support; responsive CSS | Frontend tests incl. axe-core audits; manual steps (deferred) |

## Verification performed in the implementation sandbox

| Command (working directory) | Result |
| --- | --- |
| `.venv/bin/python -m pytest -q -W error` (`backend/`) | **378 passed** (warnings treated as errors) |
| `.venv/bin/ruff format --check .` (`backend/`) | 54 files already formatted |
| `.venv/bin/ruff check .` (`backend/`) | All checks passed |
| `.venv/bin/mypy` (strict) (`backend/`) | No issues in 54 source files |
| `.venv/bin/pip check` (`backend/`) | No broken requirements |
| `POSTGRES_PASSWORD=offline-check .venv/bin/alembic upgrade head --sql` (`backend/`) | PostgreSQL DDL for `applications` with `pk_`, `ck_applications_status`, both foreign keys, `uq_applications_job_id_candidate_id` and both indexes; `version_num` `7c2e4b9a1f35` → `b5d8e3f0a2c6` |
| `npm run typecheck` (`frontend/`) | Passed |
| `npm run lint` (`frontend/`) | Passed |
| `npm test` (`frontend/`) | **321 passed** (35 files); no React `act()` warnings or console errors |
| `npm run build` (`frontend/`) | Built: JS 122.09 kB gzip, CSS 5.68 kB gzip |
| `npm audit` (`frontend/`) | 0 vulnerabilities |
| `docker-compose --env-file .env.example config --quiet` | Valid (no Compose changes in M4) |
| `bash -n scripts/smoke-test.sh` | Syntax valid |
| Smoke-script expectations | The 20 API requests of the new section (all but the SPA route, the job creation and the second login) were replayed with the same request bodies through the application under the test client (temporary probe, deleted afterwards): every status code and body substring matched, and responses start with `{"id":` as `id_from_body` expects. The script itself was not run (it needs the running stack). |

Test distribution — backend: application submission 63, application review 35,
application tracking 18, job management 65, job search and details 51, architecture 31
(+4 for the new module), registration 34, authentication 27, tokens 12, passwords 5,
configuration 14, error handling 10, health 7, migrations 6 (+1). Frontend (new in M4):
applicants page 14, apply panel 10, candidate dashboard 9, applications API 9,
application validation 16, URL check 18.

## Deferred to external evaluation

Per the execution boundaries, no containers, PostgreSQL instances or browsers were started.

| Check | How to run |
| --- | --- |
| Docker image builds and Compose startup with the new module | `docker compose up -d --build --wait && docker compose ps` |
| Migration `b5d8e3f0a2c6` applied to PostgreSQL by the entrypoint | `docker compose exec backend alembic current` → `b5d8e3f0a2c6 (head)`; `\d applications` in `psql` |
| Application API against PostgreSQL (constraints, unique violation mapping, timestamps), directly and through nginx | `scripts/smoke-test.sh` (60 checks, 23 for applications) |
| Applications persist across backend restarts and container recreation (evaluation scenario) | `docs/smoke-test.md`, section 4 |
| Browser workflows: apply (guest, candidate, employer), validation, duplicate and closed-job handling, candidate dashboard, applicants list, status updates, access restrictions, keyboard and screen-reader use, responsive widths 320/375/768/1280, colour contrast | `docs/smoke-test.md`, section 5 (AP1–AP20) |
| Regression of M1–M3 browser workflows | `docs/smoke-test.md`, F1–F13, A1–A17, J1–J22 |
| Backend test suite inside the Docker test image | `docker build --target test -t jobboard-backend-test ./backend && docker run --rm jobboard-backend-test` |

## Technical decisions

See the README sections "Applications and review", "Backend architecture", "Frontend" and
"Technical decisions". In short:

- `applications` reads jobs and users only through `JobDirectory` and `UserDirectory`
  from the public interfaces. They share the request's session (one transaction per
  submission) and fetch the jobs or users of a page in one query each, with no joins
  across module tables.
- Duplicates are refused by the service with a clear 409, and by the unique constraint
  under concurrency; the constraint violation is also answered with 409.
- An existing closed job answers 409 (SRS) even though it is hidden from the public;
  missing jobs answer 404. Statuses can change in any direction (no workflow in the SRS).
- `resume_url` requires an explicit `http://`/`https://` prefix in addition to `HttpUrl`
  validation and is stored unchanged. This tightening was added during M4, after
  noticing that forms like `http:example.com` pass URL parsing but would be resolved
  relative to the page in a link.
- The candidate list adds `company_name`, `job_status` and a `job_id` filter (extra
  fields are allowed by the SRS) so that the frontend needs no extra requests.
- Frontend: applying lives in a panel next to the job, whose content depends on the
  viewer; a submitted application replaces the form and its confirmation receives focus;
  status changes update the list in place and are announced; résumé links open only for
  `http(s)` addresses in a new tab with `noopener noreferrer`. Job and application
  statuses share one `StatusBadge`.
- `useDocumentTitle` now uses a layout effect: the tab title changes in the same commit
  as the page. This also fixed an intermittent test failure: under parallel load, the
  title was sometimes asserted before a passive effect had run.

## Changes to earlier work

- `JobStatusBadge` renders through the new `StatusBadge` (same text and appearance); its
  CSS module was removed.
- `JobDetailsView` uses `Panel` for the description and summary, has a side column
  (application panel + summary, 22 rem wide on large screens) and the owner action
  "View applicants" (primary; "Edit job" became secondary).
- `EmployerJobsPage` uses the shared list styles (its CSS module was removed);
  `EmployerJobItem` has an "Applicants" link.
- The fake backend's pagination was generalized for jobs and applications.

## Known limitations

- Applications cannot be edited, withdrawn or deleted, and candidates are not notified
  of status changes (messaging and notifications are excluded by the SRS).
- Résumé links are validated for form only, not for reachability or content.
- If the job is closed between the submission's checks and its insert (same
  transaction, milliseconds apart), the application is still accepted; PostgreSQL row
  locking would be needed to exclude this.
- `submit` re-runs the job and duplicate checks that its request dependency has already
  run (two extra small queries per submission), so that the service method is correct on
  its own.
- If the API rejects the access token while a candidate writes a cover letter, the
  session ends and the text is lost (the login page explains why).
- Offset pagination: applications submitted between two page requests can shift records
  between pages (stability is required only for unchanged data).
- Database-specific behaviour (constraint violations, `now()` defaults) is verified on
  SQLite in tests and by offline DDL inspection; verification on PostgreSQL is deferred.

## Process notes

- Three shell commands were refused by the sandbox's permission system (they needed an
  approval that is not available here) and were not retried: a `sed -n` line-range read,
  a `cat`/`python -c` probe of the résumé URL validator and a combined `grep`/Python
  documentation check. The same information was obtained with the file reader, the test
  suite and the file editor.
- Prettier is not a project dependency. `npx prettier@3.10.3` (downloaded into the npx
  cache) was used only to format the files new in M4 and the changed part of
  `JobDetailsView.tsx`, with the project's conventions (single quotes, 100 columns).
  Existing files that differ from Prettier's output were left unchanged.

## Unmet or unverified criteria

- No M4 criterion is known to be unmet.
- **Unverified locally (deferred to external evaluation):** all runtime checks against the
  running stack and PostgreSQL, including persistence of applications across restarts;
  the smoke script; and all browser checks listed above, including responsive layouts at
  320/375/768/1280 px, colour contrast in a real browser and screen-reader behaviour.
  jsdom-based tests cannot measure layout, overflow or rendered colours.
