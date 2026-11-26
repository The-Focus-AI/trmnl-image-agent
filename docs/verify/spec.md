---
version: 4
updated_at: "2026-11-26T15:36:00Z"
git_head: "12e97fe"
---

# Specification — The Cornwall Dispatch

## Intent

Provide a live Parallel-powered town broadsheet, community calendar, and weekly newsletter platform for Cornwall, Connecticut that renders both a counter-readable 1-bit storefront e-ink display and matching public web and email editions. Standardize all web, newsletter, admin, and display-preview surfaces on the Cornwall Ledger design system selected from ten newspaper and newsletter mockups, and remove all deterministic or synthetic fallbacks so every live surface displays real upstream data or fails loudly when required APIs are unavailable.

## Acceptance Criteria

- **AC-1**: `GET /admin` and `POST /admin` enforce `ADMIN_SECRET` authentication in production (rendering a login form on unauthenticated `GET /admin`, returning `401` on `GET /admin?format=json`, and setting an `HttpOnly` session cookie on valid login), while exposing the four-tab backend (`Pressroom`, `Community Calendar`, `Followed Feeds`, `Weekly Newsletter`) with zero leaked secret or token values.
- **AC-2**: `POST /api/admin` triggers a fresh live synthesis pass (clearing and re-parsing the cached *Cornwall Chronicle* PDF digest when `refreshChronicle=1` is submitted), records a run-history entry persisted via Upstash Redis REST or Vercel Blob when configured or local disk fallback otherwise, and responds with HTTP `303` redirecting to `/admin`.
- **AC-3**: Monthly *Cornwall Chronicle* discovery and ingestion request all discovered issue and insert PDFs through Parallel `POST /v1/extract` (failing loudly on cache miss or forced refresh when `PARALLEL_API_KEY` is absent) to populate `GET /api/chronicle` and storefront upcoming events strictly on or after the current Cornwall date while excluding past dates, routine municipal board or Zoom meetings, and wildlife trivia.
- **AC-4**: Expired dated hearing and meeting notices are excluded from town briefs, current-month briefs take precedence over retrospective lookbacks, and whenever a lead story references a prior-year statistic or award (such as `2024` election turnout) in its body copy, that 4-digit year appears visibly in the `broadsheet` poster's rendered headline or deck rather than solely in Poster-only body text.
- **AC-5**: `GET /` renders self-contained `800×480` black-and-white HTML across all five `archetype` values (`dispatch`, `broadsheet`, `handbill`, `almanac`, `poster`) with `Cache-Control: public` and `s-maxage` aligned to the next 15-minute slot boundary on default requests (`private, no-store` when query overrides are present), `GET /api/cron` tags scheduled warm-ups in run history while enforcing `CRON_SECRET` when set, and `hasSchoolDisruption >= 0.7` activates the urgent banner and `poster` archetype.
- **AC-6**: `GET /whats-on` returns HTTP `200` HTML displaying the live Cornwall Ledger front page (lead story, town briefs, and weather, Housatonic River, school, and almanac conditions), upcoming approved community events filterable by 7-day selector, timeframe (`Today`, `This weekend`, `Next week`), category, and search query, and a subscription link to `/api/calendar?format=ics` returning valid `VCALENDAR` output.
- **AC-7**: `GET /api/calendar`, `POST /api/calendar`, `PATCH /api/calendar`, `DELETE /api/calendar`, and `GET|POST /api/calendar-ingest` enforce `ADMIN_SECRET` (or `CRON_SECRET` on ingest) for all non-public mutations and unapproved-event queries, preserve human-edited event fields and TRMNL display overrides across automated weekly ingestion runs, and prioritize approved, non-excluded events on the storefront display.
- **AC-8**: `GET /api/newsletter` and `POST /api/newsletter` (protected by `ADMIN_SECRET`) generate, persist, and export weekly curated community newsletters in JSON, table-based Cornwall Ledger HTML, Markdown, and plain-text formats for a requested `YYYY-Www` week.
- **AC-9**: `GET /mockups` renders the gallery of ten distinct town newspaper and newsletter editions, `GET /mockups/:slug` serves each edition's web view alongside its `?mode=email` preview and `?mode=email&raw=1` standalone table-based email HTML (with static artwork served under `/mockup-assets/`), and `/whats-on`, `/admin`, `/?frame=1`, and weekly newsletter HTML all apply the Cornwall Ledger design system documented in `DESIGN.md` without altering the raw monochrome `/` e-ink canvas.
- **AC-10**: Live edition synthesis, weekly calendar ingestion, newsletter intro drafting, and uncached `/whats-on` or `/mockups` loads strictly require `PARALLEL_API_KEY` and live NWS weather data, failing loudly (returning HTTP `503` on missing `PARALLEL_API_KEY` in the local server) instead of substituting deterministic routing, canned copy, or hardcoded weather, river, or event figures, and recording `parallel` as the active provider for both decision routing and copy synthesis.

