# The Cornwall Market Dispatch on Habitat

The Dispatch runs the native Habitat workbench and a Cornwall-specific version of Fisher's data pipeline. The [managed plugin](../habitat/plugin.mjs) adds it to a Gaia worker. A separate [public reader](../habitat/public-server.mjs) on the Gaia host renders Cornwall Market, the storefront display and the phone reader from the verified edition.

## Start it locally

The [local civic archive](civic-archive.md) has a separate reader, warehouse and graph for historical minutes and permit research.

Use a sibling checkout of `habitats-agent` with its pnpm dependencies installed. This branch was exercised with `habitats-agent` at `605ab7f` and Node 24.18.0. The launcher imports the local runtime and its Pi model library. The data tools are DuckDB 1.5.5 and Omnigraph 0.17.1, matching the local `habitat-ontology` stack at `89c2370`. Put both CLIs on PATH or set `DUCKDB_BIN` and `OMNIGRAPH_BIN` to their executable paths. The local Nix store is also checked for those versions.

The ignored `.env` supplies the Gaia identity. The runtime accepts `GAIA_HUB_URL` with `GAIA_AGENT_TOKEN` or the corresponding `HABITAT_HUB_URL` and `HABITAT_HUB_KEY`. A configured laptop proxy can also supply access. Gaia controls actual grants for `parallel` and `apify`. The [manifest](../habitat.json) requests both. The local publisher never needs GitHub credentials.

```sh
mise run install
mise run secrets:list
mise run habitat
```

The server defaults to 127.0.0.1 port 7461. Set `HABITAT_PORT` to change it. Keep it on loopback. The native terminal has the operator's filesystem permissions. It starts in a separate workspace with a clean home directory. The shell chat model gets a compact report summary and can answer editorial questions. It cannot use the terminal or modify files.

