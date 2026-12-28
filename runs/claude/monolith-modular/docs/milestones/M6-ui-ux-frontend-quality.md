# M6 — UI/UX and frontend quality

- **Specifications:** `docs/SRS.md` v1.0 (UI-01 to UI-13, NFR-08, completion criteria 8
  and 9), `docs/architecture-modular-monolith.md` v1.0
- **Date:** 2026-12-25
- **Base commit:** `e5946c7` (M5 round 1)

## Scope

Evaluation of the frontend against UI-01 to UI-13 and refinement of its visual design,
consistency, states, accessibility, responsiveness and code organization, without
changing the backend, the API contract, the routes or the user workflows, and without
adding features outside the SRS. The design system is documented in the new
[`docs/frontend-design.md`](../frontend-design.md).

## Evaluation method

Every page (home, Find jobs, job details for guest/candidate/employer/owner, login,
registration, My applications, My jobs, create and edit job, applicants, not found,
access denied, error) and every component and stylesheet was reviewed against UI-01 to
UI-13. Starting point (M5): a working token-based design with CSS Modules, accessible
forms, axe-core audits on every page and no unsafe TypeScript (no `any`, casts or
non-null assertions in application code). The review found the following gaps, which
M6 addressed:

| # | Finding | Requirement | Change |
| --- | --- | --- | --- |
| 1 | The card frame (border, radius, background, shadow, padding, phone padding) was declared separately in 10 stylesheets, with 7 copies of the same phone media query. | UI-02, UI-10 | One shared surface `src/styles/surface.module.css`, reused with `composes`; fluid `--card-padding` token replaces the media queries. |
| 2 | Page titles used four different sizes (two ad-hoc `clamp()` values, the display size on login/registration and message pages). | UI-01, UI-02 | `--font-size-page-title` for every page `h1`; the display size only on the home page. |
| 3 | Raw values outside the tokens (`box-shadow` with `rgb()`, a hover colour). | UI-10 | Tokens `--shadow-md`, `--color-hover-overlay`, `--color-placeholder`; breakpoints documented in `tokens.css`. |
| 4 | `TextField`, `TextAreaField` and `SelectField` repeated the label, hint, error and `aria-describedby` wiring. | UI-11 | `useField` (ids and control attributes) and `FieldFrame` (layout). |
| 5 | "My jobs" (Close/Reopen) and the applicants list (Update status) repeated the same busy-item, success and error state and the same live-region markup. | UI-09, UI-11 | `useItemAction` hook and `ActionMessage` component. |
| 6 | Each list page built its own `<ul>`/`<li>` markup and layout class; the first load showed an empty area below "Loading …". | UI-02, UI-06 | `PagedListSection` renders the cards through `CardList` (`list` or `grid` layout) and shows `ListSkeleton` placeholder cards on the first load (hidden from screen readers). |
| 7 | `JobDetailsView` combined the back-link logic, the page layout and the summary list; `JobApplicationPanel.tsx` held four components. | UI-08 | `jobPageBackLink` (`src/jobs/backLink.ts`, unit tested), `JobSummaryPanel`, `DescriptionList`; `GuestApplyPrompt`, `CandidateApplyPanel`, `AppliedSummary` in their own files. |
| 8 | The home page offered guests only "Browse jobs" and explained neither workflow; the service status panel was its only content. | UI-01, UI-05 | "Create an account" for guests; "How JobBoard works" with three ordered steps each for candidates and employers; the service status stays below. Role-specific actions wait for the restored session. |
| 9 | "My jobs" showed "updated <date>" even when it was the creation date, unlike the job page. | UI-02 | Shown only when the dates differ (`onDifferentDates`), as on the job page. |
| 10 | Colour contrast was asserted in a comment and the README ("text pairs ≥ 6:1"), but not checked; the success colour reaches only 5.4:1 on its surface and 5.2:1 on the accent surface. | UI-07, UI-13 | `src/styles/tokens.test.ts` computes 40 pairs from the tokens (each text and border colour on every background it is used on); documentation corrected (text ≥ 5.1:1, borders and focus ring ≥ 4.3:1). All pairs pass WCAG AA. |
| 11 | No automated evidence for UI-04 (jsdom computes no layout). | UI-04, UI-13 | `src/styles/responsive.test.ts`: static fixed-width audit of every stylesheet for a 320 px viewport, with self-tests of the audit. |
| 12 | 25 files did not follow one formatting style; no formatter was configured. | UI-11 | Prettier 3.10.3 as a pinned dev dependency, `.prettierrc.json`, `npm run format` / `format:check`; the 25 files reformatted (line breaks only). |
| 13 | No document described the design system, its dependencies and the UI checks. | UI-10, UI-13 | `docs/frontend-design.md`; smoke-test section 7 "UI quality checks" (U1–U13). |