## Scenario Guidance

- **Local live server (`PARALLEL_API_KEY` required)**: Run `mise run dev` (`fnox --profile runtime exec -- pnpm run dev`) so runtime secrets are injected from 1Password; running bare `pnpm run dev` without `PARALLEL_API_KEY` will fail live synthesis paths with `ParallelRequiredError` (`503`). Inspect `http://localhost:3000/`, `http://localhost:3000/?frame=1`, `http://localhost:3000/whats-on`, `http://localhost:3000/admin`, `http://localhost:3000/mockups`, `http://localhost:3000/mockups/the-cornwall-ledger`, `http://localhost:3000/api/calendar?format=ics`, and `http://localhost:3000/api/health`.
- **Auth in local vs. production**: When `ADMIN_SECRET` is unset and `NODE_ENV !== 'production'`, `/admin`, `/api/calendar`, `/api/sources`, and `/api/newsletter` allow local access; in `NODE_ENV=production` or whenever `ADMIN_SECRET` is set, supply `Authorization: Bearer $ADMIN_SECRET` or sign in via `/admin`.
- **Offline verification suite**:
  - `pnpm run lint` — `tsc --noEmit` (zero errors).
  - `pnpm run test` — `vitest run` (`8` test files, `53` tests passing across `admin`, `api`, `calendar`, `design-system`, `mockups`, `parallel`, `render`, and `seasonal`).
- **Live production deployment**: `https://trmnl-image-agent.vercel.app` (Vercel team `thefocusai`, project `trmnl-image-agent`, private Vercel Blob store `trmnl-image-agent-blob`).
- **Calendar & newsletter persistence**: Upstash Redis (`cornwall:calendar:events:v1`, `cornwall:calendar:meta:v1`, `cornwall:calendar:sources:v1`, `cornwall:newsletter:<weekId>:v1`) when `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_*`) are set, falling back to Vercel Blob (`cornwall-dispatch/calendar-state.json`) and local `logs/calendar-state.json` / `/tmp`.

## Open Callouts

- **`ADMIN_SECRET` must be provisioned before production deploy**: Set `ADMIN_SECRET` in Vercel environment variables and `fnox.toml` before deploying; otherwise `/admin` and calendar/newsletter routes fail closed with `401` in production.
- **Raw mockup email image URLs point to `http://localhost:3000`**: The email HTML rendered by `/mockups/:slug?mode=email&raw=1` references `http://localhost:3000/mockup-assets/*.png`; if raw mockup email HTML is copied into an external email sender in production, image URLs should resolve against the deployed origin instead of localhost.
- **HTTP `503` mapping for missing `PARALLEL_API_KEY` is currently local-dev only**: The local server in [src/dev.ts](../../src/dev.ts) maps `ParallelRequiredError` to HTTP `503`, whereas Vercel serverless handlers (`api/*.ts`) currently let the error bubble as an unhandled HTTP `500` unless caught per route.
- **Local `skills-lock.json` v2 drift kept outside the feature branch**: A local `skills` CLI update bumped `skills-lock.json` to `version: 2` and added untracked `.agents/skills/*` folders; those local skill-tool files are intentionally left unstaged outside `feat/cornwall-ledger-live-parallel` so CI's `restore-skills.mjs` (`version: 1`) check stays green.
