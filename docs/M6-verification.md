# M6 UI/UX and frontend quality · 9 December 2026

**66 unit tests passed after the dashboard correction.** The results below distinguish local checks from external browser findings.

## UI-05 and UI-07 employer dashboard correction · 10 December 2026

The independent runner passed the automated runtime checks after the logout correction and reported zero violations across 72 accessibility audits. Subsequent manual tests found intermittent missed clicks, displaced hover feedback and unreliable keyboard activation on **Edit job** and **View applicants** in Chromium and Chrome. Safari successfully activated **Edit job**.

Source inspection found that the applicants link occupied an entire row on narrow screens while only the icon and text identified the clickable area. Canceling an edit remounted the dashboard and sent focus to the heading. The review found no keyboard interception or whole-card link in the employer card. The enlarged public listing link applies only to public results. The cause of the intermittent Chromium behavior remains unconfirmed.

- [Employer cards](../frontend/src/jobs/EmployerJobs.tsx) use separate [grid rows](../frontend/src/jobs/jobs.css) for the summary, disclosure and actions. Closed description text is explicitly excluded from layout. The native applicants link and edit button share visible boundaries, hover styling and keyboard focus rings. Decorative action icons ignore pointer input.
- Canceling creation, editing or closure returns focus to the initiating control when it remounts. Saving an unchanged edit follows the same return path. Native button and link activation remain intact.
- **Work mode** remains a labeled native single-select. Both search and editing use the shared control styles. The browser and operating system control the popup’s appearance. Size variation alone is expected. No evidence established a selection or access defect in Safari.
- For UI-03 and UI-12, the existing job editor, applicant links, pagination context, access restrictions, API and layered monolith are preserved. No dependencies, backend or database files changed.

**Local checks.** A clean frontend copy passed `npm --prefix frontend ci --no-audit --no-fund`, `npm --prefix frontend test` (27 passed) and `npm --prefix frontend run build` (strict TypeScript and Vite). The existing backend environment passed `pip check` and `(cd backend && .venv/bin/python -m unittest discover -s tests -v)` (39 passed). The documented ESLint, Stylelint, Python compilation, Ruff, Compose configuration, setup and diff checks also passed. The browser test was compiled only.

