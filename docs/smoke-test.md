# Smoke-test procedure

A repeatable procedure for checking a locally started JobBoard stack (NFR-05, UI-13).
It was extended in each milestone, consolidated in M5 (integrated functional
evaluation) and completed with the UI quality checks of M6. Run the sections in order;
sections 2–4 are scripted, sections 5–7 are manual browser checks.

| Section | What | How | Duration (approx.) |
| --- | --- | --- | --- |
| 1 | Clean start | Commands | 2–5 min (image build) |
| 2 | HTTP checks of all endpoints, roles and the proxy | `scripts/smoke-test.sh` (60 checks) | < 1 min |
| 3 | Database outage and recovery | `scripts/check-db-recovery.sh` (22 checks) | 1–2 min |
| 4 | Persistence across restarts and container recreation | `scripts/check-persistence.sh` (30 checks) | 1–3 min |
| 5 | End-to-end workflows in the browser (guest, candidate, employer) | Steps W1–W16 | 15 min |
| 6 | Detailed page checks per milestone (keyboard, screen reader, responsive) | Steps F, A, J, AP | 45–60 min |
| 7 | UI quality checks: consistency, viewports 320/375/768/1280 px, states, keyboard, zoom, contrast (M6) | Steps U1–U13 | 30–45 min |

The scripts need `bash`, `curl` and `sed`, run from the repository root against the
default ports (override with `BACKEND_URL` / `FRONTEND_URL`) and exit with status 1 if a
check fails. Their shared helpers (`scripts/lib/http.sh`) have an offline self-test that
needs no running stack: `scripts/lib/test-http.sh`.

## 1. Start from a clean state

```bash
cp .env.example .env              # once; set POSTGRES_PASSWORD and ACCESS_TOKEN_SECRET
docker compose down -v            # optional: start with an empty database
docker compose up -d --build --wait
docker compose ps                 # db, backend and frontend must be "healthy"
```

## 2. Automated HTTP checks

```bash
scripts/smoke-test.sh
```

Expected output: 60 `PASS` lines and `All smoke checks passed.` (exit code 0).
Every run creates four new accounts with unique addresses
(`smoke-<timestamp>-<n>@example.com`), two job postings titled
`Smoke Engineer <timestamp>-<pid>` and `Smoke Applications <timestamp>-<pid>` (both
closed by the end) and one application, so the script can be repeated.

