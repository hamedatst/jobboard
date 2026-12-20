# M6 frontend quality evaluation

## Design and implementation

The home page combines a title/company and location search with the existing live service check. Submitting the form opens `/jobs` with the criteria in the URL. The full search also offers work mode, employment type, pagination and a link to clear filters. Service status remains accessible directly at `/status`.

Georgia display headings distinguish page titles from the locally bundled DM Sans used for controls, job metadata and long-form reading. Forest green identifies primary actions. Warm off-white separates the page from white form and result panels. Text labels identify every status. The public and account pages share a bundled workplace photograph. Its empty alternative text or CSS background keeps decorative imagery out of the reading order. Forms and private dashboards give the available space to the task.

React, React Router and native HTML controls handle navigation, form submission and keyboard interaction. The stylesheets share color and spacing variables and cover base elements, layout, workflows and responsive rules. Search forms, navigation, loading and retry feedback, pagination, status labels and record dates have shared components. The applicant card owns its editable selection and last confirmed status. Data fetching, cancellation, session expiry and mutations remain in the existing hooks and API clients.

The new dependencies are development tools. `axe-core` runs structural accessibility checks in Vitest and jsdom. `@types/node` lets strict TypeScript check the palette test, which reads the actual stylesheet. Both stay outside the production browser bundle.

## SRS outcomes

| Requirement | Implementation and sandbox evidence | External verification |
| --- | --- | --- |
| UI-01 Visual design | Display headings, consistent line lengths, a shared palette and workplace photography establish the hierarchy from home through job details. | Inspect the rendered hierarchy and image crops. |
| UI-02 Visual consistency | Forms, action buttons, company identifiers, status pills, metadata and list controls share styles across roles. | Compare the seven required interfaces side by side. |
| UI-03 Complete interfaces | Component tests cover browsing, details, both account forms, tracking, job management, creation, editing and review. Home search and account dashboard links provide direct entry points. | Complete the M5 workflow through Nginx. |
| UI-04 Responsive design | The compiled grid rules select the layouts below. Cards and navigation wrap, controls can shrink, and detail text wraps within its reading column. | Measure overflow, clipping and overlap at each specified width. |
| UI-05 Navigation and usability | Named navigation landmarks, a skip link and route focus support keyboard travel. Search, pagination and return from registration preserve the results URL. Closure confirmation focuses **Keep published** and cancellation restores focus to **Close job**. | Verify tab order, history restoration and scroll position in the browser. |
| UI-06 Application states | Tests cover checking, empty data, no matches, rejected credentials, duplicate submission, review-save retry, confirmation and logout. A failed review preserves the pending choice and the last confirmed status. Account and application forms link inline errors to each invalid field. Server errors give additional form-level feedback. | Check throttled and failed requests, native validation and live announcements. |
| UI-07 Accessibility | A 14-rule axe check runs on 13 route/role combinations. Tests also check one primary heading, the skip target, focus changes, password visibility and 15 color pairs. Loading motion follows the reduced-motion preference. | Inspect native widgets, zoom, forced colors, visible focus and screen-reader output. |
| UI-08 React organization | The site header, search form, applicant card and closure confirmation each own one interaction. Views compose these with shared components. | Covered by source review and component tests. |
| UI-09 Separation of concerns | The UI calls same-origin gateway clients. The owning backend services enforce input constraints, duplicate prevention, roles and ownership. | Confirm requests in the browser network panel. |
| UI-10 Styling conventions | Shared tokens and native controls keep pages consistent. Typography and the WebP image ship with the frontend. | Confirm bundled assets load on a clean installation. |
| UI-11 Code quality | Strict TypeScript checks components, hooks, clients and tests. Job and application lists use one generic pagination type. | Covered by source review and compilation. |
| UI-12 Preservation | All 35 earlier frontend tests pass alongside the new cases. All 140 backend and topology tests pass. Static review confirms the gateway routes by path and method, each service owns its database, and Identity and Jobs publish events consumed by Applications. | Run live authorization, persistence, outage and event-recovery cases. |
| UI-13 Reproducibility | Locked dependency installs, regression tests, contrast calculations, production compilation and Compose configuration checks are reproducible from the README. | Record the browser, viewport, fixtures, role and observed outcome for each run. |

## Responsive and contrast checks

The final check inspected the grid declarations in Vite’s production CSS at 320, 375, 768 and 1280 px, using a 16 px root font size. The search layout, home search form, job editor and dashboard lists selected the expected column counts at all four widths. The content widths below are calculated from the fluid outer gutters.

| Viewport | Content width | Search and forms | Dashboards |
| --- | --- | --- | --- |
| 320 px | 288 px | Stacked hero, fields and editor. The account form uses the full column. Workflow navigation wraps below the brand. | One card per row. Review controls stack. |
| 375 px | 343 px | Same single-column layout. Text, action groups and status labels can wrap. | One card per row. Review controls stack. |
| 768 px | About 714 px | Home search shares a row. Full search uses two filter columns above results. The job editor uses two columns. | One card per row. Review controls can share a row. |
| 1280 px | 1152 px | Split hero and image. Full search uses a left filter panel beside results. Reading and editing columns have maximum widths. | Owned jobs and candidate tracking use two columns. The applicant review list retains one reading column. |

Calculated contrast ratios include 13.37:1 for body text on the page, 6.09:1 for muted text on the page and 9.58:1 for white on primary buttons. The control border against the page measures 3.51:1 and the focus outline against white measures 6.44:1. The test requires at least 4.5:1 for the selected text pairs and 3:1 for selected control and focus pairs.

## Corrections from the independent browser evaluation

