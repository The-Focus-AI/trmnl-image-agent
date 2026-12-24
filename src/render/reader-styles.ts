// All destinations share /whats-on. Native fragment navigation keeps the
// scanned item open on reload and preserves the browser's back button.
const focusedShell = '.ledger-shell:has(:is(.reader, .calendar-section, .ledger-desk-block):target)';

export const READER_STYLES = `
  .reader, .reader-only, .reader-navigation, .forecast-period, .calendar-filters > summary { display: none; }
  .reader { font-size: var(--text-body); line-height: 1.67; }
  .reader > p { margin-top: 15px; }
  .reader .ledger-figure { width: fit-content; max-width: 94%; margin-block: 36px 32px; transform: rotate(-1.6deg); }
  .reader .ledger-figure img { max-height: min(64vh, 485px); width: auto; max-width: 100%; object-fit: contain; }
  .reader > h1::after, .reader-only > h1::after {
    content: ''; display: block; height: 7px; margin-block: 7px 12px; width: 33%;
    border-top: 3px solid var(--ledger-accent); border-radius: 55% 60% 0 0; transform: rotate(-1deg);
  }
  .reader-only h2 { font-size: var(--text-heading); margin: 22px 0 10px; }
  .reader-only p { margin-bottom: 14px; }
  .reader-only .day-length { margin-top: 24px; }
  .reader-only .weather-now { margin-top: 20px; border-block: 1px solid var(--ledger-rule); }
  /* Keep the masthead visible when the browser jumps to a fragment. */
  :is(.reader, .calendar-section, .ledger-desk-block):target {
    scroll-margin-top: 100vh;
    overflow-wrap: anywhere;
  }
  ${focusedShell} { --sheet: 48rem; }
  ${focusedShell} :is(.ledger-nav, .ledger-masthead > [href="/"], .footer-note),
  .ledger-shell:has(.reader:target, #calendar:target) :is(.ledger-front, .ledger-alert),
  .ledger-shell:has(.reader:target, .ledger-desk-block:target) .calendar-section { display: none; }
  ${focusedShell} .ledger-masthead { display: flex; padding: 18px 0; gap: 12px; }
  ${focusedShell} .ledger-wordmark { width: clamp(132px, 41vw, 198px); }
  ${focusedShell} .edition-back { display: inline-flex; align-items: center; gap: 5px; min-height: 44px; font-size: clamp(12px, 3vw, 15px); }
  .reader-date { font-family: var(--mono); text-transform: uppercase; }
  .reader:target, .calendar-section:target, .ledger-front:has(.ledger-desk-block:target) {
    display: block;
    margin: 26px 0 0;
    padding: 0;
    border: none;
  }
  :target > .reader-only { display: block; }
  .reader h1, .reader-only h1 {
    font: 700 var(--text-title)/1.05 var(--font-display);
    letter-spacing: var(--tracking);
    text-wrap: balance;
    margin: 0;
  }
  .reader-date, .reader-source {
    display: block;
    margin: 10px 0 0;
    font-size: var(--text-sm);
    color: var(--ledger-muted);
  }
  .reader .ledger-deck {
    margin: 22px 0 14px;
    color: var(--ledger-ink);
    text-wrap: pretty;
  }
  .reader p { max-width: 65ch; }
  .reader-source a, .reader nav a, .reader-navigation a {
    display: inline-flex;
    min-height: 44px;
    align-items: center;
    gap: 4px;
    color: var(--ledger-accent);
    font-size: var(--text-sm);
    font-weight: 600;
    text-underline-offset: 3px;
  }
  .reader-source a {
    max-width: 100%;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    padding: 8px 0;
    text-decoration: none;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }
  .reader-source a > span:first-child { text-decoration: underline; }
  .reader-source a > span:last-child { color: var(--ledger-muted); font-weight: 400; }
  .reader-source [aria-hidden], .read-more [aria-hidden] { display: inline-block; }
  @media (prefers-reduced-motion: no-preference) {
    .reader-source [aria-hidden], .calendar-filters.pointer-toggle .filter-mark::after {
      transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .reader-source a:active:not(:focus-visible) [aria-hidden] { transform: translate(2px, -2px); }
  }
  @media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) {
    .read-more [aria-hidden] { transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1); }
    .read-more:hover:not(:focus-visible) [aria-hidden] { transform: translateX(2px); }
  }
  @media (prefers-reduced-motion: reduce) {
    .reader-source [aria-hidden], .read-more [aria-hidden], .filter-mark { opacity: .85; transition-property: opacity; }
    .reader-source a:active [aria-hidden], .calendar-filters[open] .filter-mark { opacity: 1; }
    @media (hover: hover) and (pointer: fine) {
      .read-more:hover [aria-hidden] { opacity: 1; }
    }
  }
  .reader-briefs { margin-top: 22px; }
  .reader-briefs h2 { font-size: var(--text-heading); margin-bottom: 0; line-height: 1.2; }
  .reader-briefs a {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 14px;
    padding: 13px 0;
    color: var(--ledger-accent);
    font-weight: 500;
    line-height: 1.4;
    text-decoration: none;
  }
  .reader-briefs a + a { border-top: 1px solid var(--ledger-rule); }
  .reader-briefs a::after { content: '→'; }
  .reader-briefs a:hover { text-decoration: underline; }
  .reader nav, .ledger-shell:has(#calendar:target, .ledger-desk-block:target) .reader-navigation {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0 14px;
    padding-top: 8px;
    border-top: 1px solid var(--ledger-ink);
  }
  .reader-navigation, .reader > p + nav { margin-top: 22px; }
  .ledger-shell:has(#calendar:target) .reader-navigation [href="#calendar"],
  .ledger-shell:has(#weather:target) .reader-navigation [href="#weather"] { display: none; }

  /* The schedule comes first on the sign's calendar link. */
  #calendar:target .calendar-heading h2,
  #calendar:target:has(#filter-status:not(:empty)) .posted-events,
  #calendar:target :is(.event-meta, .event-cta) { display: none; }
  #calendar:target .calendar-heading { margin-top: 12px; }
  #calendar:target .calendar-filters { margin: 12px 0; }
  #calendar:target .posted-events { margin-top: 26px; }
  #calendar:target .calendar-filters > summary {
    display: flex;
    align-items: center;
    min-height: 48px;
    gap: 10px;
    cursor: pointer;
    color: var(--ledger-accent);
    font-size: var(--text-sm);
    font-weight: 600;
    list-style: none;
  }
  .calendar-filters summary::-webkit-details-marker { display: none; }
  .filter-mark { display: grid; place-items: center; margin-left: auto; }
  .filter-mark::before, .filter-mark::after { content: ''; grid-area: 1 / 1; }
  .filter-mark::before { width: 14px; border-top: 2px solid; }
  .filter-mark::after { height: 14px; border-left: 2px solid; transform: scaleY(1); transition-property: none; }
  .calendar-filters[open] .filter-mark::after { transform: scaleY(0); }
  #filter-status { font-weight: 400; color: var(--ledger-muted); }
  #calendar:target .search-input { width: 100%; min-width: 0; font-size: var(--text-body); }
  #calendar:target .seven-day-strip { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  #calendar:target .day-chip { padding-inline: 2px; }
  #calendar:target .event-card {
    grid-template-columns: 60px minmax(0, 1fr);
    gap: 14px;
    padding: 18px 0;
  }
  #calendar:target .event-date-col { display: flex; flex-direction: column-reverse; }
  #calendar:target .event-date-day { margin: 0 0 2px; line-height: 1.2; }
  #calendar:target .event-title a::after { content: ' ↗'; color: var(--ledger-accent); font: 600 var(--text-sm) var(--font-sans); }
  #calendar:target .event-where-when { margin: 0; color: var(--ledger-accent); }
  #calendar:target .event-summary { margin-top: 6px; line-height: 1.45; }

  /* The valley desk has a separate, focused view for each sign. */
  .ledger-front:has(.ledger-desk-block:target) :is(.ledger-lead, .around-town, .ledger-briefs-row),
  .ledger-rail:has(:target) .ledger-desk-block:not(:target, .river-level),
  .ledger-rail:has(#almanac:target) .river-level,
  .ledger-desk-block:target > :is(h3, .ledger-desk-stat, .field-icon, .ledger-desk-note) { display: none; }
  .ledger-rail:has(:target) { display: block; }
  .ledger-rail:has(#weather:target) .river-level time { display: block; }
  .ledger-rail:has(:target), .ledger-rail:has(:target) .ledger-desk-block {
    border: none;
    padding: 0;
    margin: 0;
    background: none;
  }
  .weather-now { display: flex; align-items: center; gap: 16px; padding: 20px 0; }
  .weather-now svg { flex: none; }
  .weather-now strong, #weather:target .forecast-period strong {
    display: block;
    font: 700 var(--text-heading)/1.25 var(--font-display);
  }
  #weather:target .forecast-period, .ledger-rail:has(#weather:target) .river-level {
    display: block;
    margin: 0;
    padding: 16px 0;
    border-top: 1px solid var(--ledger-rule);
  }

`;
