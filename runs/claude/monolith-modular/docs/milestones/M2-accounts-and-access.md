# M2 — Accounts and access

- **Specifications:** `docs/SRS.md` v1.0, `docs/architecture-modular-monolith.md` v1.0
- **Date:** 2026-12-24
- **Base commit:** `ec6ec33` (M1 — local startup)

## Scope

Registration, login, client-side logout and current-user lookup, with the corresponding
backend endpoints (`identity` module) and frontend interfaces (registration and login
pages, account area in the header, session handling, route guard). The access-token
approach is documented, and validation, authentication, authorization and logout
behaviour are verified by automated tests. Jobs and applications are not in scope.

## Delivered

| Area | Result |
| --- | --- |
| Backend: `identity` module | Layers `api.py`/`schemas.py` → `service.py` → `repository.py`/`models.py`, with `domain.py` (types, errors), `passwords.py` (Argon2id) and `tokens.py` (JWT). Public interface `identity/public.py`: `User`, `Role`, `CurrentUser` (bearer-token dependency for other modules), `router`. |
| Endpoints | `POST /api/auth/register` (201 user / 409 / 422), `POST /api/auth/login` (200 `access_token`, `token_type`, `expires_in` / 401 / 422), `GET /api/auth/me` (200 user / 401). User objects contain `id`, `email`, `role`, `created_at`; never a password or hash. No logout endpoint (client-side logout, as specified). |
| Access tokens | HS256 JWT (`sub`, `iat`, `exp`, `iss`), key `ACCESS_TOKEN_SECRET` (required, ≥ 32 characters), lifetime `ACCESS_TOKEN_EXPIRE_MINUTES` (default 60, 1–1440). Verified on every request, user loaded from the database. Documented in the README ("Access-token approach"). |
| Database | Migration `3f9a1c2b7d10`: table `users` with role check constraint and unique index on `lower(email)` (case-insensitive uniqueness). |
| Shared kernel | `shared/errors.py`: error hierarchy (401/403/404/409) mapped to `{"detail": ...}`; sanitized 422 (no input echo); 503 on database errors; generic 500. `shared/database.py`: request-scoped sessions, `UtcDateTime`. `shared/config.py`: database and access-token settings (fail fast at startup). |
| Frontend: API and state | `src/api/` (typed client with runtime decoding and user-facing `ApiError`s), `src/auth/` (`AuthProvider`: restore via `/me`, login, register, logout, expiry timer, cross-tab logout; `RequireAuth` guard with optional roles; validation mirroring the backend). |
| Frontend: interfaces | `/register` (email, password with hint and show/hide, account type as radio cards), `/login` (with reason messages: login required, session ended), header account area (guest links, or email + role badge + "Log out"), success notices after login, registration and logout, "Access denied" page, loading state while a session is restored. |
| Frontend: reusable pieces | `TextField`, `PasswordField`, `ChoiceGroup`, `FieldError`, `Alert`, `StatusIcon`, `LoadingState`, `Spinner`, `Button` (busy state), `useForm` hook, typed location state helpers. No new dependencies. |
| Configuration | `ACCESS_TOKEN_SECRET` (required by Compose: `${VAR:?}`) and `ACCESS_TOKEN_EXPIRE_MINUTES` in `docker-compose.yml` and `.env.example`. |
| Tests | Backend: 133 tests (+102). Frontend: 118 tests (+103). See below. |
| Documentation | README (accounts and authentication, access-token approach, frontend session handling, configuration, architecture, decisions, limitations); `docs/smoke-test.md` (15 automated HTTP checks, manual steps A1–A17); this report. |
| Scripts | `scripts/smoke-test.sh` extended with 10 account checks through the frontend proxy (register both roles, duplicate in other letter case, short password, unknown role, wrong password, login, `/me` with valid, missing and tampered token). |

## Requirement coverage

