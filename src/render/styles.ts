import { DISPLAY_TYPE, PAPER_TYPE } from './notebook.js';

export const DISPATCH_STYLES = `
  ${DISPLAY_TYPE}

  :root {
    --ink: #000000;
    --paper: #ffffff;
  }

  * {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
  }

  html, body {
    width: 800px;
    height: 480px;
    overflow: hidden;
    background: var(--paper);
    color: var(--ink);
    font-family: var(--font-sans);
    -webkit-font-smoothing: antialiased;
    text-rendering: geometricPrecision;
  }

  /* =========================================================================
     CORE 800x480 ROOM-READABLE POSTER CANVAS
     Minimum font floor: 14px bold tags | 17-20px body | 23-76px headlines & heroes
     ========================================================================= */
  .screen {
    width: 800px;
    height: 480px;
    background: #ffffff;
    color: #000000;
    overflow: hidden;
    position: relative;
    font-family: var(--font-sans);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
    padding: 16px 22px;
    display: flex;
    flex-direction: column;
  }

  .hazard-stripe {
    background: repeating-linear-gradient(
      -45deg,
      #000000,
      #000000 10px,
      #ffffff 10px,
      #ffffff 20px
    );
  }

  /* Persistent Top Masthead Strip across Cards 1-4 */
  .top-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-bottom: 10px;
    border-bottom: 3.5px solid #000000;
    flex-shrink: 0;
    gap: 12px;
  }

  .brand-lockup {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .brand-title { width: 380px; }
  .brand-title svg { display: block; width: 100%; height: auto; }

  .top-meta {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .top-date {
    white-space: nowrap;
    font-family: var(--font-sans);
    font-weight: 800;
    font-size: 18px;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  .weather-pill {
    background: #000000;
    color: #ffffff;
    font-family: var(--font-sans);
    font-weight: 800;
    font-size: 16px;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    padding: 3px 8px;
    line-height: 1.2;
    text-wrap: balance;
    text-align: center;
  }

  /* High-Contrast Tags */
  .tag-inv {
    display: inline-block;
    background: #000000;
    color: #ffffff;
    font-family: var(--font-sans);
    font-weight: 800;
    font-size: 14px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    padding: 2px 8px;
    line-height: 1.2;
    max-width: 100%;
  }

  .tag-outline {
    display: inline-block;
    border: 2px solid #000000;
    background: #ffffff;
    color: #000000;
    font-family: var(--font-sans);
    font-weight: 800;
    font-size: 14px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    padding: 1.5px 8px;
    line-height: 1.2;
    max-width: 100%;
  }

  /* Each text area can use all its available lines. Headings scale with
     their own block when a longer story needs a little more room. */
  [data-fit] {
    min-height: 0;
    min-width: 0;
    display: flex;
    flex-direction: column;
    justify-content: safe center;
  }

  [data-fit] > * { flex: none; }
  .screen [hidden] { display: none; }
  .screen h1, .screen h2 {
    font-family: var(--font-display);
    font-weight: 800;
    text-wrap: balance;
    line-height: 1.2;
    letter-spacing: -0.01em;
  }

  .screen p { line-height: 1.23; font-weight: 500; text-wrap: pretty; }
  .screen h1 { font-size: 1.9em; }
  .screen h2 { font-size: 1.3em; font-weight: 800; }
  .screen a { color: inherit; text-decoration: none; }
  .screen a:hover, .screen a:focus-visible { text-decoration: underline; }
  .with-scan, .forecast-curve {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 123px;
    grid-template-rows: minmax(0, 1fr);
    flex: 1;
    min-height: 0;
    gap: 18px;
  }
  .lead-copy { gap: 6px; }
  .scan-link {
    display: block;
    align-self: center;
    width: 123px;
    text-align: center;
    text-transform: uppercase;
    font: 800 14px/1.1 var(--font-sans);
    letter-spacing: .025em;
  }
  .scan-link svg { display: block; width: 123px; height: 123px; shape-rendering: crispEdges; }

  /* Sky & River */
  .conditions {
    display: grid;
    grid-template-columns: 74px auto minmax(0, 1fr) 250px;
    gap: 14px;
    align-items: center;
    margin-top: 10px;
    flex: 0 0 132px;
    grid-template-rows: 132px;
  }

  .temperature {
    font: 800 76px/1.2 var(--font-sans);
    letter-spacing: -0.02em;
  }

  .sky-report {
    align-self: stretch;
    gap: 3px;
    font: 700 16px/1.2 var(--font-sans);
  }

  .sky-report h1 {
    font: 800 1.65em/1.15 var(--font-sans);
    text-transform: uppercase;
  }

  .river-report {
    align-self: stretch;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: space-between;
    border: 3px solid #000;
    padding: 8px 12px;
    font: 700 16px/1.2 var(--font-sans);
  }

  .river-report strong { font: 800 36px/1.15 var(--font-sans); }
  .forecast-curve { align-items: center; }
  .outlook {
    flex: 0 0 64px;
    border-top: 3px solid #000;
    padding-top: 5px;
    font-size: 18px;
  }
  .outlook p { font-weight: 600; }

  /* Town Bulletin and Almanac */
  .story-meta {
    display: flex;
    align-items: center;
    gap: 10px;
    font: 700 14px/1.2 var(--font-sans);
  }

  .town-lead {
    padding: 8px 0 12px;
    border-bottom: 3px solid #000;
    font-size: 20px;
  }

  .bulletins, .almanac-notes {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    margin-top: 12px;
  }

  .bulletins { flex: 0 0 180px; margin-inline: -12px; }
  .bulletins article { padding-inline: 12px; }
  .bulletins article + article { border-left: 3px solid #000; }
  .bulletins article.bulletin-event { font-size: 20px; gap: 8px; }
  .bulletin-event .tag-inv { font-size: 16px; }
  .bulletin-event p { font-family: var(--font-sans); font-weight: 600; }
  .town-lead:last-of-type { border-bottom: none; }

  .bulletins article, .almanac-notes article {
    justify-content: flex-start;
    font-size: 17px;
    gap: 5px;
  }

  .celestial {
    display: grid;
    grid-template-columns: 116px minmax(0, 1fr) 208px 123px;
    align-items: center;
    gap: 14px;
    flex: 0 0 162px;
    margin-top: 12px;
    padding: 6px 10px;
    border: 3px solid #000;
    font: 700 16px/1.2 var(--font-sans);
  }

  .celestial h1 { margin-block: 5px; font-size: 25px; }
  .daylight { border-left: 3px solid #000; padding-left: 12px; font-size: 16px; }
  .daylight > div { display: flex; justify-content: space-between; }
  .daylight > div + div { margin-top: 6px; }
  .daylight > div:last-child { border-top: 2px solid #000; padding-top: 5px; font-size: 16px; }

  .almanac-notes { flex: 1; min-height: 0; gap: 16px; }
  .almanac-notes article { border: 3px solid #000; padding: 9px 13px; font-size: 18px; }
  .almanac-notes .story-meta { justify-content: space-between; font-size: 15px; }

  /* Coming Up */
  .calendar-heading, .advisory {
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: #000;
    color: #fff;
    padding: 6px 12px;
    margin-top: 10px;
    font: 700 14px/1.2 var(--font-sans);
  }

  .calendar-heading h1, .advisory {
    font: 800 20px/1.2 var(--font-sans);
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .calendar-body { gap: 10px; }
  .events {
    margin-top: 4px;
    flex: 1;
    min-height: 0;
    display: grid;
    grid-auto-rows: minmax(0, 1fr);
  }

  .events article {
    display: grid;
    grid-template-columns: 132px minmax(0, 1fr);
    align-items: safe center;
    padding-block: 4px;
    gap: 16px;
    font-size: 18px;
  }

  .events article + article { border-top: 3px solid #000; }
  .events h2 { font-size: 1.35em; text-wrap: pretty; }
  .events p { font-family: var(--font-sans); font-weight: 600; margin-top: 3px; }
  .event-date {
    border: 3px solid #000;
    text-align: center;
    padding: 6px;
    font: 800 1.15em/1.2 var(--font-sans);
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  /* Special Poster */
  .card-poster { padding: 0 22px; }
  .hazard-stripe { flex: 0 0 14px; margin: 0 -22px; }
  .card-poster .top-bar { margin-top: 10px; padding-bottom: 7px; }
  .card-poster .top-date { font-size: 16px; white-space: normal; text-align: right; }
  .advisory { display: block; text-wrap: balance; }
  .special-lead { font-size: 20px; padding: 8px 0; }
  .special-lead h1 { font-size: 2.1em; }
  .special-lead p:first-of-type { font-weight: 700; }
  .readings {
    border: 3px solid #000;
    padding: 8px 12px;
    margin-bottom: 10px;
    display: grid;
    grid-template-columns: 1.25fr 1.15fr 1fr;
    gap: 12px;
    font: 700 14px/1.2 var(--font-sans);
  }
  .readings > div + div { border-left: 2px solid #000; padding-left: 12px; }
  .readings strong { display: block; font: 800 23px/1.2 var(--font-sans); }

  /* Reclaim the outer margins for a two-line notice. The chart and QR
     retain their native sizes, including on the 1-bit simulator. */
  .screen:has(.market-notice):not(.card-poster) { padding-block: 9px 0; }
  .screen:has(.market-notice) .top-bar { padding-bottom: 5px; }
  .card-sky:has(.market-notice) .conditions { margin-top: 6px; }
  .card-poster:has(.market-notice) .hazard-stripe { flex-basis: 8px; }
  .card-poster:has(.market-notice) .readings { margin-bottom: 6px; }
  .screen .market-notice {
    flex: 0 0 36px;
    display: flex;
    align-items: center;
    justify-content: center;
    margin: 5px -22px 0;
    padding-inline: 22px;
    gap: 14px;
    background: #000;
    color: #fff;
  }
  .market-notice strong {
    flex: none;
    padding-right: 14px;
    border-right: 3px solid;
    font: 800 14px/1.25 var(--font-sans);
    text-transform: uppercase;
    letter-spacing: .06em;
  }
  .market-notice span {
    display: flex;
    flex-direction: column;
    justify-content: safe center;
    height: 34px;
    overflow: hidden;
    font: 800 20px/1.1 var(--font-sans);
    text-wrap: balance;
  }
`;

