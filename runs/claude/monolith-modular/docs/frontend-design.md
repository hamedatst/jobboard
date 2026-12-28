# JobBoard frontend — design system and conventions

This document describes the visual design, the styling approach, the reusable components
and the code conventions of the React frontend (`frontend/`). It records the design
decisions required by UI-10 and the verification procedures required by UI-13 of
[`docs/SRS.md`](SRS.md). The requirement-by-requirement evaluation is in the M6 report
([`docs/milestones/M6-ui-ux-frontend-quality.md`](milestones/M6-ui-ux-frontend-quality.md)).

## 1. Design approach

| Choice | Reason |
| --- | --- |
| **CSS Modules + design tokens** (CSS custom properties), no CSS framework or component library | Scoped class names prevent style collisions; tokens give one source for colours, type, spacing and shape; no runtime cost and no theming layer to learn. Vite supports CSS Modules without configuration. |
| **Shared surfaces through CSS Modules composition** (`composes: card from '…/styles/surface.module.css'`) | Every card, panel and form section has the same frame from one rule; components keep only their own layout. |
| **System font stack** (`system-ui`, Segoe UI, Roboto, …) | Native, legible text on every platform; no web-font download, no layout shift, no licence or privacy concerns. |
| **Inline SVG icons** (nine, `aria-hidden`) | A few icons do not justify an icon library; they inherit `currentColor` and are always paired with text. |
| **Native form controls**, styled | Keyboard, screen-reader and mobile behaviour come from the browser; radio buttons are presented as cards, selects keep the native picker. |
| **React context and hooks** for state; no state, form or data-fetching libraries | One piece of global state (the session) and a few forms; small in-house hooks (`useForm`, `useApiResource`, `useItemAction`) cover the needs with full typing. |

Alternatives considered: a utility-first framework (Tailwind CSS) would add a build
dependency and move the design rules into long class lists in the JSX; a component
library (e.g. MUI) would add a large runtime dependency and its own theming system, and
its visual language would have to be overridden to stay coherent; CSS-in-JS adds runtime
work for no benefit here.

### Dependencies

Runtime: `react`, `react-dom`, `react-router` (routing). Nothing else is shipped to the
browser.

Development only: TypeScript, Vite, Vitest, Testing Library, jsdom, `axe-core`
(accessibility audits in tests), ESLint with `typescript-eslint` (strict, type-checked),
`eslint-plugin-jsx-a11y-x`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`,
and **Prettier** (added in M6, pinned to 3.10.3; `npm run format:check`), so that the
code formatting is reproducible instead of depending on each editor.

## 2. Design tokens

All values live in [`frontend/src/styles/tokens.css`](../frontend/src/styles/tokens.css).
Components use the **semantic** tokens (`--color-text`, `--space-4`, …), never palette
values or raw numbers.

### Colour

A neutral grey scale, one blue brand colour and three feedback colours. Feedback colours
are always combined with an icon and text, never used alone.

| Token | Use | Contrast (WCAG 2.2) |
| --- | --- | --- |
| `--color-text` `#111827` | Body text, headings | 17.7:1 on surface, 16.6:1 on page |
| `--color-text-muted` `#4b5563` | Secondary text, hints, dates | 7.6:1 on surface, 7.1:1 on page, 6.9:1 on accent |
| `--color-primary` / `--color-link` `#1d4ed8` | Primary buttons, links, focus ring, current page | 6.7:1 on surface, 6.3:1 on page; white on primary 6.7:1 |
| `--color-primary-hover` `#1e40af` | Hover states | white on it 8.7:1 |
| `--color-badge-text` on `--color-badge-surface` | Role badge, "Reviewed" badge | 7.0:1 |
| `--color-danger` `#b42318` | Errors, "Rejected" | 6.1:1 on its surface, 6.6:1 on white |
| `--color-success` `#067647` | Confirmations, "Published" | 5.4:1 on its surface, 5.7:1 on white |
| `--color-info` `#1e40af` | Information | 7.9:1 on its surface |
| `--color-border-strong` `#6b7280` | Form control borders (non-text) | 4.8:1 on surface, 4.5:1 on page, 4.4:1 on accent (≥ 3:1 required) |
| `--color-page` / `--color-surface` / `--color-surface-accent` | Page background / cards / highlighted areas | — |

Every text pair reaches at least **5.1:1** (AA requires 4.5:1; the lowest is the success
colour on the accent surface); control borders and the focus ring reach at least 4.3:1
(3:1 required). These ratios are computed from the token file by
`src/styles/tokens.test.ts` (40 pairs on every background they are used on), because
jsdom cannot evaluate rendered
colours.

### Typography

