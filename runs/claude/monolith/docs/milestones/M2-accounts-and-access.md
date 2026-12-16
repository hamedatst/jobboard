# M2 — Accounts and access: implementation and verification record

- **Date:** 2026-12-12
- **Specifications:** `docs/SRS.md` (v1.0), `docs/architecture-monolith.md` (v1.0)
- **Scope:** registration, login, logout, current-user lookup, and the corresponding account
  interfaces; a documented access-token approach; verification of validation,
  authentication, authorization, and logout behaviour.
- **Preserved workflows:** M1 local startup, database schema (no migration changes), health
  endpoint (200/503 and recovery), service-status home page, 404 and error pages. All M1 tests
  still pass unchanged, except for configuration tests adapted to the new required setting.

## Delivered

| Area | Result |
| --- | --- |
| API | `POST /api/auth/register` (201 user `{id, email, role}`; 409 duplicate ignoring case; 422 invalid input), `POST /api/auth/login` (200 `{access_token, token_type: "bearer", expires_in}`; 401 incorrect credentials; 422), `GET /api/auth/me` (200 user; 401 missing/invalid/expired token with `WWW-Authenticate: Bearer`). No logout endpoint (SRS). |
| Layers | API: `api/routes/auth.py`, `schemas/auth.py`, `api/dependencies.py` (`get_current_user`, HTTP Bearer), `api/errors.py` (central mapping of domain errors to 401/403/409, sanitised 422, 503 on database outage, generic 500). Service: `services/auth_service.py` (register, log in, authenticate), `services/authorization.py` (`ensure_role` → 403). Data access: `repositories/user_repository.py` (case-insensitive lookup via `lower(email)`, insert in a savepoint, unique-index violation → 409). Shared: `core/passwords.py` (Argon2id), `core/tokens.py` (JWT HS256), `domain/errors.py`. |
| Security | Argon2id password hashes; HS256 tokens with `sub`/`iat`/`exp`, algorithm pinned, required claims; secret from `JWT_SECRET_KEY` (≥ 32 characters, required); lifetime `ACCESS_TOKEN_EXPIRE_MINUTES` (default 60, 5–1440); same 401 message and similar timing for unknown email and wrong password; validation errors never echo input; `Cache-Control: no-store` on login and `/me`; strict Content-Security-Policy, `nosniff`, and `Referrer-Policy` headers on the SPA in nginx. Migrations no longer need any API secret (`DatabaseSettings`). |
| Frontend | `AuthProvider` state machine (`restoring` → `authenticated` / `anonymous` / `unverified`) with token storage in `localStorage`, verification via `/me` on start-up, automatic end at expiry, cross-tab logout, and client-side logout. Pages: **Log in** (`/login`), **Create account** (`/register`, role choice cards, automatic login), **My account** (`/account`, protected: email, account type, login expiry, logout). Route guard `RequireAuth` with return to the requested page. Header navigation: *Log in* / *Create account* or *My account* / *Log out*. Reusable `FormField`, `TextField`, `PasswordField` (show/hide), `ChoiceGroup`, `Spinner`, `LoadingState`, extended `Alert` tones, `useForm` hook. |
| Configuration | `JWT_SECRET_KEY` and `ACCESS_TOKEN_EXPIRE_MINUTES` in `docker-compose.yml` (local-development default secret), `.env.example`, and `backend/.env.example`. |
| Documentation | README: new section "Authentication and access tokens" (endpoints, validation rules, hashing, token format, expiration policy, logout semantics, authorization, frontend storage, CSP), configuration table, tests, extended smoke test (steps 8–16), technical decisions, frontend conventions. |

## Verification performed in the sandbox