| Check | Request | Expected |
| --- | --- | --- |
| Backend health | `GET :8000/api/health` | 200, `"status":"ok"` |
| Frontend shell | `GET :8080/` | 200, HTML containing `<div id="root"></div>` |
| API proxy | `GET :8080/api/health` | 200, `"database":"ok"` |
| SPA fallback | `GET :8080/a/client/side/route` | 200, application HTML |
| API 404 through proxy | `GET :8080/api/does-not-exist` | 404 |
| Register candidate | `POST :8080/api/auth/register` | 201, `"role":"Candidate"`, no `password` in the body |
| Register employer | `POST :8080/api/auth/register` | 201, `"role":"Employer"` |
| Duplicate email (other letter case) | `POST :8080/api/auth/register` | 409 |
| Password shorter than 8 characters | `POST :8080/api/auth/register` | 422, error on `password` |
| Unknown role | `POST :8080/api/auth/register` | 422, error on `role` |
| Wrong password | `POST :8080/api/auth/login` | 401 |
| Login (email in upper case) | `POST :8080/api/auth/login` | 200, `access_token` |
| Current user | `GET :8080/api/auth/me` with the token | 200, the registered email |
| No token | `GET :8080/api/auth/me` | 401 |
| Tampered token | `GET :8080/api/auth/me` with a modified token | 401 |
| Job search page | `GET :8080/jobs` | 200, application HTML |
| Employer and second employer log in | `POST :8080/api/auth/login` | 200, `access_token` |
| Create job without token | `POST :8080/api/jobs` | 401 |
| Create job as candidate | `POST :8080/api/jobs` | 403 |
| Create job with a 2-character title | `POST :8080/api/jobs` | 422, error on `title` |
| Create job as employer | `POST :8080/api/jobs` | 201, `"status":"Published"` |
| Search (upper-case text, location, work mode, employment type) | `GET :8080/api/jobs?q=…&location=berlin&work_mode=Remote&employment_type=Full-time` | 200, the new job |
| Search with a non-matching filter | `GET :8080/api/jobs?q=…&work_mode=On-site` | 200, `"total":0` |
| Default pagination | `GET :8080/api/jobs` | 200, `"page":1,"page_size":10` |
| Invalid page / page size | `GET :8080/api/jobs?page=0`, `?page_size=0` | 422 |
| Job details | `GET :8080/api/jobs/<id>` | 200, full description |
| Update by another employer / a candidate | `PATCH :8080/api/jobs/<id>` | 403 |
| Invalid update | `PATCH :8080/api/jobs/<id>` `{"title":"x"}` | 422 |
| Edit and close by the owner | `PATCH :8080/api/jobs/<id>` | 200, new location; then `"status":"Closed"` |
| Closed job in search / details | `GET :8080/api/jobs?q=…`, `GET :8080/api/jobs/<id>` | `"total":0`; 404 |
| Employer job list | `GET :8080/api/employer/jobs` (owner) | 200, includes the closed job |
| Employer job list as candidate | `GET :8080/api/employer/jobs` | 403 |
| Candidate applications page | `GET :8080/applications` | 200, application HTML |
| Second job for the application checks | `POST :8080/api/jobs` (employer) | 201, `"status":"Published"` |
| Apply without token / as employer | `POST :8080/api/jobs/<id>/applications` | 401 / 403 |
| Apply with a 9-character cover letter | `POST :8080/api/jobs/<id>/applications` | 422, error on `cover_letter`, input not echoed |
| Apply with `resume_url` `javascript:alert(1)` | `POST :8080/api/jobs/<id>/applications` | 422, error on `resume_url` |
| Apply as candidate | `POST :8080/api/jobs/<id>/applications` | 201, `"status":"Submitted"` |
| Duplicate application | `POST :8080/api/jobs/<id>/applications` (same candidate) | 409 |
| Candidate's applications | `GET :8080/api/me/applications` | 200, includes `"job_title"` of the job |
| Candidate list as employer | `GET :8080/api/me/applications` | 403 |
| Applicants of the job (owner) | `GET :8080/api/jobs/<id>/applications` | 200, `"candidate_email"` of the candidate |
| Applicants as another employer / as candidate | `GET :8080/api/jobs/<id>/applications` | 403 (no email in the body) / 403 |
| Status change by the candidate / another employer | `PATCH :8080/api/applications/<id>/status` | 403 |
| Invalid status `Accepted` | `PATCH :8080/api/applications/<id>/status` | 422 |
| Mark as Reviewed (owner) | `PATCH :8080/api/applications/<id>/status` | 200, `"status":"Reviewed"` |
| Candidate sees the new status | `GET :8080/api/me/applications?job_id=<id>` | 200, `"status":"Reviewed"` |
| Close the job (owner) | `PATCH :8080/api/jobs/<id>` `{"status":"Closed"}` | 200 |
| Second candidate logs in and applies to the closed job | `POST :8080/api/jobs/<id>/applications` | 200 login; 409 |
| Application kept after closing | `GET :8080/api/me/applications?job_id=<id>` | 200, `"job_status":"Closed"` |
| Applicants kept after closing | `GET :8080/api/jobs/<id>/applications` (owner) | 200, `"total":1` |

## 3. Database outage and recovery

```bash
scripts/check-db-recovery.sh
```

Expected output: 22 `PASS` lines and `All checks passed.` (exit code 0). The script:

1. waits for health 200 and creates an employer, a candidate, a job and an application;
2. runs `docker compose stop db` and expects health 503
   (`{"status":"unavailable","database":"unavailable"}`), and 503 with the generic message
   "The service is temporarily unavailable. Please try again shortly." (no driver, host,
   port or password in the body) for login, job search, the candidate's applications and a
   new registration;
3. runs `docker compose start db` and expects, without restarting the backend: health 200,
   the existing candidate can log in, the job and the application created before the
   outage are returned unchanged, the registration refused during the outage was not
   stored (login 401, then registering the address succeeds with 201) and the employer can
   change the application status. The job is closed at the end.