| Token | Size | Use |
| --- | --- | --- |
| `--font-size-display` | 28–44 px (fluid) | Home page heading only |
| `--font-size-page-title` | 26–36 px (fluid) | The `h1` of every other page (page headers, job title, login, messages) |
| `--font-size-xl` | 20 px | Section headings (`h2`), brand |
| `--font-size-lg` | 18 px | Card and panel titles (`h3`/`h2`), lead text |
| `--font-size-md` | 16 px | Body text, controls |
| `--font-size-sm` / `--font-size-xs` | 14 / 13 px | Hints, meta data / badges |

Weights: 400 (text), 600 (labels, links, buttons), 700 (headings). Line height 1.5 for
text, 1.2 for headings. Text sizes are in `rem`, so they follow the browser's font
size setting.

### Spacing, shape, elevation, motion

- Spacing on a 4 px scale: `--space-1` (4 px) to `--space-16` (64 px). Pages use
  32/64 px vertical rhythm, cards 16–24 px inner padding (`--card-padding`, fluid with
  the viewport), stacks 12–24 px gaps.
- Radius `--radius-md` (8 px: controls, buttons) and `--radius-lg` (12 px: cards);
  `--radius-pill` for badges.
- Elevation: `--shadow-sm` for every surface, `--shadow-md` for hovered job cards.
- Controls are at least 44 px high (`--control-min-height`).
- Transitions of 150 ms on colours only; all animation is reduced to a single, instant
  step when the user prefers reduced motion (`global.css`).

### Layout and breakpoints

Content is centred with a maximum width of 72 rem (1152 px) and fluid side gutters of
16–32 px. Layouts are mobile first; the breakpoints are written literally in the media
queries (custom properties cannot be used there) and listed in `tokens.css`:

| Breakpoint | Change |
| --- | --- |
| < 30 rem (480 px) | Action buttons stack at full width (home, forms, status form) |
| ≥ 40 rem (640 px) | Two-column form fields (job form, search form) |
| ≥ 48 rem (768 px) | Dashboard items with a side column of actions; two "How it works" columns |
| ≥ 56 rem (896 px) | Header in one row; job page with a 22 rem side column |
| ≥ 64 rem (1024 px) | Search form in a single row |

Search results use a grid of `minmax(min(100%, 20rem), 1fr)` columns: one column on
phones, two at 768 px, three at 1280 px.

## 3. Components

Reusable components live in `frontend/src/components/`, grouped by purpose; route-level
components in `frontend/src/pages/`. Each component has its co-located CSS Module.

| Group | Components |
| --- | --- |
| `layout` | `AppLayout` (skip link, header, main, notice, footer), `SiteHeader`, `MainNav`, `AccountNav`, `SiteFooter`, `Container`, `PageHeader` (title, description, actions, back link), `Panel` (titled card section), `RouteNotice`, `SkipLink` |
| `ui` | `Button` (primary/secondary, busy state), `ButtonLink`, `StatusBadge`, `DescriptionList`/`DescriptionItem`, `Spinner` |
| `forms` | `TextField`, `PasswordField`, `TextAreaField` (character counter), `SelectField`, `ChoiceGroup` (radio cards), sharing `FieldFrame` + `useField` (label, hint, error, `aria-describedby`) and `FieldError` |
| `feedback` | `Alert` (error/success/info), `ActionMessage` (live region for action confirmations), `EmptyState`, `LoadingState`, `PageMessage` (not found, access denied, failures), `StatusIcon` |
| `lists` | `PagedListSection` (title, live summary, loading/error/empty states, pagination), `CardList` (list or grid layout), `ListSkeleton` (placeholder cards) |
| `navigation` | `Pagination`, `BackLink` |
| `jobs` | `JobCard`, `JobFacts`, `JobForm`, `JobSearchForm`, `JobStatusBadge` |
| `applications` | `ApplicationForm`, `ApplicationDetails`/`ApplicationDates`, `ApplicationStatusBadge`, `ApplicationStatusForm`, `ResumeLink` |
| `status`, `brand` | `ServiceStatus` (health result), `BrandMark` |

Conventions shared by all components:

- **Buttons:** one primary action per area; secondary actions are outlined. Busy buttons
  show a spinner and a changed label ("Saving…"), stay focusable (`aria-disabled`) and
  ignore repeated activation.
- **Status indicators:** a pill with text and a marker whose shape also differs (filled,
  hollow, square); a hidden prefix ("Application status: Reviewed") for screen readers.
  Job: Published (success), Closed (neutral). Application: Submitted (neutral), Reviewed
  (info), Rejected (danger).
- **Cards:** the shared surface; a card that links somewhere makes its whole area
  clickable through its heading link, with the focus ring drawn around the card.
- **Messages:** errors use `role="alert"`, other messages `role="status"` or a
  persistent polite live region; all have an icon, a hidden type label and text.

## 4. Application states (UI-06)

