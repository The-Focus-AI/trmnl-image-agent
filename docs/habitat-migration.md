# Cornwall Dispatch on Habitat

The Dispatch runs the native Habitat workbench and a Cornwall-specific version of Fisher's data pipeline. The [managed plugin](../habitat/plugin.mjs) adds it to a Gaia worker. Vercel renders the public Market site, storefront and phone reader from the verified Habitat edition.

## Start it locally

Use a sibling checkout of `habitats-agent` with its pnpm dependencies installed. This branch was exercised with `habitats-agent` at `605ab7f` and Node 24.18.0. The launcher imports the local runtime and its Pi model library. The data tools are DuckDB 1.5.5 and Omnigraph 0.17.1, matching the local `habitat-ontology` stack at `89c2370`. Put both CLIs on PATH or set `DUCKDB_BIN` and `OMNIGRAPH_BIN` to their executable paths. The local Nix store is also checked for those versions.

The ignored `.env` supplies the Gaia identity. The runtime accepts `GAIA_HUB_URL` with `GAIA_AGENT_TOKEN` or the corresponding `HABITAT_HUB_URL` and `HABITAT_HUB_KEY`. A configured laptop proxy can also supply access. Gaia controls actual grants for `parallel` and `apify`. The [manifest](../habitat.json) requests both. The local publisher never needs GitHub credentials.

```sh
mise run install
mise run secrets:list
mise run habitat
```

The server defaults to 127.0.0.1 port 7461. Set `HABITAT_PORT` to change it. Keep it on loopback. The native terminal has the operator's filesystem permissions. It starts in a separate workspace with a clean home directory. The chat model gets a compact report summary and can answer editorial questions. It cannot use the terminal or modify files.

