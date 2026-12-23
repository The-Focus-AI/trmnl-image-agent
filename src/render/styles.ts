export const DISPATCH_STYLES = `
  @import url('https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700;800&family=Fraunces:opsz,wght@9..144,700;9..144,800;9..144,900&family=IBM+Plex+Mono:wght@600;700&family=IBM+Plex+Sans:wght@500;600;700&display=swap');

  :root {
    --ink: #000000;
    --paper: #ffffff;
    --font-display: 'Fraunces', Georgia, serif;
    --font-cond: 'Barlow Condensed', 'Arial Narrow', sans-serif;
    --font-sans: 'IBM Plex Sans', -apple-system, BlinkMacSystemFont, sans-serif;
    --font-mono: 'IBM Plex Mono', ui-monospace, SFMono-Regular, monospace;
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

  /* Only the preview scrolls. The raw poster stays at 800×480. */
  html:has(body.preview-mode) {
    width: auto;
    height: auto;
    overflow: auto;
  }

  body.preview-mode {
    width: 100vw;
    min-height: 100vh;
    height: auto;
    overflow: auto;
    background: #fafaf8;
    color: #111214;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-start;
    padding: 28px 20px 48px;
    gap: 18px;
    font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
    font-variant-numeric: tabular-nums;
  }

  .preview-header {
    display: none;
  }

  body.preview-mode .preview-header {
    width: 100%;
    max-width: 920px;
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 16px;
    padding-bottom: 14px;
    border-bottom: 4px double #111214;
  }

  .preview-wordmark {
    font-family: 'Newsreader', Georgia, serif;
    font-size: 32px;
    font-weight: 700;
    letter-spacing: -0.025em;
    line-height: 1;
    color: #111214;
  }

  .preview-subtitle {
    font-size: 13.5px;
    color: #50545a;
  }

  .preview-toolbar {
    display: none;
  }

  body.preview-mode .preview-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 10px;
    max-width: 920px;
    font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
    font-size: 13px;
    color: #111214;
  }

  .preview-group {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    background: #f0efe9;
    padding: 5px 10px;
    border-radius: 6px;
    border: 1px solid #c8c6be;
  }

  .preview-group span {
    color: #50545a;
    font-size: 13px;
    font-weight: 600;
    margin-right: 4px;
  }

  .preview-link {
    color: #111214;
    text-decoration: none;
    padding: 4px 10px;
    border-radius: 4px;
    font-weight: 500;
    transition: background-color 160ms cubic-bezier(0.22, 1, 0.36, 1), color 160ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .preview-link:hover {
    background: #e5e3da;
  }

  .preview-link.active {
    background: #1d4d3c;
    color: #ffffff;
    font-weight: 600;
  }

  body.preview-mode .device-bezel {
    padding: 22px 24px 24px;
    background: #ffffff;
    border-radius: 10px;
    box-shadow: 0 18px 42px rgba(17, 18, 20, 0.08);
    border: 1px solid #c8c6be;
  }

  /* Optional 1-bit monochrome quantization preview filter (ONLY in desktop preview) */
  body.preview-mode.eink-sim .screen {
    filter: url(#trmnl-1bit-threshold);
    outline: 1px solid #c8c6be;
  }

  .device-caption {
    display: none;
  }

  body.preview-mode .device-caption {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    margin-top: 12px;
    padding-top: 10px;
    border-top: 1px solid #c8c6be;
    font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
    font-size: 13px;
    color: #50545a;
  }

  @media (prefers-reduced-motion: reduce) {
    body.preview-mode *, body.preview-mode *::before, body.preview-mode *::after {
      transition-duration: 0.01ms !important;
    }
  }

  .preview-viewport {
    width: 800px;
    aspect-ratio: 5 / 3;
    overflow: hidden;
  }
  .preview-viewport .screen { transform-origin: top left; }
  @media (max-width: 900px) {
    body.preview-mode { width: 100%; padding: 20px 12px 36px; gap: 14px; }
    body.preview-mode .preview-header { flex-wrap: wrap; gap: 6px; }
    body.preview-mode .preview-wordmark { font-size: clamp(24px, 7vw, 32px); }
    body.preview-mode .device-bezel { width: min(100%, 818px); padding: 8px; }
    .preview-viewport { width: 100%; }
    body.preview-mode .device-caption { display: none; }
    body.preview-mode .preview-toolbar { order: 1; width: 100%; }
    .preview-group { width: 100%; gap: 4px; padding: 6px; }
    .preview-link { padding: 9px; }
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
    font-variant-numeric: normal;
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

  .brand-title {
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 25px;
    letter-spacing: -0.01em;
    line-height: 1.2;
    white-space: nowrap;
    text-transform: uppercase;
  }

  .top-meta {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .top-date {
    white-space: nowrap;
    font-family: var(--font-cond);
    font-weight: 800;
    font-size: 18px;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  .weather-pill {
    background: #000000;
    color: #ffffff;
    font-family: var(--font-cond);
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
    font-family: var(--font-cond);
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
    font-family: var(--font-cond);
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
    font-weight: 900;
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
    font: 800 16px/1.1 var(--font-cond);
    letter-spacing: 0.07em;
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
    font: 800 76px/1.2 var(--font-cond);
    letter-spacing: -0.02em;
  }

  .sky-report {
    align-self: stretch;
    gap: 3px;
    font: 700 16px/1.2 var(--font-mono);
  }

  .sky-report h1 {
    font: 800 1.65em/1.15 var(--font-cond);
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
    font: 700 16px/1.2 var(--font-mono);
  }

  .river-report strong { font: 800 36px/1.15 var(--font-cond); }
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
    font: 700 14px/1.2 var(--font-mono);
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
  .bulletin-event p { font-family: var(--font-mono); font-weight: 600; }
  .town-lead:last-child { border-bottom: none; }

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
    font: 700 16px/1.2 var(--font-mono);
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
    font: 700 14px/1.2 var(--font-mono);
  }

  .calendar-heading h1, .advisory {
    font: 800 20px/1.2 var(--font-cond);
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
  .events p { font-family: var(--font-mono); font-weight: 600; margin-top: 3px; }
  .event-date {
    border: 3px solid #000;
    text-align: center;
    padding: 6px;
    font: 800 1.15em/1.2 var(--font-cond);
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
    font: 700 14px/1.2 var(--font-mono);
  }
  .readings > div + div { border-left: 2px solid #000; padding-left: 12px; }
  .readings strong { display: block; font: 800 23px/1.2 var(--font-cond); }
`;
