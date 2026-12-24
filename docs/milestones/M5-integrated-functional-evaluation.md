# M5 — Integrated functional evaluation: verification record

- **Date:** 2026-12-23
- **Specifications:** `docs/SRS.md` (v1.0), `docs/architecture-microservices.md` (v1.0)
- **Goal:** verify the complete functional application against the SRS and the architecture:
  clean installation, end-to-end workflows, authentication, authorization, input validation, data
  integrity, persistence, database outage recovery and architectural compliance. Review and finalise
  the automated backend tests, the repeatable frontend smoke-test procedure and the documentation,
  and check that the application can be configured, built, started and tested by following the
  README. The comprehensive frontend quality evaluation is M6.

## 1. Scope delivered

| Area | Delivered in M5 |
| ---- | --------------- |
| System tests (new component `system-tests/`) | Static and cross-service checks that need no running containers, run by `scripts/run-checks.sh` with ruff, mypy (strict) and pytest like every other Python component: *architecture* (`test_architecture.py`), *Compose configuration* (`test_compose.py`), *container builds* (`test_containers.py`), *documentation* (`test_documentation.py`), the *cross-service event contract* (`test_event_contracts.py`) and the tests of the smoke test (`test_smoke_test.py` with the in-memory stand-in `fake_platform.py`). |
| End-to-end smoke test | `system-tests/smoke_test.py`: about 100 checks of the SRS evaluation scenarios against the running system through the gateway (plus the frontend's pages and `/api` forwarding). Optional `--restart`, `--recreate` (persistence) and `--outage` (each database stopped and started: `503`, recovery, no data loss, events flowing again). Waits for the effect of asynchronous events instead of assuming it (bounded). Standard library only, repeatable (unique accounts and run tag), exit status 0/1. |
| Service tests | New `tests/test_recovery.py` in Identity, Jobs and Applications: a database outage while the service runs (health and business endpoints answer `503`, also when connecting fails with an `OSError`; nothing is lost, the failed requests change nothing, and the service recovers without a restart), data surviving a restart of the service, and (Applications) events that fail during the outage being applied when redelivered. A shared `DatabaseOutage` test helper per service drops pooled connections and makes new ones fail with the driver's error or a given `OSError`. |
| Check script | `scripts/run-checks.sh` also runs `system-tests`; `system-tests/requirements-dev.txt` pulls in the services' requirements, because the contract test runs their code. |
| Documentation | README: milestone status, prerequisites (Python 3.10+ for the smoke test), repository layout, testing commands, coverage table (M5 rows), the new section *End-to-end smoke test (automated)*, and a revised manual frontend procedure (steps 1–35 audited against the UI and API code; corrections in section 8.3). This record, which consolidates the SRS traceability, architecture compliance and limitations of M1–M5. |
| Application code | No functional change was needed: every SRS requirement was already implemented in M1–M4. One presentation defect was fixed: the character counter of multi-line fields formatted numbers in the browser's locale (e.g. "5.000" in a German browser) while every other message is English; it is now pinned to English like the hints and errors (`frontend/src/components/form/TextAreaField.tsx`). |

## 2. How the system was verified

The development sandbox may not start containers, databases or browsers. Verification is
therefore split into four layers:

1. **Service tests** (in-process, SQLite): each service's API, rules, events, recovery and
   persistence, independently of the others. 424 Python tests (Identity 116, Jobs 138,
   Applications 143, gateway 27).
2. **System tests** (static analysis and cross-service contract): the architecture, the Compose
   file, the container builds and the documentation are checked against the specifications; the
   real Identity and Jobs code produces events that the real Applications code consumes. 154 tests.
3. **Frontend tests** (Vitest + jsdom + axe-core): pages, workflows, states, routing and
   accessibility rules. 403 tests (384 before the corrections in section 11).
4. **Runtime evaluation** (Docker Compose, PostgreSQL, RabbitMQ, browsers): the smoke test and the
   manual procedure. **Deferred to external evaluation** (section 7); prepared and documented here.

The status column below states which layers provide the evidence. "Runtime: deferred" means that
the end-to-end check exists (smoke test section or manual step) but was not executed here.

## 3. SRS compliance matrix

Test files: `services/<service>/tests/…`, `frontend/src/…`, `system-tests/tests/…`. "Smoke" names a
section of `smoke_test.py`; "Step" a step of the README's manual frontend procedure.

### 3.1 Roles, registration and authentication

| Requirement | Implementation | Automated evidence | Runtime check | Status |
| ----------- | -------------- | ------------------ | ------------- | ------ |
| One role per account: Candidate or Employer | `users.role` with a check constraint; role in the token | identity `test_register_creates_account_and_returns_public_user`, `test_register_rejects_invalid_input`, `test_models.py` | Smoke *Registration*; Step 8 | Met; runtime deferred |
| Register with email, password and role | `POST /api/auth/register` → `201` user object | identity `test_auth_api.py`; frontend `RegisterPage.test.tsx` | Smoke *Registration*; Steps 7–8 | Met; runtime deferred |
| Unique email, case-insensitively (also under concurrency) | Unique index on `lower(email)`; `409` | `test_register_rejects_duplicate_email_case_insensitively` (incl. simulated race); `test_accounts_survive_a_restart_of_the_service` | Smoke; Step 13 | Met; runtime deferred |
| Passwords ≥ 8 characters | `RegisterRequest` (8–128); frontend validation | `test_register_accepts_password_of_exactly_eight_characters`, `test_register_rejects_invalid_input` | Smoke; Step 7 | Met; runtime deferred |
| Passwords securely hashed, never stored in plaintext | Argon2id | `test_register_stores_only_an_argon2id_hash`, `test_passwords.py` | — | Met |
| Invalid input and duplicates rejected; no email verification | `422`/`409`; no verification flow | `test_register_rejects_invalid_input`, `test_validation_errors_never_echo_submitted_values` | Smoke | Met; runtime deferred |
| Valid credentials give a session; invalid ones are rejected | `POST /api/auth/login` → token; `401` without saying which field | `test_login_returns_access_token_and_user`, `test_login_rejects_invalid_credentials_without_saying_which`; `LoginPage.test.tsx` | Smoke; Step 12 | Met; runtime deferred |
| Candidates cannot access employer-only operations | Service-layer role rules (`403`); `RequireAuth` role guard | jobs `test_only_employers_create_jobs[candidate]`, `test_employer_listing_requires_an_employer`; applications `test_only_the_job_owner_updates_statuses`; `routes.test.tsx` "shows %s only to %s accounts" | Smoke *Job management*, *Applications*; Steps 24, 33 | Met; runtime deferred |
| Employers cannot modify other employers' jobs | `NotJobOwnerError` → `403` | `test_only_the_owner_can_change_a_job[other-employer]` | Smoke *Job management*; Step 24 | Met; runtime deferred |
| Users cannot access another candidate's applications | Candidate from the token; applicant lists for the job owner only | applications `test_candidates_see_their_own_applications_newest_first`, `test_only_the_owner_sees_a_jobs_applicants` | Smoke *Applications*; Step 33 | Met; runtime deferred |
| Unauthenticated users cannot access protected actions | `401` + `WWW-Authenticate` in every service; frontend redirects to sign-in | `test_me_requires_a_token`, jobs/applications `…requires_authentication`, `test_access.py`; `RequireAuth.test.tsx` | Smoke; Steps 12, 26 | Met; runtime deferred |
| Logout clears token and user state; protected pages need a new sign-in | Client-side sign-out | `AuthProvider.test.tsx` "clears the token and user on sign-out", `AccountPage.test.tsx` "clears the session, confirms it and protects pages again" | Steps 11–12 | Met; browser check deferred |
| Logout is client-side; tokens stay valid until expiry | No logout endpoint; documented token policy | `test_tokens_stay_valid_until_expiry_because_logout_is_client_side`, `test_tokens.py` | Step 14 (expiry) | Met |
| Documented access-token approach, no third-party login or recovery | EdDSA JWT, 60 min default (README *Access tokens*) | `test_tokens.py`; jobs/applications token tests | — | Met |

### 3.2 Job management, listings and search

| Requirement | Implementation | Automated evidence | Runtime check | Status |
| ----------- | -------------- | ------------------ | ------------- | ------ |
| Employers create, edit, view and close their own jobs | `JobService`; *Post a job*, *Edit job*, *Your job postings* | jobs `test_jobs_api.py`; `JobFormPages.test.tsx`, `EmployerJobsPage.test.tsx` | Smoke *Job management*, *Closing jobs*; Steps 16–23 | Met; runtime deferred |
| Field rules (lengths, enums, status) | `schemas/jobs.py`; `jobValidation.ts` | `test_creation_rejects_invalid_fields`, `test_creation_accepts_the_boundary_lengths`, `test_updates_are_validated`; `jobValidation.test.ts` | Smoke; Steps 17, 23 | Met; runtime deferred |
| New jobs are published by default | `create` sets `Published` | `test_employer_creates_a_published_job` | Smoke | Met; runtime deferred |
| Closing removes the job from public search | `search_published`; details `404` for others | `test_closing_hides_the_job_and_emits_job_closed` | Smoke *Closing jobs*; Step 22 | Met; runtime deferred |
| Existing applications remain stored after closing | Closing updates only the job and its snapshot | applications `test_applications_remain_after_the_job_is_closed`; system `test_event_contracts.py` | Smoke *Closing jobs*; Step 32 | Met; runtime deferred |
| No job deletion | No route | `test_jobs_cannot_be_deleted` | — | Met |
| Guests and users browse published jobs | Public `GET /api/jobs`, `GET /api/jobs/{id}` | `test_search_lists_published_jobs_newest_first`, `test_anyone_can_read_a_published_job`; `JobSearchPage.test.tsx` | Smoke *Public search*; Step 19 | Met; runtime deferred |
| Search by title or company, case-insensitive; filters AND-combined | Escaped `LIKE` on lower-cased text | `test_search_matches_title_or_company_case_insensitively`, `test_filters_combine_with_and`, `test_search_treats_wildcards_literally` | Smoke *Public search*; Step 19 | Met; non-ASCII case folding on PostgreSQL deferred |
| Newest first; 10 per page by default; no omissions or duplicates | `created_at DESC, id DESC`; offset pagination | `test_pagination_returns_every_job_exactly_once` | Smoke *Public search*; Step 21 | Met; runtime deferred |
| Complete job description page | *Job details* | `JobDetailsPage.test.tsx` | Step 20 | Met; browser check deferred |

### 3.3 Applications and review

| Requirement | Implementation | Automated evidence | Runtime check | Status |
| ----------- | -------------- | ------------------ | ------------- | ------ |
| Candidates apply to published jobs only | `ApplicationService.submit`; closed → `409` | applications `test_candidate_applies_for_a_published_job`, `test_a_closed_job_no_longer_accepts_applications`; system `test_the_consumer_enforces_the_replicated_status_and_ownership` | Smoke *Applications*, *Closing jobs*; Steps 28, 32 | Met; runtime deferred |
| Contents: job, candidate, cover letter 20–1,000, optional résumé URL, timestamp, status | `Application` model, schemas | `test_invalid_submissions_are_rejected` (21 cases), `test_boundary_lengths_are_accepted`, `test_the_resume_url_is_optional` | Smoke; Step 27 | Met; runtime deferred |
| No duplicate application | Check + unique constraint → `409` | `test_a_candidate_cannot_apply_twice_for_the_same_job`, `test_a_concurrent_duplicate_is_rejected_by_the_unique_constraint` | Smoke; Step 30; duplicate race command in the M4 record | Met; PostgreSQL race deferred |
| Employers cannot apply | `CandidateRequiredError` → `403` | `test_employers_cannot_apply` | Smoke; Step 30 | Met; runtime deferred |
| Saved in PostgreSQL; initial status Submitted | `applications-db`; `Submitted` | `test_candidate_applies_for_a_published_job`; migrations DDL tests | Smoke; Step 34 | Met; PostgreSQL runtime deferred |
| Invalid submissions show an appropriate error | Sanitised `422`; client validation; field mapping | `JobDetailsPage.test.tsx` "validates the application…", "shows the fields the API rejects" | Step 27 | Met; browser check deferred |
| Candidates see job title, submission date, status | `GET /api/me/applications`; *Your applications* | `test_candidates_see_their_own_applications_newest_first`; `MyApplicationsPage.test.tsx` | Smoke; Step 29 | Met; runtime deferred |
| Employers see applicant email, cover letter, résumé link for their jobs | `GET /api/jobs/{id}/applications`; *Applicants* | `test_the_owner_sees_the_applicants_of_a_job`; `JobApplicantsPage.test.tsx` | Smoke; Step 31 | Met; runtime deferred |
| Status Submitted / Reviewed / Rejected, set only by the job's employer; candidates cannot modify | `update_status` with role and ownership rules | `test_the_owner_updates_an_application_status`, `test_only_the_job_owner_updates_statuses` | Smoke; Steps 31, 33 | Met; runtime deferred |

### 3.4 Frontend pages

| Page (SRS) | Route | Automated evidence | Runtime check | Status |
| ---------- | ----- | ------------------ | ------------- | ------ |
| 1. Public job listings and search | `/` | `JobSearchPage.test.tsx`; axe | Steps 19, 21 | Met; browser deferred |
| 2. Job details | `/jobs/:id` | `JobDetailsPage.test.tsx`, `GuestApplicationJourney.test.tsx`; axe | Steps 20, 26–28 | Met after the M5-04 correction (section 11); browser re-check deferred |
| 3. Registration and login | `/register`, `/login` | `RegisterPage.test.tsx`, `LoginPage.test.tsx`, `PasswordField.test.tsx`, `Field.styles.test.ts`; axe | Steps 7–15 | Met after the M5-24 correction (section 11); browser re-check deferred |
| 4. Candidate applications dashboard | `/applications` | `MyApplicationsPage.test.tsx`; axe | Steps 29, 31–32 | Met; browser deferred |
| 5. Employer job management dashboard | `/employer/jobs` | `EmployerJobsPage.test.tsx`; axe | Steps 16, 22 | Met; browser deferred |
| 6. Create/edit job form | `/employer/jobs/new`, `/employer/jobs/:id/edit` | `JobFormPages.test.tsx`; axe | Steps 17–18, 23 | Met; browser deferred |
| 7. Applicants list per employer-owned job | `/employer/jobs/:jobId/applications` | `JobApplicantsPage.test.tsx`; axe | Steps 31–33 | Met; browser deferred |

UI-01 to UI-13 were addressed and recorded per milestone (M3 and M4 records, section 2). Their
comprehensive evaluation is the scope of M6 (see section 5).

### 3.5 Data model, API conventions, health and recovery

| Requirement | Implementation | Automated evidence | Runtime check | Status |
| ----------- | -------------- | ------------------ | ------------- | ------ |
| User, Job, Application fields | ORM models and migrations per service | `test_migrations.py` (offline PostgreSQL DDL) in each service; exact-body API tests | Smoke (field checks) | Met |
| Unique `(job_id, candidate_id)`; foreign-key integrity; ownership checked by the backend | Constraint and FK to `job_snapshots` in `applications-db`; cross-service references as identifiers validated by the owning logic (architecture §4) | `test_migrations_enforce_application_constraints`; ownership tests | Smoke | Met; FK enforcement on PostgreSQL deferred |
| `/api` prefix, JSON bodies, the 13 endpoints | Gateway routing table | gateway `test_routing.py`; system `test_the_readme_documents_every_srs_endpoint` | Smoke (all endpoints) | Met; runtime deferred |
| `422` / `401` / `403` / `404` / `409` / `201`; list responses with pagination | Error handlers per service | status assertions throughout the service tests | Smoke (every code) | Met; runtime deferred |
| Integer ids; ISO 8601 timestamps with timezone; no sensitive data in errors | `BIGINT` ids; `AwareDatetime` (UTC, `Z`); sanitised errors | exact-body tests; `…do_not_echo_submitted_values`; gateway `test_unreachable_service_returns_503_without_internal_details` | Smoke `has_timezone` checks | Met |
| `GET /api/health`: `200` when all is available, `503` when a database is not | Gateway aggregation of the services' `/health` | gateway `test_health.py`; each service `test_health.py`, `test_recovery.py` | Smoke *Platform*, `--outage`; Steps 1, 3–4 | Met; runtime deferred |
| Recovery after a database outage without data loss | `pool_pre_ping` (not exercised by the in-process tests); `503` for driver errors and `OSError`; relay and consumer retries | each service `test_the_service_recovers_from_a_database_outage_without_losing_*` and `test_an_unreachable_database_server_is_reported_as_unavailable_too`; applications `test_events_that_fail_during_an_outage_are_applied_when_redelivered`; relay and consumer retry tests | Smoke `--outage` | Met in-process; real PostgreSQL restart deferred |

### 3.6 Non-functional requirements and exclusions

| NFR | Evidence | Status |
| --- | -------- | ------ |
| NFR-01 Architecture | Section 4 | Met (static and in-process); runtime deferred |
| NFR-02 Persistence and reliability | Named volumes (`test_databases_and_the_broker_use_named_volumes`); restart tests per service (`test_*_survive_a_restart_of_the_service`); outage tests; transactional outbox and idempotent inbox | Met in-process; Smoke `--restart`/`--recreate`/`--outage` deferred |
| NFR-03 Security | Argon2id; role and ownership rules in the service layer (`test_role_and_ownership_rules_live_in_the_service_layer`); validation; secrets only from the environment without defaults (`test_secrets_have_no_defaults`); only Identity holds the signing key (`test_only_the_identity_service_holds_the_token_signing_key`) | Met |
| NFR-04 Reproducibility | Compose file validated; container build inputs checked (`test_containers.py`); clean-copy run of all checks (section 6) | Met statically; `docker compose up --build` deferred |
| NFR-05 Testability | 981 automated tests (sections 8 and 11); repeatable manual frontend procedure (35 steps) and automated smoke test | Met |
| NFR-06 Maintainability | Layering checks (`test_architecture.py`); strict typing and linting in every component | Met |
| NFR-07 Documentation | README sections checked (`test_documentation.py`) | Met |
| NFR-08 Frontend quality | Per-milestone UI tables; M6 | Partially evaluated; comprehensive evaluation in M6 |
| Exclusions (uploads, messaging, social login, payments, AI, maps, admin, analytics, cloud) | None implemented; résumés are links only | Met |

### 3.7 Evaluation scenarios

| Scenario | Automated evidence (sandbox) | Smoke test (runtime) | Manual step |
| -------- | ---------------------------- | -------------------- | ----------- |
| A candidate and an employer each register and log in | identity `test_register_creates_account_and_returns_public_user`, `test_login_returns_access_token_and_user` | *Registration and authentication* | 7–12 |
| An employer publishes a valid job | jobs `test_employer_creates_a_published_job` | *Job management* | 18 |
| Public users find the job with search and filters | jobs search tests; `JobSearchPage.test.tsx` | *Public search* | 19 |
| A candidate submits an application | applications `test_candidate_applies_for_a_published_job`; `JobDetailsPage.test.tsx` | *Applications* | 28 |
| The application remains after restarting the backend | `test_applications_survive_a_restart_of_the_service` (in-process) | `--restart`, `--recreate` | 34 |
| A duplicate application is rejected | `test_a_candidate_cannot_apply_twice_for_the_same_job` | *Applications* | 30 |
| A candidate cannot publish jobs | `test_only_employers_create_jobs[candidate]` | *Job management* | 24 |
| One employer cannot modify another's jobs | `test_only_the_owner_can_change_a_job[other-employer]` | *Job management* | 24 |
| An employer views applicants and marks one Reviewed | `test_the_owner_sees_the_applicants_of_a_job`, `test_the_owner_updates_an_application_status` | *Applications* | 31 |
| A candidate sees the updated status | `test_the_candidate_sees_the_updated_status` | *Applications* | 31 |
| A closed job no longer accepts applications | `test_a_closed_job_no_longer_accepts_applications`; contract test (`409 job_closed` from real events) | *Closing jobs* | 32 |
| The application starts with Docker Compose | `test_compose.py`, `test_containers.py`; `docker compose config` | *Platform* (after `up --wait`) | 1 |

## 4. Architecture compliance

| Criterion (§10) | Evidence | Status |
| --------------- | -------- | ------ |
| 1. Identity, Jobs and Applications are separate deployable services, each with its own PostgreSQL database | `test_each_business_service_is_built_from_its_own_directory`, `test_each_business_service_connects_only_to_its_own_database`, `test_each_service_has_its_own_migrations`; separate Dockerfiles (`test_containers.py`) | Met (static); runtime deferred |
| 2. No access to another service's database; no shared tables, schemas or credentials | `test_only_the_owning_service_can_reach_a_database` (private network per database), `test_database_credentials_are_not_shared`, `test_each_database_is_initialised_with_its_services_credentials`, `test_business_services_never_name_another_services_database`, `test_the_applications_service_keeps_read_models_instead_of_foreign_tables` | Met |
| 3. Frontend reaches the backend only through the gateway; the gateway has no business logic | `test_the_frontend_reaches_only_the_gateway`, `test_only_the_frontend_and_the_gateway_publish_ports`, `test_the_frontend_container_forwards_only_api_requests_to_the_gateway`, `test_the_frontend_calls_only_its_own_origin`, `test_the_gateway_routes_to_the_services_and_has_no_data_access`, `test_the_gateway_contains_no_business_logic_or_data_access` | Met |
| 4. Cross-service data through broker events; no synchronous calls between services | `test_business_services_have_no_http_client`, `test_business_services_do_not_address_other_components`, `test_business_services_use_the_broker_and_are_not_publicly_reachable`; event contract tests | Met (static); broker delivery deferred |
| 5. Jobs publishes job lifecycle events; Applications consumes them | `test_producers_publish_the_documented_events`, `test_the_consumer_subscribes_to_and_applies_every_published_event`, `test_the_read_models_reflect_the_producers_data` | Met (contract); broker transport deferred |
| 6. API, service, data-access and event responsibilities separated | `test_each_service_has_the_layered_packages`, `test_route_handlers_do_not_access_the_database`, `test_the_service_layer_does_not_depend_on_http_or_the_broker`, `test_repositories_depend_on_no_upper_layer`, `test_event_publishing_and_consuming_are_separate_components`, `test_events_are_written_through_the_outbox` | Met |
| 7. Business rules and authorization enforced by the owning service | `test_role_and_ownership_rules_live_in_the_service_layer`; service permission tests; contract test (Applications enforces the replicated owner) | Met |
| 8. Required Compose service names | `test_the_required_compose_services_exist_and_no_others` | Met |
| §5 Reliability: eventual delivery after restarts; duplicate deliveries without effect; documented events | Outbox relay and consumer tests (M1–M4); `test_events_that_fail_during_an_outage_are_applied_when_redelivered`; contract test (`redelivery` → `duplicate`); README event catalogue (`test_the_readme_documents_every_event_and_compose_service`) | Met in-process; restarts of broker/services deferred |
| §7 Local token verification; secrets from the environment | `test_other_services_verify_tokens_locally_with_the_public_key`, `test_secrets_have_no_defaults`, `test_env_example_defines_every_required_variable` | Met |
| §8 Health through the gateway | gateway `test_health.py`; Smoke *Platform* and `--outage` | Met; runtime deferred |
| §9 Startup docs, persistent storage, tests per service, smoke procedure, README contents | `test_the_readme_has_every_required_section`, volume tests; service test suites; README procedures | Met |

Documented deviations and choices (unchanged since M1–M4): migrations run in each service's
entrypoint rather than as one-off Compose services; one RabbitMQ account is shared by the three
services (database credentials are not); the Applications service publishes no events.

## 5. SRS completion criteria

| Criterion | Status at the end of M5 |
| --------- | ----------------------- |
| 1. Starts using documented commands | Commands documented and the configuration validated statically (Compose file, `.env.example`, container build inputs). `docker compose up -d --build --wait`: **deferred to external evaluation**. |
| 2. Frontend communicates correctly with the backend | Frontend API clients tested against the documented contract; nginx forwards `/api` to the gateway (static test); smoke *Platform* checks the forwarding at runtime (**deferred**). |
| 3. PostgreSQL stores all required persistent data | Migrations render the PostgreSQL schema (tests); named volumes; runtime persistence **deferred**. |
| 4. Required user workflows are operational | Verified per service, across services (event contract) and in the frontend tests; end to end **deferred** (smoke test, manual procedure). |
| 5. Core automated tests execute and results are recorded | **Met** (section 6). |
| 6. Known limitations and failed requirements documented | **Met** (sections 9 and 10). |
| 7. Satisfies the architecture specification | **Met** statically and in-process (section 4); runtime aspects deferred. |
| 8. UI-01 to UI-13 evaluated and recorded | Recorded per milestone (M3, M4); **comprehensive evaluation scheduled for M6**. |
| 9. Final functional regression after frontend improvements | **Scheduled for M6** (after the frontend refinements). The smoke test and the automated suites are the regression baseline. |

## 6. Verification performed in the development sandbox

All commands were run on macOS with Python 3.12.14, Node 26.5.1 and npm 11.17.

| # | Command | Result |
| - | ------- | ------ |
| 1 | `scripts/run-checks.sh` | Exit 0: every component passed (section 8.1) |
| 2 | Clean installation: the files git tracks or would track were copied into an empty directory (no `.env`, `.venv`, `node_modules` or `dist`) and `scripts/run-checks.sh` was run there, creating a new virtual environment from the pinned requirements and running `npm ci` | Exit 0, run before and after the review fixes (section 8.2) |
| 3 | `python3 system-tests/smoke_test.py` against the real system | **Deferred to external evaluation** (self-tests against the in-memory stand-in pass) |

## 7. Deferred to external evaluation

Runtime verification is delegated to the external evaluation runner. These checks were **not** run
here (no containers, databases or browsers were started). The commands to run them:

```sh
cp .env.example .env                       # clean installation (development secrets)
docker compose up -d --build --wait        # build and start; every container healthy
docker compose ps
python3 system-tests/smoke_test.py --restart --recreate --outage
```

- Image builds from a clean checkout, container start-up order and health checks, availability of
  the base images (version tags such as `python:3.12-slim`, not digests).
- The smoke test against the running system, including persistence across `docker compose restart`
  and container recreation, and the outage and recovery of each PostgreSQL database.
- PostgreSQL-specific behaviour: `FOR SHARE`/`FOR UPDATE`/`SKIP LOCKED` locking, the foreign key
  from `applications` to `job_snapshots`, case-insensitive matching of non-ASCII text, `timestamptz`.
  The duplicate-application race check is in the M4 record, section 4.
- RabbitMQ delivery: publisher confirms, routing, redelivery after restarts of the broker, the
  producers or the consumer; timing of the outbox flush and the read-model catch-up.
- The manual frontend procedure (README steps 1–35): workflows in a real browser, responsive layouts
  at 320/375/768/1280 px, keyboard-only use, screen-reader announcements, visual quality.

## 8. Results and review

### 8.1 Final check run

`scripts/run-checks.sh`, after all M5 changes: **exit 0**.

| Component | ruff (lint + format) | mypy (strict) | Tests |
| --------- | -------------------- | ------------- | ----- |
| services/identity | passed, 51 files | no issues, 51 files | 116 passed |
| services/jobs | passed, 48 files | no issues, 48 files | 138 passed |
| services/applications | passed, 53 files | no issues, 53 files | 143 passed |
| gateway | passed, 13 files | no issues, 13 files | 27 passed |
| system-tests | passed, 10 files | no issues, 10 files | 154 passed |
| frontend | ESLint and Prettier passed; `tsc` and Vite build passed (CSS 31.96 kB, 5.99 kB gzip; JS 402.82 kB, 123.40 kB gzip) | | 384 passed (31 files) |
| Compose | `docker compose config` valid (warning only: the sandbox cannot read `~/.docker/config.json`) | | |

Total: **962 automated tests**, none failed or skipped. Against the in-memory stand-in, the smoke
test passes with 99 checks in a base run and 136 with `--restart --recreate --outage`.

### 8.2 Clean installation

The files that git tracks or would track were copied into an empty directory, with no `.env`,
`.venv`, `frontend/node_modules` or `frontend/dist`, and `scripts/run-checks.sh` was run there. The
script created a new virtual environment from the pinned requirements and ran `npm ci`. It was run
twice:

- before the review fixes: 419 files, **exit 0**, the same results as the main run at that time;
- after all M5 changes: 419 files, **exit 0**, the same per-component results as section 8.1
  (116 + 138 + 143 + 27 + 154 + 384 tests). This copy was taken before the last edits to this
  record; they are documentation-only and were re-checked by `test_documentation.py`.

### 8.3 Audit of the manual frontend procedure

A separate audit compared about 120 concrete claims in README steps 1–35 with the frontend source,
the services and FastAPI's request handling. Every quoted message, label and route matched the
code. The problems were in the order of the steps and in the `curl` commands. All of them were
corrected in the README:

| Step | Problem | Correction |
| ---- | ------- | ---------- |
| Preamble | The job counts in steps 19 and 21 hold only on an empty jobs database. Jobs cannot be deleted, and the smoke test creates jobs. | Start from fresh volumes when earlier runs left jobs behind. The steps run in order. `curl` bodies need `-H 'Content-Type: application/json'`: FastAPI reads a body as JSON only with that header, so without it the request is answered `422` before roles or ownership are checked. |
| 2 | After the skip link, <kbd>Tab</kbd> reaches *Check again* and the footer link, not the header links, because the header comes before `<main>`. | Describes the real order; the header links are reached with <kbd>Shift</kbd>+<kbd>Tab</kbd>. |
| 9 | The visible text of the account link is the email and role; *Your account* is its accessible name. | Reworded. |
| 13 | The user is still signed in from step 12, and signed-in users are sent away from `/register`. | Sign out first. |
| 15 | Repeating steps 7–12 also needs a signed-out state. | Sign out and use a fresh email. |
| 19 | Filters apply only when the form is submitted. | Names the **Search jobs** button. |
| 23 | "a job" was not named. Closing *Backend Engineer* here would break steps 24, 26 and 31. | Edit and close *Data Analyst*. |
| 24, 30, 32 | `curl` without a body (or without the JSON header) returns `422`, not the documented `403`/`409`. | A valid JSON body and the header. |
| 25 | "One or two columns" for the search form; it is a single row at 1280 px. | One column below 640 px, two at 768 px, one row at 1280 px. |
| 27 | The field label is *Résumé link (optional)*. | Exact label. |
| 33 | The job is closed by then. Another employer sees "This job isn’t available" (a closed job is `404` for non-owners); "You can’t view these applicants" appears only for a published job. `curl -d` lacked the JSON header. | Both messages, each with its condition, plus the header. |
| 34 | Persistence was shown only for applications. | `down`/`up` without `-v`; accounts, jobs and applications are checked. |
| 35 | Repeating steps 26–31 on the now closed job is impossible. | Uses a published job from step 21 and *C2*. |
| (*C2*) | *C2* was never created. | "created as in step 8". |
| 17, 27 | The character counter used the browser's locale (e.g. "5.000"), unlike every other message. | **Code fix**: the counter is pinned to English (section 1). |

Not verifiable without a browser, and therefore deferred: visible focus rings, responsive layouts
(steps 6, 8, 15, 25, 35) and timing (steps 3–4, 14).

Behaviour the procedure does not exercise in the browser is covered by the frontend tests. This
includes both `409` conflicts shown in the application panel, *Status unavailable*, the session
notice's buttons, pagination on the candidate and applicant lists, "The status is already …" and
another employer's view of a job.

### 8.4 Independent review of the M5 changes

A separate reviewer checked the M5 diff without making changes. The priority was the correctness
of `smoke_test.py` against the real services. The reviewer confirmed:

- every request and expected status of the smoke test, including their order (`401` before `422`
  before `403`/`404`/`409`);
- exact-equality checks, ordering, search semantics and the health report shape;
- that `stop`/`start`/`restart` affect only the named containers;
- Python 3.10 compatibility;
- that the contract test runs the real producers and the real consumer;
- the record's test counts and cited test names.

No high-severity defect was found. The findings and the actions taken:

| # | Finding | Action |
| - | ------- | ------ |
| 1 | The closed-job check expected `409` three requests after closing the job, without waiting for `job.closed` to reach Applications. While the relay backs off, a correct system answers `201`, and a retry would then get `409` for a duplicate. Any `409` was accepted. | **Fixed.** The smoke test closes the job that *C* applied to and waits (at most 45 s) until *C*'s list shows the job as `Closed`. Then *C2* expects `409` with `code: "job_closed"`. The duplicate check asserts `duplicate_application`. Applications to new jobs are repeated while they are answered `404`, also at most 45 s. |
| 2 | This section was empty, but other sections referred to it. | **Fixed** (this section). |
| 3 | `--restart`/`--recreate` signed in only *C* and *E1* again, so a system that legitimately invalidates tokens on restart would fail later. | **Fixed:** every account signs in again. |
| 4 | The outage check accepted the database state `unknown`, which the gateway reports when a service is unreachable. A crashed service would have passed. | **Fixed:** the check waits for `database: "unavailable"` from the service itself, and also checks that the other services stay operational (fault isolation). |
| 5 | Compose commands had no timeout, and a missing `docker` binary ended in a traceback. | **Fixed:** each command is stopped after `--wait` + 180 s. Failed, timed-out and missing commands end the run with a `FAILED` line. |
| 6 | The stand-in replicated events instantly, so the waits were never exercised. `--frontend-url` was effectively untested, and the stand-in's health values differed from the gateway's. | **Fixed:** the stand-in now has an Applications read model with optional replication lag, routes by the configured URLs (other hosts are unreachable), reports the gateway's values and can simulate a crashed service. New tests use all of these. |
| 7 | The "Compose health check matches the route" test did not read the Compose file. | **Fixed:** it parses each health-check URL and checks the route and the server port, now also for the gateway. |
| 8 | Database credentials were compared by variable name only. | **Fixed:** the full expressions, defaults included. |
| 9 | "Pinned images" overstated the check: the tags are versions, not digests. | **Reworded** in the README and here. Digests are not used (section 9). |
| 10 | Brittle string checks. | The private-key check now looks for key usage (`private_key`, `PrivateKey`, `jwt.encode`) in every module rather than the word "private". nginx locations are compared as a set. The exact Applications table set is kept on purpose, because it encodes the ownership rule. |
| 11 | The recovery tests failed only on connect with the driver's error. The `OSError` handler, `pool_pre_ping` and a failure inside a transaction were untested. | **Partly fixed:** new tests in each service cover `OSError` (unresolvable host, refused connection), which SQLAlchemy passes through unwrapped. `pool_pre_ping` and mid-transaction failures remain covered only by the smoke test's `--outage` (section 9). |

## 9. Known limitations (consolidated)

Runtime and test environment:

- Runtime behaviour is not verified in the sandbox (section 7). The unit tests use SQLite: the
  PostgreSQL-specific behaviour listed in section 7 is covered only by rendering the migrations
  offline and by forced interleavings in tests.
- The outage tests simulate an unreachable database at the connection level: pooled connections
  are dropped and new ones fail. They exercise neither `pool_pre_ping` on stale connections nor a
  connection lost inside a transaction. A real PostgreSQL restart is part of the smoke test
  (`--outage`).
- Images use version tags (e.g. `postgres:17-alpine`), not digests, so a rebuild can pick up a
  newer patch release of a base image.
- The event contract test runs the producers and the consumer in separate processes on SQLite and
  hands the messages over directly, without RabbitMQ.
- `smoke_test.py` was verified only against an in-memory stand-in that follows the documented API.
  It leaves its accounts and jobs in the databases (the SRS has no deletion), each run with a unique
  tag. Its waits assume a healthy system within 120 s, a `503` within 60 s of stopping a database,
  recovery within 120 s, event delivery within 45 s and an applicant's email within 15 s. Compose
  commands are stopped after `--wait` + 180 s.
- No container linters (`hadolint`, `shellcheck`, `nginx -t`) are available in the sandbox; the
  Dockerfiles and the nginx template are covered by the static checks in `test_containers.py` and
  `test_architecture.py`.
- jsdom does not compute layout or media queries; responsive behaviour is covered only by the manual
  procedure.

Consistency and concurrency (M3, M4):

- Replication windows: while the broker is unreachable, or before an event arrives, an application
  to a just-created job is `404`, a closure not yet received does not block an application, and an
  applicant's email is `null`. The outbox flush and the read-model catch-up keep these windows short
  (bounded, best effort). The catch-up works per process (one Applications replica is deployed).
- Totals and page items are read by two queries without a shared snapshot.
- No optimistic concurrency: the later of two simultaneous edits (job or status) wins.
- The Applications consumer applies events one at a time.

Security (M2, M3):

- Tokens cannot be revoked before expiry (client-side logout, as specified); rotating the key pair
  invalidates all tokens; no `kid`. The session token is kept in `localStorage` (mitigated by the
  CSP, not eliminated). No login rate limiting (not in the SRS).
- `409` on registration reveals that an email is registered (SRS); another employer's `PATCH` returns
  `403` for an existing job and `404` for an unknown one.
- The `.env.example` key pair and passwords are public development values and must be replaced for
  any shared environment. One RabbitMQ account is shared by the services.

Functionality and frontend (M3, M4):

- Substring search cannot use a B-tree index (fine at this scale). Any positive `page_size` is
  accepted (SRS), so a very large value returns every match.
- The job search page keeps one document title for every search; the candidate dashboard shows
  applications to closed jobs without a link (their page is `404` for non-owners). Further frontend
  refinement is M6.
- ESLint 9 is deprecated upstream (needed by `eslint-plugin-jsx-a11y`); `npm ci` prints a notice for
  the optional macOS package `fsevents`.

## 10. Unmet criteria

- No functional SRS requirement is known to be unmet after the corrections in section 11.
- The first external evaluation failed M5-04 and M5-24 (section 11). Both are corrected and covered
  by new automated tests. Their re-check in a browser is **deferred to external evaluation**.
- SRS completion criteria 8 (comprehensive UI-01 to UI-13 evaluation) and 9 (final regression after
  frontend improvements) are scheduled for M6 and are therefore open.

## 11. External evaluation (round 1) and corrections

The independent external runner evaluated the M5 state at runtime and in a real browser.

**Passed:**

- the independent M2, M3 and M4 API criteria;
- database integrity and password storage;
- the M2–M4 browser workflows;
- the candidate and employer screens;
- logout, with private routes protected for both roles;
- backend restart, database outage and recovery, and container recreation.

**Failed:** two criteria.

### M5-04 Candidate workflow

**Observed:**

1. A guest searched with all four filters, went to page 2 of 2 and opened a job.
2. From there the guest chose *Sign in to apply*, then *Create an account* on the sign-in page.
3. Registration succeeded and returned the guest, signed in, to the job with the application form.
4. The job's back link read "Browse all jobs" and led to the unfiltered first page. The results
   page and the filters were lost.

**Cause:**

- A job page knows where it was opened from through its history state (`from`, e.g.
  `/?q=…&page=2`), which drives its *Back to search results* link.
- The return target handed to the sign-in page kept only the job's address. After signing in or
  registering, `<Navigate to={from}>` opened the job without that state.
- In addition, the panel's *Create an account* button passed no return target at all. A guest who
  registered from there landed on the home page instead of the job.

**Correction (frontend only):**

- `features/auth/redirects.ts`: `returnTo()` also captures the page's `from` (as `returnState`,
  accepted only as an in-app path). `readAuthNavigationState()` validates it, and
  `forwardReturn()` carries it between the sign-in and registration pages.
