# M1 verification · 6 December 2026

The baseline consisted of the SRS, layered architecture specification and ignore rules. No earlier application workflows or regression suite were present.

| Check | Outcome |
| --- | --- |
| `docker compose --env-file .env.example config --quiet` and assertions on `config --format json` | Passed with Compose v5.7.0. Confirmed three services, health checks, the PostgreSQL volume, read-only initialization SQL, custom ports and database settings, and rejection of an empty password. |
| `python3.12 -m compileall -q backend/app backend/tests tests`, Ruff check and format checks | Passed after formatting. |
| Isolated Python check with a simulated Psycopg driver | The service and data layer passed success, connection failure, query failure, missing result, reconnection and cleanup checks. This simulation did not exercise FastAPI, the real driver or PostgreSQL. |
| `npm --prefix frontend test` | Three tests passed with Node 26.5.1. Covers simulated healthy, unavailable, recovered, network error, malformed body and proxy error responses. |
| Local TypeScript 6.0.3 compiler API | Strict checking of the standalone API client passed. Transpilation of both TSX files and the client produced no diagnostics. Full project type checking remains outstanding. |
| XML parsing of the SVG and contrast calculation from CSS colors | Passed. Text and button foreground/background pairs have at least 6.31∶1 contrast. The focus outline against white measures 6.55∶1. |
| `docker compose --env-file .env.example -p jobboard-m1-check up -d --build --wait --wait-timeout 90` and `python3.12 tests/compose_smoke.py` | Blocked by Docker socket permission denial, including on retry. No images or services were started. Live HTTP, initialization, recovery and retained rows remain unverified. |
| PostgreSQL 18.4 `initdb` in an isolated temporary directory | Blocked by shared-memory permission denial on both attempts, before schema execution. |
| `pip install -r requirements-test.txt` and `python -m unittest discover -s tests -v` in the backend virtual environment | PyPI DNS resolution failed on retry. Test discovery stopped at missing Psycopg. No backend test cases ran. |
| `npm install` and `npm run build` in the frontend | npm registry DNS resolution failed on retry. The build stopped at missing `tsc`. Direct versions are pinned. An npm lockfile could not be generated, so transitive dependencies remain unlocked. |
| Headless Chrome layout and focus checks | Chrome aborted on launch before rendering. All four viewport widths and live keyboard and screen-reader behavior remain unverified. |

## Applicable frontend requirements

| SRS criteria | M1 evidence and limits |
| --- | --- |
| UI-01, UI-02, UI-10 | Reviewed the shared typography, spacing, color and button styles, local illustration and visual hierarchy in source. Visual review in a running browser is pending. |
| UI-03, UI-05, UI-06 | One startup screen with checking, success, service outage, network failure and manual retry states. The API response tests passed. Live interaction is pending. No forms, empty collections or navigation workflows are in M1. |
| UI-04, UI-07 | Responsive grid, native button, explicit text, live status, focus styling and decorative image markup reviewed. Color contrast passed. Layout, zoom, keyboard and assistive technology checks require a running browser. |
| UI-08, UI-09, UI-11 | Reviewed the typed React component, separate API client and CSS. Partial compiler checks passed. Full compilation is pending. |
| UI-12, UI-13 | No existing workflow to regress. The README includes repeatable checks for startup, failure, recovery, persistence and browser behavior. End-to-end validation remains pending. |

No architectural deviations were identified in the M1 source review. Later role-specific features and permission tests are outside this milestone. Run the [README checks](../README.md#verification) in a Docker-enabled environment with registry access before accepting the runtime criteria.
