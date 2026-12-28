# SRS verification matrix

Traceability of every requirement of [`SRS.md`](SRS.md) (v1.0) and every compliance
criterion of [`architecture-modular-monolith.md`](architecture-modular-monolith.md) to
the implementation and to the evidence that verifies it. Prepared in M5 (integrated
functional evaluation) and completed in M6 with the frontend quality requirements UI-01
to UI-13; see the [M5 report](milestones/M5-integrated-functional-evaluation.md) and the
[M6 report](milestones/M6-ui-ux-frontend-quality.md) for the commands and results.

**Evidence types**

| Code | Meaning | Where it runs |
| --- | --- | --- |
| **BT** | Backend test (pytest, real FastAPI application and Alembic migrations, SQLite) | `backend/`, `python -m pytest`; path relative to `backend/` |
| **FT** | Frontend test (Vitest, Testing Library, real pages and router, in-memory fake backend) | `frontend/`, `npm test`; path relative to `frontend/` |
| **ST** | Static check: type checking, linting, configuration validation, offline migration SQL | No running stack needed |
| **SC** | Script against the running Docker Compose stack (`scripts/`) | Requires Docker; **deferred to external evaluation** |
| **MB** | Manual browser step in [`smoke-test.md`](smoke-test.md) | Requires the stack and a browser; **deferred to external evaluation** |

**Status**

- **Verified** — automated evidence (BT/FT/ST) ran and passed in M5, and again after the
  M6 frontend changes.
- **Verified, runtime deferred** — verified with BT/FT/ST; the same behaviour on the real
  stack (PostgreSQL, nginx, browser) is covered by SC/MB, which are deferred to the
  external evaluation runner.
- **Deferred** — only verifiable with the running stack or a browser.

## 1. User roles

| Requirement | Implementation | Evidence | Status |
| --- | --- | --- | --- |
| Guest browses published jobs and views job details | Public `GET /api/jobs`, `GET /api/jobs/{id}`; pages "Find jobs", job details | BT `tests/test_authorization_matrix.py::test_job_search_is_public`, `::test_published_job_details_are_public`; FT `src/pages/jobs/JobSearchPage.test.tsx`, `src/pages/jobs/JobDetailsPage.test.tsx`; MB J1, J10 | Verified, runtime deferred |
| Candidate browses, applies, views own applications | `applications` module; "My applications" | BT `tests/test_authorization_matrix.py` (all rows); FT `src/app/workflows.test.tsx` | Verified, runtime deferred |
| Employer manages own jobs, reviews candidates, updates statuses | `jobs` and `applications` modules; "My jobs", job form, applicants | BT `tests/test_authorization_matrix.py`; FT `src/app/workflows.test.tsx` | Verified, runtime deferred |
| Exactly one role per account: Candidate or Employer | `users.role` with check constraint; registration requires `role` | BT `tests/identity/test_registration.py::test_registration_creates_an_account_with_the_selected_role`, `::test_unknown_role_is_rejected`, `::test_missing_field_is_rejected` | Verified |

## 2. Registration

| Acceptance criterion | Implementation | Evidence | Status |
| --- | --- | --- | --- |
| Email unique, case-insensitively | Unique index on `lower(email)` + service check, 409 | BT `tests/identity/test_registration.py::test_duplicate_email_is_rejected_ignoring_letter_case`; SC `smoke-test.sh` | Verified, runtime deferred |
| Password ≥ 8 characters | `RegistrationRequest` validation (8–128) | BT `::test_password_of_exactly_eight_characters_is_accepted`, `::test_password_outside_allowed_length_is_rejected`; FT `src/auth/validation.test.ts`, `src/pages/auth/RegisterPage.test.tsx` | Verified |
| Passwords securely hashed, never plaintext | Argon2id (`identity/passwords.py`) | BT `tests/identity/test_passwords.py` (5 tests), `tests/identity/test_registration.py::test_password_is_stored_only_as_an_argon2_hash`, `::test_response_never_contains_password_or_hash` | Verified |
| Invalid input and duplicates rejected | 422 / 409 without echoing input | BT `tests/identity/test_registration.py::test_invalid_email_is_rejected`, `::test_non_json_body_is_rejected`, `::test_validation_errors_do_not_echo_the_submitted_password`; `tests/test_api_contract.py::test_malformed_json_bodies_are_rejected_as_invalid_input` | Verified |
| No email verification | Account usable immediately | BT `tests/test_evaluation_scenarios.py::test_candidate_and_employer_can_each_register_and_log_in` | Verified |

## 3. Authentication and authorization

