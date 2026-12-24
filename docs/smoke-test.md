# Smoke-test procedure

A repeatable procedure for checking a locally started JobBoard stack (NFR-05, UI-13).
It is extended in each milestone as new workflows are added.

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

Expected output: fifteen `PASS` lines and `All smoke checks passed.` (exit code 0).
The account checks create two new accounts with unique addresses
(`smoke-<timestamp>-<n>@example.com`) on every run, so the script can be repeated.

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

## 3. Database outage and recovery

```bash
scripts/check-db-recovery.sh
```

Expected: health is 200, becomes 503 after `docker compose stop db`, and returns to 200
after `docker compose start db`, without restarting the backend.

Frontend view of the same outage (steps F11–F12 below): with the home page open, the
"Service status" panel changes to "Database unavailable" while the database is stopped
and back to "All systems operational" after it is started (within 30 seconds, or
immediately with "Check again").

Optional manual addition: while the database is stopped (`docker compose stop db`), a login
request (see section 4) must return 503 with a generic message and no internal details,
and the login page must show "JobBoard is temporarily unavailable. Please try again in a
moment."; after `docker compose start db` the login works again.

## 4. Persistence across restarts

1. Register an account (browser or `scripts/smoke-test.sh`) and note its email address.
2. Restart and recreate the services, keeping the volume:

   ```bash
   docker compose restart backend && docker compose up -d --wait
   docker compose down && docker compose up -d --wait   # containers recreated, volume kept
   ```

3. Log in with the noted account (step A4 below, or the `curl` command below).

Expected: the stack becomes healthy again each time, and the account still exists and can
log in. (Access tokens issued before a restart remain valid because they are signed with
the configured `ACCESS_TOKEN_SECRET`; the SRS does not require this.)

```bash
curl -s -X POST http://localhost:8080/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"<noted address>","password":"<password>"}'
```

## 5. Manual frontend checks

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
| F10 | With all services healthy, load the home page and look at the "Service status" panel below the introduction. | "All systems operational", "Backend: Available", "Database: Available" (each value with an icon), and "Last checked at <time>". |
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

Protected pages (candidate and employer dashboards) are introduced in later milestones;
from then on, opening one as a guest must redirect to the login page with "Please log in
to continue." and return to that page after logging in, and after logging out the page
must require a new login. At M2 this behaviour is covered by the automated tests in
`frontend/src/auth/RequireAuth.test.tsx`.

Record the date, commit, browser and the result of each step when the procedure is run
for an evaluation.
