# M5 integrated functional evaluation

The M5-04 correction passed **111 backend tests and 27 frontend tests** in the sandbox. Four backend tests require an external runtime and appear as skips in the default suite. The scope follows the [SRS](SRS.md) and [modular monolith specification](architecture-modular-monolith.md).

## M5-04 candidate workflow

The independent evaluator reported that registration and login returned the candidate to the correct job, but **Back to jobs** reset the four filters and pagination. The login link carried only the job id. The corrected flow also carries the originating list query through login, registration and the redirect back to the job.

Run `npm test -- JobsFlow.test.tsx -t 'restores all four'` in `frontend/`. Before the fix, the guest case passed and both candidate cases reproduced the reset. After the fix, all three cases passed. The test checks the four displayed filter values, the listing request, the result count and the posting on page two. Steps 3–4 below cover the live rerun. **Deferred to external evaluation** for the corrected browser workflow.

The evaluator previously reported passes for the M2–M4 API and browser criteria, database integrity and foreign keys, password storage, candidate and employer screens, logout and private routes for both roles, layouts at 320, 375, 768 and 1280 px, backend restart, database outage and recovery, and container recreation.

## Reproducing the sandbox checks

The rehearsal used a new directory containing project source and the milestone changes, with a new Python virtual environment and an empty frontend dependency tree. Tools were Python 3.12.16, Node 26.5.1, npm 11.17.0 and Compose 5.8.1. Package caches supplied previously downloaded distributions where available.

| Step | Command | Result |
| --- | --- | --- |
| Local configuration | `cp .env.example .env`, `docker compose config --quiet`, `docker compose config --services`, `docker compose config --volumes` | Valid. Resolved `frontend`, `backend`, `db` and the named `postgres_data` volume. |
| Backend installation | In `backend/`, `python3.12 -m venv .venv`, then `.venv/bin/python -m pip install -r requirements-dev.txt` and `.venv/bin/python -m pip check` | Passed in the fresh environment. |
| Backend static checks | `.venv/bin/ruff check .`, `.venv/bin/ruff format --check .`, `.venv/bin/python -m compileall -q main.py identity jobs applications shared tests` | Passed. |
| Backend regression | `JOBBOARD_TEST_POSTGRES=0 JOBBOARD_TEST_COMPOSE=0 .venv/bin/python -m pytest -q -rs` | 111 passed, 4 skipped. Includes validation, permissions, failed queries, recovery and dependency boundaries. |
| Frontend installation | In `frontend/`, `npm ci`, `npm audit` | Passed. The initial install reported five findings in test dependencies. Updating Vitest to 4.1.12 and jsdom to 27.4.0 cleared them. |
| Frontend regression and build | `npm test`, `npm run build` | 25 component tests passed in the original clean rehearsal and 27 in the M5-04 rerun. TypeScript and the production bundle passed. Vite reported the existing non-fatal React Router directive warnings. |

The default commands, local URLs, external database tests and opt-in Compose command are in the [README](../README.md).

## Coverage and outstanding runtime evidence

| SRS area | Sandbox evidence | External acceptance check |
| --- | --- | --- |
| Clean setup and health | Configuration resolves, dependencies install, frontend builds, health handler executes a fresh query per request. | From a new Compose project, wait for all three healthy services, open the site and get HTTP 200 on both health URLs. |
| Accounts and access | Registration and login validation, password hashing, safe response fields, bearer lookup, both roles, session restoration and logout. | Register real accounts, reject a case-variant duplicate (409), reject bad credentials (401), and validate stored token expiry. After logout, revisiting a protected page requires login. |
| Jobs and public discovery | Field and enum validation, owner-scoped writes, candidate and guest restrictions, public visibility, combined filters, stable ordering, pagination metadata and UI navigation. | Create and edit a posting. Search it as a guest. Deny a different employer’s edit (403). Verify pagination using persisted jobs with tied creation times. |
| Applications and review | Letter and URL validation, authenticated candidate scoping, transactional submission, duplicate conflict mapping, owner-only review, status updates and pagination. | Race two submissions (201 and 409), verify both foreign keys, reject another candidate’s data access, and follow a saved status from employer to candidate. |
| Closure | Closed-job submission returns 409. Both dashboards can present retained applications for a closed posting. | Use a second candidate to attempt submission after closure. Compare the original application id, letter, status and job title on both dashboards. |
| Persistence | Reviewed schema initialization order, additive DDL, named-volume mount and idempotent module initializers. | Compare the same job, application and account identities after backend restart and after container recreation using the retained volume. |
| Database outage | Health handler tests use a 200 → 503 → 200 sequence. A protected tracking request returns a redacted 503 on a simulated database failure. The next request authenticates again and returns the candidate’s record. The tracking UI also retries with the same session and displays the recovered status. | Stop only `db`, check direct health and the protected API, restore only `db`, then read the original submission and successfully write Reviewed. |
| Architecture | Import test checks public interfaces and absence of cycles. Reviewed the composition root, module repositories, public data types, schema files and Compose service definitions. | Confirm deployment and database constraints under the Compose and PostgreSQL contract tests. |