## Evaluation of UI-01 to UI-13

| Requirement | Outcome | Evidence |
| --- | --- | --- |
| UI-01 Visual design | Met in the implementation; rendered appearance deferred | Token palette, type scale, spacing and elevation (`frontend-design.md` §2); one page-title size; home page content; MB U1, U2, U6 |
| UI-02 Visual consistency | Met; rendered appearance deferred | Shared surface, buttons, badges, field frame, list section for all list pages; FT `fields.test.tsx`, `PagedListSection.test.tsx`; MB U2 |
| UI-03 Complete interfaces | Met | All SRS pages and error pages; no placeholders or dead controls found; FT page and workflow tests |
| UI-04 Responsive design | Static check met; **browser check at 320/375/768/1280 px deferred** | FT `responsive.test.ts` (51 stylesheets, no fixed width > 288 px outside `min-width` queries); mobile-first layouts documented per breakpoint; MB U3–U6, U9 |
| UI-05 Navigation and usability | Met; browser check deferred | Role-based navigation and home actions, back links to the originating list (M5-04), confirmations; FT `HomePage.test.tsx`, `backLink.test.ts`, `workflows.test.tsx` |
| UI-06 Application states | Met; browser check deferred | Loading, placeholder, busy, empty, validation, error and success states per page (`frontend-design.md` §4); FT `PagedListSection.test.tsx`, `useItemAction.test.ts`, page tests |
| UI-07 Accessibility | Met in automated checks; screen reader, zoom and rendered contrast deferred | axe-core audits on every page; 40 contrast pairs (text ≥ 5.1:1, borders and focus ring ≥ 4.3:1); jsx-a11y strict lint; label/description tests; MB U8–U12 |
| UI-08 Component-based organization | Met | Components by purpose, pages compose them; M6 splits (finding 7); lint (`react-refresh`, `react-hooks`) |
| UI-09 Separation of concerns | Met | API, session, hooks, feature logic, types and styles in separate folders; backend authoritative (BT authorization matrix) |
| UI-10 Styling and design conventions | Met | Tokens, CSS Modules, composition; no raw colours or sizes in component styles; `frontend-design.md` |
| UI-11 Frontend code quality | Met | Strict TypeScript, ESLint `strictTypeChecked`, Prettier; duplicated logic removed (findings 4–6); no `any`, casts or non-null assertions in application code |
| UI-12 Functional and architectural preservation | Met (automated); browser regression deferred | No backend, API, route, Compose or nginx change; all 342 earlier frontend tests and 439 backend tests pass unchanged (apart from formatting) |
| UI-13 Verification and reproducibility | Met; manual browser part deferred | Commands below and in the README; smoke-test sections 5–7; `frontend-design.md` §7 |

## Design approach and dependencies

CSS Modules with design tokens and a shared surface, system fonts, inline SVG icons,
native form controls and React context/hooks for state; no CSS framework, component
library, icon library or state/form/data library. Rationale and the alternatives that
were considered (utility CSS, component libraries, CSS-in-JS) are in
[`frontend-design.md`](../frontend-design.md) §1.

**Dependencies added in M6:** `prettier` 3.10.3 (development only). No runtime
dependency was added; the bundle grew by 2.3 kB (0.9 kB gzip) of JavaScript.

## Changes made

All changes are in `frontend/` and `docs/`, plus the README. No backend, API, route,
Compose or nginx changes; the API version stays `0.4.0`.

