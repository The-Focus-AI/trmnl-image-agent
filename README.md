# The Cornwall Dispatch

The **Cornwall, Connecticut** storefront display serves 800×480 e-ink editions to the TRMNL Screenshot plugin. The [production Habitat](https://cornwall-dispatch.gaia.thefocus.ai/shell/) writes and verifies each edition. Vercel serves the signed public copy at stable URLs. [Cornwall Market](https://trmnl-image-agent.vercel.app/) is the homepage. The [TRMNL display](https://trmnl-image-agent.vercel.app/dispatch) serves the raw poster.

## Local Habitat

With the [Habitat runtime and data tools](docs/habitat-migration.md) installed, run `mise run habitat` from this directory. The server binds to loopback and loads your ignored `.env`. Open [Cornwall Market](http://127.0.0.1:7461/) and choose **The Cornwall Dispatch** for the [reader](http://127.0.0.1:7461/whats-on). The [display preview](http://127.0.0.1:7461/dispatch?frame=1) and [800×480 display](http://127.0.0.1:7461/dispatch) use the same verified edition.

Open the [management shell](http://127.0.0.1:7461/shell/), [Pressroom](http://127.0.0.1:7461/admin) or [Story review](http://127.0.0.1:7461/newsroom). Use **Refresh from web** to collect reports and write a local edition, or **Replay history** to recheck saved stories offline.

Run `mise run habitat:test` for temporary warehouse and graph checks. Run `mise run habitat:verify` against a running Habitat after its first successful edition.

**The Cornwall Dispatch** rotates every 15 minutes across five single-focus posters on a 7.5" (~130 DPI) e-paper screen. Each poster wraps the full copy and measures it again when web fonts load. Type stays at or above `14px`.

1. **`dispatch` — Sky & River Board:** Giant Cornwall temperature (`76px`), bold woodcut sky glyph, live **Housatonic River** CFS (`01199000` at Falls Village), and a 12-hour forecast curve.
2. **`broadsheet` — Town Bulletin:** One local headline and two town briefs, plus a third when all three fit at `16px` or larger.
3. **`handbill` — Coming Up in Cornwall:** Up to four chronological events with dates, venues and times.
4. **`almanac` — Almanac & Woods:** Giant `116px` woodcut lunar phase medallion, NOAA sunrise/sunset/daylight delta, and a hard calendar-gated **Seasonal Spotlight**.
5. **`poster` — Special Advisory:** Full-screen diagonal-stripe placard reserved for active NWS warnings, school closures, or marquee town events.

## Reading on a phone

The Town Bulletin and Special Poster share a QR code for the lead story. The article links to the other briefs from that edition and to the reporting source when available. Coming Up and Almanac link to the calendar. Sky & River links to the forecast.

Click a headline or code to try it on the current server. Scanning a code always opens [the public app](https://trmnl-image-agent.vercel.app/whats-on), so a local or preview-only article is only available by clicking. The reader uses fragments on `/whats-on` and includes the verified story archive from the Habitat. Each lead and brief has a **Read original** link. Parallel can only choose a source ID supplied in that edition’s evidence. The app resolves its URL and rejects unsupported IDs before publication. The production reader preserves every verified graph placement across editions. Only standalone development uses the rolling 100-run history.

See [GLOSSARY.md](GLOSSARY.md) and [`docs/adr/`](docs/adr/) for domain terms and architecture decisions.

---

## Standalone Vercel development

```bash
# 1. Install pinned tools, dependencies, and verify locked agent skills
mise trust && mise install
mise run install

# 2. Check local configuration flags. The standalone mode needs directParallel.
mise run secrets:check

# 3. Run lint & unit tests
mise run lint && mise run test

# 4. Start the standalone server with PARALLEL_API_KEY in the local environment
mise run dev
```

### Local Preview URLs
- [Cornwall Market](http://localhost:3000/)
- [Raw 800×480 TRMNL display](http://localhost:3000/dispatch)
- **Interactive bezel + 1-bit e-ink threshold simulator:** `http://localhost:3000/dispatch?frame=1`
- **Reader and calendar:** `http://localhost:3000/whats-on`
- **Pressroom Admin (full Parallel data view + run history):** `http://localhost:3000/admin` (`?format=json` for raw JSON)
- **Pin a specific poster or daypart:** `http://localhost:3000/dispatch?frame=1&archetype=dispatch&daypart=morning`
- **Inspect synthesized JSON state:** `http://localhost:3000/api/state`
- **Inspect parsed monthly *Cornwall Chronicle* PDF digest:** `http://localhost:3000/api/chronicle`
- **Boolean secret configuration check:** `http://localhost:3000/api/health`

---

## Vercel Deployment & TRMNL Setup Recipe

The [production storefront](https://trmnl-image-agent.vercel.app/) runs on the [Vercel project](https://vercel.com/thefocusai/trmnl-image-agent) linked to GitHub's `main` branch. The [desktop preview](https://trmnl-image-agent.vercel.app/dispatch?frame=1) uses the same deployment. To check the exact live revision, open the deployment serving the production domain in Vercel and compare its source commit to `git rev-parse HEAD`. Use `git status -sb` to see the checked-out branch and local edits.

### 1. Verify the release before promoting it

See [managed publication](docs/habitat-migration.md#production-boundary) for the signing identity, private Blob store and one-time import. The production project must have CORNWALL_HABITAT_ORIGIN and CORNWALL_PUBLISHER_KEY configured. Keep the current domain in place until the staged deployment passes the archive comparison.

```sh
mise exec -- node scripts/habitat/verify-cutover.mjs capture
mise exec -- vercel deploy --prod --skip-domain
mise exec -- node scripts/habitat/verify-cutover.mjs verify "$CANDIDATE_URL"
mise exec -- vercel promote "$CANDIDATE_URL"
mise exec -- node scripts/habitat/verify-cutover.mjs verify
```

Use the staged deployment's HTTPS origin for `CANDIDATE_URL`. The daily Vercel probe checks the live poster. Both signs use the same 15-minute rotation over the latest Habitat edition. The public handlers bypass CDN caches. Check `X-Dispatch-Source`, `X-Dispatch-Generated`, `X-Dispatch-Published` and `X-Dispatch-Slot` for the publisher, edition, delivery, and poster rotation respectively.

### 2. Point TRMNL Screenshot Plugin at Vercel
1. Open [The Cornwall Dispatch Screenshot settings](https://trmnl.com/plugin_settings/542009/edit) shared by Market and Cafe.
2. Set **URL** to `https://trmnl-image-agent.vercel.app/dispatch` (no `?frame=1`).
3. Set **Max refresh rate** to **Every 15 mins**. Check both devices in the [delivery timeline](https://trmnl.com/plugin_settings/542009/timeline#now).