### Architecture findings

One Uvicorn process hosts routers for all three top-level business packages. Identity owns users and access tokens. Jobs owns postings and references the employer’s user id. Applications owns applications, with database references to jobs and candidate users and a unique job/candidate pair. Review of the SQL found each runtime query confined to its owner’s tables. Shared code handles connections and pagination. The composition root registers routes, maps technical errors and answers health.

Jobs calls identity’s public authorization interface. Applications calls identity for authorization and email lookup and jobs for titles, ownership and submission eligibility. The job status check holds a shared row lock on the application insert’s transaction, so the insert and job closure are ordered at the database. The automated import test detects cross-module imports of internals, business dependencies in shared code, and dependency cycles.

## Repeatable frontend smoke procedure for the external runner

Start a separate disposable project using the README. For a fresh run, choose a new `COMPOSE_PROJECT_NAME`, free frontend/backend ports and an empty project volume. Keep the same project name for restart and recreation. Use the same frontend origin throughout. Use separate browser sessions for the candidate and employer, or explicitly log out when switching roles.

**Fixture.** Use `owner@example.test` for the posting owner, `other@example.test` for another employer and `second@example.test` for another candidate. Reserve `candidate@example.test` for registration from the job in step 4. Choose test passwords of at least eight characters. For a retained-volume rerun, use fresh email addresses and a unique company name.

| Job field | Value |
| --- | --- |
| Title | Service designer |
| Company | Ferrara Studio |
| Description | Work with local teams to design accessible public services. |
| Location | Ferrara |
| Work mode | Hybrid |
| Employment type | Full-time |

1. Open the home page and select **Check again**. Expect **Connected**. Under **Register**, check a malformed email and a short password, then register the owner, other employer and second candidate. A second registration using the owner’s email in uppercase should report a duplicate. Incorrect credentials should leave the login form available for retry.
2. As the owner, open **My postings** and create the fixture. First enter a one-character title and confirm validation. Publish the corrected job and expect **Published**. Open the edit form, change the location to **Ferrara city**, save, reload, and confirm the edit. Record the job id from its URL.
3. Publish ten newer postings with distinct titles and the fixture’s company, location, work mode and employment type. Add two more with a different company and location. In a fresh guest session, open **Find jobs** and confirm 13 postings. Search `STUDIO`, location `erra`, Hybrid and Full-time. Expect 11 postings. Search with Remote for an empty result, then restore Hybrid and search again. Select **Next**, record the results URL on **Page 2 of 2** and open the original **Service designer** posting.
4. Choose **Log in to apply**, then **Create an account** on the login form. Register the reserved email as Candidate and log in. Verify the original job id in the URL and the visible **Cover letter** field. Select **Back to jobs**. Expect the recorded results URL, all four populated search fields, 11 postings, **Page 2 of 2** and the original posting on that page. Reopen it. Try a short letter and a non-HTTP résumé URL. Then submit “I design and test public services with local communities.” and `https://example.test/candidate.pdf`. Expect **My applications** to show the title, date and **Submitted**. Return to the job and retry the valid submission. Expect a duplicate message and one tracking record.
5. Refresh the tracking page. As the second candidate, verify an empty dashboard. As the other employer, try the owner’s edit and applicant URLs. Expect a permission error. As a candidate, directly visit `/employer/jobs/new` and expect the employer-access message.
6. As the owner, open **View applicants**, check the email, entire letter and résumé link target. Select **Reviewed**, save and reload. As the candidate, revisit **My applications** and verify **Reviewed**. Log out, use Back and directly visit `/me/applications`. Each visit must require login. Check the same behavior on the owner’s applicant route after employer logout.
7. For persistence and recovery on this manual stack, run the commands below from the same project. After the backend restart, log in again and check the same tracking record. While the database is stopped, health must return 503 and **Check again** must show **Service unavailable**. After restoration, expect 200, **Connected**, and the retained applicant. Update its status, save, and verify it from the candidate dashboard. Repeat the read after recreation.

   ```sh
   docker compose restart backend
   docker compose up -d --wait
   docker compose stop db
   curl -i http://127.0.0.1:8000/api/health
   docker compose up -d --wait db
   curl -i http://127.0.0.1:8000/api/health
   docker compose down
   docker compose up -d --wait
   ```

   Substitute the configured backend port. Pause between commands for the observations above. The opt-in Compose test automates these service transitions and compares API records by id.
8. Close the original job through the edit form. Expect Closed in **My postings**, removal of that job from public results and a missing public detail. **View applicants** and **My applications** must still show the saved record. The API contract tests check a fresh submission to that job returns 409.

Record the project revision, fixture ids, observed status codes and any failed step. M6 covers the comprehensive frontend review, including layout at 320, 375, 768 and 1280 CSS pixels and real-browser accessibility checks.

**Deferred to external evaluation** — Docker image builds, clean stack startup, all three PostgreSQL contract tests, the Compose lifecycle test and the live browser procedure. Sandbox tests establish handler, component and configuration behavior. Live persistence, database enforcement, recovery and browser behavior remain unverified here.
