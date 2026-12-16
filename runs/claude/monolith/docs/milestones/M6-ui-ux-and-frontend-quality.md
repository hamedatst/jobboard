# M6 — UI/UX and frontend quality: evaluation and verification record

- **Date:** 2026-12-16
- **Specifications:** `docs/SRS.md` (v1.0, UI-01 – UI-13, NFR-08), `docs/architecture-monolith.md`
  (v1.0)
- **Scope:** evaluate the frontend against UI-01 – UI-13 and improve it. This covers visual
  hierarchy, consistency, the required pages and their states, responsive behaviour,
  accessibility, component organisation, separation of concerns, styling conventions, and
  code quality. Then run the final regression and architecture checks.
- **Execution boundaries:** no browser, Docker container, or PostgreSQL server was started.
  Checks that need them are listed as **Deferred to external evaluation**.
- **Preserved:** every user workflow, API contract, authorization rule, and the backend
  (unchanged in M6). All 259 frontend tests from M5 pass. Three assertions changed (the new
  home page heading twice, and a new length hint on **Company name**), and one test file
  imports moved helpers from their new modules (see "Changes to existing tests").

## Summary

| Area | Result in the sandbox | Deferred to external evaluation |
| --- | --- | --- |
| Visual design and consistency (UI-01, UI-02, UI-10) | New start page; job cards and job pages with company initial and a two-column desktop layout; one set of components for page headers, lists, empty and failed states, statuses, and buttons; colours only from tokens (checked) | Visual inspection in a browser |
| Complete interfaces and states (UI-03, UI-06) | All seven required pages plus home, account, 404, and error pages; loading, empty, validation, error, success, conflict states tested in jsdom | Browser walk-through (smoke test) |
| Responsive design (UI-04) | Mobile-first CSS reviewed; static check: no fixed width over 288 px outside media queries, no overlaid controls, long words may break anywhere (no override) | Layout at 320, 375, 768, 1280 px (smoke step 47) |
| Accessibility (UI-07) | axe-core checks in 13 test files (24 page states, all seven required pages); one `h1` and a matching title also in loading and failure states; focus kept after actions that replace the control used; keyboard tests; contrast of 32 token pairs checked | Screen reader, browser axe/Lighthouse, real focus rendering (steps 48–50) |
| Organisation, separation, code quality (UI-08, UI-09, UI-11) | Shared modules replace cross-feature imports; duplicated logic (errors, guards, list actions, header links) removed; large pages split; no type assertions in the API layer; strict TypeScript and ESLint clean | — |
| Preservation (UI-12) | Backend unchanged; 431 backend tests pass; architecture tests pass; ESLint API boundary holds | Full-stack regression on the Compose stack |
| Verification (UI-13) | `npm run check` (typecheck, ESLint, style check, Prettier, 288 tests, build) passes, also from a clean copy; an independent code review found 9 issues, all fixed or documented | Browser checks |

## Evaluation findings and changes

The review covered every page, component, stylesheet, and hook against UI-01 – UI-13. Findings
and what changed:

### Visual design and consistency (UI-01, UI-02, UI-10)

