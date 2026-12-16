# M4 applications and review verification · 8 December 2026

The [README](../README.md) describes the candidate and employer workflows, HTTP contract, local setup and reproducible checks. The implementation uses the existing FastAPI process, PostgreSQL schema, bearer sessions, React and strict TypeScript. Existing volumes need no migration.

## Sandbox results

Commands ran from the repository root with Python 3.12.14 and Node.js 26.5.1. The workspace already had a backend virtual environment and a populated npm cache. The normal install procedure is in the README.

| Command | Result |
| --- | --- |
| `backend/.venv/bin/python -m pip install --disable-pip-version-check --no-index --no-cache-dir -r backend/requirements-test.txt -q` and `backend/.venv/bin/python -m pip check` | Passed. All Python requirements satisfied. |
| `npm --prefix frontend install --offline --cache /private/tmp/jobboard-m3-npm --no-audit --no-fund` and `npm --prefix frontend ls --depth=0` | Passed. No tracked changes to packages or the lockfile. |
| `(cd backend && .venv/bin/python -m unittest discover -s tests -v)` | 34 passed, including 15 new [application tests](../backend/tests/test_applications.py) and all 19 previous tests. |
| `npm --prefix frontend test` | 18 passed, including six new [application tests](../frontend/tests/applications.test.mjs) and all 12 previous tests. |
| `npm --prefix frontend run build` | Strict TypeScript checking and Vite production build passed. |
| `python3.12 -m compileall -q backend/app backend/tests tests` | Passed, including the external smoke scripts. |
| `ruff check backend tests` and `ruff format --check backend tests` | Passed after removing one unused import and formatting. |
| `prettier --check --print-width 100` on application components, shared request and list code, App, job views, job API and the new Node tests | Passed. Used the existing local formatter. |
| `docker compose config --quiet` and `docker compose --env-file .env.example config --quiet` | Both static configuration checks passed. |
| `git diff --check` | Passed. |

npm warned about the environment’s HTTP proxy setting and package install-script policy. pip disabled its unwritable cache during the dependency check. These warnings did not prevent installation, tests or compilation.

## Coverage and decisions

- **Validation and access** — FastAPI tests cover 401, role and ownership denials, missing records, 409 conflicts, 422 input errors, 503 handling, candidate identity, cover letter boundaries, optional HTTP(S) links and protected fields. Service tests use mocked storage. Data access tests check bound parameters and row mapping with mocked cursors.
- **Integrity** — The original database provides foreign keys, the initial Submitted status, allowed statuses and one row per job and candidate. Submission checks publication under a shared row lock and uses the unique constraint to resolve duplicates. Closure leaves applications intact. Neither private list filters out closed jobs. The owner can change status after closure.
- **Pagination** — Jobs and applications share a query that returns rows and totals from one snapshot. Ordering by descending creation time and ID is stable across status changes. Applicant pages include the job title as page metadata so the owner can identify empty and closed postings.
- **UI-01 through UI-04** — The new pages reuse existing layouts, type, form controls and cards. Static review covered wrapping and small-screen stacking. Visual and viewport checks at 320, 375, 768 and 1280 pixels are **Deferred to external evaluation**.
- **UI-05 through UI-07** — Unit tests cover gated routes, error handling, unsafe links, validation and request contracts. Source review covered linked labels and hints, first-error focus, status text, loading, empty, retry and save feedback. A Python calculation using WCAG relative luminance on the CSS color pairs measured 7.87∶1 for Submitted, 7.39∶1 for Reviewed and 7.31∶1 for Rejected. Browser keyboard and accessibility behavior is **Deferred to external evaluation**.
- **UI-08 through UI-11** — Typed models, API calls, request state, forms, review cards and styling have separate responsibilities. Jobs and applications share pagination, loading, cancellation and safe error handling. No new runtime or test packages are required.
- **UI-12 and UI-13** — Account, health and job regression suites passed with isolated dependencies. The smoke suites below retain earlier workflows and add M4 scenarios.

## Deferred to external evaluation

| External runner procedure | Pending evidence |
| --- | --- |
| `python3.12 tests/compose_smoke.py` | Real PostgreSQL constraints, duplicate races, authorized SQL reads and writes, closure retention, outage recovery, volume persistence, API and proxy behavior. |
| `python3.12 tests/compose_smoke.py --browser` with the README prerequisites | Browser form validation, submission, duplicate feedback, tracking, review after closure, keyboard use and layout checks at all four widths. |

No containers, database instances or browsers were launched for M4. The sandbox checks exercise isolated logic and static configuration. Live database and browser results remain unverified. A candidate sees an employer’s new status on the next dashboard load or refresh.