| Acceptance criterion | Implementation | Evidence | Status |
| --- | --- | --- | --- |
| Valid credentials give an authenticated session | `POST /api/auth/login` → HS256 access token; frontend stores it and loads `/api/auth/me` | BT `tests/identity/test_authentication.py::test_login_with_valid_credentials_returns_a_bearer_token`, `::test_current_user_is_returned_for_a_valid_token`; FT `src/auth/AuthProvider.test.tsx`, `src/pages/auth/LoginPage.test.tsx` | Verified, runtime deferred |
| Invalid credentials rejected | 401 with one message for unknown email and wrong password | BT `::test_login_with_invalid_credentials_is_rejected_without_revealing_which_part`; token tests (`::test_expired_token_is_rejected`, `::test_token_signed_with_another_key_is_rejected`, `::test_unsigned_token_is_rejected`, `::test_token_with_tampered_subject_is_rejected`, `::test_token_with_wrong_issuer_is_rejected`, `::test_token_of_an_unknown_user_is_rejected`, `tests/identity/test_tokens.py`) | Verified |
| Candidates cannot access employer-only operations | Role checks in `JobService` / `ApplicationService`, run before body validation | BT `tests/test_authorization_matrix.py::test_only_employers_can_create_jobs`, `::test_only_the_owner_can_update_a_job`, `::test_employers_list_only_their_own_jobs`, `::test_only_the_owner_can_view_the_applicants_of_a_job`, `::test_only_the_job_owner_can_change_an_application_status`; FT `src/auth/RequireAuth.test.tsx` ("denies access to accounts with another role") | Verified |
| Employers cannot modify other employers' jobs | Ownership check in `JobService` (403) | BT `tests/jobs/test_job_management.py::test_other_employers_cannot_modify_a_job`, `tests/test_evaluation_scenarios.py::test_one_employer_cannot_modify_another_employers_jobs`, matrix | Verified |
| Users cannot access another candidate's applications | Candidate list filtered by the authenticated candidate; applicant lists only for the job owner | BT `tests/applications/test_application_tracking.py::test_candidates_see_only_their_own_applications`, matrix `::test_candidates_list_only_their_own_applications`, `::test_only_the_owner_can_view_the_applicants_of_a_job` | Verified |
| Unauthenticated users cannot access protected actions | `CurrentUser` dependency (401 with `WWW-Authenticate: Bearer`) | BT matrix: every protected endpoint returns 401 for anonymous and invalid-token callers; FT `src/auth/RequireAuth.test.tsx` | Verified |
| Logout clears the token and user state | `AuthProvider.logOut` removes the stored session | FT `src/auth/AuthProvider.test.tsx` ("logs out on the client only…"), `src/components/layout/AccountNav.test.tsx`; MB A5 | Verified, runtime deferred |
| After logout, protected pages require a new login | `RequireAuth` route guard | FT `src/auth/RequireAuth.test.tsx` ("requires a new login after logging out from a protected page"); MB J2 | Verified, runtime deferred |
| Logout client-side only; tokens valid until expiry | No logout endpoint; documented | BT `tests/identity/test_authentication.py::test_logout_is_client_side_and_issued_tokens_stay_valid_until_expiry`; `tests/test_api_contract.py::test_the_api_offers_exactly_the_endpoints_of_the_srs` | Verified |
| Simple, documented token approach | README "Access-token approach"; lifetime `ACCESS_TOKEN_EXPIRE_MINUTES` | BT `tests/identity/test_tokens.py::test_token_lifetime_follows_the_configuration`, `tests/test_config.py::test_access_tokens_expire_after_one_hour_by_default` | Verified |

## 4. Job management

| Requirement | Implementation | Evidence | Status |
| --- | --- | --- | --- |
| Employer creates, edits, views and closes own jobs | `POST /api/jobs`, `PATCH /api/jobs/{id}`, `GET /api/employer/jobs`, `GET /api/jobs/{id}` | BT `tests/jobs/test_job_management.py` (33 test functions); FT `src/pages/employer/*.test.tsx`; SC `smoke-test.sh`; MB J3–J15 | Verified, runtime deferred |
| Field lengths: title 3–120, company 2–100, description 30–5,000, location 2–100 | Pydantic constraints + column lengths | BT `::test_text_field_lengths_are_validated_at_the_boundaries`, `::test_each_required_field_must_be_present`; FT `src/jobs/validation.test.ts` | Verified |
| Work mode, employment type, status enumerations | Enums + check constraints | BT `::test_every_work_mode_and_employment_type_is_accepted`, `::test_invalid_values_are_rejected`, `::test_database_enforces_the_allowed_values` | Verified |
| New jobs published by default | `JobCreateRequest.status` default | BT `::test_employer_creates_a_published_job`; `tests/test_api_contract.py::test_job_objects_contain_the_contract_fields` | Verified |
| Required fields validated | 422 with field errors, no echo | BT `::test_each_required_field_must_be_present`, `::test_validation_errors_do_not_echo_the_submitted_text`; FT `src/pages/employer/CreateJobPage.test.tsx` | Verified |
| Employers modify only their own jobs | See section 3 | BT matrix `::test_only_the_owner_can_update_a_job`, `::test_only_the_owner_can_reopen_a_closed_job` | Verified |
| Closing removes the job from public search | Search filters `status = Published` | BT `tests/jobs/test_job_search.py::test_closing_a_job_removes_it_from_public_results`; FT `src/app/workflows.test.tsx`; MB W12–W13 | Verified, runtime deferred |
| Applications remain stored after closing | No cascade; closing only changes `status` | BT `tests/applications/test_application_review.py::test_closing_a_job_keeps_its_applications_reviewable`, `tests/applications/test_application_tracking.py::test_applications_remain_visible_after_the_job_is_closed`, `tests/test_evaluation_scenarios.py::test_a_closed_job_no_longer_accepts_applications` | Verified |
| Job deletion excluded | No `DELETE` route | BT `tests/jobs/test_job_management.py::test_jobs_cannot_be_deleted`, contract endpoint test | Verified |

