# M6 frontend quality evaluation

The corrected revision passed 47 frontend tests and 111 backend tests in the sandbox. Fourteen axe scans returned zero violations under the selected DOM rules, including scans with both registration errors and both application errors visible. Four backend runtime tests were skipped.

## M6-06 and M6-07 validation feedback and focus

The independent evaluator reported two failures. Native registration validation focused Email address without marking it invalid. The application form stopped at the invalid cover letter before reporting the invalid résumé URL. Both failures were reproduced in component tests before the correction.

Both forms now check every field on submit, render a message beside each invalid field, and set its `aria-invalid` and `aria-describedby` attributes. Focus moves to the first invalid control in form order after React attaches the descriptions. Edits recheck the fields without moving focus. A field that still needs correction retains its message. A subsequent invalid submit focuses the first remaining error.

On the preceding revision, the independent evaluator reported passes for skip navigation, search focus, loading under throttling, offline search retry, empty search and connection retry. Layout checks and the accessibility audit of 64 captures at 320, 375, 768 and 1280 CSS px reported no findings. The evaluator also reported passes for the M2–M4 APIs, database integrity, password storage, M2–M5 browser workflows, backend restart, database outage and recovery, and container recreation. Live confirmation of the two corrected forms is **Deferred to external evaluation**.

## Design and implementation

The home page gives visitors a direct path to published jobs alongside the existing connectivity check. A dark green title area and warm studio photograph distinguish discovery from account and review tasks. Georgia headings establish page hierarchy. System sans-serif keeps data, labels and actions compact. Text sits on solid surfaces. Forms have bounded line lengths, posting dates sit alongside the company on wide screens, and review cards group the candidate’s letter with the saved status and edit controls.

Native form controls and plain CSS suit a small set of repeatable workflows. Palette, spacing, focus and surface values live in the shared stylesheet. The photograph is decorative and served locally as a 960-pixel-wide, 53 kB WebP. The production frontend continues to use React, React DOM and React Router. The sole new dependency, development-only axe-core 4.14.1, adds repeatable checks for labels, names, landmarks and other accessibility semantics.

The built-in image generator produced the [studio photograph](../frontend/src/assets/studio.webp) using the prompt “A wide editorial photograph for a job search page. Candid overhead view of two colleagues’ hands working on paper at a sunny oak studio desk, with a teal notebook, graphite pencil and terracotta mug. Natural daylight, tactile materials, quietly purposeful mood. Landscape crop with the work centered. No legible text, logos or watermarks.”

## Review against the SRS

| Criterion | Implementation and evidence |
| --- | --- |
| UI-01 visual design | Serif page headings, bounded content widths, warm neutral surfaces and a common grid establish hierarchy. Final visual inspection is delegated. |
| UI-02 consistency | Navigation, forms, cards, buttons, status badges and dates share styling or components. Published, Closed, Submitted, Reviewed and Rejected are explicitly named. |
| UI-03 complete interfaces | Component workflows cover account creation, login, search, details, submission, tracking, job management, review and logout. The home connectivity check remains available. |
| UI-04 responsive layout | Static review of mobile-first grids, fluid gutters, wrapping actions and long-text handling is recorded below. Rendered overflow and overlap require the external run. |
| UI-05 navigation | A skip link targets main content. Route changes focus main. Search and pagination focus the labeled results region. Tests cover restoring all four filters and page two through registration and login. |
| UI-06 application states | Health and resource requests expose loading and retry. The board distinguishes zero published jobs from zero matches. A profile lookup failure on a job exposes retry while retaining the job. Forms preserve input after failed mutations and announce validation, conflict and success. |
| UI-07 accessibility | Native controls, labeled fields, explicit status text, semantic headings and visible focus indicators. Registration and application forms mark every invalid field and link each message to its control. Tests cover simultaneous errors, focus order, correction, accessibility semantics and palette contrast. |
| UI-08 React organization | Site layout, results focus, dates and status badges are shared. Domain screens continue to compose search, editing, application and review controls. |
| UI-09 separation | Pages call typed API functions. Hooks own sessions and request state. Backend modules enforce authorization, ownership and integrity. |
| UI-10 styling | Sectioned CSS shares tokens and control styles across workflows. The local image and platform fonts require no third-party asset requests. |
| UI-11 code quality | Strict TypeScript checks components and hooks. Router history state is narrowed before use. Results focus stays local to the list and saved review status remains distinct from an unsaved selection. |
| UI-12 preservation | Full functional suites and the architecture test passed. Review of the composition root, public interfaces, repository queries, schemas and Compose configuration found no architectural deviation. |
| UI-13 reproducibility | Commands, limits, fixtures, viewport expectations and acceptance steps are recorded below. Live sign-off is pending. |

## Checks run