| Command | Result |
| --- | --- |
| `cd backend && .venv/bin/ruff check .` | All checks passed |
| `cd backend && .venv/bin/ruff format --check .` | 55 files already formatted |
| `cd backend && .venv/bin/mypy` (strict) | Success: no issues found in 55 source files |
| `cd backend && .venv/bin/pytest -W error` | **140 passed**, 17 skipped: 16 PostgreSQL integration tests (`TEST_DATABASE_URL` not set; 6 of them new for accounts) and the frozen-server timeout test (local port binding not permitted in the sandbox) |
| `uv pip check` (backend virtualenv) | All installed packages are compatible (new: PyJWT 2.15.1, argon2-cffi 25.1.0) |
| `uv pip install --dry-run --only-binary :all: --python-platform {x86_64,aarch64}-manylinux_2_28 --python-version 3.12 …` | Binary wheels exist for the Docker image platforms (no compiler needed) |
| `cd backend && env -u JWT_SECRET_KEY DATABASE_URL=… .venv/bin/alembic upgrade head --sql` | Valid offline SQL without the token secret |
| App factory probe with Compose-style environment (unreachable database) | `/api/health` 503, register/login 503 with a generic message, `/me` without token 401, `/api/docs` 200 |
| `cd frontend && npm run check` (typecheck, ESLint `--max-warnings=0`, Prettier, Vitest, build) | All passed; **101 tests** in 10 files; build JS 347 kB (109 kB gzip), CSS 14.4 kB (3.4 kB gzip) |
| Repeated Vitest runs (18 sequential, 16 in concurrent pairs) | No failures |
| `docker-compose config --quiet` (with and without `--env-file .env.example`) | Valid; backend receives `JWT_SECRET_KEY` and `ACCESS_TOKEN_EXPIRE_MINUTES` |
| Inspection of `dist/index.html` and bundle | No inline scripts or styles, no `eval`/`new Function`: compatible with the CSP |

Backend tests by file: `test_auth_api.py` 63, `test_tokens.py` 16, `test_config.py` 17,
`test_auth_service.py` 11, `test_passwords.py` 6, `test_authorization.py` 5,
`test_user_repository.py` 4, plus the M1 files. Frontend tests by file: `validation.test.ts`
24, `auth.test.ts` 14, `LoginPage.test.tsx` 11, `routes.test.tsx` 10, `AccountPage.test.tsx` 9,
`sessionStorage.test.ts` 9, `RegisterPage.test.tsx` 7, plus the M1 files.

Mutation checks (each change was reverted afterwards; all were detected):

| Mutation | Result |
| --- | --- |
| Login skips the password check | 3 backend tests fail |
| Missing/invalid token mapped to 403 instead of 401 | 10 backend tests fail |
| Token verification without required claims and expiry | 6 backend tests fail |
| Frontend logout keeps the stored token | 3 frontend tests fail |

### Acceptance criteria covered by automated tests

| SRS criterion | Evidence |
| --- | --- |
| Register with email, password, role | `test_register_creates_an_account_with_the_chosen_role`, `RegisterPage` "creates the account…" |
| Unique email, case-insensitive | API 409 test, service test, repository SQL test, integration tests (pre-check and unique-index path) |
| Password ≥ 8 characters | 422 tests incl. 7 characters and 7 emoji; accepted 8-character cases; frontend validation |
| Passwords hashed, never plaintext | `test_register_stores_only_a_password_hash`, password tests, integration `stored_hash` check |
| Invalid input and duplicates rejected | 20 parametrised 422 cases, malformed bodies, 409 |
| Valid credentials → authenticated session; invalid rejected | login 200/401 tests, `/me` tests, `LoginPage` tests |
| Unauthenticated users cannot access protected actions | `/me` 401 cases; test-only protected route 401; frontend `RequireAuth` redirect |
| Role-based restriction (403) | `ensure_role` tests and the 401 → 403 → 200 chain |
| Logout clears token and user state; protected pages need login again | `AccountPage` logout tests (header and page), cross-tab logout |
| Logout client-side only; tokens valid until expiry | `test_tokens_stay_valid_until_expiry_because_logout_is_client_side`, `test_there_is_no_logout_endpoint` |
| Tokens expire per documented policy | token expiry tests (backend), automatic session end (frontend), README policy |
| No sensitive data in user or error responses | response-shape tests, no echoed passwords, 503/500 tests |

## Deferred to external evaluation

These need Docker, PostgreSQL, or a real browser and were not run here, per the execution
boundaries of this experiment.

| Check | How | Expected |
| --- | --- | --- |
| Images build with the new backend dependencies | `docker compose up --build --detach --wait` | All three services healthy |
| PostgreSQL integration tests | `docker compose exec db createdb -U jobboard jobboard_test`, then `TEST_DATABASE_URL=postgresql://jobboard:jobboard_local_dev@localhost:5432/jobboard_test .venv/bin/pytest -m integration` | 16 passed |
| API flow against the stack | `curl` commands in README "Authentication and access tokens" | 201 → 200 token → 200 user; duplicate (other case) 409; wrong password 401; no token 401 |
| Accounts and tokens survive restarts | `docker compose restart backend`, then `/api/auth/me` with the earlier token and log in again | 200 and 200 |
| Accounts survive container recreation | `docker compose down && docker compose up -d --wait`, then log in | 200 |
| CSP does not block the application | Load <http://localhost:8080> with browser developer tools open | No CSP violations in the console; app works |
| Frontend smoke test steps 1–16 | README "Frontend smoke test" | As listed per step |
| Responsive layout of `/login`, `/register`, `/account`, header (logged in and out) | Widths 320, 375, 768, 1280 px | No horizontal overflow or overlap; header links wrap below the brand on narrow screens |
| Browser accessibility and contrast audit of the new pages | axe DevTools or Lighthouse, keyboard and screen reader check | No violations; errors announced with their fields |

