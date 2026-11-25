---
version: 3
updated_at: "2026-11-25T20:05:00Z"
git_head: "48db741"
---

# Specification — The Cornwall Dispatch

## Intent

Upgrade Parallel Web Systems synthesis and routing so pure JSON synthesis uses the low-latency model tier, school disruptions trigger urgent poster alerts, and root storefront caching aligns to 15-minute rotation slots. Add a weekly-ingested community calendar backend with admin curation, a weekly newsletter generator, and a clean public web page showing live town status and what is happening around Cornwall.

## Acceptance Criteria

- **AC-1**: `GET /admin` and `POST /admin` enforce `ADMIN_SECRET` authentication in production (rendering a login form on unauthenticated `GET /admin`, returning `401` on `GET /admin?format=json`, and setting an `HttpOnly` session cookie on valid login), while exposing the three-tab backend (`Pressroom`, `Community Calendar`, `Weekly Newsletter`) with zero leaked secret or token values.
- **AC-2**: `POST /api/admin` triggers a fresh synthesis pass (clearing and re-parsing the cached *Cornwall Chronicle* PDF digest when `refreshChronicle=1` is submitted), records a run-history entry persisted via Upstash Redis REST or Vercel Blob when configured or local disk fallback otherwise, and responds with HTTP `303` redirecting to `/admin`.
- **AC-3**: Monthly *Cornwall Chronicle* discovery and ingestion request all discovered issue and insert PDFs through Parallel `POST /v1/extract` (falling back to local page-by-page PDF parsing only on upstream crawl failure) to populate `GET /api/chronicle` and storefront upcoming events strictly on or after the current Cornwall date while excluding past dates, routine municipal board or Zoom meetings, and wildlife trivia.
- **AC-4**: Expired dated hearing and meeting notices are excluded from town briefs, current-month briefs take precedence over retrospective lookbacks, and whenever a lead story references a prior-year statistic or award (such as `2024` election turnout) in its body copy, that 4-digit year appears visibly in the `broadsheet` poster's rendered headline or deck rather than solely in Poster-only body text.
- **AC-5**: `GET /` renders self-contained `800×480` black-and-white HTML across all five `archetype` values (`dispatch`, `broadsheet`, `handbill`, `almanac`, `poster`) with `Cache-Control: public` and `s-maxage` aligned to the next 15-minute slot boundary on default requests (`private, no-store` when query overrides are present), `GET /api/cron` tags scheduled warm-ups in run history while enforcing `CRON_SECRET` when set, and `hasSchoolDisruption >= 0.7` activates the urgent banner and `poster` archetype.
- **AC-6**: `GET /whats-on` returns HTTP `200` HTML displaying a live Town Status strip (weather, Housatonic River, seasonal/school status), upcoming approved community events filterable by `Today`, `This Weekend`, `Next Week`, and category, and a subscription link to `/api/calendar?format=ics` returning valid `VCALENDAR` output.
- **AC-7**: `GET /api/calendar`, `POST /api/calendar`, `PATCH /api/calendar`, `DELETE /api/calendar`, and `GET|POST /api/calendar-ingest` enforce `ADMIN_SECRET` (or `CRON_SECRET` on ingest) for all non-public mutations and unapproved-event queries, preserve human-edited event fields and TRMNL display overrides across automated weekly ingestion runs, and prioritize approved, non-excluded events on the storefront display.
- **AC-8**: `GET /api/newsletter` and `POST /api/newsletter` (protected by `ADMIN_SECRET`) generate, persist, and export weekly curated community newsletters in JSON, inline-styled HTML, Markdown, and plain-text formats for a requested `YYYY-Www` week.

## Scenario Guidance

- **Local preview, What's Happening & Admin server**: Run `PORT=3456 mise run dev` (or `PORT=3456 pnpm run dev` for offline checks) and inspect `http://localhost:3456/`, `http://localhost:3456/whats-on`, `http://localhost:3456/admin`, `http://localhost:3456/api/calendar?format=ics`, and `http://localhost:3456/api/state`.
- **Auth in local vs. production**: When `ADMIN_SECRET` is unset and `NODE_ENV !== 'production'`, `/admin`, `/api/calendar`, and `/api/newsletter` allow local access; in `NODE_ENV=production` or whenever `ADMIN_SECRET` is set, supply `Authorization: Bearer $ADMIN_SECRET` or sign in via `/admin`.
- **Offline verification suite**:
  - `pnpm run lint` — `tsc --noEmit` (zero errors).
  - `pnpm run test` — `vitest run` (`6` test files, `37` tests passing across `admin`, `api`, `calendar`, `parallel`, `render`, and `seasonal`).
- **Live production deployment**: `https://trmnl-image-agent.vercel.app` (Vercel team `thefocusai`, project `trmnl-image-agent`, private Vercel Blob store `trmnl-image-agent-blob`).
- **Calendar & newsletter persistence**: Upstash Redis (`cornwall:calendar:events:v1`, `cornwall:calendar:meta:v1`, `cornwall:newsletter:<weekId>:v1`) when `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_*`) are set, falling back to Vercel Blob (`cornwall-dispatch/calendar-state.json`) and local `logs/calendar-state.json` / `/tmp`.

## Open Callouts

- **Live Parallel `speed` + `json_schema` check required**: `parallelChatJson` now defaults to `model: 'speed'` across [src/sources/parallel.ts](../../src/sources/parallel.ts), [src/sources/chronicle.ts](../../src/sources/chronicle.ts), and [src/synthesize.ts](../../src/synthesize.ts), whereas [docs/verify/learnings.md](./learnings.md) previously observed `/v1beta/chat/completions` `json_schema` returning `HTTP 400` on `'speed'` (requiring `'lite' | 'base' | 'core'`). Smoke-test live Parallel synthesis with `PARALLEL_API_KEY` before deploying; if `'speed'` still rejects `json_schema`, revert `parallelChatJson` to `'lite'` or migrate to `/v1/responses`.
- **`ADMIN_SECRET` must be provisioned before production deploy**: Set `ADMIN_SECRET` in Vercel environment variables and `fnox.toml` before deploying; otherwise `/admin` and calendar/newsletter routes fail closed with `401` in production.
- **Uncommitted integration edits on `main`**: Local integration edits in [api/calendar-ingest.ts](../../api/calendar-ingest.ts), [vercel.json](../../vercel.json), [src/dev.ts](../../src/dev.ts), and [src/synthesize.ts](../../src/synthesize.ts) sit on top of `48db741` and should be committed before deployment.
