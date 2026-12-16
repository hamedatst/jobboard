# M5 integrated functional evaluation · 9 December 2026

**60 unit tests passed.** Fresh dependency installation, configuration checks, compilation and the frontend production build passed. Full-stack, database and browser execution is **Deferred to external evaluation**. The [README](../README.md#verification) separates the checks that run without services from those that require the external runner.

## Changes and decisions

- The [access tests](../backend/tests/test_access.py) exercise the production FastAPI dependencies on all eight protected operations with the database driver mocked. The auth suite now uses the real employer dashboard endpoint for its role check. It no longer creates a separate test-only FastAPI endpoint.
- The guest application journey now keeps the selected job, recognized filters and results page through registration and login. The frontend reconstructs a local job route from a positive integer ID and known search fields. Unrecognized parameters and arbitrary redirect destinations are discarded.
- [Static setup checks](../tests/check_setup.py) validate the example configuration, overrides, absence of frontend database credentials, password requirement, build contexts, ports, health dependencies and persistent storage.
- The [external smoke suite](../tests/compose_smoke.py) creates its job and application through the public HTTP contract. It checks a backend-only restart separately from container recreation, then checks recovery of authenticated reads and writes after PostgreSQL returns. [SQL probes](../tests/integrity.sql) require the expected constraint violations on disposable data. [Browser checks](../tests/browser_smoke.py) cover filter restoration and all private page types after logout, including a separate check of the retained bearer token.
- The stack, authentication policy, schema, API and runtime dependencies remain unchanged. The application stores no uploaded files. A candidate sees status changes on the next dashboard load.

## Commands and results

The sandbox used Python 3.12.14, Node.js 26.5.1, npm 11.17.0 and Compose CLI 5.7.0. The Dockerfile targets Node.js 24. A clean source copy excluded the local configuration, virtual environments, installed packages and build outputs. Its generated password stayed in the temporary copy.

| Command or review | Outcome |
| --- | --- |
| `cp .env.example .env`, replace the example password with a random value, then `docker compose config --quiet` | Passed in the clean copy. Local and `--env-file .env.example` checks also passed. |
| `python3.12 tests/check_setup.py` | Passed for defaults, custom variables and the expected rejection of an empty password. |
| `python3.12 -m venv backend/.venv`, `backend/.venv/bin/python -m pip install -r backend/requirements-test.txt`, `backend/.venv/bin/python -m pip check` | Clean installation passed with the pip cache disabled. No broken requirements. |
| `(cd backend && .venv/bin/python -m unittest discover -s tests -v)` | 39 passed. FastAPI TestClient and isolated storage dependencies only. |
| `npm --prefix frontend ci --no-audit --no-fund` | Fresh install from the lockfile with an empty npm cache passed. An earlier offline install with a populated cache also passed. |
| `npm --prefix frontend test` | 21 passed using Node’s test runner, mocked HTTP responses and session storage. |
| `npm --prefix frontend run build` | Strict TypeScript and Vite production build passed. |
| `python3.12 -m compileall -q backend/app backend/tests tests`, `ruff check backend tests`, `ruff format --check backend tests`, `git diff --check` | Passed after correcting import order, formatting and the explicit subprocess return-code handling in the setup check. |
| Static Python inspection of FastAPI route metadata and source imports | All 13 SRS method/path pairs matched after normalizing parameter names. No extra routes. Psycopg imports are confined to data access. Service and data modules have no FastAPI or API-layer imports. |
| Static SQL parsing using `pglast==8.9` installed in a temporary tools directory | The six baseline statements, the constraint probe and its PL/pgSQL block, and 14 data-layer SQL templates parsed. For syntax checks, Psycopg placeholders were represented by numbered parameters and dynamic clauses by representative SQL fragments. No SQL ran. |

npm emitted warnings about the environment’s HTTP proxy setting and script approval settings for esbuild and fsevents. Installation and the production build succeeded. The SQL parser was used only for analysis and is not an application or test dependency.

## Functional coverage

| SRS area | Sandbox evidence | External evidence still required |
| --- | --- | --- |
| Registration, login, current user and logout | Password boundaries, independent salted hashes, case-insensitive duplicates, invalid credentials, token expiry, storage clearing and private route guards | Real account persistence, reload, browser logout and retained token behavior |
| Roles, ownership and privacy | Missing, invalid and expired bearer tokens, persisted role checks, other-employer denials, candidate identity and protected fields | Multiple live accounts and cross-owner reads and writes |
| Jobs and public search | Creation and patch validation, owner checks, public visibility, query parameters, pagination validation and preserved search state | Actual database filtering, tied timestamps across pages, editing and closure |
| Applications and review | Letter and URL boundaries, missing and closed jobs, duplicate handling, applicant visibility, permitted statuses and owner-scoped writes | Concurrent inserts, foreign keys, uniqueness, retained rows, status visibility and review after closure |
| Health and recovery | Simulated connection and query failures, safe 503 responses, successful read with the same token after mocked recovery | Direct and proxied health transitions, successful writes after recovery, backend restart and volume reuse |
| Frontend | Guest, candidate and employer route logic, error handling, API requests, session restoration and strict build | Interactive workflows, rendering, keyboard use and viewport measurements |

## Architecture review

The [Compose model](../compose.yaml) contains one React frontend served by Nginx, one FastAPI process and one PostgreSQL database. The web client uses same-origin JSON requests under `/api`. The [proxy](../frontend/nginx.conf) forwards that prefix to the single backend. No message broker or separate business service is configured.

[API handlers](../backend/app/api) validate requests and delegate to [services](../backend/app/services). The auth module wires the account service to the PostgreSQL user store. Permission checks use the stored user and job owner. [Data access](../backend/app/data) owns connections, parameter binding, ownership predicates, shared pagination and the locked submission statement. The [schema](../database/001_initial.sql) supplies foreign keys, case-insensitive email uniqueness and a unique job/candidate pair. Configuration supplies database credentials. No architecture deviations were identified by source and configuration review.

## Completion criteria and handoff

| SRS completion criteria | M5 status |
| --- | --- |
| 1–4. Startup, frontend/API communication, PostgreSQL persistence and end-to-end workflows | **Deferred to external evaluation**. The local setup and build checks above passed. |
| 5–7. Automated tests, documented limitations and architecture | Unit suites passed, limitations recorded and architecture reviewed. Runtime evidence remains with the external runner. |
| 8. UI-01 through UI-13 | M5 covered workflow completeness, navigation, session and error states, component boundaries and compilation. Comprehensive visual, responsive and accessibility evaluation and refinement remain for M6. |
| 9. Final functional regression after frontend improvements | All unit tests and the build passed after the M5 fix. Repeat after M6. |

The external runner can use `python3.12 tests/compose_smoke.py` for service checks or `.venv/bin/python tests/compose_smoke.py --browser` for the combined run with the [documented prerequisites](../README.md#integrated-smoke-tests-for-the-external-runner). The latter includes 320, 375, 768 and 1280 pixel checks. No containers, database instances, browser processes or substitute runtimes were used in M5. No unresolved functional defect was identified in the permitted checks. Runtime acceptance remains open.
