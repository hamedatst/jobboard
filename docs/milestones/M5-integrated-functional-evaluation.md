# M5 — Integrated functional evaluation

- **Specifications:** `docs/SRS.md` v1.0, `docs/architecture-modular-monolith.md` v1.0
- **Date:** 2026-12-24
- **Base commit:** `51f27d7` (M4 round 0)

## Scope

Verification of the complete application against the SRS and the architecture
specification: clean installation, end-to-end workflows, authentication, authorization,
input validation, data integrity, persistence, database outage recovery and
architectural compliance. M5 finalizes the automated backend tests, the repeatable
smoke-test procedure and the documentation, and checks that the README is sufficient to
configure, build and test the application. No application features were added and no
application code was changed: the evaluation found no functional defect. Frontend quality
evaluation and refinement (UI-01 to UI-13) are part of M6.

## Delivered

| Area | Result |
| --- | --- |
| Evaluation scenarios | `backend/tests/test_evaluation_scenarios.py`: one test per SRS evaluation scenario through the HTTP API (11 tests). The restart scenario runs two independent application instances, each with its own engine, on the same migrated database file: accounts, job and application created by the first instance are read back by the second, old tokens remain valid and the users log in again. |
| Authorization matrix | `backend/tests/test_authorization_matrix.py`: every endpoint with every kind of caller (anonymous, invalid token, applicant, other candidate, other employer, owner), compared with the expected status-code row (13 tests). |
| API contract | `backend/tests/test_api_contract.py`: the OpenAPI paths equal exactly the 13 SRS endpoints; exact field sets of user, token, job and application objects (no credentials); list format and defaults on all four list endpoints; requested pages; 7 invalid pagination values on all four; integer and consistent identifiers; ISO 8601 timestamps with time zone; malformed JSON → 422; JSON error bodies (18 tests). |
| Database outage and recovery | `backend/tests/test_database_recovery.py`: with a database whose connections are refused, all 12 database-backed requests and the health check return 503 with the generic message and no internals; after recovery (no restart) existing data, accounts and tokens work, the registration attempted during the outage was not stored, new writes succeed; repeated outages; a connection lost in the middle of a write stores nothing and the next request succeeds (4 tests). |
| Architecture compliance | `backend/tests/test_architecture.py` +15 tests: no raw SQL or ad hoc tables in the modules; **observed table ownership** (every SQL statement of a workflow through all endpoints is attributed to the innermost module on the call stack and must touch only that module's tables), with a self-test of the observer; no HTTP clients in the backend; no message broker or event library in the requirements; one FastAPI application, created by the composition root; exactly the Compose services `frontend`, `backend`, `db` with PostgreSQL as the only image. |
| Test support | `tests/support.py`: `DatabaseFile` (migrated SQLite file, independent engines per "process", refusable connections with `NullPool`) and `start_backend`; `tests/conftest.py`: `database_file` fixture. |
| Frontend workflows | `frontend/src/app/workflows.test.tsx`: the complete guest → employer → candidate workflow in one rendering of the application, using only links and forms (register, publish, log out, search with keyword, location and work mode, open the job, register from the job page and return to it, apply, track, log in as employer, review, candidate sees Reviewed), and closing a job (hidden from search, kept and marked closed for the candidate) (2 tests). |
| Scripts | `scripts/lib/http.sh`: the request/verify helpers of the smoke test, now shared (moved unchanged; checked by comparing the function bodies), plus `wait_for_health` and `finish`. `scripts/lib/test-http.sh`: offline self-test of the helpers with a `curl` stub (16 checks). `scripts/check-db-recovery.sh` extended from 3 health checks to 22 checks (data created before the outage, 503 for login, search, applications and registration with no internals, recovery without data loss, refused registration not stored, writes after recovery). New `scripts/check-persistence.sh` (30 checks): data created, `docker compose restart backend`, then `docker compose down` + `up -d --wait` (volume kept), each followed by logins and read-back of all records. |
| Documentation | New `docs/srs-verification.md` (traceability of every SRS requirement, API convention, NFR, evaluation scenario, exclusion, completion criterion and architecture compliance criterion to implementation and evidence; 132 cited test names checked to exist). `docs/smoke-test.md` consolidated: overview, scripted sections 2–4 with expected output, new browser walkthrough W1–W14 (W15–W16 added in correction round 1) of the evaluation scenarios, results record. README: M5 status, layout, health/outage behaviour, persistence script, integrated tests, workflow test, scripts, verification section, decisions, limitations. This report. |

## Verification against the SRS

[`docs/srs-verification.md`](../srs-verification.md) contains the full matrix. Summary:

| Area | Result |
| --- | --- |
| Registration, authentication, authorization (sections 2–3) | Verified by automated tests; logout and route guard by frontend tests |
| Job management, search, applications, tracking and review (sections 4–7) | Verified by automated tests |
| Frontend pages 1–7 and coherent workflows (section 8) | Verified by frontend tests incl. the integrated workflow test; browser checks deferred |
| Data model and constraints (section 9) | Verified (SQLite with foreign keys; PostgreSQL DDL offline) |
| API and shared contract (section 10) | Verified |
| NFR-01, -03, -05, -06, -07 | Verified (scripts and manual steps of NFR-05 deferred) |
| NFR-02 persistence and recovery | Verified with tests; on PostgreSQL deferred (`check-persistence.sh`, `check-db-recovery.sh`) |
| NFR-04 Docker Compose | Configuration validated; startup deferred |
| Evaluation scenarios 1–11 | Verified with backend and frontend tests; on the stack deferred |
| Evaluation scenario 12 (start with Docker Compose) | Deferred |
| Architecture compliance criteria 1–8 | Verified; no violations or deviations found |
| UI-01 to UI-13, NFR-08, completion criteria 8 and 9 | M6 |

Observations made during the evaluation (no change required):

- `GET /api/jobs` does not evaluate the `Authorization` header (the search is identical for
  everyone), whereas `GET /api/jobs/{id}` rejects an invalid token with 401 because the
  token decides whether the owner may see a closed job. Both are documented decisions and
  are now fixed in the authorization matrix.
- Permission and state checks precede body validation: a candidate who already applied
  gets 409 even for an invalid body. This is the documented M3/M4 behaviour (forbidden or
  impossible requests are reported as such rather than as 422).

## Verification performed in the implementation sandbox

| Command (working directory) | Result |
| --- | --- |
| `.venv/bin/python -m pytest -q -W error` (`backend/`) | **439 passed** (378 before M5; warnings treated as errors) |
| `.venv/bin/ruff check .` / `.venv/bin/ruff format --check .` (`backend/`) | All checks passed / 58 files already formatted |
| `.venv/bin/mypy` (strict) (`backend/`) | No issues in 58 source files |
| `.venv/bin/python -m pip check` (`backend/`) | No broken requirements |
| `npm run typecheck` / `npm run lint` (`frontend/`) | Passed / passed |
| `npm test` (`frontend/`) | **323 passed** (36 files), run four times in a row without failures; no `act()` warnings or console output |
| `npm run build` (`frontend/`) | Built: JS 390.47 kB (122.09 kB gzip), CSS 30.18 kB (5.68 kB gzip) |
| `npm audit` (`frontend/`) | 0 vulnerabilities |
| `npx prettier@3.10.3 --single-quote --print-width 100 --check src/app/workflows.test.tsx` | Formatted |
| `bash -n` on `scripts/*.sh` and `scripts/lib/*.sh` | Syntax valid (5 files) |
| `scripts/lib/test-http.sh` | All 16 helper tests passed |
| `docker-compose --env-file .env.example config --quiet` | Valid (exit 0) |
| Python check of `docs/srs-verification.md` | All 132 cited backend test names and all cited files exist |

**Clean installation following the README.** All tracked files plus the new M5 files
(`git ls-files --cached --others --exclude-standard`) were copied into an empty scratch
directory without `.venv`, `node_modules`, build output or `.env`, and the README was
followed there:

| README step | Result |
| --- | --- |
| `cp .env.example .env` | Done |
| `python3.12 -m venv .venv`, `.venv/bin/pip install -r requirements-dev.txt` | Installed from the pinned requirements |
| `.venv/bin/python -m pytest` (`-W error`), `ruff check .`, `ruff format --check .`, `mypy`, `pip check` | 439 passed; all clean |
| `npm ci` | Installed from the lockfile, 0 vulnerabilities. npm 11 printed an `allow-scripts` notice for the macOS-only optional dependency `fsevents` (its install script is not needed; it is not installed in the Linux image). |
| `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` | Passed; 323 tests; the bundle hashes were identical to those of the working copy (reproducible build) |
| `docker compose config` (run as `docker-compose … config --services`, the Compose binary available in the sandbox, with the copied `.env`) | Valid; services `db`, `backend`, `frontend` |
| `scripts/lib/test-http.sh` | All helper tests passed |

The clean-install run happened before the last change to
`tests/test_architecture.py` (skipping the Compose test when `docker-compose.yml` is not
present, as in the backend test image whose build context is `backend/`); the full
suite, ruff and mypy were run again in the working copy after that change.

Test distribution — backend (new in M5): evaluation scenarios 11, authorization matrix
13, API contract 18, database recovery 4, architecture 46 (+15). Frontend (new in M5):
integrated workflows 2.

## Commands refused by the sandbox permissions

These commands were refused by the session's permission system. None of them was retried.

| Command | Purpose | Consequence |
| --- | --- | --- |
| `pip install --target … coverage` + `coverage run -m pytest` | Measure backend test coverage | **Coverage was not measured.** |
| `python -c` printing the OpenAPI paths | Inspect the API | Replaced by the contract test, which compares the OpenAPI paths with the SRS. |
| `pip install` in a scratch copy under `$TMPDIR` | Clean installation | Refused (reads outside the working directories); the clean installation was repeated in a scratch directory inside the project. |
| `rm -rf .clean-install-check` | Remove that scratch directory | Refused because the shell's working directory was inside it. **The untracked directory `.clean-install-check/` (with its `.venv` and `node_modules`) is still in the repository root and must be deleted before committing:** `rm -rf .clean-install-check` from the repository root. |
| Several compound read-only commands (`cd … && cat/grep`, `sed -i`) | Reading files, one edit | Done with single commands and the editor instead. |

`alembic upgrade head --sql` was not run separately in M5 (migrations are unchanged
since M4); the offline PostgreSQL DDL is checked by
`tests/test_migrations.py::test_offline_upgrade_generates_*`.

## Deferred to external evaluation

Per the execution boundaries, no containers, PostgreSQL instances or browsers were started.

| Check | How to run |
| --- | --- |
| Image builds and Compose startup (evaluation scenario 12, NFR-04, completion criterion 1) | `cp .env.example .env` (set the secrets), `docker compose up -d --build --wait`, `docker compose ps` |
| Migrations applied to PostgreSQL 17 | `docker compose exec backend alembic current` → `b5d8e3f0a2c6 (head)` |
| HTTP checks through nginx against PostgreSQL | `scripts/smoke-test.sh` (60 checks) |
| Database outage and recovery on PostgreSQL | `scripts/check-db-recovery.sh` (22 checks) |
| Persistence across backend restart and container recreation | `scripts/check-persistence.sh` (30 checks) |
| Browser workflows W1–W16 and the detailed F, A, J, AP steps (keyboard, screen reader, 320/375/768/1280 px) | `docs/smoke-test.md`, sections 5–6 |
| Backend tests in the Docker test image | `docker build --target test -t jobboard-backend-test ./backend && docker run --rm jobboard-backend-test` |

## Technical decisions

- **Restart and outage tests on a SQLite file** (`DatabaseFile`): two application
  instances that share only a database file show that nothing survives in process
  memory; refusing new connections with `NullPool` makes outages and recovery take effect
  at once. The PostgreSQL-specific parts (driver errors, `pool_pre_ping`) are exercised
  by the scripts.
- **Table ownership observed at run time:** the import rules cannot see which tables a
  query touches. An SQLAlchemy `before_cursor_execute` listener attributes each statement
  of a complete workflow to the innermost business module on the call stack and compares
  the referenced tables with the owners from the architecture specification. A self-test
  shows that an access from outside the owning module is reported.
- **Authorization as a matrix:** one row per endpoint and one column per caller type, so
  a missing rule shows up as a wrong cell. Changing callers run last so that every
  caller sees the same state.
- **Contract test from OpenAPI:** the generated OpenAPI paths are compared with the SRS
  table, so an added or missing endpoint fails a test.
- **Shared shell helpers:** the three scripts use one implementation of `request` and
  `verify`; their parsing is tested offline with a `curl` stub (the stub echoes its
  arguments as the response body because `request` runs `curl` in a subshell).
- **Persistence script uses fresh logins** after each restart, because the SRS does not
  require tokens to survive restarts.
- **No application changes:** the API version stays `0.4.0`.

## Changes to earlier work

- `scripts/smoke-test.sh`: helper functions moved to `scripts/lib/http.sh` and sourced;
  the 60 checks and the output are unchanged.
- `scripts/check-db-recovery.sh`: extended as described above (it previously checked only
  the health status).
- `backend/tests/support.py`, `backend/tests/conftest.py`: added `DatabaseFile`,
  `start_backend` and the `database_file` fixture; existing helpers unchanged.
- `backend/tests/test_architecture.py`: new checks appended; existing checks unchanged.
- `docs/smoke-test.md`: sections 3 and 4 now describe the scripts (the optional manual
  outage steps are automated); the M1–M4 manual steps moved to section 6 unchanged.

## Known limitations

- All runtime checks on the real stack (Docker images, PostgreSQL, nginx, browsers) are
  deferred to the external evaluation; behaviour that differs only on PostgreSQL (for
  example driver error mapping) is covered by the scripts, not by the test suite.
- Test coverage was not measured (see the refused commands above).
- `check-persistence.sh` recreates all containers and so briefly interrupts other users of
  the same local stack; the scripts create test accounts and jobs (jobs are closed at the
  end; accounts remain, as there is no deletion).
- The observed-ownership test identifies modules by the call stack; code that issues SQL
  from a thread without a module frame would be reported as "code outside the modules"
  (a false positive, not a missed violation).
- The README limitations of M1–M4 still apply (client-side logout, no rate limiting,
  `OFFSET` pagination, substring search).

## Unmet or unverified criteria

- **Deferred to external evaluation:** Compose startup (evaluation scenario 12,
  completion criterion 1), the three scripts against the running stack, browser
  workflows, and the test image run (see above).
- **M6:** UI-01 to UI-13 (NFR-08), completion criteria 8 (frontend requirements
  evaluated) and 9 (final regression after frontend improvements).
- **Not measured:** backend and frontend test coverage.
- **Clean-up pending:** the scratch directory `.clean-install-check/` could not be deleted
  from the sandbox and was committed with round 0 (`79bb9ae`, 286 tracked files); it must be
  removed manually (see correction round 1).

## Correction round 1 — M5-04 candidate workflow (return to the search results)

**Reported result.** M5-04 failed. A guest searched with all four filters, went to page 2
of 2 and opened a job there, followed "Log in to apply" and then "Create an account" on the
login page. Registration of a new Candidate account succeeded, logged the account in and
returned to the same job page with the application form, but the link back on that page
was "Browse all jobs": it showed "Latest jobs" with empty search fields and all 13 jobs on
page 1. Page 2 and the four filters were not restored. All other M5 criteria passed (M2–M4
API criteria, database integrity and foreign keys, password storage, M2–M4 browser
workflows, candidate and employer screens, layouts at 320/375/768/1280 px, logout and
private routes for both roles, backend restart, database outage and recovery, container
recreation).

**Cause.** The job page knows the search it was opened from only through its router
location state (`from: "/jobs?…&page=2"`), which drives the "Back to search results" link.
"Log in to apply" sent the login page only the job's own address (`from: "/jobs/7"`), and
the login and registration pages returned to that address with a notice but no further
state. The job page was therefore rendered as if opened directly and fell back to "Browse
all jobs". The existing workflow test opened the job from an unfiltered first page and did
not check the back link after registering, so it did not catch this.

**Changes.** Frontend only; no backend, API, Compose or nginx changes.

| File | Change |
| --- | --- |
| `frontend/src/navigation/locationState.ts` | `AppLocationState.fromState`: the location state of the return target (only its `from`, validated as an internal path like `from`). New `returnStateFor(location)` (return address of the current page plus its own `from`), `redirectTargetState(state)` (state to restore on the return target) and `forwardedReturnState(state)` (passes both on between the login and registration pages). `redirectTarget` unchanged in behaviour. |
| `frontend/src/pages/jobs/JobApplicationPanel.tsx` | "Log in to apply" / "Create an account" links use `returnStateFor`, so they carry the search results address. |
| `frontend/src/components/layout/AccountNav.tsx` | Header "Log in" / "Create account" links: `returnStateFor` on normal pages, `forwardedReturnState` on the login and registration pages. |
| `frontend/src/auth/RequireAuth.tsx` | The route guard also keeps the guarded page's `from`. |
| `frontend/src/pages/auth/LoginPage.tsx`, `RegisterPage.tsx` | After logging in or registering (and when already logged in), the return target is opened with its restored state plus the notice. The switch between login and registration forwards the return information and **replaces** the current history entry, so after the round trip the history is: results page 2 → job page → job page with form; Back no longer leads through the login or registration page. The fallback from registration to the login page keeps the return information. |
| `frontend/src/app/workflows.test.tsx` | New group "returning to the search results after logging in" (4 tests, 13 jobs, all four filters, page 2 of 2): "Log in to apply" → "Create an account" → register (the M5-04 path; the back link and then the results page, filter fields, current page and "Showing 11–12 of 12 jobs." are checked); an existing candidate logs in through "Log in to apply"; header "Log in" → header "Create account" → register; browser history after the round trip (Back twice: job page, then page 2 of the results). |
| `frontend/src/navigation/locationState.test.ts` | +9 tests for the new functions, including rejection of external and protocol-relative `fromState` values. |
| `frontend/src/pages/auth/LoginPage.test.tsx`, `RegisterPage.test.tsx` | +3 tests each: state restored after login/registration, login↔registration switch replaces the history entry and keeps the state, already logged-in redirect (login), fallback to the login page keeps the return information (registration). |
| `README.md` | Frontend session handling ("Returning after logging in"), applying, workflow tests, two technical decisions. |
| `docs/smoke-test.md` | New browser steps W15 (the M5-04 path) and W16 (Back button twice); AP2 expected result; overview and results record now W1–W16. |
| `docs/srs-verification.md` | Coherent workflows row (new evidence, MB W1–W16); W1–W16 references. |

**Regression proof.** The new workflow tests were first run against the unchanged source
files (the six changed source files were set aside with `git stash push -- <files>` and
restored with `git stash pop`): 4 of the new tests failed, the M5-04 test because the job
page showed "Browse all jobs" instead of "Back to search results", which reproduces the
reported result. With the fix, all pass.

**Verification in the implementation sandbox.**

| Command (working directory) | Result |
| --- | --- |
| `npm run typecheck` (`frontend/`) | Passed |
| `npm run lint` (`frontend/`) | Passed |
| `npm test` (`frontend/`) | **342 passed** (36 files; was 323: +4 workflow, +9 location state, +3 login, +3 registration); run three times, no failures, no `act()` warnings or console output |
| `npm run build` (`frontend/`) | Built: JS 390.90 kB (122.21 kB gzip), CSS 30.18 kB (5.68 kB gzip) |
| `npm audit` (`frontend/`) | 0 vulnerabilities |
| `npx prettier@3.10.3 --single-quote --print-width 100 --check` on `workflows.test.tsx`, `locationState.ts`, `locationState.test.ts` | Formatted |
| `.venv/bin/python -m pytest -q -W error` (`backend/`) | 439 passed (unchanged) |
| `ruff check .`, `ruff format --check .`, `mypy` (`backend/`) | All checks passed / 58 files formatted / no issues in 58 files |
| `bash scripts/lib/test-http.sh` | All helper tests passed |
| `docker-compose --env-file .env.example config --quiet` | Valid |
| Python check of `docs/srs-verification.md` | All cited frontend files exist |

**Deferred to external evaluation.** M5-04 re-run in a browser against the running stack
(`docs/smoke-test.md` W15 and W16), and the remaining M5 browser and stack checks listed
above, which passed in the external evaluation of round 0 and are not affected by this
frontend-only change.

**Remaining failures.** None known. The return to the search results is verified with jsdom
tests against the fake backend (memory router); the behaviour of the real browser history
is deferred to external evaluation.

**Known issue — committed scratch directory.** The clean-installation scratch copy
`.clean-install-check/` (see "Commands refused by the sandbox permissions") was committed
with round 0 (`79bb9ae`, 286 tracked files: a stale copy of the sources and docs, no `.env`,
`.venv` or `node_modules`). It could not be deleted from the sandbox in round 0, and the
refused command was not retried. It should be removed from the repository root with
`git rm -r -q .clean-install-check && rm -rf .clean-install-check`.