| Local page | Purpose |
| --- | --- |
| [Cornwall Market](http://127.0.0.1:7461/) | Market hours, directions, ordering and the latest verified Dispatch headline |
| [Habitat shell](http://127.0.0.1:7461/shell/) | Chats, workspace, terminal, traces, connections and links to the Dispatch |
| [Story review](http://127.0.0.1:7461/newsroom) | Run collection, replay history, review matches, open prior readings and inspect feed outcomes |
| [Instagram photos](http://127.0.0.1:7461/newsroom/instagram) | Inspect accounts, check outcomes, archived slides, original posts and associated stories |
| [Pressroom](http://127.0.0.1:7461/admin) | Edit local calendar approvals and sources, inspect the edition and prepare newsletters |
| [Storefront display](http://127.0.0.1:7461/dispatch) | Raw 800×480 poster for the local screenshot target |
| [Display preview](http://127.0.0.1:7461/dispatch?frame=1) | Inspect all five layouts using the verified edition. Daypart previews change the label while retaining the same reporting. |
| [Mobile reader](http://127.0.0.1:7461/whats-on) | Open the current edition and earlier QR fragments. Physical codes still point to the production domain. |
| [Edition JSON](http://127.0.0.1:7461/api/dispatch/edition) | Inspect the local edition. Habitat owns `/api/state`. |

The [Market home page](../src/render/market.ts) serves the wordmark and illustrated map from the [design preview](https://headless-mjqdoeiyopw-theelmiran-140a.wix-site-host.com/). The map links to directions. Menus and ordering open Toast. Catering and mailing list requests open the visitor's email app. Loading the page never starts a refresh. The Dispatch section links to the reader before an edition exists, then adds the lead story using its original QR fragment.

Old Habitat preview bookmarks such as `/?frame=1` still work. The standalone server and Vercel redirect those bookmarks to `/dispatch` with the same controls.

The display and reader check the [Falls Village gauge](https://waterdata.usgs.gov/monitoring-location/USGS-01199000/) independently of story publication. The first request after 15 minutes checks USGS Water Data v1 again. A failed request retries on the next visit after one minute. Flow expires three hours after observation. The poster then shows daylight information, and the reader links to USGS. This leaves the saved edition and its QR links intact.

The [launcher](../habitat/server.mjs) copies the manifest into the local workspace. The [Dispatch plugin](../habitat/dispatch.mjs) seeds calendar, history and Chronicle cache from existing local files only when no Habitat copy exists. It isolates storage under `logs/habitat/` even if Redis or Vercel Blob settings are present. Nothing from that directory belongs in Git.

## How an edition is produced

```mermaid
flowchart LR
  A[Websites and social posts] --> B[Source observations]
  C[Chronicle briefs] --> B
  B --> D[Immutable Parquet batches]
  D --> E[DuckDB]
  E --> F[Parallel editorial pass]
  G[Approved calendar and weather] --> F
  H[Previous editions] --> I[Compare coverage]
  F --> I
  I --> J[Omnigraph candidate]
  J --> K[Verify copies and relationships]
  K --> L[Local graph main]
  L --> M[Display and reader snapshot]
```

1. **Refresh from web** runs the [collector](../habitat/collect.mjs) for up to 15 enabled websites through Parallel extract and search. It reuses the Chronicle cache and previously collected social evidence. NWS and USGS are queried during synthesis. Failed sources remain visible. A skipped feed is distinct from a successful fetch with no items.
2. The [warehouse](../habitat/warehouse/stage.mjs) validates identities, timestamps, URLs and source counts. It writes content-addressed Parquet batches in `lake/` and builds `warehouse.duckdb`. A retry with identical input reuses the same batch. The effective view keeps the latest fetch per observation ID. Web and social evidence older than 48 hours since collection is excluded from new copy.
3. The [pipeline](../habitat/pipeline.mjs) passes a selection of current reports and distinct Chronicle brief IDs to the writer. The existing decisions, weather, calendar, almanac and seasonal logic still apply. The Pressroom owns approval status. The graph receives approved events only.
4. [Coverage matching](../habitat/coverage.mjs) compares headlines and supporting details over 14 days. Signals include a trusted town calendar ID, explicit domain mentions, word overlap and conflicting dates, times or cancellations. An entire PDF URL never proves a match. Ambiguous pairs appear for review. For an ordinary new edition, matches from the past 72 hours and duplicates in the same edition are held back. A fresh brief can become the lead. Urgent leads retain priority. If everything repeats, the last verified edition stays on display.
5. The [publisher](../habitat/ontology/publish.mjs) writes a candidate in an isolated local graph. It checks the exported nodes and relationships against the expected snapshot and queries every QR fragment before merging. Printed copy cannot be deleted or rewritten during replay. The reader uses the resulting placements. The local CLI attributes changes to publisher and release actors. Server-enforced separation of permissions would require a managed cluster.

**Replay history** rebuilds the graph from local observations and published copy without fetching sources or generating an edition. A run can include earlier news with no article ID. Those items retain their public citation without inventing a link to a specific paragraph.

### Social collection

The [collector](../habitat/collect.mjs) sends every enabled Instagram profile from the source registry to Apify through the Gaia proxy. The [default registry](../src/calendar/default-sources.ts) has 34 Instagram accounts. Each run requests up to three posts from the last 21 days per handle, with a USD 0.15 maximum total actor charge for the default batch. Accounts without a matching public post can return zero. The report separates errors, empty results and partial photo failures. Video posts contribute their preview images.

Local runs are manual. Use **Sync Instagram** in Story review or run one of these commands. Only the first command starts a billable actor. Resume reads the last completed dataset again, which can retry missing slides until their CDN links expire.

```sh
mise run habitat -- --sync-instagram
mise run habitat -- --resume-instagram
mise run habitat -- --replay
mise run habitat -- --edition
```

For a pre-migration caption-only batch, `mise run habitat -- --restore-photos` looks up recent completed runs by completion time and matches the complete set of observed post IDs. It uses read-only requests, preserves the original fetch time and declines ambiguous matches.

The canonical managed worker checks Instagram every six hours and refreshes the web edition hourly. It records attempts before calling providers. A manual sync restarts the corresponding clock. A failed attempt consumes the interval. Automatic Apify requests are capped at USD 0.60 per day for the default feeds, excluding manual runs and Parallel usage. Production and editor preview workspaces have separate data directories. Previews do not schedule paid work.

1. Store the Apify item and verified JPEG, PNG or WebP bytes under `lake/original/`, named by SHA-256. A private receipt holds the resumable dataset ID. Signed CDN URLs stay out of graph records. Missing captions do not discard flyers.
2. Commit verified Parquet batches to `lake/<batchId>/`. DuckDB exposes `bronze.observations`, `bronze.photo_occurrences` and `bronze.source_checks`. `silver.instagram_posts` resolves shortcodes. `silver.photos` deduplicates the bytes. `gold.photo_lineage` joins each occurrence to its exact fetch, account and original post.
3. Fisher-style local Tesseract OCR caches text derivatives by photo digest under `lake/bronze/artifact_image_labels/`. A caption stays separate from imperfect OCR. Optional OCR failures leave the image intact. Only selected text is passed to Parallel.
4. Resolve each Observation to an InstagramPost, its Capture, original JSON Artifact and ordered MediaOccurrence records linked to image Artifacts. The candidate graph must match the warehouse and every previous QR placement before merging. The next edition links unambiguous supporting posts to story subjects and preserves the Instagram permalink.

### Dispatch front photo

Open the Instagram review page to see the current selection and its origin. The selector checks the verified graph for photos from the lead story, another story in the current edition, then recent local posts. Within each group it prefers newer posts and earlier carousel slides. Automatic choices must be from enabled feeds and published within 21 days. A separate story gets its own linked headline. Unrelated photos appear under Around town.

Editors can pin an individual slide across editions, choose the bridge, or return to automatic selection. The workspace saves the choice in its data directory. A disabled feed, missing photo or failed selection falls back to the covered bridge if no eligible image is available. The Market map and e-ink posters remain unchanged.

The worker checks the archived post owner, shortcode, file type and SHA-256 before creating a static WebP of at most 180,000 bytes with Sharp. Install dependencies on the worker with the frozen lockfile. The signed publication carries that single rendition and its credit. Only the current rendition is available through the reader's photo query. Source files, CDN links and other slides stay in the private archive. Direct QR destinations skip the front image request. To remove a photo, use the bridge and verify delivery of the new publication.

### Local feed directory

The [local directory](../src/calendar/social-directory.json) records links from official sites and local directories. The 21 entries with an `instagramCategory` are enabled by default alongside the original 13 accounts. Other candidates stay out of the scheduled registry. In Instagram review, open **Local feed directory** and filter by town, name or subject. Saving an Instagram candidate adds a disabled record to the Pressroom. Check the original account, photo permissions and expected coverage before enabling it. School links and Facebook pages are for manual review. The collector only launches Instagram jobs. A verified website link does not establish whether Apify will return a post.

Existing workspaces keep their saved sources when deploying new code. To add the 21 Cornwall, Cornwall Bridge and West Cornwall accounts to an existing registry, run the following in the Habitat workspace. Supply the absolute directory containing `calendar-state.json`. Review the dry run, stop the worker for the second command, then restart it. The migration enables already saved matches, preserves their IDs and editorial settings, and leaves other accounts unchanged. Neither command calls Apify.

```sh
node --import tsx scripts/habitat/add-cornwall-feeds.mjs /absolute/path/to/dispatch
node --import tsx scripts/habitat/add-cornwall-feeds.mjs /absolute/path/to/dispatch --apply
```

For a separately approved first sync, append `--queue-sync` to the apply command only when all 21 feeds are new. Restart the canonical worker within 15 minutes. It claims the request once, sends those 21 URLs to Apify in one run with a USD 0.15 ceiling and up to two posts per account, and retains the earlier 13 accounts' checks. A restart cannot resubmit the batch. The private dataset receipt records the selected URLs and any usage total returned by Apify. The next scheduled pass covers the full registry.

## What was verified

The December 20 local run returned 22 website observations, five Instagram posts from two profiles, and ten cached Chronicle briefs. One Instagram profile was unavailable. With the remaining feeds skipped, 18 of 36 configured sources contributed material. The local snapshot included 14 approved events. The [reference sample](../habitat/review-fixture.json) was labeled by an agent using the main action in the headline and opening summary of 24 archived placements. The matcher found 35 of 37 matching pairs and produced zero false matches among 239 different pairs. Both misses involved a mixed website and board announcement. This small development sample cannot establish performance on future stories.

After applying the 72-hour rule, a live run held back another Parade of Lights headline. The local edition led with the Boxing Day Reading and included Cornwall Market and winter parking coverage. All 31 archived fragments across eight local editions resolved in the reader.

```sh
mise run lint
mise run test
mise run habitat:test
mise run habitat:verify
```

The last command needs a running local Habitat with at least one verified edition. The original disposable proof of concept under `scripts/habitat/` remains a standalone experiment. Its one-URL matcher is superseded by the running plugin.

## Production boundary

Open the [production shell](https://trmnl-image-agent.vercel.app/shell) with an authorized Gaia account. Both `/shell` and `/shell/` redirect to [the managed Cornwall worker](https://cornwall-dispatch.gaia.thefocus.ai/shell/). Use [Instagram review](https://cornwall-dispatch.gaia.thefocus.ai/newsroom/instagram) to inspect original images and [Story review](https://cornwall-dispatch.gaia.thefocus.ai/newsroom) to check the verified edition. The [public reader](https://trmnl-image-agent.vercel.app/whats-on) and [storefront](https://trmnl-image-agent.vercel.app/dispatch) use the same publication as the Market headline, public calendar and ICS subscription.

Gaia owns sign-in, `/shell/` and the terminal. The worker stores state at `$HABITAT_DATA_DIR/dispatch`. Newsroom bookmarks navigate in the browser to protected `/api/dispatch/` routes because the Gaia relay follows HTTP redirects internally. Only Gaia editors and administrators can write. A Vercel request cannot acquire those permissions by sending Gaia headers.

The [publisher](../habitat/publication.mjs) exports the edition, verified QR placements, original citations and approved calendar. Raw media, OCR, evidence, provider responses and unapproved calendar entries stay inside Gaia. After graph verification the canonical worker signs the compressed public data and POSTs to `/api/publication`. It also checks for changes every minute and retries delivery independently of collection. The weekly calendar job runs with the first Monday web refresh after noon UTC.

The [receiver](../src/publication.ts) verifies the signature, timestamp, printed headlines and prior QR copy before conditionally replacing a single private Blob. It keeps the previous publication if delivery fails. Public reads bypass the CDN and the legacy Vercel generator, including requests with `?refresh=1`. Verify that the worker log shows `Dispatch published` and compare the receipt time with `X-Dispatch-Published` on `/dispatch`. If delivery stalls, check the signing identity, private Blob access and HTTP status before rerunning any paid collection.

### First managed deployment

Run the export with the Vercel CLI authenticated to the Dispatch project. It only writes published headlines, decks, paragraphs, dates and sources to the release archive. Re-export immediately before installation to pick up the latest QR codes.

```sh
mise exec -- vercel env run -e production -- env -u VERCEL_OIDC_TOKEN -u BLOB_STORE_ID vercel blob get cornwall-dispatch/admin-state.json --access private | mise exec -- node --import tsx scripts/habitat/import-archive.mjs
mise run habitat:package
```

Transfer the private bundle `logs/habitat/production-seed/cornwall-dispatch.tar.gz` to the verified Gaia Hub host and unpack it outside Gaia's state directory. As the service user with `gaia`, Node 24, pnpm, and devenv available, run `node scripts/habitat/install-managed.mjs --install "$HUB_ORIGIN"`. The installer checks the exact HTTPS origin, subdomain support, connected local managed node, existing proxy keys and absence of another Cornwall agent. It grants Apify and Parallel to the new private workspace and checks startup, downloaded photos, the archived placements, an edition and the anonymous shell redirect. If interrupted, inspect the existing agent and its data before restarting. Never rerun provisioning over an existing workspace.

### Public delivery

Before migrating, capture the old reader with `mise exec -- node scripts/habitat/verify-cutover.mjs capture`. Save the public response of `/api/calendar?status=approved` as well. On the Hub, use the agent workspace and its existing `HABITAT_DATA_DIR`. Back up the current state. While the worker is stopped, pass the reader capture to `node --import tsx scripts/habitat/import-archive.mjs` and the approved events to `node scripts/habitat/import-approved.mjs` on stdin. The latter supports `--check`. Run `node --import tsx scripts/habitat/publish.mjs --replay` to verify the combined archive offline.

Run `node --import tsx scripts/habitat/publish.mjs --init` on the managed host once to provision the dedicated signing identity. Only its public verification key belongs in Vercel as `CORNWALL_PUBLISHER_KEY`. Configure a private Vercel Blob store and set `CORNWALL_HABITAT_ORIGIN` to the agent's HTTPS origin. Keep the signing database in the private data directory and restart the canonical worker. Only this worker sends updates. For a one-time resend without collection, run `node --import tsx scripts/habitat/publish.mjs --send` on the managed host. Follow the [release checks](../README.md#1-verify-the-release-before-promoting-it) for each promotion. Rolling Vercel back leaves the managed sync running.
