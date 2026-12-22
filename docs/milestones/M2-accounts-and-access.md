# M2 — Accounts and access: implementation and verification record

- **Date:** 2026-12-22
- **Specifications:** `docs/SRS.md` (v1.0), `docs/architecture-microservices.md` (v1.0)
- **Goal:** registration, login, logout and current-user lookup with their user interfaces; a
  documented access-token approach; verified validation, authentication, authorization and logout
  behaviour. M1 workflows must keep working.

## 1. Scope delivered

| Area | Delivered in M2 |
| ---- | --------------- |
| Identity service | `POST /api/auth/register` (201 user, 409 duplicate, 422 invalid), `POST /api/auth/login` (200 token + `expires_in` + user, 401), `GET /api/auth/me` (200 user, 401). Layered as `api/auth.py` → `services/accounts.py` → `repositories/users.py`, plus `security/` (keys, tokens, Argon2id passwords, key generator) and `api/errors.py` (sanitised 422, 401 with `WWW-Authenticate: Bearer`, 409, 503 on database errors). Registration writes `user.registered` to the outbox in the same transaction. |
| Access tokens | EdDSA (Ed25519) JWTs with `sub`, `role`, `iat`, `exp`, `iss`, `aud`. Default lifetime 60 min (`ACCESS_TOKEN_TTL_MINUTES`), no refresh tokens. The verifier pins the algorithm and requires every claim. |
| Jobs and Applications services | Local token verification with `JWT_PUBLIC_KEY`. Dependencies `CurrentPrincipal` (401), `CandidatePrincipal` and `EmployerPrincipal` (403), with matching error handlers. Start-up fails without a valid key. |
| Configuration | `JWT_PRIVATE_KEY` (Identity only), `JWT_PUBLIC_KEY` (Jobs, Applications) and `ACCESS_TOKEN_TTL_MINUTES` in `docker-compose.yml` (keys required, `:?`). `.env.example` ships a labelled development-only key pair; `python -m app.security.keygen` generates a new pair. |
| Gateway | Unchanged: `/api/auth/**` was already routed to Identity, and `Authorization` / `WWW-Authenticate` pass through. A new test covers the 401 challenge. |
| Frontend | Pages *Sign in* (`/login`), *Create account* (`/register`) and *Your account* (`/account`, protected; the interface for `GET /api/auth/me`). Header account navigation, a session-ended notice, the `AuthProvider` session (localStorage, `/me` confirmation, expiry timer, cross-tab sync, client-side sign-out), and the `RequireAuth` guard (optionally role-restricted, with an access-denied view). Reusable form controls (`TextField`, `PasswordField` with a *Show* toggle, `RadioCardGroup`) and form logic (`src/forms`: validation on submit and then live, focus on the first invalid field, server-error mapping). nginx sends a `Content-Security-Policy`. |
| Documentation | README: new section *Accounts and access* (endpoints, examples, validation, error format, token policy, keys and rotation, logout semantics, frontend session handling), configuration tables, test coverage, smoke-test steps 7–15, technical decisions. This record. |

## 2. SRS traceability

