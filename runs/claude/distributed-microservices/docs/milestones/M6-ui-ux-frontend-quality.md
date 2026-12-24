# M6 — UI/UX and frontend quality: verification record

- **Date:** 2026-12-24
- **Specifications:** `docs/SRS.md` (v1.0, UI-01 to UI-13), `docs/architecture-microservices.md`
  (v1.0)
- **Goal:** verify and improve the frontend against UI-01 to UI-13: a modern, professional,
  consistent, accessible, responsive and maintainable interface for every required workflow,
  idiomatic React and TypeScript, documented design decisions, while preserving the completed
  workflows, the API contract and the architecture. No feature outside the SRS was added.

## 1. Scope delivered

| Area | Delivered in M6 |
| ---- | --------------- |
| Review | Three read-only audits of the M5 frontend (code organisation, UX and accessibility, CSS and responsive layout), followed by an independent review of the M6 changes (section 8.3). Findings and their resolution are summarised in section 4. |
| Design system | Control-height tokens and a stronger control border (`--color-border-strong` `#8792a6` → `#7a8599`, now at least 3:1 on every background); one shared surface definition (`src/styles/card.module.css`) composed by every card, panel, form section and empty state (previously repeated in ten stylesheets); icons inside buttons sized by `Button` instead of by each caller; empty-state heading sizes by level. |
| Components and code | `src/app/paths.ts` (all route paths in one place); `PageMessage`, `PageLoading`, `ListSection`, `SaveFeedback`; `JobLoader`, `NotYourJob`, `isJobOwner` and `JobStatusControl` in `features/jobs`; `useAuthorizedResource`, `authorizedRequest`, `useResource().update`, `useFocusTarget`, `useRouteFocus`; shared API response helpers (`src/api/responses.ts`). The three job pages, the three dashboards, the job search results, the account page and the application panel were rewritten on these, removing repeated loading, ownership, list, error-page and authorised-request code. |
| UX and accessibility | Focus moves to the main content after a page change; *Sign in again* (session ended) returns to the page; the employer's edit, applicants and post pages return to the dashboard page they were opened from, also after saving; *Clear search* whenever criteria are active; document titles while pages load and for searches and result pages; radio-group errors announced with every option; the route error page offers *Reload page*; the session notice uses standard buttons; clearer wording ("Applied" instead of a second "Submitted" in the application summary; the missing-email note no longer mentions internal services). |
| Responsive layout | Single-row header on tablets (the email appears from 1,024 px, the account area stays right-aligned, the navigation may wrap); arrow-only pagination below 384 px; long words wrap in alerts, field errors, notes and empty states; the skip link is clipped in place instead of being moved above the viewport; the header scrolls with the page instead of staying over the content (correction of round 1, section 12). |
| Tests | Frontend tests from 403 to 449 (37 files): navigation flows, stylesheet conventions, the radio group, `useResource().update`, navigation helpers, *Clear search*, new contrast pairs and four more axe-core states (section 6). |
| Documentation | README: milestone status, a rewritten [Frontend](../../README.md#frontend) section (design approach and its justification, design system, pages, states, accessibility, responsive strategy, code organisation, dependencies), manual procedure steps 36–41 and updated steps 8 and 19, M6 test coverage and technical decisions. This record. |
| Dependencies | **None added or changed.** Runtime: `react`, `react-dom`, `react-router`. |

## 2. Design approach

A small custom design system built from **CSS Modules and design tokens**, with no CSS framework
or component library (the approach of M1–M5, kept and consolidated). Reasons:

- The SRS leaves the choice open ("No particular visual template, CSS framework, component
  library, design system … is mandatory"). Seven pages and about twenty reusable components do not
  justify a framework.
- One token file is the single source of every colour, type size, spacing step, radius, shadow and
  control height (UI-01, UI-02, UI-10); CSS Modules scope styles to their component, and shared
  conventions are expressed once and composed (`composes`).
- No runtime styling cost and no additional dependencies (UI-11: "avoid … excessive dependencies").
- Markup, focus behaviour and ARIA remain under the project's control, which keeps the
  accessibility work explicit and testable.

Alternatives considered: Tailwind CSS (conventions spread over long class lists in the markup,
additional build tooling), a component library such as MUI (its own design language and theming
layer, a much larger bundle for a handful of controls), CSS-in-JS (runtime cost, extra
dependency). The README section [Design approach](../../README.md#design-approach) describes the
visual language and hierarchy.

## 3. UI-01 to UI-13 evaluation

| Req. | Requirement (summary) | How it is met | Evidence | Status |
| ---- | --------------------- | ------------- | -------- | ------ |
| UI-01 | Professional visual design: typography, palette, spacing, alignment, hierarchy | Token-based palette (one brand blue, neutral greys, semantic feedback tones), system font stack with a type scale, 4px spacing scale, consistent surfaces; one `h1` per page in a shared page header, sections (`h2`) and cards (`h3`); primary/secondary button hierarchy | `tokens.css`, `card.module.css`, `PageHeader`, `Button`; `tokens.test.ts` | Met in code; visual review deferred |
| UI-02 | Consistent conventions across navigation, buttons, forms, cards, dashboards, status indicators | Shared components for every recurring element (`Button`/`ButtonLink`, form fields, `StatusBadge`, `Panel`, `ListSection`, `EmptyState`, `PageMessage`, `Alert`, `SaveFeedback`); one surface definition; icon sizes set by the button; the same list layout and states on all four lists | `styleConventions.test.ts` (colours and font sizes only from tokens) | Met in code; visual review deferred |
| UI-03 | Complete interfaces, no placeholders, dead controls or temporary elements | Every SRS page and workflow has a complete interface (README table *Pages and workflows*); unused icons and exports removed; no placeholder text or disabled dummy controls | Page tests for every route; manual procedure steps 1–41 | Met |
| UI-04 | Responsive at 320, 375, 768, 1280 px without page-level horizontal overflow, inaccessible controls or overlap | Mobile-first layouts with wrapping rows; tablet header fixed to one row; arrow-only pagination on the narrowest screens; long-word wrapping; no absolutely positioned controls; skip link clipped in place | Section 5; `styleConventions.test.ts`, `Field.styles.test.ts`; manual steps 6, 15, 25, 35, 40 | Met by design and static checks; **browser verification deferred** |
| UI-05 | Clear navigation, meaningful labels, discoverable actions, feedback | Role-aware main navigation with `aria-current`; back links that keep the user's place (search results, dashboard page, applicants); return to the page after signing in; *Clear search*; confirmations for every saved change; descriptive document titles | `NavigationFlows.test.tsx`, `GuestApplicationJourney.test.tsx`, `JobSearchPage.test.tsx`, dashboard tests | Met |
| UI-06 | Loading, empty, validation, error and success states; safe error messages | Shared state components (`PaginatedList`, `PageLoading`, `PageMessage`, `RetryAlert`, `SaveFeedback`, `Alert`); form validation with field errors and focus; API errors mapped to plain messages, server text never shown; route error page with *Reload page* | API client tests (status mapping, no server details), page tests for each state, `accessibility.test.tsx` | Met |
| UI-07 | Semantic markup, form labels, keyboard navigation, visible focus, accessible names, contrast, not colour alone | Landmarks and headings, skip link, `:focus-visible` rings, labels and descriptions linked to every control (radio errors included), explicit names for repeated actions, focus management after page changes, pagination, retries and saves, icon + text statuses, WCAG AA token contrast | axe-core on 25 pages and states, `tokens.test.ts` (33 pairs), `RadioCardGroup.test.tsx`, focus assertions in page tests | Met in automated checks; **screen reader and real-browser checks deferred** |
| UI-08 | Idiomatic React/TypeScript, focused reusable components, no concentration of unrelated responsibilities | Function components and hooks only; `EmployerJobCard` split into display and `JobStatusControl`; the job pages share `JobLoader`; lists share `ListSection`; `ApplyPanel` renders one `Panel` with a separate content component | ESLint (typescript-eslint strict type-checked, react-hooks 7 with the React Compiler rules, jsx-a11y strict) | Met |
| UI-09 | Separation of presentation, state, API communication, reusable logic, types, styling | `src/api` (HTTP and response parsing), `src/types`, `src/hooks` and feature hooks (state and data loading), `src/features` and `src/components` (presentation), CSS Modules (styling), `src/app` (routes and paths); business rules and authorisation stay in the services | Architecture test `test_the_frontend_calls_only_its_own_origin`; README *Code organisation* | Met |
| UI-10 | Coherent, maintainable styling; reusable conventions; documented libraries and decisions | Tokens + CSS Modules + shared composed surfaces; the CSS audit's duplicates removed (surfaces, list headers, save messages, button icons); decisions documented | README *Design approach*, *Design system*, *Technical decisions*; this record | Met |
| UI-11 | Readable code, meaningful naming, appropriate typing, composition, maintainable state; no duplication, unsafe types or excessive dependencies | Strict TypeScript without `any`; responses validated at the API boundary; repeated logic consolidated (section 4); state kept where it belongs (URL, history state, one auth context, per-page resources); three runtime dependencies | `tsc -b`, ESLint, Prettier; CSS module cross-check (section 8.1) | Met |
| UI-12 | Preserve workflows, API contracts, auth behaviour, data integrity, architecture; no unrelated features | No API, backend or Compose change; every M1–M5 frontend test still passes (two updated for intended changes, section 7); no new feature outside the SRS | Full check run (section 8.1); system tests | Met; **runtime regression deferred** |
| UI-13 | Verify workflows, responsive layouts, accessibility, compilation and regression tests; document procedures and dependencies | Automated checks in `scripts/run-checks.sh`; manual procedure steps 36–41 for the M6 behaviour; dependencies documented | Section 8 | Met in the sandbox; **browser, responsive and runtime checks deferred** |

## 4. Changes made

### 4.1 Code organisation (UI-08, UI-09, UI-11)

- **Authorised requests.** `useAuthorizedResource(key, load)` loads data with the access token
  (part of the key, so signing in or out reloads) and ends the session on a `401`;
  `authorizedRequest(request)` does the same for changes. They replace about a dozen hand-written copies
  of the token key and `try/catch` with `handleAuthError`. The account page's hand-rolled loader
  (`useCurrentAccount`) was removed in favour of the same hook.
- **Job pages.** `JobLoader` reads the `:jobId` parameter, loads the job and renders the loading
  (with a document title), not-found and failed-to-load states once for the job details, edit and
  applicants pages, which previously each implemented them (with an inconsistent ownership check).
  `isJobOwner` is the single ownership check (display only; the services enforce it), and
  `NotYourJob` replaces two near-identical access-denied pages. `PageMessage` now backs every
  whole-page message (not found, access denied, job unavailable, route error).
- **Lists.** `ListSection` (heading, live summary, focus after page changes and retries) wraps
  `PaginatedList`, which gained `linkToPage` and a grid layout, so the job search results no longer
  re-implement the list states and pagination. Saved status changes update the loaded page through
  `useResource().update` instead of two separate overlay states.
- **Status workflow.** `JobStatusControl` holds the close/publish workflow (confirmation, focus,
  feedback) that was mixed into `EmployerJobCard`; `SaveFeedback` is shared with the application
  status form.
- **API layer.** Shared response helpers (`expectItem`, `expectPage`, `invalidFormFields`,
  `errorDetail`, `pageQuery`) replace duplicated parsing in the three API modules; shared messages
  for invalid sessions and invalid input; the generic `isOneOf` guard replaces three hand-written
  ones.
- **Paths.** `src/app/paths.ts` defines every route path once; the path literals in links,
  redirects and guards now use it.
- **Smaller items.** `formatTime.ts` renamed to `dateFormat.ts` (it formats dates too); dead
  exports and two unused icons removed.

Not changed, deliberately: the `403` messages are still classified by comparing the documented
detail text (the SRS defines no error codes for them); `useValidatedForm` keeps its per-render
ref callbacks (harmless, and caching them would read refs during render, which the React
Compiler lint rules reject).

### 4.2 UX and accessibility (UI-05, UI-06, UI-07)

| Finding | Change |
| ------- | ------ |
| After a client-side page change, focus stayed on the activated link (often removed) | `useRouteFocus` focuses the main landmark when the path changes (not for query-string changes, where pages focus the updated list; not when the page already placed focus inside the main content) |
| *Sign in again* after a session ended led to the home page | It carries the current page as the return target |
| Employers lost their dashboard page when editing, reviewing applicants or posting | Those pages (back link, *Cancel*, and saving an edit) return to the dashboard page they were opened from; a new job returns to page one, where it is listed first |
| *Clear search* appeared only when nothing matched | It is shown beside the result count whenever criteria are active; the empty state offers *Show all jobs* |
| Loading pages kept the previous page's title; searches all had the home page's title | `PageLoading` sets a title; searches are titled, e.g. "Search results for “analyst”, page 2" |
| Radio-group errors were attached only to the fieldset, which screen readers announce unreliably | The error is part of every radio's description |
| Route error page offered only the home page | *Reload page* added |
| Account page: *Try again* lost focus | Focus moves to the *Account details* heading |
| Application summary: "Submitted" date label next to a "Submitted" status | "Applied" |
| Missing candidate email: "…have reached this service" | "The candidate’s email address isn’t available yet. Reload the page in a moment to see it." |

Considered and not changed: renaming page titles to match the navigation labels exactly (*My jobs*
vs *Your job postings*, *Platform status* vs *System status*). The short navigation labels and the
descriptive page titles are a common pattern, and the existing names are used by the documented
procedures and by earlier evaluation rounds. A warning before the session expires was not added:
the SRS defines no token refresh, so the warning could not offer a way to extend the session.

### 4.3 Styling and responsive layout (UI-01, UI-02, UI-04, UI-10)

- **Header.** From 768 px the header is one row: the email is shown only from 1,024 px (icon and
  role below), the account area is pushed to the right (`margin-left: auto`), and the navigation
  list may wrap instead of forcing the account area onto a second, left-aligned row.
- **Pagination.** Below 384 px *Previous* and *Next* are visually hidden (the links keep their
  accessible names), so the row of two arrows and "Page n of m" fits 320 px. The unused
  `styles.step` reference was replaced by a styled label.
- **Overflow guards.** `min-width: 0` and `overflow-wrap: anywhere` on alert text, field errors,
  application notes and empty-state text, so long emails and words wrap instead of widening the
  page.
- **Header in the page flow.** The header scrolls with the page. Until round 1 it was sticky,
  with scroll padding to keep focused content below it; a sticky header still covers the content
  scrolling beneath it, which the external layout check reported (section 12).
- **Skip link.** Clipped to 1px in place until focused (previously translated above the viewport,
  which a geometric "inside the viewport" check would report).
- **Consistency.** One surface definition shared by every card, panel, form section and empty
  state; empty states sized by
  heading level (page-level 28px, in-section 18px) and without extra margins inside sections; the
  job form's *Status* legend styled like the other section titles; the session notice's *Dismiss*
  is a standard small button (it was an underlined text button); the header uses the surface token
  instead of a translucent raw `rgb()` value; unavailable pagination steps and busy buttons no
  longer use opacity (section 12).
- **Contrast.** `--color-border-strong` (inputs, secondary buttons, pagination, radio cards) was
  2.93:1 on the page background; `#7a8599` gives 3.47:1 (page), 3.72:1 (surface) and 3.29:1
  (muted surface). Six more pairs are tested.

## 5. Responsive verification (UI-04)

The sandbox cannot run a browser, so the layouts were verified by reviewing every page's
stylesheet at 320, 375, 768 and 1280 px (content widths 288, 343, 720 and 1232 px after the page
padding) and are guarded by static tests. Browser verification is deferred (section 7).

| Page or element | 320 / 375 px | 768 px | 1280 px |
| --------------- | ------------ | ------ | ------- |
| Header | Brand (mark only below 400 px) and account area on one row (guest: two small buttons, about 200 px; signed in: icon, role and *Sign out*); navigation on its own row | One row: brand, navigation, account icon/role and *Sign out* (about 600 of 720 px) | One row with the email (at most 16rem, truncated with an ellipsis; full address in the accessible name) |
| Job search | Form in one column; cards in one column; pagination: arrows and "Page n of m" | Form in two columns; cards in two columns; page numbers | Form in one row; two columns of cards |
| Job details | Description, then overview and application panel stacked; owner actions wrap | Same | Description and a sidebar (2:1) |
| Dashboards and applicants | Card actions, the status select and *Save status*, and the close confirmation wrap; badges move below the title | Same, roomier cards | Same |
| Forms (sign in, register, job form) | Single column; radio cards stacked below 480 px; the password *Show* button beside the input | Two-column field rows in the job form | Same |
| Messages and empty states | Full width, text wraps | Centred, at most 36rem | Same |

Static guards (`styleConventions.test.ts`): absolute positioning appears only in visually hidden
text and in transparent pseudo-elements that enlarge a link's click area (so no control can be
placed over another), nothing is sticky or fixed (nothing stays in place over scrolling content),
nothing is hidden by moving it off-screen, no opacity lowers contrast, and colours and type sizes
come from the tokens. `Field.styles.test.ts` keeps the password toggle beside its input
with a 44px target.

## 6. Accessibility checks

- **axe-core** (WCAG rules, jsdom) on 25 rendered pages and states, four of them new in M6:
  another employer's job management page, a job page that failed to load, the dashboard after a
  saved status change, and the registration form with a missing account type. No violations.
  Colour contrast cannot be computed in jsdom; it is checked on the tokens instead.
- **Contrast:** `tokens.test.ts` checks 25 text pairs (4.5:1) and 8 non-text pairs (3:1).
- **Keyboard and focus:** tests assert the focus target after page changes, pagination, retries,
  clearing a search, closing and republishing a job, submitting an application and form
  validation errors.
- **Names and descriptions:** tests query controls by role and accessible name throughout; the
  radio-group test checks that the error is in every option's description.
- **Lint:** `eslint-plugin-jsx-a11y` (strict preset) runs on all components; it rejected an
  `aria-invalid` on radio buttons during M6, which was removed.

## 7. Functional regression and architecture compliance

- **Regression:** all 403 frontend tests from M5 still pass. Two existing tests were updated for
  intended changes: the application summary label ("Applied" instead of "Submitted") and the 44px
  target test of the password toggle (it now checks the control-height token and its value); every
  other change to test files is an addition. The M5 guest journey (search page 2 with filters → sign in or register → job → back to the same results)
  is unchanged and still tested. The backend and system tests pass unchanged.
- **API contract:** no request or response shape changed; the API client tests (status mapping,
  bodies, headers, parsing) pass unchanged.
- **Authentication and authorisation:** every authorised request and resource still ends the
  session on `401` (now through two shared helpers); route guards and the access-denied pages are
  unchanged; ownership checks in the frontend only choose what to display.
- **Architecture:** the frontend still calls only its own origin under `/api` (system test
  `test_the_frontend_calls_only_its_own_origin`), nginx forwards only `/api/` to the gateway, and no
  backend, gateway, database, broker or Compose file was modified in M6 (architecture compliance
  criteria 1–8 as verified in M5 §4 remain satisfied).

## 8. Results and review

### 8.1 Checks run in the development sandbox

| Command | Result |
| ------- | ------ |
| `cd frontend && npx tsc -b` | No errors |
| `cd frontend && npx eslint .` | No problems |
| `cd frontend && npx prettier --check .` | All files formatted |
| `cd frontend && npx vitest run` | 37 files, 449 tests passed |
| `cd frontend && npm run build` | Built (CSS 30.7 kB, JS 400 kB before gzip) |
| CSS Module cross-check (ad-hoc script over all `*.module.css` and their importers) | No class referenced but undefined; the only unreferenced classes are tone/variant classes selected dynamically |
| `scripts/run-checks.sh` (all Python components: ruff, ruff format, mypy, pytest; frontend: lint, format, type-check, tests, build; `docker compose config`) | See section 8.2 |

### 8.2 Final check run

`scripts/run-checks.sh` from the repository root, exit status 0 ("All checks passed"):

| Component | ruff / ruff format / mypy | Tests |
| --------- | ------------------------- | ----- |
| services/identity | passed / 51 files formatted / no issues | 116 passed |
| services/jobs | passed / 48 files formatted / no issues | 138 passed |
| services/applications | passed / 53 files formatted / no issues | 143 passed |
| gateway | passed / 13 files formatted / no issues | 27 passed |
| system-tests | passed / 10 files formatted / no issues | 155 passed (one more than in M5: the link check of this record) |
| frontend | ESLint, Prettier and `tsc -b` clean | 449 passed in 37 files; production build succeeded |
| Compose | `docker compose --env-file .env.example config --quiet` valid | — |

In total 1,028 automated tests passed (424 service and gateway, 155 system, 449 frontend). Docker
printed a warning that the sandbox may not read `~/.docker/config.json`; it does not affect the
validation.

### 8.3 Independent review of the M6 changes

A separate reviewer (not given this record's conclusions) read the complete diff against M5,
re-ran the type check, lint and tests, and checked every authorised request and resource for the
`401` handling, the resource keys, open-redirect safety of the history state, ids and ARIA, CSS
Module class references and the `composes` ordering. Two findings, both fixed:

| Finding | Resolution |
| ------- | ---------- |
| On the applicants page, *Back to your jobs* lost the dashboard page after the first change of applicant page, because pagination links carried no history state | `Pagination` and `PaginatedList` accept `linkState`, which the applicants page sets to its dashboard target; `NavigationFlows.test.tsx` now pages through the applicants and checks the link |
| `JobLoader` was no longer remounted for another job, so going Back to a job while the next one loaded could briefly reuse the earlier result and keep an older edit form | `JobLoader` keys its loader by job id, restoring the per-job remount of M5 |

Everything else checked was reported as correct, including the `401` handling on every authorised
read and write.

## 9. Deferred to external evaluation

Per the execution boundaries, no browser, container or database was started in the sandbox. The
following checks are **deferred to external evaluation**:

- Rendering in real browsers and the visual review of UI-01 and UI-02.
- The responsive layouts at 320, 375, 768 and 1280 px (no page-level horizontal overflow, controls
  inside the viewport, no overlap), including the header at 768 px and the pagination at 320 px.
- Keyboard-only and screen reader walkthroughs, and focus visibility in browsers.
- Colour contrast as rendered (tokens are verified, and no opacity or translucency is used).
- The complete workflows against the running system (manual procedure steps 1–41 and the automated
  smoke test, which needs the containers).

## 10. Known limitations

- **No browser verification in the sandbox:** responsive and visual behaviour is verified by
  static review and static style tests only; jsdom computes no layout.
- **axe-core in jsdom** cannot evaluate contrast, target sizes or rendered overlap.
- **No session-expiry warning or token refresh:** sessions end when the access token expires (one
  hour by default), as the SRS defines no refresh mechanism; unsaved form input is lost then. The
  notice and *Sign in again* return the user to the same page.
- **Saved status changes are shown in place** and the list is not reloaded, so changes made in
  another tab appear after the next load.
- **Dashboard position over longer detours:** the dashboard page is kept from the employer's
  edit, applicants and post pages, but not across a further detour from the applicants page to the
  job page and back (*View job posting* → *Back to applicants* → *Back to your jobs* leads to the
  first dashboard page).
- **Localisation:** the interface is English only (dates use the browser's locale).
- **The header is not visible while scrolled down:** since round 1 it scrolls with the page so
  that it never covers content. On long pages the navigation is reached by scrolling up or with
  <kbd>Shift</kbd>+<kbd>Tab</kbd>.
- **`403` reasons** are distinguished by the documented message text, because the SRS defines no
  error codes for them.
- Limitations of M1–M5 that concern the backend and operations are unchanged (M5 §9).

## 11. Unmet criteria

None identified within the sandbox. The browser-based responsive, visual, keyboard and screen
reader checks of UI-01, UI-02, UI-04, UI-07 and UI-13, and the runtime regression of UI-12, are
deferred to external evaluation and could not be confirmed here.

## 12. External evaluation (round 1) and corrections

Two criteria failed in the first external evaluation; all other M6 criteria and the regression
checks of M2–M5 passed. Both causes were found in the stylesheets and corrected; the browser
checks themselves remain deferred to external evaluation.

### M6-04 Responsive design

- **Observed:** after an invalid application (a five-character cover letter and an `ftp:`
  résumé address) the page scrolled to the form, and the layout check reported header links
  overlapping values of the job's *Overview* (e.g. *Find jobs* and *Remote* at 320 px, the account
  link and the posting date at 1280 px). The other 68 captures had no findings.
- **Cause:** the site header was `position: sticky`. When the page scrolls to the first invalid
  field (where focus moves), the overview passes beneath the header, so their boxes overlap. The
  translucent header background made the covered text faintly visible as well. Any capture taken
  with the page scrolled would show the same overlap.
- **Correction:** the header is part of the page flow and scrolls away with it
  (`SiteHeader.module.css`), with an opaque surface background. The scroll padding and the
  `--header-offset` token that compensated for the sticky header were removed (`global.css`,
  `tokens.css`). No other element is sticky or fixed.
- **Guard:** `styleConventions.test.ts` fails if any rule uses `position: sticky` or `fixed`.
  Checked against the round-1 stylesheet: it reports `SiteHeader.module.css .header`.

### M6-07 Accessibility

- **Observed:** on the first page of the public results (768 and 1280 px), axe reported a
  colour-contrast violation for "Previous" in the pagination: 3.61:1 (`#7d8694` on `#fcfdfe`).
- **Cause:** on the first page *Previous* is an unavailable placeholder, styled with
  `opacity: 0.7`. The opacity blends the muted text (`#4a5568`) and the white surface into the
  page background (`#f5f7fb`), which gives exactly the reported colours and ratio. (At 320 and
  375 px the word is visually hidden, so only the arrow remains.)
- **Correction:** the placeholder (and *Next* on the last page) uses the muted surface fill with
  the muted text colour and a light border, without opacity: 6.65:1, a pair already covered by
  `tokens.test.ts`. Busy buttons also used opacity (0.8, measured 4.74:1 at worst, passing but with
  little margin); it was removed, as the spinner and the changed label already show the busy state.
- **Guard:** `styleConventions.test.ts` fails if any rule sets an opacity below 1. Checked against
  the round-1 stylesheets: it reports `Pagination.module.css .unavailable` and
  `Button.module.css .button[aria-disabled='true']`.

### Documentation

README: the *Design system* description (tokens and global styles), *Responsive layout* (the
header scrolls with the page) and a technical decision on the header. This record: sections 1,
4.3, 5, 9 and 10, and this section.

### Checks after the corrections

| Command | Result |
| ------- | ------ |
| `cd frontend && npx tsc -b`, `npx eslint .`, `npx prettier --check .` | clean |
| `cd frontend && npx vitest run` | 37 files, 451 tests passed (the two new stylesheet guards) |
| `scripts/run-checks.sh` | exit 0: Identity 116, Jobs 138, Applications 143, gateway 27 and system tests 155 passed (ruff, format and mypy clean); frontend lint, format, type check, 451 tests and build passed; Compose configuration valid. 1,030 tests in total |

The responsive capture after an invalid application and the axe audit of the first results page
are **deferred to external evaluation**.