## 5. Public listings and search

| Acceptance criterion | Implementation | Evidence | Status |
| --- | --- | --- | --- |
| Search by title or company | `q` → `ILIKE` on title or company (wildcards escaped) | BT `tests/jobs/test_job_search.py::test_text_search_matches_title_or_company_case_insensitively` | Verified |
| Filters: location, work mode, employment type | Query parameters, all conditions combined | BT `::test_filters_restrict_the_results`, `::test_all_supplied_conditions_must_match`, `::test_invalid_filters_return_422` | Verified |
| Case-insensitive matching | `ILIKE` | BT `::test_text_search_matches_title_or_company_case_insensitively`; SC `smoke-test.sh` (upper-case query) | Verified, runtime deferred |
| Newest first | `ORDER BY created_at DESC, id DESC` | BT `::test_lists_only_published_jobs_newest_first_with_pagination_info`, `::test_order_follows_creation_time_not_the_identifier` | Verified |
| Paginated, 10 per page by default | `shared/pagination.py` | BT `::test_pages_contain_ten_jobs_by_default_without_gaps_or_duplicates`, `tests/test_api_contract.py::test_every_list_endpoint_returns_items_and_pagination_with_defaults` | Verified |
| Page with the complete description | `GET /api/jobs/{id}`; job details page | BT `::test_anyone_can_open_a_published_job_with_its_full_description`; FT `src/pages/jobs/JobDetailsPage.test.tsx` | Verified |
| Closed jobs excluded | Status filter; details 404 except for the owner | BT `::test_closing_a_job_removes_it_from_public_results`, `::test_closed_jobs_are_visible_only_to_their_employer`, matrix `::test_closed_job_details_are_visible_only_to_the_owner` | Verified |

## 6. Application submission

| Requirement | Implementation | Evidence | Status |
| --- | --- | --- | --- |
| Fields: job, candidate, cover letter 20–1,000, optional résumé URL, timestamp, status | `applications` table and `ApplicationResponse` | BT `tests/applications/test_application_submission.py::test_application_is_stored`, `::test_cover_letter_length_is_validated_at_the_boundaries`, `::test_resume_url_is_optional`, `::test_invalid_resume_urls_are_rejected`; contract `::test_application_objects_contain_the_contract_fields` | Verified |
| Only published jobs | 409 for closed jobs, 404 for missing jobs | BT `::test_closed_jobs_do_not_accept_applications`, `::test_a_reopened_job_accepts_applications_again`, `::test_applying_for_a_missing_job_returns_404` | Verified |
| No second application for the same job | Service check + unique constraint `(job_id, candidate_id)` | BT `::test_a_candidate_cannot_apply_twice_for_the_same_job`, `::test_the_database_rejects_duplicate_applications`, `::test_a_concurrent_duplicate_is_reported_as_a_conflict` | Verified |
| Employers cannot apply | Role check (403) | BT `::test_employers_cannot_apply`, matrix `::test_only_candidates_can_apply` | Verified |
| Saved in PostgreSQL | Alembic migration `b5d8e3f0a2c6`; PostgreSQL DDL generated offline | BT `tests/test_migrations.py::test_offline_upgrade_generates_the_applications_table`; SC `smoke-test.sh`, `check-persistence.sh` | Verified, runtime deferred |
| Initial status Submitted | Server-controlled default | BT `::test_candidate_applies_for_a_published_job`, `::test_server_controlled_fields_cannot_be_set` | Verified |
| Invalid submissions display an appropriate error | 422 field errors; form validation and server messages in the apply panel | BT `::test_validation_errors_do_not_echo_the_submitted_text`; FT `src/pages/jobs/JobApplicationPanel.test.tsx`, `src/applications/validation.test.ts`; MB AP3, AP15 | Verified, runtime deferred |
| File uploads out of scope | Résumé is a URL only | Contract endpoint test (no upload endpoint) | Verified |