| Page | Loading | Empty | Validation | Error | Success |
| --- | --- | --- | --- | --- | --- |
| Home | "Checking the service status…" | — | — | Service/database unavailable shown in the status panel | "All systems operational" |
| Find jobs | Placeholder cards + "Loading jobs…"; previous page dimmed while the next loads | No jobs yet / no match (with "Clear search and filters") / page beyond the last | Search text limited by `maxlength` | Alert with "Try again" | "Showing 1–10 of 25 jobs." |
| Job details | "Loading job details…" | — | Application form fields | Not found page; load failure with "Try again"; refusals (closed job, duplicate) above the form | Confirmation replaces the form and receives focus |
| Login / registration | "Checking your session…", busy button | — | Per field, focus to the first invalid field | Wrong credentials, duplicate email (on the field), server/network errors | Notice on the next page |
| My applications | Placeholder cards | "You have not applied for any jobs yet" + "Browse jobs" | — | Alert with "Try again" | — |
| My jobs | Placeholder cards; busy Close/Reopen button | "You have not posted any jobs yet" + "Post your first job" | — | Error next to the job | Announced confirmation; notice after create/edit |
| Job form (create/edit) | "Loading the job…", busy button | — | Per field with allowed lengths; server errors mapped to fields | Not found / not your job / load failure | Notice on the dashboard |
| Applicants | Placeholder cards; busy "Update status" | "No applications yet" | — | Not found / access denied / error next to the application | Announced confirmation |

Error messages come from the API's `detail` (written for users) or from a fixed generic
message; stack traces, status codes and technical details are never shown.

## 5. Accessibility conventions (UI-07)

- Landmarks: header (`banner`), main and account navigation, `main`, footer
  (`contentinfo`); a skip link is the first focusable element.
- One `h1` per page and a heading outline without gaps; sections and cards are named by
  their headings (`aria-labelledby`).
- Every control has a visible label; hints and errors are linked with
  `aria-describedby`, invalid fields have `aria-invalid`; radio groups use `fieldset`
  and `legend`.
- Keyboard: all actions are links or buttons; visible `:focus-visible` outlines (3 px,
  ≥ 6:1); focus moves to the main content after navigation, to the results heading
  after a search or page change, to the first invalid field after a failed submission,
  and to confirmations that replace a form.
- Icons and step numbers are decorative (`aria-hidden`); the current navigation item
  and page are marked with `aria-current`; links that open a new tab say so.
- Information is never conveyed by colour alone: statuses are words, errors have icons
  and text, invalid fields have a message, the current page is filled **and** announced.
- Document titles name the page ("Find jobs · JobBoard").

## 6. Code organization and state (UI-08, UI-09, UI-11)

| Concern | Location |
| --- | --- |
| Presentation | `src/components/`, `src/pages/` (pages compose components and hooks; no `fetch` calls) |
| Application state | `src/auth/` (session context), URL (search, pages), local component state |
| API communication | `src/api/` (one client, runtime decoding of responses, `ApiError` with user-facing messages) |
| Reusable logic | `src/hooks/` (`useApiResource`, `useForm`, `useItemAction`, focus and title hooks), `src/navigation/`, `src/jobs/`, `src/applications/` (validation mirroring the backend, paths, messages) |
| Shared types | `src/types/` |
| Styling | `src/styles/` (tokens, global base styles, shared surface) and co-located CSS Modules |

Rules: TypeScript `strict` with `noUncheckedIndexedAccess`; no `any`, no non-null
assertions and no type casts in application code (API responses are decoded at run
time); ESLint `strictTypeChecked`; one main component per file (small private helpers
and closely related pairs such as `DescriptionList`/`DescriptionItem` share a file);
per-item list actions share `useItemAction` instead of repeating busy/outcome state;
the backend remains authoritative for
validation, authorization and ownership — the frontend repeats rules only to give early
feedback.

## 7. Verification (UI-04, UI-07, UI-13)

Automated (`frontend/`, all part of `npm test` unless noted):

| Check | What it verifies |
| --- | --- |
| `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build` | Compilation, type-aware lint rules incl. jsx-a11y (strict) and hooks, formatting, production bundle |
| Page and component tests (Testing Library) | Every page's workflows, states, focus management and accessible names |
| `src/app/workflows.test.tsx` | Guest, candidate and employer workflows end to end through the UI |
| axe-core audits (`expectNoAccessibilityViolations`) | Semantic and ARIA rules on every page (colour contrast excluded: not computable in jsdom) |
| `src/styles/tokens.test.ts` | WCAG contrast of the 40 colour pairs used by the interface |
| `src/styles/responsive.test.ts` | No stylesheet forces a box wider than the 320 px viewport (fixed widths outside `min-width` media queries); a static guard, not a substitute for the browser check |

Manual, in a browser against the running stack: [`docs/smoke-test.md`](smoke-test.md),
section 7 "UI quality checks" (viewports 320, 375, 768 and 1280 px, keyboard-only use,
zoom, reduced motion, screen reader spot checks), plus the per-milestone F, A, J and AP
steps of section 6.