| Finding | Change |
| --- | --- |
| The start page was a title, one button, and the service status: no search, nothing about the two kinds of users | New start page (`pages/HomePage.tsx`). A hero with the heading "Find your next job or your next hire" and a quick search (`features/jobs/QuickSearchForm.tsx`) that opens **Find jobs** with the search in the URL. Next steps per user (`features/home/NextSteps.tsx`): visitors see **For candidates** and **For employers**, whose sign-up links preselect the account type; candidates see **Browse jobs** and **My applications**; employers see **Post a job** and **My jobs**. The service status card stays below, as the outage smoke steps need it |
| Job details was one narrow column with **Apply for this job** after the description, however long it was | Two columns from 64 rem: description on the left, the apply card (or, for the owner, a new **Manage this job** card with **Edit job** and **View applicants**) on the right. One column below, as before |
| Job results and job pages were text-only | Decorative company initial (`CompanyAvatar`, `aria-hidden`) beside the title; title and company grouped; hover border in the brand tint |
| Empty states were left-aligned cards with a heading and text; load failures were full-page messages even inside a page | `StatePanel`: icon, title, explanation, next step; dashed border for empty, red border for failures. Used by every empty and in-page failure state |
| Page headers differed: **My jobs** had a hand-made header row for **Post a job**; the applicants page and job page built their own back links and headers | `PageHeader` takes `actions`; `BackLink` for **Back to jobs** and **Back to my jobs**; the applicants page uses `PageHeader` |
| Dashboard list styles (card, list, title with count, empty card) were copied into three page stylesheets | `ListSection`, `ItemList`, and `ItemCard` in `components/ui/ListSection.tsx`; the page stylesheets shrank to their page grid |
| **Reject** looked like **Move back to submitted** | New `danger` button variant (outlined in the danger colour; the label still names the action) |
| No automated guard for the styling conventions | `scripts/check-styles.ts` (`npm run lint:styles`, part of `npm run check`) |
| Account type cards showed focus only on the small radio button | The whole card gets the focus ring |

New tokens: `--color-primary-subtle`, `--color-primary-subtle-border`, `--font-size-display`,
`--shadow-lg`.

### Accessibility (UI-07)

| Finding | Change |
| --- | --- |
| A failed load inside a page rendered a second `h1` (the page message) on **Find jobs**, both dashboards, and the applicants page. It also replaced the document title and was not announced | `SectionLoadFailure`: the page header and `h1` stay; the failure is an `h3` in **Search results** or an `h2` on dashboards, inside `role="alert"`, with **Try again**. Whole-page failures (a job that failed to load) keep `PageLoadFailure` with its `h1`. Tested in `app/pageStructure.test.tsx` |
| Colour contrast was asserted only in a comment (axe cannot measure it in jsdom) | The style check computes the WCAG ratio for 32 token pairs (text ≥ 4.5:1, borders and focus ring ≥ 3:1). Lowest: `border-strong` on `bg` 3.27:1; text pairs ≥ 6.03:1 |
| Hard-coded element ids for list headings (`applications-heading`, …) | `ListSection` and the home page use `useId` |
| Found by the independent review (see below): focus lost after several actions, loading states without `h1` or with the previous page's title, the account type error not linked to the radio buttons | Fixed; see "Independent review" |

No other accessibility defects were found. Already in place and kept: skip link, landmarks,
labelled fields with hints and errors through `aria-describedby`, `aria-invalid`, focus on
the first invalid field, focus moved to the main content after navigation, visible focus
rings, 44 px controls, status text plus icon (never colour alone), polite live regions for
confirmations, and reduced motion.

### Responsive design (UI-04)

The stylesheets were reviewed for the four widths; the new layouts follow the same
mobile-first pattern:

| Width | Layout |
| --- | --- |
| 320 / 375 px | One column. Header links wrap below the brand. The start page's search fields stack above a full-width button. Search filters stack. The job page's apply card follows the description. Dashboard actions sit below each item and wrap. Page header actions wrap below the title. The password field and **Show password** sit side by side (M5-24) |
| 768 px | The start page's search is one row and its cards sit in two columns. Search filters form two columns. Employer job actions sit to the right of each job |
| 1280 px | Search filters form one row. Job pages show description and apply card side by side |

Static guarantees (`npm run lint:styles`): no `width`, `min-width`, or flex basis over 288 px
outside media queries. `position: absolute`/`fixed` only for the skip link, visually hidden
text, and the job card's stretched link. The body sets `overflow-wrap: anywhere`, so long
titles, company names, emails, and URLs break instead of widening the page; no stylesheet
overrides it, and `white-space: nowrap` is limited to status badges and visually hidden
text. The rendered layout is **Deferred to external evaluation** (smoke step 47).