## 7. Application tracking and review

| Requirement | Implementation | Evidence | Status |
| --- | --- | --- | --- |
| Candidates view own applications | `GET /api/me/applications`; "My applications" | BT `tests/applications/test_application_tracking.py` (12 test functions); FT `src/pages/candidate/MyApplicationsPage.test.tsx` | Verified |
| Employers view applications of own jobs | `GET /api/jobs/{id}/applications`; applicants page | BT `tests/applications/test_application_review.py::test_employer_sees_applicants_with_email_cover_letter_and_resume`; FT `src/pages/employer/JobApplicantsPage.test.tsx` | Verified |
| Statuses Submitted, Reviewed, Rejected | Enum + check constraint | BT `::test_employer_updates_the_status`, `::test_status_can_change_repeatedly`, `::test_invalid_statuses_are_rejected` | Verified |
| Candidates see job title, submission date, status | `job_title`, `created_at`, `status` (+ `company_name`, `job_status`) | BT `::test_candidate_sees_own_applications_with_job_title_date_and_status`; FT `MyApplicationsPage.test.tsx` | Verified |
| Employers see email, cover letter, résumé link | `candidate_email` via `UserDirectory` | BT `::test_employer_sees_applicants_with_email_cover_letter_and_resume`; FT `JobApplicantsPage.test.tsx` | Verified |
| Only the job owner updates its applications | Ownership check through `JobDirectory` | BT `::test_other_employers_cannot_update_the_status`, matrix `::test_only_the_job_owner_can_change_an_application_status` | Verified |
| Candidates cannot modify statuses | Role check (403) | BT `::test_candidates_cannot_update_statuses_even_of_their_own_applications` | Verified |

## 8. Frontend

| Requirement | Implementation | Evidence | Status |
| --- | --- | --- | --- |
| 1. Public job listings and search | `src/pages/jobs/JobSearchPage.tsx` | FT `JobSearchPage.test.tsx`; MB J1, J5–J9 | Verified, runtime deferred |
| 2. Job details | `JobDetailsPage.tsx`, `JobDetailsView.tsx`, `JobSummaryPanel.tsx`, `JobApplicationPanel.tsx` (`GuestApplyPrompt`, `CandidateApplyPanel`, `AppliedSummary`) | FT `JobDetailsPage.test.tsx`, `JobApplicationPanel.test.tsx`, `src/jobs/backLink.test.ts`; MB J10, AP1–AP5 | Verified, runtime deferred |
| 3. Registration and login | `RegisterPage.tsx`, `LoginPage.tsx` | FT `RegisterPage.test.tsx`, `LoginPage.test.tsx`; MB A1–A17 | Verified, runtime deferred |
| 4. Candidate applications dashboard | `MyApplicationsPage.tsx` | FT `MyApplicationsPage.test.tsx`; MB AP6, AP9, AP13 | Verified, runtime deferred |
| 5. Employer job management dashboard | `EmployerJobsPage.tsx` | FT `EmployerJobsPage.test.tsx`; MB J11–J16 | Verified, runtime deferred |
| 6. Create/edit job form | `CreateJobPage.tsx`, `EditJobPage.tsx` | FT `CreateJobPage.test.tsx`, `EditJobPage.test.tsx`; MB J3–J4, J11 | Verified, runtime deferred |
| 7. Applicants list per employer-owned job | `JobApplicantsPage.tsx` | FT `JobApplicantsPage.test.tsx`; MB AP7–AP12 | Verified, runtime deferred |
| Coherent guest, candidate and employer workflows | Navigation, route guard, return to the job after login/registration with its way back to the same search results (filters and page) | FT `src/app/workflows.test.tsx` (complete workflow through the UI; M5-04: job opened from page 2 of a four-filter search, "Log in to apply" → "Create an account" or login or header links, back link and browser history restore the results), `src/navigation/locationState.test.ts`, `src/pages/auth/LoginPage.test.tsx`, `src/pages/auth/RegisterPage.test.tsx`; MB W1–W16 | Verified, runtime deferred (M5-04 corrected in round 1) |

### Frontend quality (UI-01 to UI-13, NFR-08)

Evaluated and refined in M6; the design system is documented in
[`frontend-design.md`](frontend-design.md). MB U-steps are in section 7 of
[`smoke-test.md`](smoke-test.md).

