# The Cornwall Market Dispatch design system

**River Notebook** uses the [Cornwall Market palette](./public/market/market.css) on the Dispatch front page, calendar, QR articles, and e-ink preview. The [Cornwall Market Dispatch wordmark](./src/render/dispatch-wordmark.ts) echoes the stacked lettering of the Market logo. [Shared styles](./src/render/notebook.ts) pair ink on cream with cobalt links, Georgia headlines, Inter body text, and Courier New metadata. The reader keeps the taped photos and hand-drawn illustrations.

The five storefront posters use a single-line version of the wordmark beside the compass in black and white. The raw 800×480 screen follows [ADR 0002](./docs/adr/0002-composable-print-archetypes-over-generative-media.md). Both the preview and device render the same poster. Use the 1-bit simulator to check legibility and test with web fonts blocked.

The Pressroom and weekly email share the Market palette with the reader. **The Cornwall Ledger** provides the underlying tokens for the admin tables, diagnostics, and reference gallery.

## 1. Editorial Philosophy & Voice

- **Direct broadsheet clarity**: Open directly into the masthead and live Cornwall content—never hide town reporting or calendars behind a marketing banner.
- **Neighborly, grounded copy**: Lead with clear local reporting, exact dates, venues, and times. Keep body prose `<= 65ch`.
- **Zero decorative clutter**:
  - Start every section directly with `<h1>` or `<h2>` (no pre-heading eyebrow kickers).
  - Use plain typographic metadata lines (`Time · Venue · Source`) instead of non-interactive colored pills or category badges.
  - Use sentence case for UI labels, navigation links, and table headers.
  - Avoid em-dashes (`—`) and spaced en-dashes (` – `) in generated HTML copy and UI strings; use periods, colons, commas, or middots (`·`).

## 2. Color System & Contrast

Single source of truth: [`src/design/ledger-tokens.ts`](./src/design/ledger-tokens.ts).

| Token | CSS Variable | Hex | Role & WCAG Contrast |
| --- | --- | --- | --- |
| Paper ground | `--ledger-bg` | `#fafaf8` | Primary page canvas (warm gallery white) |
| Secondary surface | `--ledger-surface` | `#f0efe9` | Valley desk blocks, callouts, section headers, email footers |
| Elevated sheet | `--ledger-card` | `#ffffff` | Interactive controls, modals, Pressroom panels |
| Carbon ink | `--ledger-ink` | `#111214` | Primary headings, body text, strong rules (>17:1 on `#fafaf8`) |
| Muted slate | `--ledger-muted` | `#50545a` | Bylines, locations, secondary metadata (>= 6.8:1 on `#fafaf8`) |
| Hemlock accent | `--ledger-accent` | `#1d4d3c` | Primary CTAs, active tabs, dateline dates, left callout rules |
| Hemlock hover | `--ledger-accent-hover` | `#14382b` | Hover state for primary buttons |
| Hemlock soft | `--ledger-accent-soft` | `#e7f0ec` | Subtle active tint and healthy diagnostic cells |
| Hairline rule | `--ledger-rule` | `#c8c6be` | Column dividers, table rows, card outlines (`1px solid`) |
| Strong rule | `--ledger-rule-strong` | `#111214` | Double masthead rule, section title underlines (`1.5px solid`) |
| Semantic warn | `--ledger-warn` / `--ledger-warn-bg` | `#7c4a03` / `#fef3d6` | Local fallback notices and caution states |
| Semantic alert | `--ledger-alert` / `--ledger-alert-bg` | `#8c1d18` / `#fde8e7` | Active NWS weather warnings, school closures, error flags |

## 3. Typography & 3-Size Body Scale

Load strictly **two web font families** via `LEDGER_FONTS_HEAD_TAGS` (`Newsreader` + `Inter`) and set `font-variant-numeric: tabular-nums` on `body` so temperatures, river CFS readings, dates, and schedules align cleanly without a third font.

```css
--ledger-serif: 'Newsreader', Georgia, 'Times New Roman', serif;
--ledger-sans: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
```

- **Display exempt scale**:
  - Masthead wordmark: `clamp(2.5rem, 5.2vw, 4.1rem)`, `Newsreader` 700, `line-height: 0.95`, `letter-spacing: -0.03em`.
  - Lead `<h1>`: `clamp(2rem, 3.4vw, 2.85rem)`, `Newsreader` 700, `line-height: 1.06`, `letter-spacing: -0.025em`.
- **Body scale (3 steps)**:
  - `--text-heading`: `1.375rem` (`22px`) for decks and `<h2>` section heads.
  - `--text-body`: `1rem` (`16px`) for all body paragraphs, lists, and event titles.
  - `--text-sm`: `0.875rem` (`14px`) for metadata, table headers, and nav controls (`>= 13px` above the fold).
- **Monospace exception**: `ui-monospace` (`--ledger-mono`) is reserved strictly for raw JSON `<pre>` payloads and literal source URLs inside `/admin`.

## 4. Structural Patterns & Motion

- **Double-rule 3-column masthead**: Left origin/volume metadata, centered `Newsreader` wordmark, right date and live weather summary, closed by `border-bottom: 4px double var(--ledger-ink)`.
- **Left-rule advisory bar**: Active weather/town notices sit directly beneath the masthead on `--ledger-surface` with `border-left: 4px solid var(--ledger-accent)` (or `var(--ledger-alert)` during active warnings).
- **Editorial column rules**: Separate front-page rails with `1px solid var(--ledger-rule)` and underline section headings with `1.5px solid var(--ledger-ink)` rather than wrapping content inside nested `2px` boxes.
- **Accessible transitions**: Animate only explicit properties (`color`, `background-color`, `border-color`, `opacity`, `transform`) at `160ms cubic-bezier(0.22, 1, 0.36, 1)`—never `transition: all`. Always include `@media (prefers-reduced-motion: reduce)`.

## 5. Email Translation (`620px` Broadsheet HTML)

Email newsletters use `LEDGER_EMAIL_PALETTE` in `src/design/ledger-tokens.ts` and table-based `role="presentation"` markup (`max-width: 620px`, `#ecebe4` outer wash, `#fafaf8` paper card, `1px solid #c8c6be` border, `Georgia, "Times New Roman", serif` headings, system sans body, `#1d4d3c` hemlock highlights, and `#f0efe9` tinted footer), paired with clean Markdown and plain-text outputs.

## 6. Surface Implementation Map

| Surface | Route / Module | Design Implementation |
| --- | --- | --- |
| Public Town Front Page & Calendar | `/whats-on` ([`src/render/whats-on.ts`](./src/render/whats-on.ts)) | River Notebook, credited Instagram photos, covered bridge fallback, local conditions, [month grid and agenda](./src/render/month-calendar.ts), source filters |
| Weekly Email Newsletter | [`src/calendar/newsletter.ts`](./src/calendar/newsletter.ts) | 620px table email with the Market palette, selected stories, credited photos and approved events |
| Pressroom Admin & Login | `/admin` ([`src/render/admin.ts`](./src/render/admin.ts)) | Market masthead, current edition with a separate searchable archive, weekly note and suggested events with live preview, separate diagnostics |
| E-Ink Preview Stage | `/dispatch?frame=1` ([`src/render/styles.ts`](./src/render/styles.ts), [`src/render/archetypes.ts`](./src/render/archetypes.ts)) | River Notebook controls surrounding the monochrome `.screen` with compass masthead |
| Design Mockup Gallery | `/mockups` ([`src/mockups/`](./src/mockups/)) | Reference edition `/mockups/the-cornwall-ledger` powered by `ledger-tokens.ts`, plus 9 exploratory alternatives |