- `LoginPage` and `RegisterPage` hand the job page back its state when they redirect, also after
  the "account created, please sign in" fallback.
- The panel's *Create an account* button now returns to the job too.

**Tests:**

- `pages/GuestApplicationJourney.test.tsx` covers three journeys from page 2 of a four-filter search:
  - sign in, then create an account from the sign-in page;
  - create an account from the job page;
  - sign in with an existing account.

  Each journey ends on the same job with the application form, and its back link restores
  `?q=…&location=…&work_mode=…&employment_type=…&page=2`, the four field values and the page-2
  request.
- These tests fail against the previous code with exactly the observed symptom (no *Back to search
  results* link), and pass with the correction.
- `features/auth/redirects.test.ts` covers capturing, validating and forwarding the return state,
  including unsafe values.

### M5-24 Responsive interface

**Observed:** at 320 px, the layout check reported an overlap between the password input and the
*Show password* button on the sign-in and registration pages. The other nine screens passed at all
four widths.

**Cause:** the toggle was positioned absolutely inside the input's box, with padding reserved for it.
The two elements' boxes therefore always intersected, by design and at every width. The check
reported 320 px only because it stops at the first failing width.

**Correction:**

- `components/form/PasswordField.tsx` and `Field.module.css`: the input and the toggle now sit side
  by side in a flex row (`.controlWithAction`). The input shrinks (`min-width: 0`), and the toggle
  is a separate bordered button (`flex: none`) with its own focus ring and a target of at least
  44 × 44 px.