| Requirement | Implementation | Evidence | Status |
| --- | --- | --- | --- |
| UI-01 Visual design | Design tokens: palette with semantic colours, type scale (display, page title, xl–xs), 4 px spacing scale, radii, shadows; one page-title size; home page introduction and "How JobBoard works" | FT `src/styles/tokens.test.ts`, `src/pages/HomePage.test.tsx`; MB U1, U2, U6 | Verified, runtime deferred |
| UI-02 Visual consistency | Shared card surface (`src/styles/surface.module.css`) for cards, panels and form sections; `Button`/`ButtonLink` variants; `StatusBadge` for job and application statuses; `FieldFrame` for all fields; `PageHeader`, `PagedListSection` and `CardList` for every list page | FT `src/components/forms/fields.test.tsx`, `src/components/lists/PagedListSection.test.tsx`; MB U2 | Verified, runtime deferred |
| UI-03 Complete interfaces | The seven SRS pages plus home, not found, access denied and error pages; no placeholder content, temporary elements or dead controls | FT page tests, `src/app/workflows.test.tsx`; MB U2, W1–W16 | Verified, runtime deferred |
| UI-04 Responsive design | Mobile-first layouts, five documented breakpoints, fluid gutters and card padding, result grid `minmax(min(100%, 20rem), 1fr)`, long text wraps | FT `src/styles/responsive.test.ts` (static fixed-width check of every stylesheet for 320 px); MB U3–U6, U9, F7–F8, A16, J20, AP19 | Static check verified; **browser check at 320/375/768/1280 px deferred** |
| UI-05 Navigation and usability | Role-based main navigation with `aria-current`; role-based home actions; back links to the originating list (with filters and page); confirmations after every action | FT `src/app/routes.test.tsx`, `HomePage.test.tsx`, `src/jobs/backLink.test.ts`, `src/app/workflows.test.tsx`; MB W1–W16, U1, U8 | Verified, runtime deferred |
| UI-06 Application states | Loading (`LoadingState`, `ListSkeleton` placeholders, busy buttons), empty (`EmptyState`), validation (`useForm`, field errors), error (`Alert`, `PageMessage`, generic messages without internals), success (`RouteNotice`, `ActionMessage`, confirmations) | FT `PagedListSection.test.tsx`, `src/hooks/useItemAction.test.ts`, the error, empty and validation cases of the page tests; MB U7, U13 | Verified, runtime deferred |
| UI-07 Accessibility | Landmarks, headings, labels with `aria-describedby`, keyboard operation, visible focus, accessible names, contrast ≥ 5.1:1 for text, information not by colour alone | FT axe-core audits on every page (`src/test/axe.ts`), `tokens.test.ts` (40 contrast pairs), `fields.test.tsx`; ST `npm run lint` (jsx-a11y strict); MB U8–U12, F2–F3, F9, A15, A17, J19, J21, AP18, AP20 | Verified, runtime deferred |
| UI-08 Component-based organization | Components grouped by purpose; pages compose components and hooks; M6 split `JobDetailsView` and `JobApplicationPanel` into focused components | ST `npm run lint` (`react-refresh`, `react-hooks`), `npm run typecheck`; M6 review | Verified |
| UI-09 Separation of concerns | `src/api/` (HTTP), `src/auth/` (session), `src/hooks/` (reusable state), feature logic in `src/jobs/`, `src/applications/`, `src/navigation/`; `src/types/`; `src/styles/`; backend enforces all rules | BT authorization matrix and service tests (rules enforced in the backend); FT API client tests; M6 review | Verified |
| UI-10 Styling and design conventions | Tokens + CSS Modules + composition; no raw colours or sizes in component styles; libraries and decisions documented | FT `tokens.test.ts`, `responsive.test.ts`; `frontend-design.md`; README "Frontend" | Verified |
| UI-11 Frontend code quality | Strict TypeScript, no `any`, casts or non-null assertions in application code, ESLint `strictTypeChecked`, Prettier; duplicated logic moved to `useField`/`FieldFrame`, `useItemAction`, `CardList` | ST `npm run typecheck`, `npm run lint`, `npm run format:check` | Verified |
| UI-12 Functional and architectural preservation | No API, backend, route, Compose or nginx changes in M6; no new features beyond the SRS | BT 439 passed incl. architecture tests; FT 469 passed incl. all M2–M5 workflow tests | Verified, runtime deferred |
| UI-13 Verification and reproducibility | Commands in the README; smoke-test sections 5–7; verification section of `frontend-design.md` | All of the above; M6 report | Verified, runtime deferred |

## 9. Data model and database constraints

| Requirement | Implementation | Evidence | Status |
| --- | --- | --- | --- |
| User, Job, Application with the listed fields | Models in `identity/models.py`, `jobs/models.py`, `applications/models.py`; three migrations | BT `tests/test_migrations.py::test_models_match_migrations`, `::test_migrations_upgrade_and_downgrade_cleanly` | Verified |
| Unique application per `(job_id, candidate_id)` | `uq_applications_job_id_candidate_id` | BT `tests/applications/test_application_submission.py::test_the_database_rejects_duplicate_applications`; ST offline PostgreSQL DDL | Verified |
| Foreign keys enforced | `jobs.employer_id → users.id`, `applications.job_id → jobs.id`, `applications.candidate_id → users.id`, no cascade | BT `tests/jobs/test_job_management.py::test_database_enforces_the_employer_foreign_key`, `tests/applications/test_application_submission.py::test_the_database_enforces_references_and_statuses`, `tests/applications/test_application_review.py::test_the_database_keeps_applications_from_losing_their_job` | Verified (on PostgreSQL: runtime deferred) |
| Job ownership checked by the backend | `JobService`, `ApplicationService` | See sections 3, 4 and 7 | Verified |

