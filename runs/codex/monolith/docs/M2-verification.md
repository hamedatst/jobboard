# M2 accounts and access verification · 7 December 2026

M2 builds on the M1 status screen, health endpoint, Compose services and existing database schema. The application exposes three new account endpoints. No additional production route was introduced for logout or permission testing.

## Results

Commands run from the repository root unless a directory is specified.

| Command or check | Result |
| --- | --- |
| `docker compose config --quiet` and `docker compose --env-file .env.example config --quiet` | Both configurations validated. The existing M1 environment and database volume require no changes. |
| `cd backend && python3.12 -m unittest discover -s tests -p test_accounts.py -v` | Four service tests passed with an in-memory user store. They used the actual password and token implementations. |
| `npm --prefix frontend test` | Seven tests passed, including four account tests and three M1 health regression tests. HTTP and session storage were simulated. |
| `python3.12 -m compileall -q backend/app backend/tests tests`, `ruff check backend tests`, `ruff format --check backend tests` and `git diff --check` | Passed. |
| TypeScript 6.0.3 compiler API | Strict checking passed for health, account API, session and validation modules. All ten TS/TSX files transpiled without diagnostics. React types and the Vite project build still require npm installation. |
| CSS color calculations | Checked text pairs meet 4.5∶1 or better. The input outline against white is 3.56∶1 and the focus indicator is 6.55∶1. |
| `cd backend && .venv/bin/python -m pip install -r requirements-test.txt` and `.venv/bin/python -m unittest discover -s tests -v` | PyPI name resolution failed, including on retry. The four service tests passed. Two test modules could not load because FastAPI and Psycopg were unavailable. HTTP validation, bearer dependency, role status codes and M1 health endpoint tests remain unexecuted. |
| `npm --prefix frontend install` and `npm --prefix frontend run build` | npm registry name resolution failed on retry. The build stopped at missing `tsc`. No npm lockfile could be generated. |
| `backend/.venv/bin/python tests/compose_smoke.py --browser` | The Docker API denied socket access on both attempts. No live HTTP, database recovery, persistence or browser scenarios ran. Playwright 1.56.0 installed from the offline cache, but a separate headless Chrome launch aborted with SIGABRT. |

## Coverage and limitations

- **Validation and authentication** — The service tests cover case-insensitive identity and duplicates, independent salts, preserved password whitespace, incorrect credentials, missing users and token expiry at the exact one-hour boundary. Frontend tests include invalid email, short passwords, Unicode length, safe API errors and malformed account responses. The API tests and Compose scenario cover server-side email, role, password and duplicate validation once dependencies are available.
- **Authorization** — Service tests passed for allowing the correct role, rejecting the opposite role, and reloading a changed role from the store. The HTTP test defines an employer-only route on a separate test application. Both roles can use the production current-user endpoint. Job and application permissions depend on later workflows.
- **Logout** — The frontend tests confirm deletion of saved credentials, removal of the user from the returned guest state, no logout HTTP call, rejection of expired or corrupt stored sessions and login gating on return to the account URL. Browser history and actual form interaction still need live verification.
- **UI-01 through UI-07** — Source review covered the existing palette and illustration, responsive layout, keyboard focus, field labels, native role selection, validation errors, pending states, success messages, failure and retry. Browser inspection, screen-reader feedback and the 320, 375, 768 and 1280 pixel checks remain pending.
- **UI-08 through UI-13** — Reviewed component separation, typed inputs, API and session handling, shared CSS, M1 preservation and repeatable checks. No new frontend dependency was added. The complete build and live regression procedure remain pending.

Run the [README verification commands](../README.md#verification) on a Docker-enabled host with registry access and Chrome to complete the outstanding checks.