| SRS requirement | Implementation | Evidence (automated) |
| --------------- | -------------- | -------------------- |
| Register with email, password and role | `RegisterRequest`, `AccountService.register`, `/register` page | `test_register_creates_account_and_returns_public_user[Candidate/Employer]`; `RegisterPage.test.tsx` "creates the account…" |
| Email unique, case-insensitive | Unique index on `lower(email)` and `func.lower` lookup; email stored as entered | `test_register_rejects_duplicate_email_case_insensitively` (3 variants); `test_concurrent_duplicate_registration_is_reported_as_conflict`; `test_models` (M1) |
| Password ≥ 8 characters | Schema 8–128; frontend counts code points like the backend | `test_register_rejects_invalid_input` (7 characters), `test_register_accepts_password_of_exactly_eight_characters`; `validation.test.ts` |
| Passwords securely hashed | Argon2id (argon2-cffi defaults) | `test_register_stores_only_an_argon2id_hash`, `test_passwords.py` |
| Reject invalid input and duplicates | 422 (sanitised) / 409 | 14 invalid-input cases, malformed JSON, `test_validation_errors_never_echo_submitted_values` |
| Valid credentials → authenticated session | Login issues a token; the frontend stores the session | `test_login_returns_access_token_and_user`; `LoginPage.test.tsx` "signs in, stores the session…" |
| Invalid credentials rejected | 401 with the same message for unknown email and wrong password | `test_login_rejects_invalid_credentials_without_saying_which` (3 cases) |
| Unauthenticated users cannot access protected actions | 401 on `/me`; `CurrentPrincipal` in every service; `RequireAuth` in the frontend | `test_me_requires_a_token`, malformed / expired / foreign tokens; jobs and applications `test_access.py`; `AccountPage.test.tsx` redirect |
| Candidates cannot access employer-only operations | `EmployerPrincipal` → 403; frontend role guard | `test_role_restricted_endpoints` (jobs, applications); `RequireAuth.test.tsx`. The employer-only endpoints themselves arrive in later milestones. |
| Logout clears the access token and user state in the frontend | `AuthProvider.signOut` clears memory and `localStorage` in all tabs | `AuthProvider.test.tsx` sign-out and other-tab tests; `AccountPage.test.tsx` "logout" |
| After logout, protected pages require signing in again | `RequireAuth` redirect | `AccountPage.test.tsx` "clears the session, confirms it and protects pages again" |
| Logout client-side only; issued tokens stay valid until expiry | No logout endpoint; stateless verification | `test_tokens_stay_valid_until_expiry_because_logout_is_client_side`; README *Logout* |
| Tokens expire according to a documented policy | `exp` claim, 60 min default; the frontend ends the session at expiry | `test_issued_token_contains_documented_claims`, expiry tests; `AuthProvider.test.tsx` expiry |
| User objects contain `id`, `email`, `role`; no credentials in responses | `UserResponse` | Exact-body assertions on register, login and `/me` |
| `Authorization: Bearer <access_token>` | `HTTPBearer` dependency; frontend `apiRequest({accessToken})` | `/me` tests; `httpClient.test.ts`, `authApi.test.ts` |
| Errors 401 / 403 / 409 / 422, no sensitive information | Error handlers in each service; the frontend shows its own messages | Status and body assertions; `authApi.test.ts` "never exposes server error details" |
| Secrets via environment variables (NFR-03) | Keys and passwords only from env; required in Compose; `SecretStr` | `test_settings.py` (missing or malformed keys, repr hides secrets) |
| Registration and login page (SRS Frontend 3) and UI-01…UI-13 | Pages, components, states, accessibility | Page tests, axe-core tests, token contrast tests; manual procedure in the README |

## 3. Verification performed in the development sandbox

All commands were run on macOS with Python 3.12.14, Node 26.5.1 and npm 11.17.

| # | Command | Result |
| - | ------- | ------ |
| 1 | `scripts/run-checks.sh` (recreates `.venv` dependencies from all `requirements-dev.txt`, `npm ci`, every check below, Compose validation) | **Exit 0**, "All checks passed" |
| 2 | `ruff check .` and `ruff format --check .` in each Python component | All checks passed / all files formatted |
| 3 | `mypy` (strict, pydantic plugin) | No issues (identity 50, jobs 39, applications 43, gateway 13 source files) |
| 4 | `pytest -q` — identity | **107 passed** (M1: 20) |
| 5 | `pytest -q` — jobs | **43 passed** (M1: 22) |
| 6 | `pytest -q` — applications | **48 passed** (M1: 27) |
| 7 | `pytest -q` — gateway | **27 passed** (M1: 26) |
| 8 | All Python suites with `-W error::DeprecationWarning` | Same results; no deprecated APIs in use |
| 9 | `npm run lint` (typescript-eslint strict + stylistic type-checked, react-hooks 7, jsx-a11y strict) | No problems |
| 10 | `npm run format:check` | All files formatted |
| 11 | `npm test` (Vitest, Testing Library, axe-core, jsdom) | **149 passed** (16 files; M1: 43) |
| 12 | `npm run build` (`tsc -b && vite build`) | Built: JS 349 kB (109 kB gzip), CSS 17 kB (3.9 kB gzip); `dist/index.html` contains no inline script or style, and the bundle has no `eval`/`new Function` (compatible with the CSP) |
| 13 | `docker-compose --env-file .env.example config --quiet` | Exit 0; `JWT_PRIVATE_KEY` reaches only `identity`, `JWT_PUBLIC_KEY` only `jobs` and `applications` |
| 14 | Development key pair check (`test_example_environment_ships_a_matching_development_key_pair`) | The private and public keys in `.env.example` form a pair |
| 15 | `pip download --only-binary=:all: --python-version 3.12 --platform manylinux…` (x86_64 and aarch64) for all three services | All runtime packages, including the new `pyjwt[crypto]` 2.15.1, `cryptography` 51.0.1, `argon2-cffi` 25.1.0 and `argon2-cffi-bindings` 26.2.0, resolve to Linux wheels; no compiler is needed in `python:3.12-slim` |

Total automated tests: **374** (225 Python, 149 frontend), all passing. M1 had 138.

**Independent review.** A separate reviewer read the M2 changes and ran the suites, without starting
containers or browsers. It found no critical defect. It confirmed three issues, each demonstrated
with a throwaway test. All three are fixed and covered by new regression tests (each regression test
was shown to fail before its fix):