## 10. API

| Requirement | Evidence | Status |
| --- | --- | --- |
| The 13 endpoints under `/api` (and no others) | BT `tests/test_api_contract.py::test_the_api_offers_exactly_the_endpoints_of_the_srs` | Verified |
| JSON request and response bodies | BT `::test_malformed_json_bodies_are_rejected_as_invalid_input`, `::test_errors_are_json_objects` | Verified |
| 422 invalid input, 401 authentication, 403 permissions, 404 missing, 409 duplicates, 201 creation | BT `::test_errors_are_json_objects`, the authorization matrix and the module tests | Verified |
| Registration: `email`, `password`, `role`; 201 with user object | BT `tests/identity/test_registration.py::test_registration_creates_an_account_with_the_selected_role` | Verified |
| Login: 200 with `access_token`; Bearer authentication | BT `tests/test_api_contract.py::test_login_returns_a_bearer_access_token_with_its_lifetime` | Verified |
| User objects `id`, `email`, `role`, no credentials | BT `::test_user_objects_contain_the_contract_fields_and_no_credentials` | Verified |
| Job objects (11 fields); creation 201, update and details 200 | BT `::test_job_objects_contain_the_contract_fields` | Verified |
| Application objects (8 fields); `job_title` / `candidate_email` in listings | BT `::test_application_objects_contain_the_contract_fields` | Verified |
| Résumé URL: absolute http(s) or omitted/null | BT `tests/applications/test_application_submission.py::test_invalid_resume_urls_are_rejected`, `::test_resume_url_is_optional` | Verified |
| Submission to an existing closed job: 409 | BT `::test_closed_jobs_do_not_accept_applications` | Verified |
| `q`, `location`, `work_mode`, `employment_type`, `page`, `page_size`; all filters combined | BT `tests/jobs/test_job_search.py` | Verified |
| Lists: `items`, `page`, `page_size`, `total`; defaults 1/10; invalid pagination 422 | BT `tests/test_api_contract.py::test_every_list_endpoint_returns_items_and_pagination_with_defaults`, `::test_every_list_endpoint_honours_the_requested_page`, `::test_every_list_endpoint_rejects_invalid_pagination` | Verified |
| Stable pagination for unchanged data | BT `tests/jobs/test_job_search.py::test_pages_contain_ten_jobs_by_default_without_gaps_or_duplicates`, `tests/applications/test_application_tracking.py::test_applications_are_paginated_without_gaps_or_duplicates` | Verified |
| Employer listing includes published and closed jobs | BT `tests/jobs/test_job_management.py::test_employer_lists_own_published_and_closed_jobs_newest_first` | Verified |
| Consistent identifiers (integers) | BT `tests/test_api_contract.py::test_identifiers_are_integers_and_consistent_across_resources` | Verified |
| ISO 8601 timestamps with time zone | BT `::test_timestamps_use_iso_8601_with_time_zone` | Verified |
| Errors expose no sensitive information | BT `tests/test_errors.py::test_errors_map_to_status_and_safe_json_detail`, `::test_validation_errors_list_fields_without_echoing_input`, `tests/test_database_recovery.py::test_every_database_backed_endpoint_returns_503_during_an_outage`, `tests/test_health.py::test_health_uses_configured_postgres_engine_and_hides_connection_details` | Verified |
| Health: 200 when available, 503 when PostgreSQL is unavailable | BT `tests/test_health.py`; SC `check-db-recovery.sh`; MB F10–F13 | Verified, runtime deferred |
| Recovery without data loss | BT `tests/test_database_recovery.py` (4 tests), `tests/identity/test_authentication.py::test_requests_fail_with_503_while_the_database_is_unavailable_and_then_recover`; SC `check-db-recovery.sh` | Verified, runtime deferred |

## 11. Non-functional requirements