## Frontend quality requirements (UI-01 – UI-13)

| Requirement | Status in M2 |
| --- | --- |
| UI-01 Visual design | Auth pages use the existing tokens: centred card layout, clear hierarchy, role choice cards. Final visual inspection deferred (browser). |
| UI-02 Consistency | Same buttons, alerts, cards, focus ring, and spacing scale; one form-field component family for all inputs. |
| UI-03 Complete interfaces | Login, registration, and account pages are complete; no placeholder links or dead controls. The account page shows real data only. |
| UI-04 Responsive | Single-column forms, choice cards stack below 30 rem, header wraps; verification at the four widths deferred (browser). |
| UI-05 Navigation and usability | Header links for every auth state, active link marked, links between login and registration, return to the requested page after login, automatic login after registration. |
| UI-06 States | Loading (session check, submitting), validation, incorrect credentials, unreachable API, server error, success (welcome, logged out), expiry notice, session-check failure with retry; no technical details shown. |
| UI-07 Accessibility | Labels, hints and errors linked via `aria-describedby`, `aria-invalid`, focus moved to the first invalid field, `role="alert"` for form errors, `role="status"` for notices, fieldset/legend for the role choice, password toggle with `aria-pressed`, `autocomplete` attributes, 44 px controls; axe-core checks of `/login` (also with errors), `/register` (also with errors), `/account`. Calculated contrast of new colour pairs: info text `#1e40af` on `#eff6ff` 8.0 : 1; text `#17202b` and muted text `#4b5767` on the selected choice card (`#eff6ff`) 15.1 : 1 and 6.8 : 1; active link `#1d4ed8` on white 6.7 : 1. Browser audit deferred. |
| UI-08 Components | Reusable form components and `ChoiceGroup`; auth feature split into provider, guard, forms, navigation, validation, error mapping, storage. |
| UI-09 Separation of concerns | API calls in `src/api`, state in `AuthProvider`/`useForm`, rules in `validation.ts`, messages in `submitErrors.ts`, presentation in components; the backend enforces all rules. |
| UI-10 Styling | CSS Modules and tokens only; no new libraries (no frontend dependency added in M2). |
| UI-11 Code quality | Strict TypeScript, no `any`, type guards for API responses and router state, ESLint strict type-checked rules with zero warnings. |
| UI-12 Preservation | M1 routes, health panel, and API contract unchanged; new behaviour matches the SRS API contract. |
| UI-13 Verification | 101 frontend tests, build, documented smoke test steps; browser checks deferred. |

## Known limitations

- Runtime behaviour in Docker, against PostgreSQL, and in real browsers has not been verified
  in this sandbox (see the deferred checks).
- An independent review of the M2 changes by a separate agent (as done for M1) stopped early
  because of an API usage limit and produced no findings. Only the implementer's own review,
  the mutation checks, and the automated checks above were completed.
- Tokens cannot be revoked before expiry (client-side logout, as the SRS specifies). A copied
  token stays valid for up to `ACCESS_TOKEN_EXPIRE_MINUTES`.
- The token lives in `localStorage`, so it is readable by any script running on the page. The
  CSP mitigates injected scripts but does not apply to the Vite development server.
- There is no rate limiting or lockout for login attempts (not required by the SRS).
- The Compose default `JWT_SECRET_KEY` is public and for local development only.
- Registration reveals whether an email address is registered (409), as the SRS requires.
- No frontend page is restricted to a single role yet; role-specific pages and their guards
  arrive with the job and application dashboards.
- Email addresses are validated with the browser's `type="email"` pattern (ASCII, dot in the
  domain); internationalised addresses are rejected.

## Unmet criteria

None known for the M2 scope. Runtime acceptance (Docker, PostgreSQL integration tests, browser
checks) is pending external evaluation.