| Directory | Commands | Result |
| --- | --- | --- |
| frontend | `npm ci`, `npm audit` | Lockfile install passed. Zero reported vulnerabilities. |
| frontend | `npm test -- AccountFlow.test.tsx ApplicationFlow.test.tsx` | 21 tests passed. The two simultaneous-error scenarios cover blocked requests, first-invalid focus, persistent error descriptions and successful submission after correction. |
| frontend | `npm test -- Accessibility.test.tsx Palette.test.mjs` | 16 tests passed. Fourteen axe scans, a route-focus check and a contrast test of 17 foreground/background pairs. |
| frontend | `npm test`, `npm run build` | 47 tests passed. Strict TypeScript and Vite production build passed. |
| backend | `.venv/bin/python -m pip install -r requirements-dev.txt`, `.venv/bin/python -m pip check` | Dependencies installed and consistent. Use the README to create the virtual environment on a fresh checkout. |
| backend | `.venv/bin/ruff check .`, `.venv/bin/ruff format --check .`, `.venv/bin/python -m compileall -q main.py identity jobs applications shared tests` | Lint, formatting and compilation passed. |
| backend | `JOBBOARD_TEST_POSTGRES=0 JOBBOARD_TEST_COMPOSE=0 .venv/bin/python -m pytest -q -rs` | 111 passed, 4 skipped. Includes validation, authentication, ownership, retention and module boundaries. |
| root | `docker compose --env-file .env.example config --quiet`, `git diff --check` | Passed. |

The accessibility tests mount the actual routed components with simulated HTTP responses. The selected axe rules cover WCAG 2.0/2.1 A/AA tags and best practices that run in jsdom. Color contrast is checked directly from CSS tokens using relative luminance. The lowest tested text ratio was 6.23:1, and the lowest tested outline or control-boundary ratio was 3.73:1. jsdom reports an unsupported canvas API during axe feature detection. It does not paint or measure the application. Vite reports its existing non-fatal React Router directive warnings.

One FastAPI composition root registers identity, jobs and applications. The import test checks public-interface access and an acyclic dependency graph. Each module’s repository uses its own tables, with database foreign keys for inter-module relationships. The frontend calls the same HTTP APIs through the same-origin proxy. Compose still defines one backend process, one PostgreSQL service with a named volume, and the frontend.

## Responsive review

A static PostCSS check resolved the search grid declarations at each width with a 16 px root font. The table gives the expected layout at 100% zoom. Main widths exclude gutters. Search inputs use shrinkable grid tracks. Actions, metadata and navigation wrap, and long job titles, email addresses and cover letters can break within the available width.

| Viewport in CSS px | Main/list width | Expected layout |
| --- | --- | --- |
| 320 | 288 px | Brand above wrapping navigation, one search field per row, stacked posting metadata and date. |
| 375 | 343 px | One search field per row, status and action groups wrap as needed. |
| 768 | About 707 px | Two search columns, public posting date beside company, two editor select fields side by side. |
| 1280 | 1088 px maximum | Four search columns, centered list, narrower reading and editing columns. |

## External browser procedure

Use the disposable Compose setup in the README and the accounts, 13 postings and application fixtures in the [M5 smoke procedure](evaluation-m5.md). Record the revision, OS, browser/version, viewport, zoom, fixture ids and screenshots for failures. Use the same browser and fixtures at each width.

1. At each of **320, 375, 768 and 1280 CSS px**, open the home page, registration, login, account, job search, job detail with the application form, candidate tracking, employer postings, job editor and applicant review. Include long titles, company names, email addresses and a multi-paragraph letter. Verify each label and action is visible or reachable by normal vertical scrolling, and the document’s scroll width fits its client width. Inspect focus outlines, overlaps, image crop, text wrapping and card alignment.
2. With the keyboard alone, use the first Tab stop to skip to main. Navigate to job search, fill all four fields, search and select Next. Verify focus reaches the results and the next Tab reaches a result. Open a job, register from login, log in, inspect the application form and return to page two with the same four filters.
3. In a separate signed-out session, start registration with a fresh candidate address reserved for the correction. Select Candidate, enter `invalid-email` and the password `short`, then submit. Expect two visible messages and focus on Email address. After correcting the registration and logging in, open a published job and submit `short` and `ftp://example.test/cv`. Expect two visible messages and focus on Cover letter. For each form, verify both fields have `aria-invalid="true"` and each field’s `aria-describedby` resolves to its own message. Correct only the first field and submit again. Expect the second field to retain its message and receive focus. Correct it and verify successful submission. Also try a missing required job field, a too-short job title, incorrect credentials and a duplicate application. Use a screen reader to check the error descriptions, headings, landmarks and status changes.
4. In the original session, check an empty search, empty dashboards, retry after a transient outage and successful recovery. Submit a valid application, review it as its owner, reload tracking, then close the job. Confirm retained applications and logout/private-route behavior for both roles using the M5 procedure.
5. Repeat key forms at 200% zoom. Check native selects, radio choices, the résumé link, reading order, visible focus, contrast and status recognition without color. Record a pass or defect for each width and workflow.

**Deferred to external evaluation** — rendered viewport behavior, native keyboard and screen-reader interaction, browser-based accessibility checks, full-stack workflows, database enforcement, outage recovery and container recreation on the M6 revision.