| Requirement | Evidence | Status |
| --- | --- | --- |
| NFR-01 Architecture | BT `tests/test_architecture.py` (46 tests, see section 15) | Verified |
| NFR-02 Persistence and reliability | BT `tests/test_evaluation_scenarios.py::test_the_application_remains_available_after_restarting_the_backend`, `tests/test_database_recovery.py`; ST named volume `postgres-data` in `docker-compose.yml`; SC `check-persistence.sh`, `check-db-recovery.sh` | Verified, runtime deferred |
| NFR-03 Security: hashing, role-based authorization, input validation, secrets from environment | BT `tests/identity/test_passwords.py`, `tests/test_authorization_matrix.py`, validation tests of every module, `tests/test_config.py::test_database_password_is_required`, `::test_access_token_secret_is_required`; ST `${POSTGRES_PASSWORD:?}` / `${ACCESS_TOKEN_SECRET:?}` in Compose, no secret defaults in code | Verified |
| NFR-04 Reproducibility with Docker Compose | ST `docker-compose config` (valid; services `db`, `backend`, `frontend`); clean copy installed and built per README (M5 report) | Verified statically; **startup deferred** |
| NFR-05 Testability: backend tests of core functions and permissions; repeatable frontend smoke test | 439 backend tests, 323 frontend tests; [`smoke-test.md`](smoke-test.md) with three scripts and W/F/A/J/AP steps | Verified (scripts and manual steps deferred) |
| NFR-06 Maintainability | ST `ruff check`, `ruff format --check`, `mypy --strict`, `npm run lint`, `npm run typecheck`; module structure tests | Verified |
| NFR-07 Documentation | README: installation, startup, configuration, database initialization, testing; followed in a clean copy (M5 report) | Verified |
| NFR-08 Frontend quality UI-01–UI-13 | See section 8, "Frontend quality" | Verified, runtime deferred (browser checks U1–U13) |

## 12. Evaluation scenarios

| Scenario | Backend (API) | Frontend (UI) | Running stack | Status |
| --- | --- | --- | --- | --- |
| Candidate and employer register and log in | `test_evaluation_scenarios.py::test_candidate_and_employer_can_each_register_and_log_in` | `workflows.test.tsx` | `smoke-test.sh`; W1, W6, W10 | Verified, runtime deferred |
| Employer publishes a valid job | `::test_employer_can_publish_a_valid_job` | `workflows.test.tsx` | `smoke-test.sh`; W2 | Verified, runtime deferred |
| Public users find the job with search and filters | `::test_public_users_can_find_the_job_using_search_and_filters` | `workflows.test.tsx` | `smoke-test.sh`; W5 | Verified, runtime deferred |
| Candidate submits an application | `::test_candidate_can_submit_an_application` | `workflows.test.tsx` | `smoke-test.sh`; W7 | Verified, runtime deferred |
| Application remains available after restarting the backend | `::test_the_application_remains_available_after_restarting_the_backend` | — | `check-persistence.sh` | Verified, runtime deferred |
| Duplicate application rejected | `::test_a_duplicate_application_is_rejected` | `JobApplicationPanel.test.tsx` | `smoke-test.sh`; W7 | Verified, runtime deferred |
| Candidate cannot publish jobs | `::test_a_candidate_cannot_publish_jobs` | `RequireAuth.test.tsx` | `smoke-test.sh`; W8 | Verified, runtime deferred |
| One employer cannot modify another employer's jobs | `::test_one_employer_cannot_modify_another_employers_jobs` | `EditJobPage.test.tsx` | `smoke-test.sh`; J16 | Verified, runtime deferred |
| Employer views applicants and marks Reviewed | `::test_employer_can_view_applicants_and_mark_an_application_as_reviewed` | `workflows.test.tsx` | `smoke-test.sh`; W10 | Verified, runtime deferred |
| Candidate sees the updated status | `::test_candidate_can_see_the_updated_status` | `workflows.test.tsx` | `smoke-test.sh`; W11 | Verified, runtime deferred |
| Closed job no longer accepts applications | `::test_a_closed_job_no_longer_accepts_applications` | `workflows.test.tsx` | `smoke-test.sh`; W12–W14 | Verified, runtime deferred |
| Application starts with Docker Compose | ST `docker-compose config` | — | `docker compose up -d --build --wait` | **Deferred** |

## 13. Project exclusions

None of the excluded features is implemented: no file upload (résumé URL only), no
messaging or notifications, no social login, password reset or email verification, no
payments, AI recommendations, maps, admin panels, analytics dashboards or cloud
deployment. Evidence: BT `tests/test_api_contract.py::test_the_api_offers_exactly_the_endpoints_of_the_srs`
(no further endpoints), `backend/requirements.txt` and `frontend/package.json` (no such
libraries), the route table `frontend/src/app/routes.tsx`. Status: **Verified**.

## 14. Completion criteria