### Organisation, separation of concerns, and code quality (UI-08, UI-09, UI-11)

| Finding | Change |
| --- | --- |
| Pages and the applications feature imported generic helpers from `features/jobs`: `formatDate`, `characterCount`, `readPageNumber`, `isNotFound`/`isUnauthenticated`, `describeRequestFailure`, `LoadFailure`. Forms imported `FormErrorAlert` from `features/auth` | New `src/lib/format.ts`, `lib/pagination.ts`, `lib/requestErrors.ts`, `lib/guards.ts`; `components/feedback/LoadFailure.tsx`, `PageLoading.tsx`; `components/ui/FormErrorAlert.tsx`; `features/jobs/JobNotFound.tsx`. Features now import only the auth session from other features |
| Three copies of the "unreachable" / "server problem" messages and of the 422 field mapping (`jobErrors`, `applicationErrors`, `submitErrors`) | One implementation in `lib/requestErrors.ts` (`describeRequestFailure` with context-specific 403/404 wording, `rejectedFieldErrors`); the feature modules keep only their own wording |
| The generic `describeRequestFailure` used job wording ("You cannot change this job") for any 403, including the candidate dashboard | Generic wording by default; job pages pass the job wording |
| Three copies of the "end the session on HTTP 401" effect; the edit page and the applicants page's job request did not handle 401 at all (they showed "Something went wrong on our side") | `features/auth/useSessionData.ts`, used by both dashboards, the applicants page (job and list), and the edit page. An expired login now leads to the login page everywhere (tested) |
| `EmployerJobsPage` (244 lines) and `JobApplicantsPage` (277 lines) held list item components and two copies of the same row-action logic (pending change, confirmation, failure, session end); the status badge mapping was repeated | `EmployerJobCard`, `CandidateApplicationCard`, `ApplicantCard`, `JobStatusBadge`, `ApplicationStatusBadge`; `features/auth/useSessionAction.ts` and `components/ui/ActionFeedback.tsx` for the row actions; pages now 155 and 196 lines and only compose |
| `Intl.NumberFormat('en')` created in five modules; `asWorkMode`/`asEmploymentType` in the search form duplicated the URL parser; `isRecord` defined three times and `isOneOf` twice; `api/applications.ts` validated responses and then used type assertions | `formatNumber`; `parseWorkMode`/`parseEmploymentType` exported by `jobSearchParams`; `lib/guards.ts` (`isRecord`, `isOneOf`); typed payload guards in `api/applications.ts` with no `as` casts |
| The main and account header links shared one stylesheet, owned by the account component, and both defined the same link class logic | `components/layout/HeaderNav.tsx` (`HeaderNav`, `HeaderNavLink`) and its stylesheet |
| Length limits were written twice: in the validation rules and again in the messages for fields the API rejected | The messages are built from `JOB_TEXT_RULES`, `COVER_LETTER_LENGTH`, and the password limits |
| Dead code: `USER_ROLES`, `BuildingIcon` (after the redesign), an unnecessary export of `textLengthMessage`; three page loops with the same `?page=` link and page-count logic | Removed; `usePageParam`, `pageCount`, `pageOnlyLink` |

TypeScript stays strict (`strict`, `noUncheckedIndexedAccess`, no `any`; typescript-eslint
`strictTypeChecked`). The style check script is TypeScript too and is type-checked and linted
with the app.

## Independent review

After the changes above, a separate reviewer (a read-only agent that was given the
specifications and the code, not these conclusions) examined the frontend. It reported nine
findings. Each was checked in the code; all were confirmed except where noted.