// Injected only on /dispatch?frame=1. Do not apply notebook styling to the
// poster itself: the simulator and raw TRMNL render share the same artwork.
export const PREVIEW_STYLES = `
  ${PAPER_TYPE}
  html:has(.preview-mode) {
    width: auto;
    height: auto;
    overflow: auto;
  }

  body.preview-mode {
    width: 100%;
    height: auto;
    min-height: 100vh;
    overflow: visible;
    padding: 32px 32px 44px;
    display: grid;
    grid-template-columns: minmax(0, 838px) 246px;
    grid-template-areas: "header header" "print toolbar" "footer footer";
    gap: 32px 40px;
    place-content: start center;
    align-items: start;
    background: var(--ledger-bg);
    color: var(--ledger-ink);
    font-family: var(--font-sans);
    font-variant-numeric: tabular-nums;
  }

  .preview-header, .preview-footer, .device-caption {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px 22px;
    flex-wrap: wrap;
  }

  .preview-header {
    grid-area: header;
    padding-bottom: 16px;
    border-bottom: 1px solid var(--ledger-ink);
  }

  .preview-wordmark { width: clamp(150px, 24vw, 220px); color: inherit; }
  .preview-wordmark svg { display: block; width: 100%; height: auto; }
  .preview-subtitle {
    color: var(--ledger-accent);
    font: 800 var(--text-deck)/1.2 var(--font-sans);
    text-transform: uppercase;
    text-align: right;
  }
  .preview-subtitle span {
    display: block;
    margin-top: 6px;
    font: 400 var(--text-sm)/1.2 var(--mono);
    color: var(--ledger-muted);
  }
  .preview-toolbar {
    grid-area: toolbar;
    display: grid;
    gap: 18px;
    font-size: 16px;
  }

  .preview-group {
    display: grid;
    gap: 4px;
  }

  .preview-group h2 {
    grid-column: 1 / -1;
    font: 800 var(--text-deck)/1.2 var(--font-sans);
    text-transform: uppercase;
    letter-spacing: var(--tracking);
    color: var(--ledger-accent);
    margin-bottom: 5px;
  }

  .dayparts { grid-template-columns: 1fr 1fr; }

  .preview-toolbar a {
    display: flex;
    align-items: center;
    min-height: 42px;
    gap: 8px;
    padding: 8px 12px;
    text-decoration: none;
    color: inherit;
    font-weight: 600;
    border-radius: 3px;
    transition: background-color 160ms cubic-bezier(.22, 1, .36, 1), color 160ms cubic-bezier(.22, 1, .36, 1);
  }

  .preview-link { background-color: #ffffff58; }
  .preview-toolbar a:hover { background-color: #203dbb15; }
  .preview-toolbar [aria-current] { background: var(--ledger-accent); color: #fff; }
  .preview-mode a:focus-visible { outline: 3px solid var(--ledger-accent); outline-offset: 2px; }

  .preview-toolbar .preview-sim {
    justify-content: space-between;
    border-block: 1px solid var(--ledger-rule);
    padding-block: 12px;
  }
  .preview-sim span { color: var(--ledger-accent); }
  .preview-sim span::before {
    content: "";
    display: inline-block;
    width: .6em;
    height: .6em;
    border: 1px solid currentColor;
    border-radius: 50%;
    margin-right: .4em;
  }
  .eink-sim .preview-sim span::before { background: currentColor; }
  .preview-toolbar .preview-raw { color: var(--ledger-accent); justify-content: space-between; }

  .device-bezel {
    grid-area: print;
    position: relative;
    padding: 18px 18px 10px;
    border: 1px solid #1e161926;
    background: var(--print);
    box-shadow: 0 2px 3px #1e161929, 0 12px 24px #1e16191a;
  }

  .device-bezel::before {
    content: "";
    position: absolute;
    width: 30%;
    height: clamp(15px, 3vw, 28px);
    left: 35%;
    top: -3px;
    transform: translateY(-50%) rotate(-1.8deg);
    background: var(--tape);
    pointer-events: none;
  }

  .preview-viewport {
    width: 100%;
    aspect-ratio: 5 / 3;
    overflow: hidden;
    outline: 1px solid #1e161926;
  }
  .preview-viewport .screen { transform-origin: top left; }
  .eink-sim .screen { filter: url(#trmnl-1bit-threshold); }

  .device-caption {
    padding-top: 10px;
    font-size: 14px;
    color: var(--ledger-muted);
  }
  .device-caption span:first-child {
    font: 400 var(--text-caption)/1.3 var(--mono);
    text-transform: uppercase;
  }

  .preview-footer {
    grid-area: footer;
    padding-top: 12px;
    border-top: 1px solid var(--ledger-rule);
    color: var(--ledger-muted);
    font-size: 14px;
  }
  .preview-footer nav { display: flex; flex-wrap: wrap; gap: 0 20px; }
  .preview-footer a { color: var(--ledger-ink); text-underline-offset: 4px; padding-block: 8px; font-weight: 600; }
  .preview-footer a:hover { color: var(--ledger-accent); }

  @media (max-width: 1187px) {
    body.preview-mode {
      grid-template-columns: minmax(0, 838px);
      grid-template-areas: "header" "print" "toolbar" "footer";
    }
    .preview-toolbar { grid-template-columns: 1fr 1fr; }
    .preview-group:first-child { grid-row: span 3; }
  }

  @media (max-width: 650px) {
    body.preview-mode { padding: 18px 16px 28px; row-gap: 20px; }
    .preview-header { gap: 8px; padding-bottom: 10px; }
    .preview-subtitle { font-size: 12px; }
    .preview-subtitle span { font-size: 12px; }
    .device-bezel { padding: 7px; }
    .device-caption { gap: 4px; padding-top: 7px; }
    .device-caption span:first-child { font-size: 13px; }
    .preview-toolbar { grid-template-columns: 1fr; gap: 14px; }
    .preview-toolbar a { min-height: 44px; }
    .preview-group h2 { font-size: var(--text-heading); }
  }

  @media (prefers-reduced-motion: reduce) {
    .preview-toolbar a { transition: none; }
  }
`;