| Local page | Purpose |
| --- | --- |
| [Cornwall Market](http://127.0.0.1:7461/) | Market hours, directions, ordering and the latest verified Dispatch headline |
| [Edit website](http://127.0.0.1:7461/api/market-editor) | Preview and approve site changes or save a weekly draft |
| [Habitat shell](http://127.0.0.1:7461/shell/) | Chats, workspace, terminal, traces, connections and links to the Dispatch |
| [Ask Cornwall](http://127.0.0.1:7461/ask-cornwall) | Ask about [town records](http://127.0.0.1:7461/town-records/) through the local Mycel front door. Requires the verified civic snapshot and a Gaia Mycel grant for generated answers. |
| [Source reports](http://127.0.0.1:7461/newsroom) | Run collection, replay history, review matches, open prior readings and inspect feed outcomes |
| [Instagram photos](http://127.0.0.1:7461/newsroom/instagram) | Inspect accounts, check outcomes, archived slides, original posts and associated stories |
| [Today’s Dispatch](http://127.0.0.1:7461/admin#review) | See the current edition and upcoming activities. Check regional stories under Needs review |
| [Weekly email](http://127.0.0.1:7461/admin#newsletter) | Write a Market note and preview the suggested town events |
| [Feeds](http://127.0.0.1:7461/admin#sources) | Manage sources and change review policies |
| [Storefront display](http://127.0.0.1:7461/dispatch) | Raw 800×480 poster for the local screenshot target |
| [Display preview](http://127.0.0.1:7461/dispatch?frame=1) | Inspect all five layouts using the verified edition. Daypart previews change the label while retaining the same reporting. |
| [Mobile reader](http://127.0.0.1:7461/whats-on) | Open the current edition and earlier QR fragments. Physical codes still point to the production domain. |
| [Field notes](http://127.0.0.1:7461/whats-on#field-notes) | See dated Cornwall observations, Trust outings and Mohawk reports under Weather & almanac |
| [Edition JSON](http://127.0.0.1:7461/api/dispatch/edition) | Inspect the local edition. Habitat owns `/api/state`. |

The [Market home page](../src/render/market.ts) serves the wordmark and illustrated map from the [design preview](https://headless-mjqdoeiyopw-theelmiran-140a.wix-site-host.com/). The map links to directions. Menus, catering, contact and the Music Bowl use local pages. **Order ahead** opens Toast. The store, cart, product links and printed tea QR continue to use the existing Squarespace store and checkout. The catering form includes the printable order pad. Catering and contact requests open a draft in the visitor’s email app. No reservations or payments are recorded by these forms. Loading the page never starts a refresh. The Dispatch section links to the reader before an edition exists, then adds the lead story using its original QR fragment.

The header and footer link to `/mailing-list`. The [Squarespace signup page](https://cuboid-algae-fadn.squarespace.com/mailing-list) at that path uses a Newsletter block connected to **Cornwall Market Newsletter**. Both buttons redirect to that form without forwarding query parameters. Squarespace collects the address and manages opt-in. The release check loads the public form without submitting an address.

Old Habitat preview bookmarks such as `/?frame=1` still work. The standalone server and the public reader redirect those bookmarks to `/dispatch` with the same controls.

The Habitat checks the [Falls Village gauge](https://waterdata.usgs.gov/monitoring-location/USGS-01199000/) independently of story publication. The worker caches a successful reading for 15 minutes and can retry a failed request after one minute. The public reader gets the measurement from the verified file. Flow expires three hours after observation. The poster then shows daylight information, and the reader links to USGS. This leaves the saved edition and its QR links intact.

The [launcher](../habitat/server.mjs) copies the manifest into the local workspace. The [Dispatch plugin](../habitat/dispatch.mjs) seeds calendar, history and Chronicle cache from existing local files only when no Habitat copy exists. It isolates storage under `logs/habitat/` even if Redis or Vercel Blob settings are present. Nothing from that directory belongs in Git.

## Local Field Notes

Run `mise run field:sync` to fetch public records, then reload the reader. The local sync is manual. It writes private response bytes, receipts, Parquet and a separate DuckDB warehouse under `logs/habitat/field/`. The [field schema](../habitat/field/field.pg) extends the Dispatch ontology in a separate local graph. The reader uses only the verified [query results](../habitat/field/field.gq). Run `mise run field:test` for offline adapter, rendering and graph checks.

- iNaturalist contributes public, research-grade observations from the past 30 days. Both wildlife feeds use Cornwall’s municipal boundary and show the latest sighting per species. Public notes omit coordinates and observer identities.
- With `EBIRD_API_KEY` configured, the [eBird API](https://documenter.getpostman.com/view/664302/S1ENwy59?version=latest) supplies recent public hotspot sightings from a 14-day window. Without a key, the [GBIF archive](https://www.gbif.org/dataset/4fa7b334-ce0d-4e88-aaae-2e0c138d049e) supplies a separately labeled historical sample. The live adapter never substitutes old sightings when a request fails or a window is empty. See [Cornell’s commercial permission requirements](https://www.birds.cornell.edu/home/ebird-api-terms-of-use/) and [key request](https://ebird.org/api/keygen). Check configuration with `mise run secrets:list`.
- The Cornwall Conservation Trust contributes dated reports and upcoming outings. The reader includes upcoming walks in the calendar until their scheduled start and respects hidden entries. Mohawk trail and lift counts belong to the date on the mountain’s report.

If an approved event’s unique source link matches a story and the end date has passed, the reader drops it from the front page and keeps the original QR article readable. After 48 hours it falls back to the calendar unless an editor has promoted a story. These changes leave the published QR records intact.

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

1. **Refresh from web** runs the [collector](../habitat/collect.mjs) for enabled community websites through Parallel extract and search. It reads [Web Exclusives](https://cornwallchronicle.org/feed/) directly from the Chronicle’s RSS feed. Groups of up to 16 sites run in sequence, with one search and up to two eight-URL extractions per group. It reuses the Chronicle cache and previously collected social evidence. NWS and USGS are queried during synthesis. Failed sources remain visible. A skipped feed is distinct from a successful fetch with no items.
2. The [warehouse](../habitat/warehouse/stage.mjs) validates identities, timestamps, URLs and source counts. It writes content-addressed Parquet batches in `lake/` and builds `warehouse.duckdb`. A retry with identical input reuses the same batch. The effective view keeps the latest fetch per observation ID. Web and social evidence older than 48 hours since collection is excluded from new copy.
3. The [pipeline](../habitat/pipeline.mjs) passes a selection of current reports and distinct Chronicle brief IDs to the writer. The existing decisions, weather, calendar, almanac and seasonal logic still apply. The Pressroom owns approval status. The graph receives approved events only.
4. [Coverage matching](../habitat/coverage.mjs) compares headlines and supporting details over 14 days. Signals include a trusted town calendar ID, explicit domain mentions, word overlap and conflicting dates, times or cancellations. An entire PDF URL never proves a match. Ambiguous pairs appear for review. For an ordinary new edition, matches from the past 72 hours and duplicates in the same edition are held back. A fresh brief can become the lead. Urgent leads retain priority. If everything repeats, the last verified edition stays on display.
5. The [publisher](../habitat/ontology/publish.mjs) writes a candidate in an isolated local graph. It checks the exported nodes and relationships against the expected snapshot and queries every QR fragment before merging. Printed copy cannot be deleted or rewritten during replay. The reader uses the resulting placements. The local CLI attributes changes to publisher and release actors. Server-enforced separation of permissions would require a managed cluster.

**Replay history** rebuilds the graph from local observations and published copy without fetching sources or generating an edition. A run can include earlier news with no article ID. Those items retain their public citation without inventing a link to a specific paragraph.

### Social collection

The [collector](../habitat/collect.mjs) sends every enabled Instagram profile from the source registry to Apify through the Gaia proxy. The [default registry](../src/calendar/default-sources.ts) has 35 Instagram accounts. Each run requests up to three posts from the last 21 days per handle, with a USD 0.15 maximum total actor charge for the default batch. Accounts without a matching public post can return zero. The report separates errors, empty results and partial photo failures. Video posts contribute their preview images.

Local runs are manual. Use **Sync Instagram** in Source reports or run one of these commands. Only the first command starts a billable actor. Resume reads the last completed dataset again, which can retry missing slides until their CDN links expire.

```sh
mise run habitat -- --sync-instagram
mise run habitat -- --resume-instagram
mise run habitat -- --replay
mise run habitat -- --edition
```

For a pre-migration caption-only batch, `mise run habitat -- --restore-photos` looks up recent completed runs by completion time and matches the complete set of observed post IDs. It uses read-only requests, preserves the original fetch time and declines ambiguous matches.

The managed worker checks [@cornwallchronicle](https://www.instagram.com/cornwallchronicle/) and refreshes the web edition hourly. Every six hours a full Instagram check covers the Chronicle and all other enabled accounts. It replaces that hour’s single-account check. The normal daily Apify budget is USD 0.80 across four full checks capped at USD 0.15 each and twenty single checks capped at USD 0.01 each. These are per-request caps. Manual runs and Parallel usage are separate. The scheduler records attempts before calling providers, including failures. Editor previews never schedule paid work.

The Chronicle’s monthly PDF still supplies briefs and the calendar. For news, the writer can use multiple distinct Chronicle posts and Web Exclusives published within the last 14 days and fetched within 48 hours. When an Instagram caption names a matching Web Exclusive, the article supplies the copy and original link. The writer reserves a brief for the first newly featured Web Exclusive if it would otherwise miss the edition. The original article supplies the headline and link. An existing placement remains available to the editor without rewriting the same piece each hour. The Instagram archive retains the post and photos.

Fresh workspaces include the website source by default. To add it once to an existing registry, run `node --import tsx scripts/habitat/add-chronicle-exclusives.mjs /absolute/path/to/dispatch` in the worker workspace. Check the proposed change, stop the worker, repeat with `--apply`, then restart it. Existing subscriptions keep their editorial settings.

1. Store the Apify item and verified JPEG, PNG or WebP bytes under `lake/original/`, named by SHA-256. A private receipt holds the resumable dataset ID. Signed CDN URLs stay out of graph records. Missing captions do not discard flyers.
2. Commit verified Parquet batches to `lake/<batchId>/`. DuckDB exposes `bronze.observations`, `bronze.photo_occurrences` and `bronze.source_checks`. `silver.instagram_posts` resolves shortcodes. `silver.photos` deduplicates the bytes. `gold.photo_lineage` joins each occurrence to its exact fetch, account and original post.
3. Fisher-style local Tesseract OCR caches text derivatives by photo digest under `lake/bronze/artifact_image_labels/`. A caption stays separate from imperfect OCR. Optional OCR failures leave the image intact. Only selected text is passed to Parallel.
4. Resolve each Observation to an InstagramPost, its Capture, original JSON Artifact and ordered MediaOccurrence records linked to image Artifacts. The candidate graph must match the warehouse and every previous QR placement before merging. The next edition links unambiguous supporting posts to story subjects and preserves the Instagram permalink.

### Dispatch front photo

Open the Instagram review page to see the current selection and its origin. The selector checks the verified graph for photos from the lead story, another story in the current edition, then recent local posts. Within each group it prefers newer posts and earlier carousel slides. Automatic choices must be from enabled feeds and published within 21 days. A separate story gets its own linked headline. Unrelated photos appear under Around town.

Editors can pin an individual slide across editions, choose the bridge, or return to automatic selection. The workspace saves the choice in its data directory. A disabled feed, missing photo or failed selection falls back to the covered bridge if no eligible image is available. Photo selection leaves the Market map and monochrome posters intact.

The worker checks the archived post owner, shortcode, file type and SHA-256 before creating a static WebP of at most 180,000 bytes with Sharp. Install dependencies on the worker with the frozen lockfile. The public file carries the front image and up to six additional credited renditions from eligible posts cited in the past seven days. The reader matches these to the original Instagram post code. A direct QR visit loads only the image for the selected story. Source files, CDN URLs and other slides stay private. Selecting the bridge removes these photos on the next successful publication.

### Local feed directory

In the Pressroom, open **Feeds** to change a source’s review policy. Local stories can enter the edition automatically. Regional feeds such as `@lakevillejournal` require the editor to confirm a Cornwall connection for each promotion. Monitor only feeds need manual promotion. Review calendar events separately under **Calendar**.

**Today** shows the current edition, the reader’s Around town photo stories and the next five approved activities. **Needs review** appears for regional stories awaiting a Cornwall decision. Stories from monitor-only feeds and older Instagram posts with an unverified account remain searchable in **All stories**. Use **Manage** to feature or hold an individual story. Featuring a verified article prioritizes it in the reader and posters. Prioritizing a raw post submits it for the next editorial pass. Existing QR links keep their original articles.

**Weekly email** starts with a suggested subject and the upcoming public activities for the selected Monday through Sunday in Cornwall time. Add a short Market note. Duplicate sessions, past events, routine notices and private functions are excluded from suggestions. Editors can remove an event from the email without changing the calendar. Expand **Change events or add stories and photos** to customize the selection. Saved choices remain in place when you reopen a draft. Copy HTML, Markdown or plain text to your email service. **Mark published** records the status and retains selected public image renditions. It does not send mail.

The **Instagram feeds** tab in the signed-in Pressroom shows enabled accounts, area, subject, and the last check result. **Posts & photos** opens the archive. **Local feed directory** opens the searchable list of potential sources. **Manage feeds** filters Followed Feeds to Instagram.

The [local directory](../src/calendar/social-directory.json) records links from official sites and local directories. New workspaces follow the original 13 accounts, 21 additional Cornwall accounts and the regional Lakeville Journal. The Journal is added once to existing registries, preserving previous choices for that handle. Other candidates stay out of the scheduled registry. In Instagram review, open **Local feed directory** and filter by town, name or subject. Saving an Instagram candidate adds a disabled record to the Pressroom. Check the original account, photo permissions and expected coverage before enabling it. School links and Facebook pages are for manual review. The collector only launches Instagram jobs. A verified website link does not establish whether Apify will return a post.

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

Open the [production shell](https://cornwall-dispatch.gaia.thefocus.ai/shell/) with an authorized Gaia account. Use [Instagram review](https://cornwall-dispatch.gaia.thefocus.ai/newsroom/instagram) to inspect original images and [Source reports](https://cornwall-dispatch.gaia.thefocus.ai/newsroom) to check the verified edition. The [public reader](https://cornwall-market.gaia.thefocus.ai/whats-on) and [storefront](https://cornwall-market.gaia.thefocus.ai/dispatch) use the same publication as the Market headline, public calendar and ICS subscription.

The [guide for editors](publishing-runbook.md) starts at **Edit website** in the shell. The protected editor at `/api/market-editor` requires an editor or administrator session on the managed worker. Previews expire after ten minutes and belong to the user who requested them.

Every banner needs a last day. The preview suggests today in Cornwall or a date from the notice. Check **Last day to show this banner** before publishing. The regular header returns at midnight after that day, including in open tabs. **Clear the banner** removes the notice early.

The Market and Cafe signs show the same notice along the bottom of all five posters on their next screenshot refresh. Check the [1-bit preview](https://cornwallmarket.com/dispatch?frame=1) for fit. If the notice needs more than two lines at 14 px, the signs point readers to the full notice at cornwallmarket.com. The notice leaves the poster rotation, alerts and story QR codes unchanged.

A confirmation saves plain-text Market changes to `public/market.json` alongside the edition. Mount the whole publication directory read-only in the reader so it sees atomic replacements. Menu text changes do not affect Toast inventory or checkout. Calendar and story decisions use the existing editorial stores. A weekly request saves a draft in Weekly email. Use Squarespace Email Campaigns for subscribers and delivery.

Gaia owns sign-in, `/shell/` and the terminal. The worker stores state at `$HABITAT_DATA_DIR/dispatch`. Newsroom bookmarks navigate in the browser to protected `/api/dispatch/` routes because the Gaia relay follows HTTP redirects internally. Only Gaia editors and administrators can write. Keep the worker private with `publicFrontend: false`. The public service redirects `/shell`, `/shell/`, `/admin` and the newsroom pages to the protected worker. It accepts only GET and HEAD on permitted paths and discards incoming credentials and role headers.

The [publisher](../habitat/publication.mjs) exports verified stories, original citations, approved events, reader-facing Field Notes, the selected front photo and the current display data. Raw images, OCR, private records, original provider responses and unapproved events stay private. After each job and every minute, the scheduled worker checks for changes. It validates the new copy against the previous archive and atomically replaces `$HABITAT_DATA_DIR/dispatch/public/edition.json` when content changes. If publication fails, the previous edition stays readable while the worker retries. The weekly calendar job runs with the first Monday web refresh after noon UTC.

On the first hourly refresh due after six hours, the managed worker checks the [town calendar](../habitat/town-calendar.mjs) and [Field Notes](../habitat/field/sync.mjs). The town feed covers the rest of this month and the next two months. It respects the Cornwall CT Portal policy, hidden events and editor overrides. The worker checks the full response before reconciling listings. Each verified field graph replaces the previous one while original responses and receipts remain private for replay. See the [civic archive](civic-archive.md) for the signed-in records viewer and [Ask Cornwall](https://cornwallmarket.com/ask-cornwall).

The [Chronicle extractor](../src/sources/chronicle.ts) checks the month and date positions in the printed calendar before using its rows. A missing day with one clearly timed and located event can be recovered directly from the grid. Unresolved counts appear in the Pressroom calendar under **Review Cornwall Chronicle import**. Undated weekly notices never generate speculative holiday sessions. Routine meetings stay off the posters by default.

The [town calendar](https://cornwallmarket.com/whats-on#calendar) switches between the month grid and an upcoming list. The calendar filter **Cornwall Chronicle only** includes shared listings that also have a direct organizer link.

The [public service](../deploy/gaia/cornwall-market.service) runs as a separate systemd user on `127.0.0.1:7464`. Its read-only mount exposes only the public directory. The [reader](../src/publication.ts) checks the file at `CORNWALL_PUBLICATION_FILE=/run/cornwall-edition/edition.json` on each read. It needs no provider credentials or Vercel storage. Even a request with `?refresh=1` cannot trigger collection.

### First managed deployment

Only use this procedure to provision a new worker. Follow the [release checks](../README.md#release-checks) to capture the current reader first. On a development machine with `HABITAT_DATA_DIR` unset, import the captured stories into the production seed and package the private workspace.

```sh
mise exec -- node --import tsx scripts/habitat/import-archive.mjs < logs/habitat/cutover-before.json
mise run habitat:package
```

Transfer the private bundle `logs/habitat/production-seed/cornwall-dispatch.tar.gz` to the verified Gaia Hub host and unpack it outside Gaia's state directory. As the service user with `gaia`, Node 24, pnpm, and devenv available, run `node scripts/habitat/install-managed.mjs --install "$HUB_ORIGIN"`. The installer checks the exact HTTPS origin, subdomain support, connected local managed node, existing proxy keys and absence of another Cornwall agent. It grants Apify, Parallel and Mycel to the new private workspace and checks startup, downloaded photos, the archived placements, an edition and the anonymous shell redirect. If interrupted, inspect the existing agent and its data before restarting. Never rerun provisioning over an existing workspace.

### Public delivery

For an existing worker, back up its state before an archive import. Run commands as the managed service user in the agent workspace with the existing absolute `HABITAT_DATA_DIR`. To migrate additional stories, stop the worker and pass the reader capture to `node --import tsx scripts/habitat/import-archive.mjs` on stdin. To import approved events, pass the saved public response of `/api/calendar?status=approved` to `node scripts/habitat/import-approved.mjs --check` on stdin, then repeat without `--check`. Use `node --import tsx scripts/habitat/publish.mjs --replay` to verify the combined archive offline after an import.

To create the initial public file or republish the current edition without collection, run the following while the worker is stopped. Restart the worker afterward to resume scheduled updates.

```sh
node --import tsx scripts/habitat/publish.mjs --local
```

Stage the public application and [systemd units](../deploy/gaia/) from the same revision as the worker, with dependencies installed using `pnpm install --frozen-lockfile`. Point `/opt/cornwall-market/current` at that release. Install the units under `/etc/systemd/system/`, reload systemd, then enable and start `cornwall-market.service`, `cornwall-routing.path` and `cornwall-routing.timer`. Start `cornwall-routing.service` to apply the routes immediately. The private workspace bundle excludes these deployment files.

Compare the latest `Dispatch published` log entry with `X-Dispatch-Published` on [the raw display](https://cornwall-market.gaia.thefocus.ai/dispatch). If they differ, check the public file, its read-only mount and the service status before running any new collection.

### Web DNS and cutover

Change only the two web records for `cornwallmarket.com` in [Squarespace DNS](https://account.squarespace.com/domains/managed/cornwallmarket.com/dns/dns-settings).

| Host | Type | Target |
| --- | --- | --- |
| `@` | A | `35.225.100.231` |
| `www` | CNAME | `cornwall-market.gaia.thefocus.ai.` |

Replace the old web targets. Keep the nameservers, MX, SPF, DKIM, DMARC and verification records intact. Compare mail records with the pre-change values afterward.

The [routing script](../deploy/gaia/include-site.py) validates the Caddy configuration before replacing it. It always includes `cornwall-market.gaia.thefocus.ai`. It activates each Market name once Gaia resolves it to the reserved address or two authoritative nameservers confirm the new target. The second check uses `dig` to avoid waiting for cached records to expire. The path unit handles Gaia regenerating the fleet routes, and the timer checks DNS every minute.

Run the [release checks](../README.md#release-checks) over HTTPS, scan a poster to open [the Cornwall Market reader](https://cornwallmarket.com/whats-on), and check that both [TRMNL screens](../README.md#market-and-cafe-screens) receive the Gaia poster before retiring Vercel. Older QR codes that embed a Vercel hostname depend on that host. Check the old links in the [cutover verifier](../scripts/habitat/verify-cutover.mjs), including the printed tea workshop QR code.