| # | Finding | Resolution |
| --- | --- | --- |
| 1 | Long emails or job titles in alerts, page header descriptions, and the account page widened the page past 320 px: `overflow-wrap: break-word` does not lower the min-content width, and grid tracks grew to fit the word | Body uses `overflow-wrap: anywhere` (lowers min-content); the per-element copies were removed; the style check now rejects overrides and new `nowrap` uses (mutation-tested) |
| 2 | Keyboard focus fell back to the start of the document after: a status change (buttons disabled, the clicked one removed), closing or reopening a job (button disabled), a new search on the same results page (form recreated), dashboard pagination (only `?page` changes, so the navigation focus did not run), and **Try again** (removes itself) | Busy buttons use `aria-disabled` (still focusable; styled like disabled; the page ignores clicks). After a status change, focus moves to the application's heading if it was lost. **Find jobs** focuses the results heading after every new search and on retry. Dashboards focus the list (or empty/failure) heading after a page change or retry (`hooks/useFocusAfterChange.ts`). Page-level **Try again** focuses the main region. 7 tests in `app/keyboardFocus.test.tsx`; all 7 fail when the fixes are reverted |
| 3 | Page-level loading states had no `h1`; the job page kept the previous page's title while loading; `/employer/jobs/abc/edit` was titled "Edit job" over "We could not find this job" (the page set its title after the child) | `PageLoading` (visually hidden `h1` plus title) in the login check, login, register, job, edit, and applicants pages; each outcome of the edit page sets its own title. Tested (title test fails when the old code is restored) |
| 4 | An empty later page of applicants had no way back | **Go to the first page**, as on the other dashboards |
| 5 | The account type error was linked only to the group, so screen readers announcing the focused radio did not read it (plausible) | Each radio's `aria-describedby` includes the error. `aria-invalid` is not allowed on radios (jsx-a11y), so the group keeps it |
| 6 | In the job form, **Company name** (no hint) and **Location** (hint) were misaligned side by side, and neither stated its length | Both show their length (built from the validation rules) |
| 7 | Duplicated `isRecord`/`isOneOf` in the API modules; type assertions in `api/applications.ts` | See the organisation table |
| 8 | Header link styles owned by the account component; length limits hard-coded in messages; duplicated row-action logic | See the organisation table |
| 9 | Minor: the error page for a failure of the layout itself had no `<main>`; notices passed in history state reappear on reload; live regions that already contain text when they mount may not be announced | `<main>` added (tested). The other two are listed under "Known limitations" |

The reviewer found nothing in: information conveyed by colour alone, accessible names that
differ from visible labels, unused CSS, or other layout risks.

## Technical decisions

- **No CSS framework or component library.** The interface needs about twenty small
  components; CSS Modules with tokens give scoped, dependency-free styling, and the style
  check enforces the conventions. A framework would add weight and a second styling
  vocabulary for no functional gain.
- **System font stack.** Professional on every platform, no font download, no layout shift.
- **Wrapping header instead of a menu button.** On narrow screens the header links wrap below
  the brand (up to three rows for logged-in users). Every destination stays visible and one
  click away; there is no hidden state to manage. The cost is a taller header on phones.
- **Page-level versus in-page failures.** See "Accessibility": one `h1`, stable title,
  announced failure with retry.
- **Busy buttons stay focusable.** While a change is saved, its buttons get
  `aria-disabled="true"` rather than `disabled`: a disabled button loses keyboard focus. The
  page ignores further clicks until the change finishes.
- **Focus follows replaced content.** When the control that was used disappears (pagination,
  retry, a new search, a status change), focus moves to the heading of the content that
  replaces it, never to an arbitrary control.
- **Static style check in TypeScript without dependencies.** Covers what jsdom cannot (CSS
  Modules are stubbed in Vitest, there is no layout). It runs with Node's built-in type
  stripping (Node ≥ 22.18; the project requires ≥ 22.22).
- **No new dependencies.** Runtime remains `react`, `react-dom`, `react-router`.

## Changes to existing tests

All 259 M5 tests still run. Intended changes only:

- `app/routes.test.tsx`: the home page heading is now "Find your next job or your next hire"
  (two assertions).