| SRS requirement | Implementation | Verified by |
| --- | --- | --- |
| Register with email, password and role; exactly one role per account | `RegistrationRequest`, `IdentityService.register`, `users.role` check constraint; `RegisterPage` | `test_registration.py`, `RegisterPage.test.tsx` |
| Email unique case-insensitively; duplicates rejected (409) | Unique index on `lower(email)`; `IntegrityError` → `EmailAlreadyRegisteredError` | `test_registration.py` (several letter-case variants), `test_migrations.py` (DDL), `RegisterPage.test.tsx` |
| Password at least 8 characters; invalid input rejected (422) | `NewPassword` (8–128), email syntax check, role enum; frontend mirrors the rules | `test_registration.py` (boundaries 7/8, invalid email/role, missing fields, non-JSON), `validation.test.ts` |
| Passwords securely hashed, never returned | Argon2id via `argon2-cffi`; responses use `UserResponse` | `test_registration.py` (stored hash format, verification, no password in responses), `test_passwords.py` |
| Login returns `access_token` (200); invalid credentials 401 | `IdentityService.login`, `TokenResponse` | `test_authentication.py`, `LoginPage.test.tsx` |
| `GET /api/auth/me` with `Authorization: Bearer` returns the user (200); missing or invalid token 401 | `CurrentUser` dependency, `AccessTokenService.verify` | `test_authentication.py` (missing, malformed, expired, other key, unsigned, tampered, wrong issuer, deleted user), `test_tokens.py` |
| Unauthenticated users cannot access protected actions | `CurrentUser` (backend); `RequireAuth` (frontend) | `test_authentication.py`, `RequireAuth.test.tsx` |
| Tokens expire according to a documented policy | 60-minute default, configurable; README "Access-token approach"; frontend ends the session at expiry | `test_tokens.py`, `test_config.py`, `AuthProvider.test.tsx` (fake timers) |
| Logout clears the access token and user state from the frontend | `AuthProvider.logOut`, `AccountNav` | `AuthProvider.test.tsx`, `AccountNav.test.tsx` |
| After logout, protected pages require logging in again | `RequireAuth` redirect to `/login` | `RequireAuth.test.tsx` |
| Logout client-side only; issued tokens stay valid until expiry | No logout endpoint | `test_authentication.py` (no endpoint; token still accepted) |
| Secrets from environment variables (NFR-03) | `ACCESS_TOKEN_SECRET` required, no default; Compose `${VAR:?}` | `test_config.py`, `test_health.py` (startup fails without it), `docker-compose config` |
| Modular monolith rules | Layered module, public interface, table ownership | `test_architecture.py` (20 tests) |
| UI-01…UI-13 for the new interfaces | Design tokens, reusable form components, loading/validation/error/success states, keyboard and screen-reader support, responsive header and forms | Frontend tests incl. axe-core audits; manual steps in `docs/smoke-test.md` (deferred) |

## Verification performed in the implementation sandbox

| Command (working directory) | Result |
| --- | --- |
| `.venv/bin/pip install -r requirements-dev.txt` (`backend/`) | Installed, incl. `argon2-cffi 25.1.0`, `pyjwt 2.15.1`, `email-validator 2.4.0` |
| `.venv/bin/pip check` (`backend/`) | No broken requirements |
| `.venv/bin/python -m pytest -q -W error` (`backend/`) | **133 passed** (warnings treated as errors) |
| `.venv/bin/ruff check .` (`backend/`) | All checks passed |
| `.venv/bin/ruff format --check .` (`backend/`) | 32 files already formatted |
| `.venv/bin/mypy` (strict) (`backend/`) | No issues in 32 source files |
| `POSTGRES_PASSWORD=x .venv/bin/alembic upgrade head --sql` (`backend/`) | PostgreSQL DDL for `users`, `ck_users_role`, `uq_users_email_lower ON users (lower(email))` |
| `npm run typecheck` (`frontend/`) | Passed |
| `npm run lint` (`frontend/`) | Passed (typescript-eslint strict type-checked, jsx-a11y strict, react-hooks incl. compiler rules) |
| `npm test` (`frontend/`) | **118 passed** (14 files) |
| `npm run build` (`frontend/`) | Built: JS 107.01 kB gzip, CSS 3.16 kB gzip |
| `npm audit` (`frontend/`) | 0 vulnerabilities |
| `docker-compose --env-file .env.example config --quiet` | Valid; `ACCESS_TOKEN_SECRET`/`ACCESS_TOKEN_EXPIRE_MINUTES` passed to `backend` |
| `docker-compose --env-file <file without ACCESS_TOKEN_SECRET> config --quiet` | Rejected as intended: `ACCESS_TOKEN_SECRET is not set - copy .env.example to .env` |
| `bash -n scripts/*.sh`, `sh -n backend/docker-entrypoint.sh` | Syntax valid |
| `scripts/smoke-test.sh` with a stub `curl` emulating the API contract | 15 × PASS, exit 0; with a stub that accepts duplicate emails: the duplicate and `/me` checks FAIL, exit 1; against an unreachable address: 15 × FAIL, exit 1 |