**Deferred to external evaluation** — confirm UI-05 and UI-07 and repeat UI-03 and UI-12 regressions. The [browser suite](../tests/browser_smoke.py) now checks the topmost element and hover at five positions per action, clicks the center using pointer coordinates, verifies the destination, and checks Tab, Shift+Tab, Enter, focus outlines and cancellation. It covers the four SRS widths and a short viewport that requires scrolling. Repeat the [manual Chrome and Safari checks](../README.md#employer-dashboard-interaction-checks) with multiple postings. The 72 prior audits apply to the previous revision.

## UI-12 and M5-12 logout correction · 10 December 2026

The independent runner reported React error #31 after candidate logout in two sequences using Chromium 141.0.7390.37 and Playwright 1.56.0. The stored token was removed, but the login interface disappeared. The [account button](../frontend/src/accounts/AccountSummary.tsx) passed its click event to a callback whose optional argument was a status message. React then tried to render the event as a child.

The button now calls `logout()` without arguments. [Session cleanup](../frontend/src/accounts/session.ts) accepts only strings for the notice and uses the default logout confirmation otherwise. Expiry and authentication failures keep their own messages. The token policy, protected route checks, API and backend are unchanged.

- `node --test frontend/tests/accounts.test.mjs` reproduced the invalid guest message before the fix. Five tests passed and the new test failed. All six passed after the fix.
- `npm --prefix frontend ci --no-audit --no-fund`, `npm --prefix frontend test` and `npm --prefix frontend run build` passed in a clean frontend copy. All 27 Node tests passed. The 39 backend tests and `pip check` passed in the existing backend environment.
- The lint, Python compilation, Compose configuration and whitespace checks listed below passed again. No browser or service was started.
- The independent automated evaluation subsequently passed after this correction. The [browser suite](../tests/browser_smoke.py) checks for an editable login form immediately after logout, reauthentication without reloading, direct protected navigation after a second logout, private routes before and after reload, and uncaught page errors for both roles.

## Design decisions

The public page gives the first heading and search form priority. A decorative [skyline](../frontend/src/jobs/skyline.svg) sits behind the introduction. Result cards put title, company and location together, then show work mode, employment type and posting date. The same summary appears in job management and details. The application form sits beside the description when space allows. Dashboard cards keep the status, date and actions near the record they affect. A separate confirmation explains what closing a job does to existing applications.

Green marks primary actions, dark text provides contrast on white surfaces and a blue ring marks keyboard focus. Status badges combine words, icons and color. Shared CSS properties and native form controls keep styling consistent across features. React handles local editor, request and feedback state. Hash URLs preserve search and pagination context through navigation. This scope needs no additional router, global state store or component framework.

The two new packages are pinned. DM Sans Variable via `@fontsource-variable/dm-sans@5.2.8` provides consistent weight and letterforms with a system fallback. `lucide-react@0.577.0` supplies named icon imports that Vite can tree-shake. The browser requests the built assets locally. The frontend Dockerfile now copies the Vite config so the production bundle includes license notices for the font and icons.

## Review against the [SRS](SRS.md)

| Requirement | Evidence and evaluation |
| --- | --- |
| UI-01 · Visual design | Reviewed typography, hierarchy, surfaces, responsive spacing and the local artwork in source. Visual inspection in a browser is pending. |
| UI-02 · Consistency | [Shared CSS](../frontend/src/styles.css), [job summaries](../frontend/src/jobs/JobSummary.tsx) and [feedback components](../frontend/src/Feedback.tsx) standardize controls, cards, badges and empty states. |
| UI-03 · Complete interfaces | Traced all seven required page groups in [App](../frontend/src/App.tsx), plus current account, connection and access denial. Reviewed guest, candidate and employer paths. Live completion is pending. |
| UI-04 · Responsive design | The static grid checks below passed. The external runner must check actual fit, overflow, wrapping and overlap. |
| UI-05 · Navigation | [Header](../frontend/src/SiteHeader.tsx) exposes the current location and role-specific links. Search context, login return and independent employer and applicant page numbers have unit coverage. Focus changes need browser confirmation. |
| UI-06 · States | Reviewed loading indicators, empty lists, clear filters, field errors, 401 and 503 messages, retry, duplicate submission, closed jobs and success notices. Unit checks cover API failures and validation. |
| UI-07 · Accessibility | JSX accessibility lint and contrast samples passed. Labels, linked hints, named controls, skip navigation, first-error focus, reduced motion and forced colors are implemented. Keyboard and assistive technology results remain open. |
| UI-08 · Components | Split the header, account summary, search form and job detail from larger views. Forms share [long text controls](../frontend/src/LongTextField.tsx), list views share pagination and request feedback. |
| UI-09 · Separation | Feature API modules and models stay separate from rendering. [useFormErrors](../frontend/src/useFormErrors.ts), [useMutation](../frontend/src/useMutation.ts) and [useResource](../frontend/src/useResource.ts) isolate shared behavior. |
| UI-10 · Conventions | The [README](../README.md#frontend-design-and-dependencies) describes styling, dependencies and installation. The standard lockfile install and production build passed. |
| UI-11 · Code quality | Strict TypeScript, React Hooks rules, dependency checks and CSS lint passed. Consolidated job and application writes, including cancellation, duplicate request guards and expired sessions. |
| UI-12 · Preservation | The initial logout regression passed external automated evaluation after the first correction. The dashboard changes require another runtime regression run. |
| UI-13 · Reproducibility | [Local commands](../README.md#verification), [manual checks](../README.md#frontend-quality-checks) and [browser suite](../tests/browser_smoke.py) are documented. External results are outstanding. |

## Static responsive checks

Parsed the source stylesheets in import order with PostCSS. Checked the matching `grid-template-columns` declarations for a 16px default font size and the declared width breakpoints. Values are column counts. The five search columns include the submit button.

| Width in CSS pixels | Search | Detail with application | Account or connection | Job editor |
| ---: | ---: | ---: | ---: | ---: |
| 320 | 1 | 1 | 1 | 1 |
| 375 | 1 | 1 | 1 | 1 |
| 768 | 2 | 1 | 2 | 2 |
| 1280 | 5 | 2 | 2 | 2 |

The search form switches at 67rem and 40rem, the application layout at 55rem, and the account layout at 46rem. At 40rem and below, navigation moves below the brand, job attributes and dates get their own rows, and review controls stack. These checks do not measure rendered text or element geometry.

## Original commands and outcomes · 9 December 2026

Python 3.12.14, Node.js 26.5.1, npm 11.17.0 and Compose CLI 5.7.0 were used. The clean copy excluded local credentials, virtual environments, installed packages and build outputs. Run commands from the repository root. See the [README](../README.md#unit-tests-configuration-and-build) for the complete sequence.

| Command or review | Result |
| --- | --- |
| `python3.12 -m venv backend/.venv`, `backend/.venv/bin/python -m pip install --no-cache-dir -r backend/requirements-test.txt`, `backend/.venv/bin/python -m pip check` | Clean install passed with no broken requirements. |
| `(cd backend && .venv/bin/python -m unittest discover -s tests -v)` | 39 passed with isolated storage. Coverage includes health, registration, login, tokens, role checks, ownership, job and application rules and data access. |
| `npm --prefix frontend ci --no-audit --no-fund` | Passed with a fresh cache. npm warned about the host proxy setting and script approvals for esbuild and fsevents. |
| `npm --prefix frontend test` | 26 passed, including five [new checks](../frontend/tests/quality.test.mjs) for contrast, pagination context, outage handling and job input validation. |
| `npm --prefix frontend run build` | `tsc --noEmit` and Vite passed. The output includes both local WOFF2 assets, the skyline, JS, CSS and `licenses.md`. |
| `python3.12 -m compileall -q backend/app backend/tests tests`, `ruff check backend tests`, `ruff format --check backend tests` | Passed. Ruff 0.17.3 checked 32 Python files. The browser suite was compiled only. |
| `docker compose config --quiet`, `docker compose --env-file .env.example config --quiet`, `python3.12 tests/check_setup.py` | Passed, including custom settings, required password, persistent mount and service wiring. |
| Static lint and asset review | JSX accessibility, Hooks and CSS checks passed after resolving selector ordering. The skyline parsed as XML and its local references resolved. |
| `git diff --check` | Passed. |

The contrast tests read actual CSS color values and calculate relative luminance. The minimum across 16 text/background pairs was **5.41:1** against a 4.5:1 threshold. Four control and focus pairs measured at least **3.79:1** against 3:1. These samples exclude text over rendered artwork, browser overrides and interactions between computed styles.

### Repeating the optional lint checks

The following tools ran in a temporary directory to keep the application install small. Run from the repository root.

```sh
lint=$(mktemp -d)
npm install --prefix "$lint" --no-audit --no-fund eslint@9.39.5 @typescript-eslint/parser@8.75.0 typescript@5.9.3 eslint-plugin-jsx-a11y@6.10.2 eslint-plugin-react-hooks@7.1.1 stylelint@16.26.1 stylelint-config-recommended@17.0.0
cat > "$lint/eslint.config.mjs" <<'JS'
import parser from "@typescript-eslint/parser";
import a11y from "eslint-plugin-jsx-a11y";
import hooks from "eslint-plugin-react-hooks";
export default [{
  files: ["**/*.tsx", "**/*.ts"],
  languageOptions: { parser, parserOptions: { ecmaFeatures: { jsx: true } } },
  plugins: { "jsx-a11y": a11y, "react-hooks": hooks },
  rules: { ...a11y.configs.recommended.rules, "react-hooks/rules-of-hooks": "error",
           "react-hooks/exhaustive-deps": "error" }
}];
JS
echo 'export default {extends:["stylelint-config-recommended"]};' > "$lint/stylelint.config.mjs"
"$lint/node_modules/.bin/eslint" -c "$lint/eslint.config.mjs" frontend/src
"$lint/node_modules/.bin/stylelint" --config "$lint/stylelint.config.mjs" 'frontend/src/**/*.css'
```

## Architecture and remaining verification

Compared the 13 method/path pairs in the SRS with the registered FastAPI routes, normalizing path parameter names. All matched. Python import and call inspection found Psycopg and SQL execution confined to the data layer. The authentication router constructs `Accounts(PostgresUsers())` to wire the repository into the service. Handlers delegate account operations to that service. The other routers delegate to health, job and application services. Permissions and ownership remain server-side. Compose still defines one React frontend, one FastAPI deployment and one persistent PostgreSQL service. No deviation from the [layered monolith](architecture-monolith.md) was found in the static review.

**Deferred to external evaluation**

- Run the [integrated procedure](../README.md#integrated-smoke-tests-for-the-external-runner) with `.venv/bin/python tests/compose_smoke.py --browser`. Verify image builds using Node 24, startup, proxying, live registration and authentication, access control, database constraints, persistence, concurrent submissions, job closure, outage and recovery.
- Run the browser journeys, including offline search and retry, navigation and logout, application review and closure. The expanded checks examine labels, IDs, field descriptions, focus, character limits, control bounds and overlap at all four widths.
- Complete the [manual workflow](../README.md#manual-end-to-end-workflow) and visual review with long data, keyboard-only navigation, screen reader, zoom, forced colors and reduced motion. Record results for each viewport. Static checks alone cannot establish visual quality, accessibility conformance or live functional acceptance.

No unresolved failure remains in the checks executed here. The runtime portions of the SRS completion criteria remain unverified. No containers, database servers or browsers were launched.