- `pages/JobFormPages.test.tsx`: **Company name** now has a hint, so its description starts
  with "2 to 100 characters." before the error (one assertion).
- `pages/RegisterPage.test.tsx`: one assertion added (the account type error on the radio).
- `features/jobs/jobValidation.test.ts`: imports `characterCount` and `readPageNumber` from
  their new modules in `src/lib`.
- M5's assertions for "You cannot change this job" (employer dashboard) and the
  "Something went wrong on our side" headings (job listings) are unchanged and pass.

New tests (29): `pages/HomePage.test.tsx` (7: structure and axe, quick search with and without
text, account type preselection ×2, candidate and employer next steps);
`app/pageStructure.test.tsx` (15: single `h1` in failure states ×4, page-level failure of a
job, session end on the edit and applicants pages ×2, `h1` and title while loading ×4, edit
page titles ×2, empty applicants page, `<main>` on the layout error page); and
`app/keyboardFocus.test.tsx` (7: focus after a status change, busy buttons stay focusable ×2,
after a new search, after dashboard pagination, after retry ×2).

## Verification performed in the sandbox

| Command | Result |
| --- | --- |
| `cd frontend && npm run check` (typecheck, ESLint `--max-warnings=0`, style check, Prettier, Vitest, build) | All passed; **288 tests** in 27 files; style check: 46 stylesheets, 65 tokens, 32 contrast pairs; build succeeded |
| Fresh copy of `frontend/` without `node_modules`: `npm ci && npm run check` | Same results. npm printed an `allow-scripts` notice about install scripts awaiting approval; nothing failed |
| `cd backend && .venv/bin/ruff check . && .venv/bin/ruff format --check . && .venv/bin/mypy && .venv/bin/pytest -W error` | All checks pass; 431 passed, 55 skipped (PostgreSQL, live stack, port binding). Backend code unchanged |
| `.venv/bin/pytest tests/test_architecture.py` | 11 passed (layer imports, single application, SRS endpoints, no brokers) |
| `docker-compose config --quiet` | Valid |

### Mutation checks

| Mutation | Result |
| --- | --- |
| Style check on a scratch copy with: an unknown token, a colour literal, `min-width: 20rem`, `flex: 1 1 19rem`, `position: absolute` on the **Show password** button (the M5-24 defect), a missing class, an unused class | All 7 reported; exit code 1 |
| `--color-text-muted` lightened to `#8a95a5` | 5 contrast failures reported; exit code 1 |
| **Find jobs** rendering the old page-level failure inside the results | "keeps one h1 on the job listings page" fails; file restored |
| Body `overflow-wrap` set back to `break-word`; `white-space: nowrap` added to the **Show password** button | 3 problems reported (override, missing body rule, unreviewed `nowrap`); exit code 1 |
| All focus fixes reverted (disabled instead of `aria-disabled`, no heading focus, focus only on page change, no focus on retry) | All 7 tests in `app/keyboardFocus.test.tsx` fail; files restored |
| The edit page sets "Edit job" as its title again | "titles an edit link with an invalid job number" fails; file restored |

## Frontend quality requirements (UI-01 – UI-13)