| Area | Files |
| --- | --- |
| Tokens and shared styles | `src/styles/tokens.css` (page-title size, `--shadow-md`, `--color-hover-overlay`, `--color-placeholder`, `--card-padding`, breakpoint list), new `src/styles/surface.module.css`; 10 stylesheets compose the surface; `PageHeader`, `JobDetailsView`, `AuthLayout`, `PageMessage` use the page-title size; `Alert`, `JobCard` use tokens |
| Forms | New `components/forms/useField.ts`, `FieldFrame.tsx`; `TextField`, `TextAreaField`, `SelectField` rewritten on them (same markup semantics) |
| Lists and states | New `components/lists/CardList.tsx`, `ListSkeleton.tsx`; `PagedListSection` takes `renderItem` and `layout`; `JobSearchResults`, `MyApplicationsPage`, `EmployerJobsPage`, `JobApplicantsView` adapted; `JobSearchResults.module.css` and the list classes of `Page.module.css` removed |
| Item actions | New `hooks/useItemAction.ts`, `components/feedback/ActionMessage.tsx`; `EmployerJobsPage`, `JobApplicantsView` use them |
| Job page | New `jobs/backLink.ts`, `components/ui/DescriptionList.tsx`, `pages/jobs/JobSummaryPanel.tsx`, `GuestApplyPrompt.tsx`, `CandidateApplyPanel.tsx`, `AppliedSummary.tsx`; `JobDetailsView.tsx` and `JobApplicationPanel.tsx` reduced to composition; `APPLY_PANEL_TITLE` in `applications/messages.ts` |
| Home page | `HomePage.tsx` (role-based `HeroActions`), new `HowItWorks.tsx`, `HomePage.module.css` (gradient introduction, section rhythm) |
| Dates | `utils/format.ts` `onDifferentDates`; `EmployerJobItem`, `JobSummaryPanel` |
| Tooling | `package.json` (`format`, `format:check`, `prettier`), `package-lock.json`, `.prettierrc.json`, `.prettierignore`; `vite.config.ts` lets tests import CSS source with `?raw` |
| Tests (new) | `src/styles/tokens.test.ts`, `src/styles/responsive.test.ts`, `src/test/contrast.ts`, `src/test/cssAudit.ts`, `src/hooks/useItemAction.test.ts`, `src/components/lists/PagedListSection.test.tsx`, `src/components/forms/fields.test.tsx`, `src/pages/HomePage.test.tsx`, `src/jobs/backLink.test.ts`; one test added to `src/utils/text.test.ts` |
| Formatting only | 25 files reformatted by Prettier (e.g. `api/client.ts`, `auth/AuthProvider.tsx`, `test/fakeBackend.ts`, several tests); no logic changed |
| Documentation | New `docs/frontend-design.md`, this report; `docs/smoke-test.md` (section 7, U1–U13; F10 wording; results record), `docs/srs-verification.md` (UI-01 to UI-13 table, NFR-08, completion criteria 8 and 9, deferred list), README (status, layout, frontend, testing, decisions, limitations) |

## Verification performed in the implementation sandbox

| Command (working directory) | Result |
| --- | --- |
| `npm install --save-dev --save-exact prettier@3.10.3` (`frontend/`) | Installed; 0 vulnerabilities. npm 11 printed its `allow-scripts` notice for the macOS-only optional `fsevents` (as in M5). |
| `npm run format:check` (`frontend/`) | All matched files use Prettier code style |
| `npm run typecheck` (`frontend/`) | Passed (exit 0) |
| `npm run lint` (`frontend/`) | Passed (exit 0; `strictTypeChecked`, jsx-a11y strict, hooks, react-refresh) |
| `npm test` (`frontend/`) | **469 passed** (43 files; 342 before M6, +127 new), run three times in a row; no warnings or `act()` messages in the output |
| `npm run build` (`frontend/`) | Built: JS 393.18 kB (123.06 kB gzip), CSS 30.01 kB (5.92 kB gzip); the production CSS contains the composed surface class on every card (checked in `dist/`) |
| `npm audit` (`frontend/`) | 0 vulnerabilities |
| `.venv/bin/python -m pytest -q -W error` (`backend/`) | **439 passed** (unchanged; includes the architecture compliance tests) |
| `.venv/bin/ruff check .`, `ruff format --check .`, `mypy` (`backend/`) | All checks passed / 58 files already formatted / no issues in 58 source files |
| `docker-compose --env-file .env.example config --quiet` | Valid (exit 0; a warning about the unreadable `~/.docker/config.json` in the sandbox) |
| `bash scripts/lib/test-http.sh` | All helper tests passed |
| `bash -n` on the three scripts | Syntax valid |
| Python check of the documents | All frontend files cited in `srs-verification.md`, `frontend-design.md` and the README exist |
| Contrast ratios (Python, from `tokens.css`) | Values in `frontend-design.md` §2; the same pairs are asserted by `tokens.test.ts` |