Test distribution — backend: registration 34, authentication/current user/logout/outage
27, tokens 12, passwords 5, architecture 20, configuration 14, error handling 10, health
7, migrations 4. Frontend: API client 14 + account API 4, validation 14, location state
11, session storage 9, `AuthProvider` 13, `RequireAuth` 6, login page 13, registration
page 11, account navigation 6, routes/shell 9, route error page 2, axe helper 1,
`classNames` 5.

## Deferred to external evaluation

Per the execution boundaries, no containers, PostgreSQL instances or browsers were started.

| Check | How to run |
| --- | --- |
| Docker image builds and Compose startup with the new configuration | `docker compose up -d --build --wait && docker compose ps` |
| Migration `3f9a1c2b7d10` applied to real PostgreSQL by the entrypoint | `docker compose exec backend alembic current` → `3f9a1c2b7d10 (head)` |
| Account API against PostgreSQL, directly and through the nginx proxy | `scripts/smoke-test.sh` (15 checks) |
| Case-insensitive uniqueness enforced by the PostgreSQL functional index (incl. concurrent requests) | `scripts/smoke-test.sh` (duplicate check); `docker compose exec db psql -U jobboard -d jobboard -c '\d users'` |
| Accounts persist across backend restart and container recreation | `docs/smoke-test.md`, section 4 |
| Login returns 503 during a database outage and recovers | `docs/smoke-test.md`, section 3 |
| Browser workflows: registration, login, logout, session restore, expiry, cross-tab logout, keyboard and screen-reader use, responsive widths 320/375/768/1280 | `docs/smoke-test.md`, section 5 (A1–A17) |
| Backend test suite inside the Docker test image | `docker build --target test -t jobboard-backend-test ./backend && docker run --rm jobboard-backend-test` |

## Technical decisions

See the README sections "Accounts and authentication" and "Technical decisions". In short:

- Stateless HS256 JWTs with a configurable lifetime (default 60 minutes), no refresh
  tokens, client-side logout; the user is loaded from the database on each request.
- Argon2id hashing with rehash-on-login; identical 401 for unknown email and wrong
  password, with dummy-hash verification to equalize timing.
- Email stored as entered (trimmed), uniqueness on `lower(email)` in the database;
  `email-validator` with `test_environment=True` so that reserved test domains work.
- Backend tests use in-memory SQLite migrated with the real Alembic revisions; PostgreSQL
  DDL is asserted offline.
- Frontend: token and expiry in `localStorage`, user fetched from `/api/auth/me` at
  startup; React context for session state; registration followed by an explicit login
  from the page; route guard for later protected pages; no new dependencies.

## Known limitations

- Logout is client-side only (as specified): a copied token remains valid until expiry.
- The access token is stored in `localStorage` and could be read by injected script;
  mitigated by React's escaping and the absence of user-provided HTML. See the README for
  the trade-off against cookies.
- No login rate limiting or account lockout (not required by the SRS).
- No protected page exists yet in the application (the dashboards are part of later
  milestones); the route guard and the "after logout, protected pages require a new login"
  behaviour are verified with test routes in `RequireAuth.test.tsx` and cannot be tried
  manually in the browser until then.
- An already open tab does not notice a login performed in another tab until it is
  reloaded (logouts are followed immediately).
- Database-specific behaviour (functional unique index, timestamps, concurrency) is
  verified on SQLite in tests and by offline DDL inspection; verification on PostgreSQL is
  deferred to the external evaluation.

## Unmet or unverified criteria