The runner found overlapping password controls on login and registration at all four widths. The other 56 captured views and states had no layout findings, and the automated accessibility audit reported no violations. The invalid registration and application submissions focused the expected first field, but the controls lacked persistent, associated error feedback.

- **M6-04.** The password input and its Show/Hide button occupy separate grid columns. The compiled stylesheet uses a shrinkable input column, a button sized to its label and a 0.5 rem gap at every breakpoint. In the browser, compare the input and button rectangles on both forms at 320, 375, 768 and 1280 px. Both rectangles should fit within the viewport and have no intersection in either password visibility state.
- **M6-06 and M6-07.** Submit registration with `invalid` as the email and `short` as the password. As a candidate, submit an application with `short` as the letter and `ftp://example.test/work` as the résumé URL. In each form, expect two visible inline errors, `aria-invalid="true"` on both fields and `aria-describedby` linking each field to its own error. Focus should land on Email address or Cover letter, respectively. Correct only that field and submit again. Its error should clear, the other error should persist, and focus should move to Password or Résumé URL. Correct the last field and submit. The first valid submission should produce one write.
- **Deferred to external evaluation** covers the browser rerun of these corrections, including rendered geometry and assistive-technology announcements. The independent runner already reported passes for the M2–M5 browser workflows, M2–M4 API criteria, database integrity, password storage and restart, outage and recreation checks.

## Commands and results

Run the development checks from the directories specified in the [README](../README.md#local-development-checks).

| Command | Sandbox outcome |
| --- | --- |
| `npm ci`, `npm audit` | Locked frontend installation succeeded. The audit reported zero vulnerabilities. |
| `npm test` | 55 passed. This includes 13 route/role accessibility cases, landing search and focus, password visibility, palette contrast, and the M2–M5 workflow regressions. |
| `npm test -- -t 'marks both invalid'` | Both regression tests failed on the previous forms and passed after the corrections. They verify field associations, focus order, independent correction and a single successful write. |
| `npm test -- src/applications/ApplicationFlow.test.tsx -t 'restores the filtered second results page'` | M5-04 also passed in isolation. After registration and login, the candidate sees the original job and application form. **Back to jobs** restores all four filter values, the original posting and **Page 2 of 2**. |
| `npm run build` | Strict TypeScript and the Vite production build passed on Node 22.24.0. Rollup emitted two non-fatal React Router module-directive warnings. |
| `uv sync --locked --all-extras`, `python -m pytest -q` | Python dependency check succeeded. All 140 backend and Compose tests passed. |
| `ruff check .`, `ruff format --check .`, `python -m compileall` | Backend lint, format and bytecode compilation passed. |
| `python -m pytest --collect-only -q integration` | Seven live integration cases collected. |
| `docker compose --env-file .env.example config --quiet`, `config --services`, `build --print` | Valid static configuration with the nine specified services and five application image targets. |

**Deferred to external evaluation** covers live Compose startup, database and broker exercises, browser workflows, rendered layouts, visual quality and assistive-technology behavior. jsdom checks named controls, attributes and document structure. Pixel geometry, contrast in rendered states and spoken output need separate observations.

## External browser procedure

1. Build the corrected frontend, start the disposable Compose project and create the M5 fixtures. Use the same candidate, employers, published and closed postings, reviewed application, and filtered second results page throughout the comparison. Run the seven live integration cases using the [M5 procedure](M5-evaluation.md#external-runner).
2. At 100% zoom, repeat at 320, 375, 768 and 1280 CSS pixels. Inspect home, search, details, login, registration, candidate tracking, employer management, both editor modes and applicant review. Include a long unbroken title, long email, and multiline description or cover letter within the SRS limits. Check heading hierarchy, readability, imagery, wrapping, visible actions and selected statuses.
3. At each width, compare `document.documentElement.scrollWidth` with `document.documentElement.clientWidth`. Expect no page-level horizontal overflow. Also inspect controls and text for internal clipping and overlaps. Repeat a representative form and list with 200% zoom.
4. Starting at the address bar, tab to **Skip to content** and activate it. Check focus and page title after navigation. Use the keyboard to search, paginate, register, log in, apply, edit, cancel a closure, confirm closure, review and log out. Verify the M5-04 return to the same filtered page after registering to apply. Open protected routes after logout.
5. Check native radio and select input, required fields, short values, the password toggle and invalid résumé URLs. With a screen reader, inspect landmark names, headings, names and descriptions for controls, loading, rejected submissions and success feedback. Enable reduced motion and forced colors. Check that controls and statuses remain identifiable.
6. Exercise healthy, unavailable and recovered service status. Inspect empty and filtered lists, out-of-range pagination, a duplicate application and a failed review followed by retry. Confirm retained content and status after closure and recovery. Confirm only same-origin `/api` requests carry JobBoard data.
7. Record the browser/version, device or viewport, role, test step, pass/fail, and a screenshot or accessible-tree observation for any discrepancy. Apply the same SRS criteria and fixtures across experimental runs.

## Image provenance

The built-in image generation tool produced the workplace photograph. The bundled copy is a 1360 × 766 WebP of approximately 216 KiB. [Workplace image](../frontend/src/assets/workplace.webp)

Generation prompt:

> Editorial architectural photograph for a recruitment platform. A sunlit contemporary shared design studio with a large round oak worktable, notebooks, ochre task chairs, one dark forest green pendant, tall factory windows casting crisp diagonal morning light, and plants. Tactile materials, warm film tones, inviting and lived-in. Wide horizontal composition with the worktable in the lower middle distance, suitable for a cropped website banner. No text, logos, people or watermarks.
