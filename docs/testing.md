# Testing and Verification — The Cornwall Market Dispatch

This document records the active verification checks, preview verification steps, layout/latency thresholds, release sign-off gates, and alerting status per `handbook/release.md` and `recipes/ci.md`.

## Checks

Offline, credential-free checks run identically locally and in `.github/workflows/ci.yml` on `pull_request` and `push` to `main`:

- **Install & locked skill check**: `mise run install` (`pnpm install --frozen-lockfile` + `node scripts/restore-skills.mjs --check`).
- **Static analysis (`lint`)**: `mise run lint` runs:
  - `pnpm run lint` (`tsc --noEmit` strict TypeScript verification across `src/` and `api/`),
  - `markdownlint-cli2 "**/*.md"` against repository documentation,
  - `node scripts/restore-skills.mjs --validate-lock` verifying immutable 40-char Git commit refs and SHA-256 hashes in `skills-lock.json`.
- **Unit & HTTP contract tests (`test`)**: `mise run test` (`vitest run`) verifies:
  - Hard calendar-gated `SeasonalSpotlight` eligibility (`sap-watch`, `mohawk-ski`, `frost-garden`, etc.) in `src/__tests__/seasonal.test.ts`,
  - All 5 `800×480` poster archetypes (`dispatch`, `broadsheet`, `handbill`, `almanac`, `poster`), 15-minute slot rotation, XSS escaping, and `?frame=1` preview controls in `src/__tests__/render.test.ts`,
  - `/api/health` boolean-only secret reporting (zero value leakage), `/api/cron` `CRON_SECRET` bearer-token enforcement, and `/api/admin` full Parallel data view + history persistence in `src/__tests__/api.test.ts`.

## Preview verification

- **Local preview checks (configured)**:
  - Start local server: `PORT=3456 pnpm run dev` (or `mise run dev`).
  - Configuration smoke check: `GET /api/health` returns `200` with `{ ok: true, configured: { parallelApiKey, cronSecret } }`.
  - Raw TRMNL viewport check: inspect `http://localhost:3456/dispatch` at `800×480` (`scrollWidth <= 800`, `scrollHeight <= 480`, `>= 14px` minimum font size, `>= 2.5px` SVG stroke width) and `http://localhost:3456/dispatch?frame=1` with the 1-bit threshold simulator across all 5 posters.
  - Check each poster with the four daypart overrides and repeat with web fonts blocked. After `document.fonts.ready`, check that every visible `[data-fit]` block has `scrollHeight <= clientHeight` and `scrollWidth <= clientWidth`. The outer screen has fixed dimensions even when its text overflows. Compare the last words, event times and advisory details with the full copy in the Pressroom. Already shortened copies in a cached edition need fresh synthesis to recover the missing words.
  - Decode a screenshot of each poster at native resolution and with the 1-bit simulator. Check that each public URL ends with the path of its clickable code. Open the local links at phone width. Verify that the original headline, source and brief links still work after generating another edition. A scan on a physical device requires the edition to exist in the production history store.
- **Vercel Preview (`preview/e2e`) gap**:
  - Vercel builds GitHub branch previews separately from [production](https://trmnl-image-agent.vercel.app/). Check the source branch and commit in the [Vercel project](https://vercel.com/thefocusai/trmnl-image-agent) before comparing a preview with the local checkout. Automated PR preview Playwright verification (`preview/e2e`) remains an open gap.

## Benchmarks and thresholds

- **Viewport geometry**: Exact `800×480` px frame with zero horizontal or vertical overflow across all 5 poster archetypes.
- **1-bit e-ink legibility**: Pure `#000000` / `#ffffff` palette in raw TRMNL mode, minimum `14px` label typography (`76px` hero figures), and `>= 2.5px` SVG strokes so lines survive 1-bit thresholding on a 7.5" (~130 DPI) TRMNL panel.
- **Latency budget**:
  - Cold `GET /api/cron` synthesis must complete under Vercel's `60s` `maxDuration` ceiling.
  - Warm `GET /dispatch` poster rotation targets `< 100ms`. Compare raw requests within a quarter hour for identical content and the same `X-Dispatch-Slot`. The first request after the boundary must return the new slot. Check the Market homepage separately at `/`.

## Sign-off gates

- **Product maturity**: `not yet assessed` (`AGENTS.md`). Only an authorized project owner may set `alpha`, `client-testing`, or `production` with date and rationale.
- **Branch protection gap**: `.github/workflows/ci.yml` defines the `check` job, but GitHub branch protection requiring `check` (and `preview/e2e` once Vercel previews are linked) must still be enabled in repository settings by an owner.
- **Production cutover gate**: Before repointing the store TRMNL Screenshot plugin or retiring `hermes`, an owner must link Vercel, set `PARALLEL_API_KEY` and `CRON_SECRET`, and verify `/api/health`, `/api/cron`, `/` and `/dispatch` on the deployed Vercel URL.

## Alerting

- **Open gap (not `N/A`)**: Default-branch CI (`.github/workflows/ci.yml` on `main`) and the daily Vercel Cron (`/api/cron` at `0 11 * * *`) do not yet route failures to a team Slack channel or automated GitHub issue alert (`handbook/release.md`, `recipes/ci.md`). Configure failure routing when linking production deployment and team notifications.
