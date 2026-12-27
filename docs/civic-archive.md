# Civic archive

Open the [board overview](http://127.0.0.1:7464/) after starting the reader. It listens only on loopback. No records flow to the public edition, email, TRMNL or production graph. Keep the local files private. Municipal documents can include personal information.

## Gaia viewer

Open [Town records](https://cornwall-dispatch.gaia.thefocus.ai/api/dispatch/town-records/) from the signed-in shell. The managed worker reads a private copy of the verified export at `$HABITAT_DATA_DIR/dispatch/civic/verified.json`. This is a snapshot. After rebuilding locally, verify its checksum and install it atomically as the worker user with mode 0600. Keep originals, extracted text files and development conversations out of the deployment.

## Ask Cornwall on Gaia

Open [Ask Cornwall](https://cornwallmarket.com/ask-cornwall) or choose **Ask Cornwall** in the [Gaia shell](https://cornwall-dispatch.gaia.thefocus.ai/shell/). Sign in with a personal Gaia account with access to this Habitat. Shared app tokens and operator credentials cannot open a chat. **New chat** starts a separate conversation. **Previous chats** lets you return to one of your own conversations. Numbered citations open the original publisher’s records.

The public reader redirects the bookmark to Gaia and discards the query string. The [managed handler](../habitat/civic/managed-ask.mjs) accepts only the Hub’s authenticated session on the protected API. A digest of the stable Gaia user ID selects a private directory under the worker’s `store/ask-cornwall/`. Each account has its own Habitat front door, SQLite store and thread index. Browser cookies and thread IDs cannot select a different store. Shared shell chat, its history browser and the public edition have no access to these conversations. Authorized host operators can access storage for maintenance.

The worker gives each account a separate pseudonymous Mycel identifier and sends the active conversation and relevant civic evidence to the free Thor model. Only lookup names, answer text and verified citation metadata return to the browser. Keep private details out of questions. Idle runtimes close after five minutes. Restarts preserve history.

Run `mise run civic:test` for the two-account SQLite, stream and restart checks. With a configured local Habitat and verified export, `mise run habitat -- --check-ask` exercises the production handler against the free Mycel offer using a disposable store. It verifies a schedule lookup, a citation and a restored answer without modifying any user’s history.

## Run locally

Use the Node, DuckDB and Omnigraph versions in the [Habitat guide](habitat-migration.md). The collector uses Python 3.10 or newer, curl, Poppler (pdfinfo, pdftotext, pdftoppm), Tesseract with English data and libsnappy for two Pages documents. Older Word and RTF documents need textutil or antiword and unrtf.

```sh
mise run civic:test
mise run civic:discover
mise run civic:archive
mise run civic:build
mise run civic
```

Discovery and downloads use public sources. Discovery takes time because it includes archived listings. Downloading resumes from receipts. To recheck changed content at existing URLs, run `python3 -B habitat/civic/archive.py --refresh` before building. With the local archive already populated, only the last two commands are needed. Refresh the viewer after a rebuild.

## Ask Cornwall locally

With a verified snapshot and the Cornwall Gaia identity configured, start `mise run habitat`. Open [Ask Cornwall](http://127.0.0.1:7461/ask-cornwall) or [browse the same snapshot](http://127.0.0.1:7461/town-records/). The standalone reader on 7464 remains available for offline browsing. To test chat access alone, `mise run habitat -- --check-mycel` sends a one-word reply request after verifying the free offer.

The local Habitat sets its native front door to `mycel:qwen4-35b-a3b`. The workbench stays on Parallel. Before each completion the [Mycel transport](../habitat/civic/mycel.mjs) checks the catalog and the signed-in buyer’s offers through Gaia. It requires a unique Thor offer with zero input and output rates, streaming, tool calling and the free GPU and on-premise guarantees. If the checks fail, chat stops. The local archive stays available for browsing.

The [civic prompt](http://127.0.0.1:7461/ask-cornwall/prompt) includes the current weekday, date and time in Cornwall. Habitat refreshes the clock on each turn and supplies its own front door instructions. Qwen sees the conversation, including earlier answers and tool results. It chooses among five [read-only tools](../habitat/civic/tools.mjs) that query the verified local export of the civic graph and its source pages.

- `search_town_records` finds excerpts by topic, board, date and record type.
- `get_case_history` looks up proceedings by reference, such as IWA-698.
- `get_permit_totals` finds published counts by category and year.
- `get_service_schedule` checks published hours, school calendars and dated exceptions.
- `read_record_page` returns text from a specific page of a known document.

Try “How many generator permits did Cornwall issue in 2025–26?” The chat shows which records it is checking and streams the answer as Qwen writes it. When the answer is complete, follow a numbered citation to the local page or use **Original source** to check the publisher’s copy. If the live connection drops, the chat still waits for the saved answer.

Habitat’s `DurableAgent` stores local threads in SQLite. Open the [front door state](http://127.0.0.1:7461/_agent/state) in the same browser to inspect the session’s messages, tool calls and results. The tab keeps its thread ID in session storage so reloading restores the chat. **New chat** starts a separate thread and keeps the previous one in Habitat.

Ask only about public information. Mycel receives the conversation and the returned excerpts. The model has no direct database, file or shell access. The app links citations only to records returned in the conversation. Check the source before relying on an answer.

## Evidence and coverage

- [Cornwall Agenda Center](https://www.cornwallct.gov/AgendaCenter) supplies minutes, agendas, packets and earlier versions. The collector follows linked town attachments. One October 2026 Finance packet with unrelated receipts is excluded from indexing.
- The retired municipal site supplies surviving attachments. Common Crawl provides copies of older listing pages. The December 2017 Planning & Zoning directory also named 49 files from 2012–2016 that returned 404 on December 25, 2026. The [retired paths](../habitat/civic/retired.json) preserve those references for review.
- [Cornwall Consolidated School](https://www.cornwallconsolidatedschool.com/) and [Region 1](https://region1schools.org/) link public minutes and calendars. Some school PDFs cover more than one meeting date.
- The [Finance Office](https://www.cornwallct.gov/1244/Finance-Office) and older town reports supply fiscal year totals. Connecticut's [housing authorizations](https://data.ct.gov/d/wmfh-25km) and [residential application survey](https://data.ct.gov/d/aqvk-nwva) use calendar years and different units.

The archive covers records discoverable through these sources. A gap can mean a missing link, a listing without minutes, or a file requiring sign-in. An absent entry does not establish that a board did nothing. A complete permit register would require an export from the town's Building and Land Use offices.

## Inspect the results

All state lives under the ignored `logs/habitat/civic/` directory. Bronze includes content-addressed originals in `lake/original/`, URL receipts with version history and Parquet batches. Extracted text retains PDF page boundaries. Sparse pages are retried with OCR. Check the original when reading a scan, resolving date conflicts or interpreting a motion.

DuckDB's `warehouse.duckdb` contains `bronze.civic_links`, `silver.civic_documents`, `silver.civic_actions`, `gold.board_coverage`, `gold.case_history`, `gold.reported_totals` and `gold.service_schedules`. The build exports `coverage.csv`, `permit-totals.csv` and `missing-records.csv`.

The [schema](../habitat/civic/civic.pg) extends the Dispatch ontology in a separate Omnigraph snapshot. Records connect boards and meeting days to original documents. Actions link to case references and cite excerpts. Reported totals and published schedules retain their source pages. The [queries](../habitat/civic/civic.gq) check record provenance and counts before replacing `verified.json`.

Case extraction uses explicit patterns for zoning permits (ZP), special permits or exceptions (SP), wetlands applications (IWA), petitions for declaratory rulings (PDR) and zoning appeals (ZBA). Coverage varies with formatting. A zoning report inside an agenda can explicitly record a prior approval. Wetlands outcomes require evidence of a passed motion in the minutes. Other excerpts are available for review. Separate files can describe the same proceeding. Never count mentions as approvals or add departmental totals together.