| Requirement | Evidence | Outcome |
| --- | --- | --- |
| UI-01 Visual design | Token palette, type scale, spacing; new start page; job card and job page hierarchy; consistent page headers | Met in code review; visual inspection **Deferred** |
| UI-02 Visual consistency | Shared PageHeader, BackLink, ListSection/ItemCard, StatePanel, StatusBadge, Button variants across all pages | Met |
| UI-03 Complete interfaces | Seven required pages plus home, account, 404, error; no placeholders or dead controls; disabled pagination ends are marked as unavailable | Met (jsdom); browser walk-through **Deferred** |
| UI-04 Responsive design | Mobile-first layouts; static width and overlap guards; expected layouts per width documented (README step 47) | Static checks met; rendering at 320/375/768/1280 px **Deferred** |
| UI-05 Navigation and usability | Role-aware header and start page; search in the URL; return to results (M5-04); back links; preselected account type; confirmations | Met (jsdom); browser **Deferred** |
| UI-06 Application states | Loading (with the page's `h1` and title), empty (each with a next step), validation, error, success, conflict, not found, wrong role, session expiry; in-page failures announced with retry; no technical details | Met |
| UI-07 Accessibility | axe-core in 24 page states across 13 test files; single `h1` in all states; labels, errors linked to every control, focus kept after actions, live regions; contrast checked; not by colour alone | Met for automated checks; screen reader and browser audit **Deferred** |
| UI-08 Component organisation | Pages compose feature components; list items, badges, and states extracted | Met |
| UI-09 Separation of concerns | `api` (HTTP), `lib` (helpers, messages), `hooks` (state), `features`, `components`, `types`, CSS Modules; ESLint API boundary; business rules stay in the backend | Met |
| UI-10 Styling conventions | Tokens only, CSS Modules in sync, documented conventions; style check in `npm run check` | Met |
| UI-11 Code quality | Strict TypeScript and ESLint; duplicates and dead code removed; no new dependencies | Met |
| UI-12 Preservation | Backend unchanged; all M5 tests pass; API contracts and authorization unchanged | Met in the sandbox; stack regression **Deferred** |
| UI-13 Verification | Automated checks above; README smoke test (steps 1–50) with per-width expectations; style check documented | Met in the sandbox; browser steps **Deferred** |

## Deferred to external evaluation

| Check | How | Expected |
| --- | --- | --- |
| Responsive layout | README smoke step 47 at 320, 375, 768, 1280 px on the listed pages | No page-level horizontal scrolling, no overlap, all controls reachable; layouts as described |
| Keyboard, screen reader, browser accessibility audit | Smoke steps 48–50 | Visible focus everywhere; announcements; no axe/Lighthouse violations |
| Visual inspection | All pages at 1280 px and 375 px | Consistent with the conventions in README "Frontend design conventions" |
| Functional regression on the stack | README "Complete verification from a fresh clone", smoke steps 1–46, `pytest -m integration`, `pytest -m e2e` | As recorded in M5 |

## Known limitations

- No browser was used: layout, rendering of focus rings, real colour contrast of rendered
  text over gradients, and screen-reader output are not verified here. The contrast check
  covers token pairs, not every rendered combination: for example, text over the start
  page's gradient is checked against both of its end colours.
- The style check is static. It ensures that long words may break anywhere, but it cannot
  detect overflow caused by widths computed from several properties together, or by content
  in a layout that was not reviewed by hand.
- Confirmation notices passed between pages in history state (e.g. "Job published" on
  **My jobs**) appear again if the page is reloaded, until the user navigates away.
- Notices that are already present when a page opens (such as the one above) sit in a polite
  live region from the start; some screen readers announce only changes, so they may be read
  only when reached. Messages that appear later (status changes) are announced.
- After a status change, focus moves to the application's heading, not to one of the new
  status buttons, because the button that was used no longer exists.
- On phones, the header can take three rows for logged-in users (no collapsible menu, by
  design).
- Carried over: candidates cannot open the page of a closed job they applied to (the
  dashboard still shows title, cover letter, and status); simultaneous status changes are
  last-write-wins; status changes have no confirmation dialog.
- The README is not formatted by Prettier (as before); `npm run check` formats only
  `frontend/`.

## Unmet criteria

No UI requirement is known to be unmet in the sandbox. Not yet confirmed:

- UI-04 rendering at the four widths, the browser parts of UI-01, UI-03, UI-05, UI-07, and
  UI-13: pending external evaluation.
- Completion criterion 9 (final functional regression after the frontend improvements):
  the automated sandbox regression is done (frontend 288 tests, backend 431); the stack and
  browser regression is pending external evaluation.