Each run creates three accounts (`recovery-<timestamp>-<n>@example.com`).

Frontend view of the same outage (steps F11–F12 and J22 below): with the home page open,
the "Service status" panel changes to "Database unavailable" while the database is
stopped and back to "All systems operational" after it is started (within 30 seconds, or
immediately with "Check again"). While the database is stopped, the login page shows
"JobBoard is temporarily unavailable. Please try again in a moment."; after
`docker compose start db` the login works again.

## 4. Persistence across restarts

```bash
scripts/check-persistence.sh
```

Expected output: 30 `PASS` lines and `All checks passed.` (exit code 0). The script
creates an employer, a candidate, a job and an application with the status Reviewed, then

1. runs `docker compose restart backend`, waits for health 200 and checks that both users
   log in with their passwords, the candidate account, the job (details, search, the
   employer's list), the application with its status and cover letter, and the applicant
   list are returned unchanged;
2. runs `docker compose down` and `docker compose up -d --wait` (all containers recreated,
   the `postgres-data` volume kept) and repeats the same checks.

The stack is running again when the script ends. It never deletes the volume; do not run
`docker compose down -v` unless you want to delete all data. (Access tokens issued before
a restart also remain valid because they are signed with the configured
`ACCESS_TOKEN_SECRET`; the SRS does not require this, so the script logs in again.)

Manual browser variant: after the script, log in at <http://localhost:8080/login> with an
account created before the restart (step A4) and open "My applications" or "My jobs";
the data is still shown.

## 5. End-to-end workflows in the browser (M5)

A short walkthrough of the SRS evaluation scenarios through the user interface, with the
pages, roles and states that the detailed steps in section 6 cover one by one. Use new
addresses for each run (e.g. `w-employer-<date>@example.com`,
`w-candidate-<date>@example.com`). The same workflow is automated against an in-memory
backend in `frontend/src/app/workflows.test.tsx` and, against the API, in
`backend/tests/test_evaluation_scenarios.py`.

| # | Step | Expected result |
| --- | --- | --- |
| W1 | As a guest, open <http://localhost:8080>, choose "Create account", register as **Employer**. | "Your account has been created and you are now logged in."; the header shows the address, the "Employer" badge and "My jobs". |
| W2 | "My jobs" → "Post a job"; publish a job (title "Platform Engineer <date>", location "Hamburg, Germany", Remote, Full-time). | "My jobs" shows "Your job “…” has been published." and the job with "Published". |
| W3 | As the employer, open "Find jobs". | The new job is the first result. "My applications" is not offered to employers. |
| W4 | "Log out". | "You have been logged out."; the guest header is shown. |
| W5 | As a guest, search for "platform", location "hamburg", work mode "Remote". | The job is found; the URL contains the search; a non-matching filter (e.g. "On-site") shows "No jobs match your search". |
| W6 | Open the job; choose "Create an account" in "Apply for this job" and register as **Candidate**. | Back on the job page, logged in, with the application form. The header shows "My applications" and no "My jobs". |
| W7 | Submit a cover letter (20+ characters) and a résumé URL `https://example.com/cv.pdf`. | "Your application has been submitted. …" with the status "Submitted". Reloading shows "You have already applied for this job." (no second application possible). |
| W8 | Open `/employer/jobs/new` as the candidate. | "Access denied" (only available to Employer accounts). |
| W9 | "My applications". | The application with the job title, company and "Submitted". |
| W10 | Log out, log in as the employer, "My jobs" → "Applicants" on the job. | The candidate's address, cover letter and résumé link; set "Change status" to "Reviewed" and choose "Update status": "… is now marked as Reviewed.". |
| W11 | Log out, log in as the candidate, "My applications". | The status is "Reviewed" with "The employer has reviewed your application.". |
| W12 | Log out, log in as the employer, choose "Close" on the job in "My jobs". | "… is now closed and hidden from the public job search."; the badge shows "Closed". |
| W13 | As a guest, search for the job and open its URL. | Not in the results; "Job not found". |
| W14 | Log in as the candidate, "My applications". | The application is still listed with "Reviewed" and "This job has been closed by the employer."; the title is no longer a link. |

Return to the search results after logging in (M5-04). Preparation: at least eleven
published jobs that match one search with all four filters (e.g. the jobs of the J-step
preparation in section 6, or eleven jobs titled "Platform Engineer <n>" in "Berlin,
Germany", Remote, Full-time), so that the results have two pages.

| # | Step | Expected result |
| --- | --- | --- |
| W15 | As a guest, open "Find jobs", search with keywords, location, a work mode and an employment type, go to page 2 and open a job there. Choose "Log in to apply", then "Create an account" on the login page, and register a new **Candidate** account. Choose "Back to search results". | After registering: logged in, on the same job page with "Your account has been created and you are now logged in." and the application form; the link at the top reads "Back to search results" (not "Browse all jobs"). Following it shows page 2 of the same search: the URL contains the four filters and `page=2`, the four fields are filled in and "Page 2" is the current page. |
| W16 | Log out. Repeat W15 up to the registration (with another new address), then use the browser's Back button twice instead of the link. | The first Back shows the job page again (as it was opened, still with "Back to search results"), the second one page 2 of the same search with the four filters. The login and registration pages do not reappear. |

## 6. Manual frontend checks per milestone

Open <http://localhost:8080> in a current browser.

### Application shell (M1)

| # | Step | Expected result |
| --- | --- | --- |
| F1 | Load the home page. | Header with the JobBoard logo, introduction heading, footer; tab title "JobBoard". |
| F2 | Press <kbd>Tab</kbd> once. | "Skip to main content" link appears with a visible focus outline. |
| F3 | Press <kbd>Enter</kbd> on the skip link, then <kbd>Tab</kbd>. | Focus moves past the header into the main content. |
| F4 | Visit <http://localhost:8080/does-not-exist>. | "Page not found" page inside the normal header/footer; tab title "Page not found · JobBoard". |
| F5 | Activate "Go to the home page" with the keyboard. | Home page is shown without a full reload. |
| F6 | Activate the "JobBoard" logo link in the header. | Navigates to the home page. |
| F7 | Using the browser's responsive mode, check widths 320, 375, 768 and 1280 px on the home and not-found pages. | No horizontal page scrolling, no overlapping or clipped content, all controls reachable. |
| F8 | Zoom to 200 %. | Content reflows; text remains readable and nothing is cut off. |
| F9 | Enable "reduce motion" in the OS. | No animated transitions (e.g. skip link appears instantly). |
| F10 | With all services healthy, load the home page and look at the "Service status" panel below the introduction and "How JobBoard works". | "All systems operational", "Backend: Available", "Database: Available" (each value with an icon), and "Last checked at <time>". |
| F11 | Keep the page open, run `docker compose stop db`, then choose "Check again" (or wait up to 30 seconds). | "Database unavailable", "Backend: Available", "Database: Unavailable"; the check time is updated. |
| F12 | Run `docker compose start db`, then choose "Check again" (or wait up to 30 seconds). | "All systems operational" again, without reloading the page. |
| F13 | Run `docker compose stop backend`, reload the home page; afterwards `docker compose start backend`. | While stopped: "Service unavailable", "Backend: Unavailable", "Database: Unknown" (no technical error text). After the start and "Check again": "All systems operational". |

### Accounts and access (M2)

Use a new address for each run, e.g. `candidate-<date>@example.com`.

| # | Step | Expected result |
| --- | --- | --- |
| A1 | As a guest, look at the header. | "Log in" and "Create account" buttons on the right. |
| A2 | Choose "Create account" and submit the empty form. | Tab title "Create account · JobBoard". Each field shows a red message with an icon ("Enter your email address.", "Enter a password.", "Choose an account type."); focus moves to the email field. |
| A3 | Enter `test@example`, a 7-character password and submit. | Messages "Enter a valid email address, …" and "Password must contain at least 8 characters."; each message disappears as soon as the field is corrected. |
| A4 | Register with a valid address, an 8-character password and "Candidate". | The button shows "Creating account…" with a spinner; then the home page shows "Your account has been created and you are now logged in." and the header shows the address and a "Candidate" badge. |
| A5 | Choose "Log out". | Home page with the message "You have been logged out."; the header shows "Log in" / "Create account" again. |
| A6 | "Create account" again with the same address in upper case, role "Employer". | Error on the email field: "An account with this email address already exists."; no account is created. |
| A7 | Register a second account with the role "Employer". | Logged in; the header shows an "Employer" badge. Log out. |
| A8 | "Log in" with a wrong password. | Error message "Incorrect email address or password." at the top of the form (focused and announced); the page stays on the login form. |
| A9 | Use "Show password" / "Hide password", then log in with the correct password. | The password becomes readable and hidden again; after login the message "You are now logged in." and the account appear in the header. |
| A10 | Reload the page (<kbd>F5</kbd>). | Still logged in (the session is restored from the stored access token). |
| A11 | Open a second tab of the application, log out in one tab, then switch to the other. | The other tab shows the guest header as well. |
| A12 | While logged in, open <http://localhost:8080/login>. | Redirected to the home page. |
| A13 | With `ACCESS_TOKEN_EXPIRE_MINUTES=1` in `.env` (`docker compose up -d --wait` to apply), log in and wait one minute. | The header returns to the guest state; opening "Log in" shows "Your session has ended. Please log in again." Restore the original value afterwards. |
| A14 | In the browser's developer tools, edit the `jobboard.session` entry in Local Storage (change a character of `accessToken`) and reload. | The session is discarded: guest header; the login page shows "Your session has ended. Please log in again." |
| A15 | Complete A2–A5 using only the keyboard (<kbd>Tab</kbd>, <kbd>Space</kbd> for the account type, <kbd>Enter</kbd> to submit). | Every control is reachable in a logical order with a visible focus outline; radio cards can be selected with the arrow keys. |
| A16 | Check the login and registration pages and the header (guest and logged in with a long email address) at 320, 375, 768 and 1280 px. | No horizontal page scrolling; the header wraps onto two lines on narrow screens; long addresses are shortened with "…"; buttons remain fully visible. |
| A17 | With a screen reader (VoiceOver or NVDA), submit the empty registration form and move through the fields. | The email and password fields announce their label, "required", "invalid" and the error message; the role options are announced as "Candidate"/"Employer" radio buttons in the "Account type" group, with their description and the error message. |

### Job postings and search (M3)

Preparation: two employer accounts (E1, E2) and one candidate account (C) from the steps
above. Use the "Post a job" form (J3) to create at least twelve jobs as E1 with varied
titles, companies, locations, work modes and employment types (or create them with
`curl -X POST :8080/api/jobs` and E1's token), so that pagination appears.

| # | Step | Expected result |
| --- | --- | --- |
| J1 | As a guest, open the home page and choose "Browse jobs" (or "Find jobs" in the header). | Page "Find jobs" (tab title "Find jobs · JobBoard"); "Latest jobs" with job cards, newest first; summary "Showing 1–10 of N jobs."; "Find jobs" is marked as the current section. |
| J2 | As a guest, open <http://localhost:8080/employer/jobs>. | Redirected to "Log in" with "Please log in to continue."; after logging in as E1 the "My jobs" page opens. |
| J3 | As E1 choose "Post a job" and submit the empty form. | Every field shows an error (with icon); focus moves to "Job title"; nothing is created. The description shows a character counter "0 / 5,000". |
| J4 | Enter a 2-character title and a 20-character description, then correct them; complete the form (choose a work mode and an employment type) and choose "Publish job". | Length messages appear and disappear as the fields are corrected; after publishing, "My jobs" shows "Your job “…” has been published." (focused) and the job at the top with the badge "Published". |
| J5 | Open "Find jobs" in the header. | The new job is the first result. |
| J6 | Search for part of the title in a different letter case; then for part of the company name. | The job is found both times; the URL contains `?q=…`; the heading reads "Search results" and receives focus. |
| J7 | Combine keywords, location, a work mode and an employment type that match; then change one filter so that it does not match. | Matching jobs only; then "No jobs match your search" with "Clear search and filters", which restores all jobs. |
| J8 | Without filters, use "Next page", a page number and "Previous page". | Ten jobs per page; no job appears on two pages; the current page number is highlighted; focus moves to the results heading; the summary shows the range (e.g. "Showing 11–20 of 25 jobs."). |
| J9 | Use the browser's back and forward buttons after J6–J8. | The previous searches and pages are shown again, with the form fields matching the URL. |
| J10 | Open a job from the results. | Job details: title, company, location, work mode, employment type, the complete description with its line breaks, "Job summary" with the posting date; "Back to search results" returns to the same search. No edit actions for guests. |
| J11 | As E1 open "My jobs" and choose "Edit" on a job; change the title and the work mode; "Save changes". | Form pre-filled including "Status: Published"; after saving, "Your changes to “…” have been saved." and the updated job in the list. |
| J12 | On "My jobs", choose "Close" on a job. | The button shows "Closing…", then the badge changes to "Closed", the button to "Reopen" (focus stays on it) and the message "“…” is now closed and hidden from the public job search." appears. |
| J13 | As a guest, search for the closed job and open its URL (`/jobs/<id>`). | Not in the results; the details page shows "Job not found". |
| J14 | As E1 open the closed job's details. | Shown with "This job is closed. It is hidden from the public job search…", "Status: Closed" and "Edit job". |
| J15 | As E1 choose "Reopen" on "My jobs" (or set the status to "Published" in the edit form). | The job is published again and appears in the public search. |
| J16 | Log in as E2: open "My jobs" and `/employer/jobs/<E1 job id>/edit`. | "My jobs" lists none of E1's jobs; the edit URL shows "This is not your job posting". (`PATCH /api/jobs/<id>` with E2's token returns 403.) |
| J17 | Log in as C: the header shows no "My jobs"; open `/employer/jobs` and `/employer/jobs/new`. | "Access denied" (only available to Employer accounts). C can browse and open published jobs. |
| J18 | Open `/jobs?page=999`, `/jobs?work_mode=remote&page=abc`, `/jobs/abc`. | "This page is empty" with a link to the last page; the invalid parameters are removed from the URL and all jobs are shown; "Job not found". |
| J19 | Complete J3–J4, J6–J8 and J12 with the keyboard only. | All controls (search fields, drop-down lists, radio cards, page links, Edit/Close buttons) are reachable in a logical order with a visible focus outline; the whole job card highlights when its title link has focus. |
| J20 | Check "Find jobs", a job details page, "My jobs" and the job form at 320, 375, 768 and 1280 px, also with a 120-character title and long words in the description. | No horizontal page scrolling or overlapping; the search form stacks into one column on phones, two on tablets and one row on wide screens; the details summary moves below the description on narrow screens; long text wraps. |
| J21 | With a screen reader, run a search and change the page; close a job on "My jobs". | The result summary ("Showing …") is announced after each search; page links are announced as "Page 2", the current one as "current page"; the status change message is announced. Status badges are read as "Status: Published/Closed". |
| J22 | While the stack runs, stop the database (`docker compose stop db`) and run a search; start it again and choose "Try again". | An error message ("JobBoard is temporarily unavailable…") with "Try again" instead of results; after the restart the results are shown. |

### Applications and review (M4)

Preparation: employer E1 with at least one published job (J), a second employer E2 and
two candidate accounts (C1, C2) from the steps above.

| # | Step | Expected result |
| --- | --- | --- |
| AP1 | As a guest, open J's details page. | Next to the description: "Apply for this job" with "Log in to apply" and "Create an account". |
| AP2 | Choose "Log in to apply" and log in as C1. | Back on J's page with the application form: "Cover letter" (hint with 20–1,000 characters, counter "0 / 1,000 characters") and "Résumé URL (optional)". The header shows "My applications". If J was opened from the search results, its link still reads "Back to search results" and leads to the same results. |
| AP3 | Submit the empty form; then enter a 10-character cover letter and `example.com/cv`. | "Write a cover letter." (focus on the cover letter); then "Cover letter must be at least 20 characters." and "Enter a valid web address starting with http:// or https://, or leave this field empty."; no request is sent. |
| AP4 | Enter a valid cover letter (with a line break) and `https://example.com/cv.pdf`; choose "Submit application". | The button shows "Submitting application…"; the panel changes to "Your application" with "Your application has been submitted. …" (focused), the date and the badge "Submitted" with "Waiting for the employer to review your application.". |
| AP5 | Reload J's page. | Still "Your application" with "You have already applied for this job."; no form. (`POST /api/jobs/<id>/applications` again with C1's token returns 409.) |
| AP6 | Open "My applications" in the header. | Tab title "My applications · JobBoard"; the application with the job title (link), company, "Applied <date>", the status badge and its explanation; "Your cover letter and résumé" reveals the text with its line breaks and the résumé link (opens in a new tab). |
| AP7 | Log in as E1, open "My jobs" and choose "Applicants" on J (or "View applicants" on J's details page). | "Applicants for “J”" with company, location and status; C1's email, "Applied <date>", the full cover letter, the résumé link and "Change status" set to "Submitted". |
| AP8 | Choose "Reviewed" and "Update status". | The button shows "Updating…"; the badge changes to "Reviewed", "status updated <date>" appears, the message "The application from <C1> is now marked as Reviewed." is shown and focus stays on the button. Choosing "Update status" again without a change shows "… is already marked as Reviewed.". |
| AP9 | Log in as C1 and open "My applications". | The status is "Reviewed" with "The employer has reviewed your application.". |
| AP10 | Log in as E2 and open `/employer/jobs/<J id>/applications`; log in as C1 and open the same URL. | E2: "Access denied" with "You can only review applications for job postings that were created with your employer account."; C1: "Access denied" (employer accounts only). Neither sees C1's application. |
| AP11 | As E2, open J's details page. | "Only candidate accounts can apply for jobs. …"; no form. |
| AP12 | As E1, close J on "My jobs"; then open J's applicants. | The applicants page shows "This job is closed and no longer accepts applications. You can still review the applications it received." and C1's application; its status can still be changed. |
| AP13 | Log in as C1 and open "My applications". | The application is still listed with "This job has been closed by the employer."; the title is no longer a link. |
| AP14 | Log in as C2 and open J's URL; then send `POST /api/jobs/<J id>/applications` with C2's token. | "Job not found" (closed jobs are not public); the API returns 409 ("This job is closed and no longer accepts applications."). If J is reopened, C2 can apply again. |
| AP15 | With E1, close a job while C2 has its details page and application form open; then submit the form as C2. | "This job is closed and no longer accepts applications." above the form; the typed text is kept. |
| AP16 | As a new candidate, open "My applications"; as E1, open the applicants of a job without applications. | "You have not applied for any jobs yet" with "Browse jobs"; "No applications yet". |
| AP17 | Create eleven or more applications for one job (several candidates) and page through the applicants and "My applications". | Ten per page, newest first, no duplicates; focus moves to the list heading after a page change. |
| AP18 | Complete AP2–AP4, AP6 and AP7–AP8 with the keyboard only. | All controls (form fields, submit, disclosure, status select, Update status, page links) are reachable in a logical order with a visible focus outline; the disclosure opens with <kbd>Enter</kbd>/<kbd>Space</kbd>. |
| AP19 | Check J's details page (guest, C1 before and after applying), "My applications" and the applicants page at 320, 375, 768 and 1280 px, also with a 1,000-character cover letter and a long résumé URL. | No horizontal page scrolling or overlapping; the application panel moves below the description on narrow screens; long cover letters and URLs wrap; the status select and button stack on phones. |
| AP20 | With a screen reader, submit an invalid application, then a valid one; change a status on the applicants page. | Field errors are announced with their fields; the confirmation is read when it receives focus; badges are read as "Application status: …"; the résumé link is announced as "… (opens in a new tab)"; the status change message is announced. |

Protected pages: opening one as a guest must redirect to the login page with "Please
log in to continue." and return to that page after logging in, and after logging out the
page must require a new login (J2; automated in `frontend/src/auth/RequireAuth.test.tsx`,
`frontend/src/pages/employer/EmployerJobsPage.test.tsx` and
`frontend/src/pages/candidate/MyApplicationsPage.test.tsx`).

## 7. UI quality checks (M6)

Checks of UI-01 to UI-07 in a current Chromium- or Firefox-based browser with its
developer tools. Prepare as for section 5 (an employer with at least eleven published
jobs, one closed job, a candidate with applications, applications with every status).
The page-level overflow check used below is, in the browser console:
`document.documentElement.scrollWidth > document.documentElement.clientWidth` — it must
print `false`.

Representative pages: home, Find jobs (with results and pagination), a job page (as
guest, as candidate, as owner), Log in, Create account, My applications, My jobs, Post a
job, Edit job, the applicants of a job, and an unknown address (Page not found).

| # | Step | Expected result |
| --- | --- | --- |
| U1 | Open the home page as guest, as candidate and as employer. | Introduction with "Browse jobs" plus "Create an account" (guest), "My applications" (candidate) or "Post a job" and "Manage my jobs" (employer); "How JobBoard works" with the three steps for candidates and for employers; the service status panel. |
| U2 | Visit every representative page at 1280 px. | Same header, footer and page width; page titles share one size and weight (only the home heading is larger); cards, panels and form sections share border, radius and shadow; primary actions are filled blue, secondary actions outlined; statuses use the same pill badges; no placeholder text, unfinished sections or controls without an effect. |
| U3 | Set the viewport to **320 px** (device toolbar / responsive design mode) and visit every representative page. | The overflow check prints `false` on every page; nothing overlaps or is cut off; the header shows the logo, the account actions and "Find jobs" on separate rows; buttons that are side by side on wider screens stack; every control can be reached and used. |
| U4 | Repeat U3 at **375 px**. | As U3. |
| U5 | Repeat U3 at **768 px**. | Overflow check `false`; search fields in two columns and results in two columns; "How JobBoard works" in two columns; dashboard items show their actions in a side column; the job page is a single column with the application panel below the description. |
| U6 | Repeat U3 at **1280 px**. | Overflow check `false`; header in one row; the search form in one row; three result columns; the job page with the application panel and summary in a side column. |
| U7 | In the network panel, throttle to "Slow 4G" and open Find jobs, My applications, My jobs and the applicants of a job; then go to page 2 of the search. | Grey placeholder cards and "Loading …" while the first page loads, then the list; during the page change the previous results stay visible, dimmed, until the new page appears; the job page shows "Loading job details…". |
| U8 | Complete W1–W14 with the keyboard only. | The skip link appears on the first <kbd>Tab</kbd>; every control is reachable in a logical order; the focus outline is always visible (also on cards, where it surrounds the whole card); no keyboard trap. |
| U9 | At 1280 px, zoom to 200 % (and separately set the browser's default font size to "Very large"); visit the representative pages. | Content reflows (overflow check `false`); no overlapping or clipped text; all controls remain usable. |
| U10 | Emulate `prefers-reduced-motion: reduce` (rendering panel) and repeat U7. | Spinners and placeholder cards do not keep animating; transitions are instant. |
| U11 | Run the browser's accessibility audit (Lighthouse "Accessibility" or axe DevTools) on the representative pages; then emulate achromatopsia (rendering panel). | No contrast or labelling failures; without colour, statuses (words and marker shapes), errors (icon and text), invalid fields (message) and the current page (filled and announced) remain distinguishable. |
| U12 | With a screen reader, list the landmarks and headings of the home page, Find jobs and a job page, and load the search results. | Landmarks banner, "Main" and "Account" navigation, main, contentinfo; one level-1 heading and an outline without gaps; the placeholder cards are not announced, "Loading jobs…" and then "Showing 1–10 of … jobs." are. |
| U13 | Stop the backend (`docker compose stop backend`), open Find jobs and My jobs, then start it again (`docker compose start backend`) and choose "Try again". | An understandable error ("Something went wrong. Please try again." or the service-unavailable message) without status codes or technical details, with "Try again"; after the restart the list loads. |

## 8. Recording the results

Record each run of the procedure for an evaluation:

| Field | Value |
| --- | --- |
| Date, tester | |
| Commit (`git rev-parse --short HEAD`) | |
| Docker / Compose version (`docker compose version`) | |
| Browser and version, screen reader (if used) | |
| `scripts/smoke-test.sh` | passed / failed checks |
| `scripts/check-db-recovery.sh` | passed / failed checks |
| `scripts/check-persistence.sh` | passed / failed checks |
| W1–W16 | result per step; deviations |
| F, A, J, AP steps | result per step; deviations |
| U1–U13 (with browser, viewport and zoom used) | result per step; deviations |

Failed steps are recorded with the observed behaviour, not corrected silently.