- No M2 criterion is known to be unmet.
- **Unverified locally (deferred to external evaluation):** all runtime checks against the
  running stack and PostgreSQL, and all browser checks listed above, including responsive
  layouts at 320/375/768/1280 px, colour contrast in a real browser and screen-reader
  behaviour. jsdom-based tests cannot measure layout, overflow or rendered colours.

## Correction round 1 — M2-14 regression testing (frontend health workflow)

**Reported result.** M2-14 failed: with all services healthy, no page of the frontend
showed a health result, although `GET /api/health` returned 200 directly and through the
frontend. All other M2 criteria passed (API criteria, password storage, service startup,
named volume, and the browser workflows for registration, login, account identity and
role, duplicate email rejection, logout and reload).

**Cause.** The M1 frontend health workflow (the frontend shows the current health result
of the backend) had never been implemented: M1 delivered the endpoint and the application
shell, but no frontend view of the health result. M2 therefore could not preserve it, and
the regression tests did not cover it.

**Changes.**

| File | Change |
| --- | --- |
| `frontend/src/api/client.ts` | New `sendRequest` returns status and parsed body without treating error statuses as failures; `apiRequest` now builds on it (behaviour unchanged). |
| `frontend/src/api/health.ts` (new) | `fetchServiceHealth`: `200` → backend and database available; `503` with health body → backend available, database unavailable; network error or other `5xx` (e.g. nginx `502`) → backend unavailable; other responses → unknown. Only aborts reject. |
| `frontend/src/types/health.ts` (new) | `Availability`, `ServiceHealth`. |
| `frontend/src/hooks/useServiceHealth.ts` (new) | Checks on mount, 30 s after each completed check and on `refresh()`; cancels the running check on refresh/unmount. |
| `frontend/src/components/status/ServiceStatus.tsx` + CSS (new) | "Service status" region: summary with icon, backend and database availability (icon + text), "Last checked at", "Check again" button (busy state); result changes announced via a polite live region. |
| `frontend/src/pages/HomePage.tsx` + CSS | Shows the panel below the introduction. |
| `frontend/src/test/fakeBackend.ts`, `src/test/setup.ts` | Fake backend answers `GET /api/health` (200/503, switchable database outage; account endpoints return 503 during it) and is installed before every test, so no test reaches the network. |
| Tests (new) | `src/api/health.test.ts` (8), `src/hooks/useServiceHealth.test.ts` (5), `src/components/status/ServiceStatus.test.tsx` (7, through the real home page, incl. axe audits). `AccountNav.test.tsx` now counts account requests only (the home page also checks the health). |
| Docs | README (health endpoint, frontend, testing), `docs/smoke-test.md` (steps F10–F13, frontend view of the outage), M1 report erratum, this section. |

No backend, API contract, Compose or nginx changes were needed: the endpoint already
returned the result, and nginx already proxies `/api/health` (verified by the evaluation).

**Verification in the implementation sandbox.**

| Command (working directory) | Result |
| --- | --- |
| `npm run typecheck` (`frontend/`) | Passed |
| `npm run lint` (`frontend/`) | Passed |
| `npm test` (`frontend/`) | **138 passed** (17 files; was 118); repeated twice more: 138 passed each time; no React `act()` warnings |
| `npm run build` (`frontend/`) | Built: JS 108.19 kB gzip, CSS 3.41 kB gzip |
| `npm audit` (`frontend/`) | 0 vulnerabilities |
| `.venv/bin/python -m pytest -q -W error` (`backend/`) | 133 passed (unchanged) |
| `ruff check .`, `ruff format --check .`, `mypy` (`backend/`) | All passed / 32 files formatted / no issues |
| `docker-compose --env-file .env.example config --quiet` | Valid |
| `bash -n scripts/smoke-test.sh scripts/check-db-recovery.sh` | Syntax valid |

**Deferred to external evaluation.** M2-14 re-run in a browser against the running stack:
home page shows "All systems operational" with backend and database available
(`docs/smoke-test.md` F10); the panel follows a database outage and recovery (F11–F12)
and a stopped backend (F13); the remaining M2 browser workflows still pass.

**Remaining failures.** None known. The health display is verified only with jsdom tests
against the fake backend; its rendering in a real browser, against PostgreSQL and through
nginx, is deferred to external evaluation.