| # | Criterion | Status |
| --- | --- | --- |
| 1 | Starts using documented commands | ST Compose configuration valid; dependency installation, tests and frontend build followed from the README in a clean copy. **Docker build and startup deferred to external evaluation.** |
| 2 | Frontend communicates correctly with the backend | FT against a fake backend that follows the API contract; BT for the contract; ST nginx `/api` proxy configuration. **Real communication deferred** (`smoke-test.sh` checks the proxy). |
| 3 | PostgreSQL stores all persistent data | ST migrations generate the PostgreSQL schema offline; all data in three tables. **Runtime deferred** (`check-persistence.sh`). |
| 4 | Required workflows operational | Verified with BT and FT (sections 1–8, 12). **Runtime deferred** (`smoke-test.sh`, W1–W16). |
| 5 | Core automated tests execute; results recorded | Verified; results in the M5 and M6 reports. |
| 6 | Known limitations and failed requirements documented | README "Known limitations", M5 and M6 reports. |
| 7 | Architecture specification satisfied | Verified (section 15). |
| 8 | UI-01–UI-13 evaluated and recorded | Evaluated and recorded in the M6 report and section 8 above; automated evidence verified, **browser checks (U1–U13) deferred**. |
| 9 | Final functional regression after frontend improvements | Executed after the M6 changes: backend 439 passed, frontend 469 passed (all earlier tests included), type check, lint, build. **Browser regression (W1–W16) deferred.** |

## 15. Architecture compliance

| Criterion (architecture spec, section 10) | Implementation | Evidence | Status |
| --- | --- | --- | --- |
| 1. One backend application, deployed as one unit | One FastAPI app from `app/main.py`; one `backend` Compose service | BT `tests/test_architecture.py::test_one_backend_application_is_created_by_the_composition_root`, `::test_docker_compose_runs_one_backend_with_its_frontend_and_database` | Verified |
| 2. Modules `identity`, `jobs`, `applications` with the specified responsibilities | Top-level packages; responsibilities in README "Backend architecture" | BT `::test_component_is_a_top_level_package`; module tests per package | Verified |
| 3. Modules use each other only through documented public interfaces without persistence models | `<module>/public.py` | BT `::test_modules_are_used_only_through_their_public_interface`, `::test_public_interface_exposes_no_persistence_types`, `::test_backend_code_makes_no_http_calls` | Verified |
| 4. Each table read and written only by its owning module | Mapped models inside the modules; `JobDirectory` / `UserDirectory` for cross-module reads | BT `::test_each_table_is_owned_by_exactly_one_business_module`, `::test_modules_access_tables_only_through_their_mapped_models`, `::test_each_table_is_read_and_written_only_by_its_owning_module` (SQL observed during a complete workflow), `::test_table_access_observation_reports_access_outside_the_owner` | Verified |
| 5. No dependency cycle | `jobs → identity`, `applications → identity, jobs` | BT `::test_module_dependencies_are_acyclic`, `::test_module_depends_only_on_documented_modules` | Verified |
| 6. API, service and data-access layers; module enforces rules for its data | `api.py`/`schemas.py`, `service.py`, `repository.py`/`models.py` | BT `::test_implemented_module_follows_the_layer_file_convention`, `::test_api_layer_does_not_access_persistence_directly`, `::test_service_layer_is_independent_of_http`; authorization matrix | Verified |
| 7. One PostgreSQL database; foreign keys enforced | One `db` service; FKs in the migrations | BT foreign-key tests (section 9), `tests/test_migrations.py::test_offline_upgrade_generates_postgresql_schema` | Verified (on PostgreSQL: runtime deferred) |
| 8. Shared code without business rules; no broker, event system or separate backend service | `shared/` holds settings, database, errors, pagination | BT `::test_shared_package_does_not_depend_on_modules_or_composition_root`, `::test_no_message_broker_or_event_system_is_used`, `::test_docker_compose_runs_one_backend_with_its_frontend_and_database`; review of `shared/` | Verified |
| Required Compose service names `frontend`, `backend`, `db` | `docker-compose.yml` | BT `::test_docker_compose_runs_one_backend_with_its_frontend_and_database`; ST `docker-compose config --services` | Verified |
| Public interface location documented and the same in every module | README "Module conventions" | BT `::test_implemented_module_follows_the_layer_file_convention` (`public.py` required) | Verified |
| Database initialization documented and repeatable | Alembic, entrypoint `alembic upgrade head` with retries | BT `tests/test_migrations.py`; README "Database initialization" | Verified (startup deferred) |

No architectural violations or deviations were found.

## 16. Deferred to external evaluation

The implementation sandbox runs no containers, databases or browsers. The following
checks are prepared, documented and statically validated, and must be run by the
external evaluation runner:

1. `docker compose up -d --build --wait` (image builds, migrations on PostgreSQL 17,
   health checks).
2. `scripts/smoke-test.sh` (60 checks through the nginx proxy).
3. `scripts/check-db-recovery.sh` (22 checks; PostgreSQL stopped and started).
4. `scripts/check-persistence.sh` (30 checks; backend restart and container recreation
   with the volume kept).
5. The browser steps of [`smoke-test.md`](smoke-test.md) (W1–W16, the detailed F, A, J
   and AP steps, and the UI quality checks U1–U13: viewports 320, 375, 768 and 1280 px,
   keyboard, zoom, reduced motion, contrast and screen reader).
6. `docker build --target test ./backend` and running the test image.
