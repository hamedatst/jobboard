# M5 functional evaluation

## M5-04 candidate workflow correction

The independent runner reached the original posting and its application form after registration and login. **Back to jobs** then opened the first page with all 13 openings. The detail page had received the filtered results query, but the login link, registration flow and post-login redirect carried only the job ID.

Those transitions now carry the original results query alongside the job ID in React Router history state. The regression test opens a posting on page 2 after setting all four filters, registers a Candidate through the login form, and returns to the posting. It checks the application form, the exact results request, the four visible filter values, the selected posting and **Page 2 of 2**. The test reproduced the empty query before the correction and passed afterward.

The independent runner reported passes for the M2–M4 API and browser workflows, database integrity, password storage, all four M5 layout widths, logout and protected routes for both roles, backend restart, database outage and recovery, and container recreation. **Deferred to external evaluation** applies to the browser rerun of M5-04 on the corrected build. Steps 2–4 below reproduce that criterion.

## Sandbox results

The checks used a fresh source copy, new dependency directories and package caches, and a local configuration with distinct generated credentials. The backend checks used Python 3.12.16 and uv 0.13.6. Frontend tests and compilation used Node 22.24.0 with npm 11.17.0. The Docker Compose CLI version was 5.8.1.

| Requirement | Evidence from the sandbox | External acceptance check |
| --- | --- | --- |
| Clean setup, initialization and startup (NFR-02, 04, 07) | Both locked installs passed. Compose rendered nine services and five image build targets. All four backend entrypoints imported with their image-specific dependencies. The 15 PostgreSQL schema statements parsed successfully. | Build images, start on fresh volumes, inspect readiness and access the app through Nginx. |
| Accounts, authentication and authorization (NFR-03) | Tests cover case normalization, password length, Argon2id verification, invalid credentials, token claims and expiry, role gates, logout and return to protected routes. | Concurrent case-variant registration, login and private reads through the gateway. Inspect the stored hash format. Exercise browser logout and Back. |
| Posting, search and pagination | Tests cover ownership, all field limits, literal case-insensitive search, combined filters, stable ordering, empty pages, edits and closure. Jobs now omits submitted values from validation errors. | Create 11 matching postings, retrieve both pages, compare IDs in creation order, edit and close one. Check public and owner views. |
| Submission, tracking and review | Tests cover letter bounds, optional URL, missing resources, wrong role, foreign ownership, candidate isolation, duplicate handling, review statuses and retained lists. | Race two submissions, expect 201 and 409. Verify identities, timestamps and status in both dashboards after review and closure. Attempt duplicate and orphan inserts against PostgreSQL. |
| Persistence and recovery (NFR-02) | Each service probe queries its database per request. Gateway tests exercise a healthy, unavailable and recovered response for each owner. Worker tests cover reconnection after database and AMQP errors. | Stop each database separately, require 503, restore it, then read the same records. Check login, postings and applications after backend restart and full container recreation. Exercise new writes. |
| Microservices architecture (NFR-01, 06) | Compose tests check service names, public ports, database ownership, network reachability, signing-key distribution and durable mounts. Gateway routing tests cover every external method and path. Reviewed service boundaries and transactional event handlers against architecture sections 4–8. | Stop the broker and consumer, commit changes, restart the publishers, then restart the broker with confirmed messages awaiting delivery. Check convergence after duplicate and stale events. |
| Interfaces and repeatability (NFR-05, 08) | 35 frontend tests cover guest, employer and candidate flows with mocked HTTP, including a failed review save, retry and a rejected token during a write. Strict TypeScript and the Vite production build passed. | Run the browser procedure below through the frontend origin. Comprehensive UI-01 through UI-13 evaluation and subsequent regression checks are scheduled for M6. |

The frontend calls same-origin `/api` routes. The gateway forwards those requests to the owning service. Each business service uses its own PostgreSQL connection settings and enforces its own permissions. The request paths use local data, including the Applications projections built from RabbitMQ messages. Static review found no deviation from the specified service boundaries.