New tests: contrast 43 (40 pairs, token resolution, 2 helper tests), responsive audit 54
(51 stylesheets, the stylesheet count, 2 audit self-tests), `useItemAction` 4,
`PagedListSection` 5, form fields 4, home page 5, job page back link 11, date
comparison 1.

Regression: every test from M1–M5 (including `src/app/workflows.test.tsx` with the
M5-04 return-to-results tests and all per-page axe audits) passes without changes to
its assertions.

## Commands refused by the sandbox permissions

| Command | Purpose | Consequence |
| --- | --- | --- |
| `cat utils/format.ts; ls utils; grep …` after `cd` into `frontend/src` (one compound command) | Read the date helpers | Refused (the read targets could not be verified against the working directory rules). Not retried; the file was read with the editor's read tool instead. |

## Deferred to external evaluation

Per the execution boundaries, no containers, PostgreSQL instances or browsers were
started.

| Check | How to run |
| --- | --- |
| UI quality in a browser: consistency, viewports **320, 375, 768 and 1280 px**, loading placeholders, keyboard, zoom 200 %, reduced motion, rendered contrast and colour independence, screen reader, error states | `docs/smoke-test.md` section 7, steps U1–U13 |
| Functional regression in a browser after the frontend changes | `docs/smoke-test.md` section 5 (W1–W16) and section 6 (F, A, J, AP) |
| Image builds, Compose startup, the HTTP, recovery and persistence scripts | `docs/smoke-test.md` sections 1–4 (unchanged since M5; no backend or configuration change in M6) |

## Technical decisions

- **Composition instead of a `Card` component:** the surface is a CSS concern; cards are
  `article`, `section`, `form` or `li` elements with their own semantics, which a
  polymorphic component would have to forward. `composes` keeps the markup unchanged.
- **Padding as a custom property:** components that need other padding set
  `--card-padding` on their own class instead of overriding `padding`, so the result does
  not depend on the order of the stylesheets in the bundle.
- **Placeholders only on the first load:** later page changes keep the previous page
  visible (dimmed), which avoids layout jumps; placeholders are `aria-hidden` because the
  list's status message already announces the loading.
- **Step numbers as elements, not CSS counters:** generated content would be read by some
  screen readers and the alternative-text syntax for `content` is not supported
  everywhere; an `aria-hidden` number inside an ordered list is robust.
- **Static checks instead of browser tests in the suite:** the sandbox cannot run a
  browser; contrast is computed from the token file and fixed widths are read from the
  CSS source. Both are documented as guards that complement the manual browser checks.
- **Header label "Create account" kept** (the page buttons say "Create an account"): the
  short form fits the header at 320 px; both name the same page.
- **No dark colour scheme or new pages:** not required by the SRS; avoiding scope beyond
  the SRS (UI-12).

## Known limitations

- The rendered layout, contrast in real browsers, zoom, reduced motion and screen-reader
  behaviour have not been observed in M6 (no browser in the sandbox); they are covered by
  the deferred steps U1–U13. The automated responsive check reads fixed widths from the
  CSS source only: it cannot detect overflow caused by content (e.g. an unbreakable
  string in a component without `overflow-wrap`) or overlapping elements.
- jsdom does not apply the stylesheets, so the tests cannot catch visual regressions;
  there are no screenshot tests.
- English only; no dark colour scheme; no print styles.
- The earlier limitations in the README (client-side logout, no rate limiting, `OFFSET`
  pagination, substring search) still apply.
- Housekeeping: the scratch directory `.clean-install-check/` (286 files, a stale copy
  of the sources) is still tracked since `79bb9ae`. It is unrelated to M6 and was left
  untouched; remove it from the repository root with
  `git rm -r -q .clean-install-check && rm -rf .clean-install-check`.

## Unmet or unverified criteria

- **Deferred to external evaluation:** the browser verification of UI-04 at 320, 375,
  768 and 1280 px and of the rendered UI-01, UI-02, UI-05–UI-07 behaviour (U1–U13), and
  the browser part of the final functional regression (W1–W16, completion criterion 9).
- **Not measured:** test coverage (as in M5).
- No requirement is known to be failed.
