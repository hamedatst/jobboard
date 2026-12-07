# M3 job postings and search verification · 7 December 2026

The public list is the landing page. The M1 connection screen is linked from the footer at `/#/status`. The M2 account routes and bearer-token policy continue to serve registration, login, current-user lookup and logout. Existing installations reuse the original database and volume.

## Commands and results

| Check | Result |
| --- | --- |
| `cd backend && .venv/bin/python -m unittest discover -s tests -v` | 19 passed, including 13 account and health regression tests and six job API tests with the data layer mocked. |
| `npm --prefix frontend test` | 12 passed, including seven prior tests and five covering job navigation, validation, query state, API calls and safe errors. |
| `npm --prefix frontend run build` | Strict TypeScript and Vite production build passed. A clean temporary copy also passed `npm ci --offline` with the populated cache followed by `npm run build`. |
| `python3.12 -m compileall -q backend/app backend/tests tests`, `ruff check backend tests`, `ruff format --check backend tests`, `git diff --check` | Passed. |
| `docker compose config --quiet` and `docker compose --env-file .env.example config --quiet` | Both passed. |
| `backend/.venv/bin/python tests/compose_smoke.py --browser` | Docker socket access was denied on both attempts. The suite stopped before starting containers. Native PostgreSQL `initdb` also failed because the host denied shared memory. |
| Playwright Chrome launch and `python -m playwright install chromium --only-shell` | Installed Chrome aborted with SIGABRT. The browser download hosts returned HTTP 403. Visual and keyboard checks in Chrome remain pending. |

## Additional integration checks

The following runs used temporary test adapters outside the application. They loaded the production build, FastAPI application, and original SQL schema. The [Compose smoke suite](../tests/compose_smoke.py) and [Playwright checks](../tests/browser_smoke.py) provide the repeatable full-stack procedure.

- **API and SQL** — A Python TestClient run used PGlite 0.6.2, an embedded PostgreSQL build. A temporary connection adapter passed the data layer’s parameterized SQL to PGlite. The account and [job smoke assertions](../tests/jobs_smoke.py) passed for anonymous, candidate and two employer identities. They exercised invalid fields, role denials, cross-owner edits and closure, retained application rows, closed-job visibility, combination filters, literal percent and underscore searches, 13 timestamp ties, empty pages and per-employer pagination.
- **React workflows** — A Node run used jsdom 31, Testing Library and a fetch adapter to the same FastAPI and embedded PostgreSQL setup. It passed registration, login, empty posting validation and focus, publish, edit, combined search, detail and return, cancellation and confirmation of closure, logout, restricted dashboard access, guest pagination and employer pagination. The check used the built JavaScript bundle.
- **Accessibility** — axe-core 4.14 found zero violations in the rules it could evaluate across empty listings, invalid creation, the employer list, detail, filtered results and guest pagination. jsdom lacks browser layout and canvas rendering. Color contrast was checked separately from the CSS. Tested text pairs reached at least 5.85∶1, the field border measured 3.56∶1 and the focus outline measured 6.55∶1 against white.

## Frontend requirements and remaining checks

| Requirements | Evidence |
| --- | --- |
| UI-01 through UI-04 | Shared typography, colors, controls and responsive layouts reviewed in source. Visual inspection and real viewport measurements at 320, 375, 768 and 1280 pixels are pending. |
| UI-05 through UI-07 | Exercised navigation, validation, first-error focus, empty and success states, protected pages, safe errors and the accessible DOM. Real keyboard traversal and screen-reader checks are pending. |
| UI-08 through UI-11 | Reviewed focused React components, typed API and query handling, shared form and listing styles, partial updates and request cancellation. Type checking and compilation passed. |
| UI-12 and UI-13 | Account and health regression tests passed. The documented Compose run still needs a Docker-enabled environment to verify native Psycopg transport, Nginx proxying, service recovery and volume persistence. |

See the [README verification instructions](../README.md#verification) for setup and test steps.