The backend and Compose suite passed **140 tests**. Ruff lint, formatting and Python compilation passed. The first dependency audit identified three findings in the frontend test tools. Updating Vitest to 4.1.12 cleared them, and the final `npm audit` reported zero. Vite emitted two non-fatal React Router module-directive warnings during bundling. Commands for reproducing the sandbox checks are in the [README](../README.md#local-development-checks).

The correction rerun passed all 35 frontend tests and all 140 backend and Compose tests. The sandbox collected seven live pytest cases. Runtime results reported by the independent runner are recorded above.

## External runner

Use a fresh checkout with Docker, Compose, curl, Python 3.12 and uv. Configure a new `.env` and install the backend test dependencies using the README. Keep the same shell and working directory for the commands below. The project name provides fresh named volumes. Set available host ports in `.env` before starting.

```sh
# From the repository root
export COMPOSE_PROJECT_NAME="jobboard-m5-$(openssl rand -hex 6)"
docker compose config --quiet
docker compose build
docker compose up -d --wait --wait-timeout 180
docker compose ps

frontend_url="http://$(docker compose port frontend 8080)"
gateway_url="http://$(docker compose port gateway 8000)"
curl -fsS "$gateway_url/api/health"
curl -fsS "$frontend_url/api/health"
curl -fsS "$frontend_url/jobs"
```

Expect nine healthy services, HTTP 200 with `{"status":"ok"}` on both health routes, and the HTML entry page on the frontend deep link. Record this before creating fixtures. Initialization on an empty install requires no manual SQL.

```sh
JOBBOARD_EVAL_URL="$frontend_url" JOBBOARD_EVAL_PROJECT="$COMPOSE_PROJECT_NAME" \
  backend/.venv/bin/python -m pytest -v backend/integration
```

Run the seven cases sequentially. The four HTTP contract cases use the frontend's same-origin API proxy and create unique accounts and postings on each run. Setting only `JOBBOARD_EVAL_URL` runs those four and skips the three Compose cases. The latter derive the gateway address from the explicitly named project and its port mapping. They perform the following checks on that disposable project.

1. Seed an employer, candidate, posting and application. Stop each PostgreSQL service, check aggregate health and an affected operation, then restart that database alone. While Identity's database is down, use an existing employer token to list owned jobs. Review and close the posting. Restart the backend, then recreate the entire stack with volumes retained. Log in again at each stage and compare IDs, content, timestamps, status, candidate tracking and employer review. Confirm that registration, publishing and submitting still work and that duplicates remain rejected.
2. Check that Identity stored an Argon2id hash. Against Applications, attempt a duplicate and two orphan references in individual rolled-back transactions. Expect PostgreSQL SQLSTATE 23505 for the duplicate and 23503 for each missing reference. The applicant list must still contain the original single row.
3. With the broker stopped, register another candidate, edit a published job and close it. Attempt submission while the projection is stale and expect 503. Queue copies of the actual edit and closure envelopes in reverse order in the disposable Jobs outbox. Stop Applications and restart the publishers. Restore RabbitMQ, wait for both publishers to confirm, and restart RabbitMQ while the consumer is still offline. Restore Applications. The delayed candidate must receive 409 for the closed job, the latest title must appear on the retained record, and the application count must stay at one.

A recovered health endpoint reflects HTTP and database readiness. Submission can return a temporary 503 while the event workers reconnect. The recovery tests allow a bounded catch-up interval and fail on an unexpected response. The job-feed freshness check assumes the databases use the local Compose host clock.

## Browser smoke procedure

Use the frontend URL printed by `docker compose port frontend 8080` with the `http://` scheme. Start with a signed-out tab. Use distinct accounts for the owner, a second employer, a candidate and a second candidate, with addresses such as `owner-<run>@example.test` and passwords of at least eight characters. Put the same unique run identifier in the job title or company. Keep the posting's detail, edit and applicants URLs for direct-navigation checks.

| Step | Action | Expected result |
| --- | --- | --- |
| 1. Register and log in | Create an Employer. Try an invalid email and seven-character password first, then valid input. Try the same email with different casing, followed by an incorrect and a correct login. Refresh **My account**. | Invalid inputs and credentials receive feedback. Duplicate registration is rejected. The valid account shows its email and role after refresh. |
| 2. Post and edit | Open **My job postings** → **Create job**. Use title `Systems designer`, company `Studio <run>`, location `Ferrara`, Hybrid and Full-time. Try a short description, then use `Design accessible interfaces for the public sector.` Publish and edit the title to `Senior systems designer`. Publish a second job with a different title and the same company, location, work mode and employment type. | Invalid input prevents publication. A successful save returns to the dashboard. The owner sees both Published postings, including the edited title. |
| 3. Search as a guest | Log out in **My account**. Search by the full mixed-case company name, partial location `rAr`, Hybrid and Full-time. Try a mismatched work mode, then restore Hybrid. Append `&page_size=1` to the filtered results URL and use **Next page**. Record the page-2 URL, then open the edited posting. | The mismatched filter shows an empty state. The matching search has two openings. The second page shows **Page 2 of 2** and links to the older posting with the edited title. |
| 4. Register to apply and return | Choose **Log in to apply**, use the login form’s **Create an account** link and register a Candidate. After the confirmation, log in. Check the job title and application form, then choose **Back to jobs**. Reopen the posting, try a short cover letter and a relative résumé URL, then submit with `I have experience designing accessible public services.` and `https://example.test/work.pdf`. Revisit the job and try again. | Login returns to the same posting with its application form. **Back to jobs** restores the recorded URL, all four filter values, **Page 2 of 2** and the same posting. Validation preserves the form. Success opens **My applications** with title, date and Submitted status. The duplicate receives feedback and the dashboard still contains one submission. |
| 5. Check role and ownership | As this candidate, open the direct job editor and applicant URLs. Sign in as the second candidate and open their tracking dashboard. As the second employer, inspect **My job postings**, then open the recorded edit and applicant URLs. | The candidate cannot manage or review. The second candidate sees none of the first candidate's data. The other employer cannot edit the posting or read its applicants. |
| 6. Review and close | As the owner, choose **View applicants**. Check the email, letter and résumé link, mark the application Reviewed, then sign back in as the candidate. As the owner, close the job using the inline confirmation. Review the retained application again and set Rejected. | Both users see the saved status. The owner retains the Closed posting and its applicant. Public search omits the posting. A guest deep link to the detail shows it is unavailable. The candidate still sees the title, date and final status. |
| 7. Log out and re-enter | From **My account**, choose **Log out**. Use Back, refresh, and visit the protected dashboard directly. Repeat for each role. In developer tools inspect tab storage and the network panel. | The token and user details disappear and private routes require login. API calls go to the frontend origin under `/api`. For a disposable token copied before logout, `GET /api/auth/me` with its bearer header still works until expiry. |
| 8. Check feedback and recovery | Open **Service status**. Use network throttling to observe loading. Stop `jobs-db` on this project, choose **Check again**, and retry a job search. Start `jobs-db` and retry both controls. | The status page changes from Connected to Service unavailable, then back to Connected. The failed search offers a retry and returns data after recovery. |

Repeat representative forms, navigation, listings and review at 320, 375, 768 and 1280 CSS pixels with 100% zoom. Tab through controls and links, operate forms and confirmation by keyboard, check visible focus, and verify labels and status announcements with a screen reader. Check that long titles, email addresses and cover letters wrap, controls remain reachable and the page has no unintended horizontal scrolling. Record the browser/version, viewport, role, step, expected and actual outcome, and test command or screenshot for each failure. Record unexecuted scenarios separately. M6 covers the full visual and accessibility assessment.

After collecting results, run `docker compose down` with the same project name to remove the evaluation containers. The named volumes retain the fixtures.
