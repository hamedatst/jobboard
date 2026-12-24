# Smoke-test procedure

A repeatable procedure for checking a locally started JobBoard stack (NFR-05, UI-13).
It is extended in each milestone as new workflows are added.

## 1. Start from a clean state

```bash
cp .env.example .env              # once; set POSTGRES_PASSWORD
docker compose down -v            # optional: start with an empty database
docker compose up -d --build --wait
docker compose ps                 # db, backend and frontend must be "healthy"
```

## 2. Automated HTTP checks

```bash
scripts/smoke-test.sh
```

Expected output: five `PASS` lines and `All smoke checks passed.` (exit code 0).

| Check | Request | Expected |
| --- | --- | --- |
| Backend health | `GET :8000/api/health` | 200, `"status":"ok"` |
| Frontend shell | `GET :8080/` | 200, HTML containing `<div id="root"></div>` |
| API proxy | `GET :8080/api/health` | 200, `"database":"ok"` |
| SPA fallback | `GET :8080/a/client/side/route` | 200, application HTML |
| API 404 through proxy | `GET :8080/api/does-not-exist` | 404 |

## 3. Database outage and recovery

```bash
scripts/check-db-recovery.sh
```

Expected: health is 200, becomes 503 after `docker compose stop db`, and returns to 200
after `docker compose start db`, without restarting the backend.

## 4. Persistence across restarts

```bash
docker compose restart backend && docker compose up -d --wait
docker compose down && docker compose up -d --wait   # containers recreated, volume kept
```

Expected: the stack becomes healthy again each time. From the milestone that introduces
the first tables onwards, data created before the restart must still be present.

## 5. Manual frontend checks

Open <http://localhost:8080> in a current browser.

| # | Step | Expected result |
| --- | --- | --- |
| F1 | Load the home page. | Header with the JobBoard logo, introduction heading, footer; tab title "JobBoard". |
| F2 | Press <kbd>Tab</kbd> once. | "Skip to main content" link appears with a visible focus outline. |
| F3 | Press <kbd>Enter</kbd> on the skip link, then <kbd>Tab</kbd>. | Focus moves past the header into the main content. |
| F4 | Visit <http://localhost:8080/does-not-exist>. | "Page not found" page inside the normal header/footer; tab title "Page not found · JobBoard". |
| F5 | Activate "Go to the home page" with the keyboard. | Home page is shown without a full reload. |
| F6 | Activate the "JobBoard" logo link in the header. | Navigates to the home page. |
| F7 | Using the browser's responsive mode, check widths 320, 375, 768 and 1280 px on the home and not-found pages. | No horizontal page scrolling, no overlapping or clipped content, all controls reachable. |
| F8 | Zoom to 200 %. | Content reflows; text remains readable and nothing is cut off. |
| F9 | Enable "reduce motion" in the OS. | No animated transitions (e.g. skip link appears instantly). |

Record the date, commit, browser and the result of each step when the procedure is run
for an evaluation.
