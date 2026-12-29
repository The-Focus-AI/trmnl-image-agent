# The Cornwall Market Dispatch

The [Cornwall Market Dispatch Habitat](https://cornwall-dispatch.gaia.thefocus.ai/shell/) on Gaia collects local reporting and verifies each edition. A separate public service on the same host reads the latest verified file for [Cornwall Market](https://cornwall-market.gaia.thefocus.ai/), the [phone reader](https://cornwall-market.gaia.thefocus.ai/whats-on) and the [800×480 TRMNL display](https://cornwall-market.gaia.thefocus.ai/dispatch).

## Local Habitat

Use [Edit website](http://127.0.0.1:7461/api/market-editor) in the shell to preview a Market change or prepare a newsletter. See the [guide for Ksenia and Michael](output/pdf/Cornwall-Market-Publishing-Guide.pdf) and [the production source inventory](docs/dispatch-sources.md).

With the [Habitat runtime and data tools](docs/habitat-migration.md) installed, run `mise run habitat` from this directory. The server binds to loopback and loads your ignored `.env`. Open [Cornwall Market](http://127.0.0.1:7461/) and choose **The Cornwall Market Dispatch** for the [reader](http://127.0.0.1:7461/whats-on). The [display preview](http://127.0.0.1:7461/dispatch?frame=1) and [800×480 display](http://127.0.0.1:7461/dispatch) use the same verified edition.

Open the [management shell](http://127.0.0.1:7461/shell/), [Today’s Dispatch](http://127.0.0.1:7461/admin#review), [Weekly email](http://127.0.0.1:7461/admin#newsletter) or [Source reports](http://127.0.0.1:7461/newsroom). Use **Refresh from web** to collect reports and write a local edition, or **Replay history** to recheck saved stories offline.

Run `mise run habitat:test` for temporary warehouse and graph checks. Run `mise run habitat:verify` against a running Habitat after its first successful edition.

**The Cornwall Market Dispatch** rotates every 15 minutes across five single-focus posters on a 7.5" (~130 DPI) e-paper screen. Each poster wraps the full copy and measures it again when web fonts load. Type stays at or above `14px`.

1. **`dispatch` — Sky & River Board:** Giant Cornwall temperature (`76px`), bold woodcut sky glyph, live **Housatonic River** CFS (`01199000` at Falls Village), and a 12-hour forecast curve.
2. **`broadsheet` — Town Bulletin:** One local headline and two town briefs, plus a third when all three fit at `16px` or larger.
3. **`handbill` — Coming Up in Cornwall:** Up to four chronological events with dates, venues and times.
4. **`almanac` — Almanac & Woods:** Giant `116px` woodcut lunar phase medallion, NOAA sunrise/sunset/daylight delta, and a hard calendar-gated **Seasonal Spotlight**.
5. **`poster` — Special Advisory:** Full-screen diagonal-stripe placard reserved for active NWS warnings, school closures, or marquee town events.

## Reading on a phone

The Town Bulletin and Special Poster share a QR code for the lead story. The article links to the other briefs from that edition and to the reporting source when available. Coming Up and Almanac link to the calendar. Sky & River links to the forecast.

Click a headline or code to try it on the current server. Each QR code encodes [the Cornwall Market reader](https://cornwallmarket.com/whats-on) plus the destination fragment. Click through to test local or preview-only stories. The reader uses fragments on `/whats-on` and includes the verified story archive from the Habitat. Each lead and brief has a **Read original** link. Parallel can only choose a source ID supplied in that edition’s evidence. The app resolves its URL and rejects unsupported IDs before publication. The production reader preserves every verified graph placement across editions. Only standalone development uses the rolling 100-run history.

See [GLOSSARY.md](GLOSSARY.md) and [`docs/adr/`](docs/adr/) for domain terms and architecture decisions.

---

## Standalone development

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

## Gaia deployment and TRMNL setup

See [the production guide](docs/habitat-migration.md#production-boundary) for the private worker, public reader and DNS settings. The [desktop preview](https://cornwall-market.gaia.thefocus.ai/dispatch?frame=1) lets you inspect all five posters.

### Market and Cafe screens

1. Open the [shared Screenshot settings](https://trmnl.com/plugin_settings/542009/edit).
2. Set **URL** to `https://cornwall-market.gaia.thefocus.ai/dispatch`. Leave off the preview parameter `?frame=1`.
3. Set **Max refresh rate** to **Every 15 mins**. Check both signs in the [delivery timeline](https://trmnl.com/plugin_settings/542009/timeline#now).

### Release checks

Before switching traffic, capture the current reader by setting `CURRENT_ORIGIN` to its HTTPS origin without a trailing slash. Keep the same baseline in `logs/habitat/cutover-before.json` for all comparisons.

```sh
mise exec -- node scripts/habitat/verify-cutover.mjs capture "$CURRENT_ORIGIN"
mise exec -- node scripts/habitat/verify-cutover.mjs verify https://cornwall-market.gaia.thefocus.ai
```

After [changing web DNS](docs/habitat-migration.md#web-dns-and-cutover), repeat the check on both Market names.

```sh
mise exec -- node scripts/habitat/verify-cutover.mjs verify https://cornwallmarket.com
mise exec -- node scripts/habitat/verify-cutover.mjs verify https://www.cornwallmarket.com
```

The check compares archived articles and citations, all five QR codes, the homepage, calendar, ICS subscription and preview. It also checks that two display requests within a quarter hour return identical posters. Confirm the devices received them separately in the TRMNL timeline.

On `/dispatch`, expect `X-Dispatch-Source: habitat`. The `X-Dispatch-Generated`, `X-Dispatch-Published` and `X-Dispatch-Slot` headers identify the edition, file publication time and current rotation slot respectively.