- The accessible name ("Show password"), `aria-pressed` and `aria-controls` are unchanged.
- The colour pairs used are covered by the existing contrast tests.

**Tests:**

- `components/form/PasswordField.test.tsx`: the toggle's behaviour and its position after the input.
- `components/form/Field.styles.test.ts`: jsdom computes no layout, so this test checks the
  stylesheet itself. The toggle must be a flex sibling that is never absolutely positioned, and
  must meet the minimum target size.

### Documentation

README:

- the *Show* toggle sits beside the input;
- both ways from the apply panel return to the job, with the way back to the results;
- the M5 frontend coverage notes;
- manual step 26 now follows the M5-04 journey (page 2 of a four-filter search, *Sign in to apply*,
  then *Create an account*, back to the results);
- step 15 checks the toggle at 320 and 375 px.

### Checks after the corrections

`scripts/run-checks.sh`: **exit 0**.

| Component | Tests |
| --------- | ----- |
| Identity | 116 passed |
| Jobs | 138 passed |
| Applications | 143 passed |
| Gateway | 27 passed |
| System tests | 154 passed |
| Frontend | 403 passed (34 files) |

- Total: **981**.
- ruff, mypy, ESLint, Prettier and `tsc` reported no issues. The Vite build succeeded (CSS
  32.19 kB, 5.99 kB gzip; JS 403.16 kB, 123.54 kB gzip). `docker compose config` is valid.
- Backend code, Compose files and container files are unchanged by these corrections.

**Deferred to external evaluation:** the re-run of M5-04 and M5-24 in a real browser.

**Limitation:** the layout check (overlap and overflow at 320/375/768/1280 px) cannot be reproduced
in jsdom. The stylesheet test guards against reintroducing the overlay, but no geometry was
measured here.