- **Secrets in configuration errors (medium).** A mistyped `JWT_PRIVATE_KEY` was echoed by
  pydantic's `ValidationError` (as `input_value`) and would have appeared in the start-up logs.
  Model-level errors also showed parts of other settings. All three services' settings now use
  `hide_input_in_errors=True` (`test_validation_errors_never_contain_secret_values` in each service).
- **Cross-tab sign-out race (low).** If another tab signed out while this tab's `/me` confirmation
  was in flight, the confirmation wrote the token back to `localStorage`. It now writes only if
  storage still holds the same token (`AuthProvider.test.tsx`, "does not bring back a session…").
- **Duplicate history entry (low, UX).** Signing out on a protected page left two `/login`
  entries, because the route guard and the sign-out both navigated. Sign-out now replaces the
  current entry (`AccountPage.test.tsx`, "replaces the protected page in the history…").

The reviewer also checked and found correct: algorithm pinning and claim checks, the registration
transaction and `IntegrityError` mapping, the error handlers, the identical 401 for unknown email
and wrong password, FastAPI wiring, open-redirect safety, the form hook (stale closures, double
submit), the CSP compatibility of the build, and the Compose key distribution.

## 4. Deferred to external evaluation

Runtime verification is delegated to the external evaluation runner. These checks were **not** run
here (no containers, databases or browsers were started):

- `docker compose up -d --build --wait` with the new variables; the services start with the
  `.env.example` key pair.
- End-to-end calls through nginx → gateway → services: register, login and `/me` with
  PostgreSQL (`lower(email)` uniqueness under real concurrency), `user.registered` delivered to the
  Applications read model, 503 while `identity-db` is stopped, and recovery.
- Argon2id cost inside the container (expected well under a second per hash).
- The `docker compose run … python -m app.security.keygen` command, and key rotation.
- Browser checks: the smoke-test steps 7–15 in the README, layouts at 320 / 375 / 768 / 1280 px,
  keyboard-only use, screen-reader announcements, cross-tab sign-out, the expiry notice, and that the
  `Content-Security-Policy` header does not block the production build.

## 5. Technical decisions

These are summarised here; the rationale is in the README (*Accounts and access*, *Technical decisions*).

- **EdDSA/Ed25519 JWTs.** Only Identity can sign; every service verifies locally (architecture §7).
  The algorithm is pinned, all claims are required, and verification allows 10 s of clock skew.
- **No refresh tokens; 60-minute default lifetime.** Logout is client-side, so the token lifetime is
  the only bound on a discarded token.
- **Argon2id** with library defaults. Unknown-email logins verify against a dummy hash, so timing
  does not reveal registered emails.
- **Email rule = WHATWG `type="email"` + dotted domain**, implemented identically in frontend and
  backend. `email-validator` was rejected because it refuses `.test` addresses.
- **`localStorage` session** with expiry timer, `/me` confirmation, cross-tab sync and a strict CSP.
- **Self-contained services:** the small verifier module is duplicated in Jobs and Applications
  rather than shared through a library.
- **Account page (`/account`).** It is the interface for "current-user lookup" and a concrete
  protected page for verifying logout behaviour. It shows only data returned by `GET /api/auth/me`
  and the session's expiry time.
- **No "confirm password" field.** The *Show* toggle covers the same need with less friction, and it
  keeps the form to the three SRS fields.

## 6. Known limitations

- An issued token cannot be revoked before it expires (client-side logout, as the SRS specifies).
  Rotating the key pair invalidates **all** tokens. There is no key id (`kid`) or multi-key support
  for gradual rotation.
- `localStorage` is readable by scripts on the same origin. This is mitigated, not eliminated (see
  README).
- There is no rate limiting or lockout on login. This is not in the SRS; Argon2id slows guessing.
- `409` on registration reveals that an email is registered (required by the SRS).
- The `.env.example` key pair is public and must be replaced for any shared environment.
- Role-based `403` is verified on test-only probe endpoints. The employer-only and candidate-only
  endpoints, and the ownership rules, are part of the job and application milestones.
- The unit tests use SQLite. PostgreSQL behaviour of the schema was verified in M1 by rendering the
  migrations offline, and runtime checks are deferred (section 4).
- jsdom does not compute layout or media queries, so responsive behaviour is covered only by the
  manual procedure.
- `npm ci` prints an `allow-scripts` notice for the optional macOS package `fsevents`. It is harmless
  and unrelated to M2.

- An existing M1 `.env` must be extended with the three new variables. Compose stops with a clear
  message until then (README, *Configuration*). No database migration is needed.

## 7. Unmet criteria

None known within the M2 scope. Section 4 lists the runtime and browser checks that are deferred to
external evaluation.
