// All destinations share /whats-on. Native fragment navigation keeps the
// scanned item open on reload and preserves the browser's back button.
const focusedShell = '.ledger-shell:has(:is(.reader, .calendar-section, #almanac, #field-notes):target)';

export const READER_STYLES = `
  .reader, .reader-only, .reader-navigation, .calendar-filters > summary { display: none; }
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
  /* Keep the masthead visible when the browser jumps to a fragment. */
  :is(.reader, .calendar-section, #almanac):target {
    scroll-margin-top: 100vh;
    overflow-wrap: anywhere;
  }
  ${focusedShell} { --sheet: 48rem; }
  ${focusedShell} :is(.ledger-nav, .ledger-masthead > [href="/"], .footer-note),
  ${focusedShell} .ledger-front,
  .ledger-shell:has(.reader:target:not(#weather), #calendar:target) .ledger-alert,
  .ledger-shell:has(.reader:target, #almanac:target, #field-notes:target) .calendar-section { display: none; }
  ${focusedShell} .ledger-masthead { display: flex; padding: 18px 0; gap: 12px; }
  ${focusedShell} .ledger-wordmark { width: clamp(132px, 41vw, 198px); }
  ${focusedShell} .edition-back { display: inline-flex; align-items: center; gap: 5px; min-height: 44px; font-size: clamp(12px, 3vw, 15px); }
  .reader-date { font-family: var(--mono); text-transform: uppercase; }
  .reader:target, .calendar-section:target, #weather:has(#almanac:target, #field-notes:target) {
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
  .reader nav, .ledger-shell:has(#calendar:target, #weather:target, #almanac:target, #field-notes:target) .reader-navigation {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0 14px;
    padding-top: 8px;
    border-top: 1px solid var(--ledger-ink);
  }
  .reader-navigation, .reader > p + nav { margin-top: 22px; }
  .ledger-shell:has(#calendar:target) .reader-navigation [href="#calendar"],
  .ledger-shell:has(#weather:target, #almanac:target) .reader-navigation [href="#weather"] { display: none; }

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

  .archive-note {
    display: flex; flex-wrap: wrap; gap: 4px 16px; border-block: 1px solid var(--ledger-rule);
    font-size: var(--text-sm); margin: 12px 0 20px; padding: 12px 0; color: var(--ledger-muted);
  }
  .archive-note a { color: var(--ledger-accent); font-weight: 600; }
  .field-jump { display: inline-block; padding: 6px 0; font-weight: 600; }
  #field-notes { scroll-margin-top: 1rem; overflow-wrap: anywhere; }
  .field-row { padding: 16px 0; border-top: 1px solid var(--ledger-rule); line-height: 1.5; }
  .field-row p { margin: 6px 0; }
  .field-row a { font-weight: 600; text-underline-offset: 3px; }
  .field-row > a, .field-date, .field-row li time { font-size: var(--text-sm); }
  .field-date, .field-row li time { color: var(--ledger-muted); }
  .field-date { font-family: var(--mono); text-transform: uppercase; margin-bottom: 5px; }
  .field-row summary { cursor: pointer; font-weight: 600; color: var(--ledger-accent); }
  .field-row ul { list-style: none; padding: 0; margin: 6px 0 0; }
  .field-row li { display: flex; align-items: baseline; flex-wrap: wrap; gap: 0 1rem; justify-content: space-between; padding: 8px 0; }
  /* Both printed destinations open the same weather page. */
  .weather-source {
    display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 14px;
    font-size: var(--text-sm); color: var(--ledger-muted);
  }
  .weather-source time { margin: 0; }
  #weather a { color: var(--ledger-accent); }
  .weather-now { display: flex; align-items: center; gap: 16px; padding: 18px 0; line-height: 1.5; }
  .weather-now svg { flex: none; width: 54px; height: 54px; color: var(--ledger-accent); }
  .weather-now strong { display: block; font: 700 var(--text-heading)/1.25 var(--font-display); text-wrap: balance; }
  .weather-now strong span, .ledger-desk-note span { display: inline-block; }
  .river-level strong span::before { content: "· "; }
  #weather > .weather-now:not(.river-level) strong { font-size: var(--text-section); }
  #almanac { display: grid; grid-template-columns: 1.55fr 1fr; gap: 16px; border-block: 1px solid var(--ledger-rule); }
  #almanac .weather-now { font-size: var(--text-sm); }
  #almanac strong { font-size: var(--text-deck); }
  #weather h2 { padding-block: 18px 10px; margin-top: 12px; border-top: 2px solid var(--ledger-ink); }
  .forecast-period {
    display: grid; grid-template-columns: 9rem 1fr; gap: 16px;
    padding: 14px 0; border-top: 1px solid var(--ledger-rule); line-height: 1.5;
  }
  #weather h3 { font-size: var(--text-deck); line-height: 1.3; }
  #weather > p { margin-top: 6px; }
  @media (max-width: 690px) {
    #almanac, .forecast-period { display: block; }
    #weather > .weather-now:not(.river-level) strong { font-size: clamp(1.35rem, 6vw, 1.8rem); }
    #almanac strong { font-size: 1rem; }
    .river-level strong span { display: block; }
    .river-level strong span::before { content: none; }
    .weather-now .weather-source { margin-top: 5px; }
    #almanac .weather-now + .weather-now { border-top: 1px solid var(--ledger-rule); }
    .weather-now { gap: 12px; padding: 14px 0; }
    .weather-now svg { width: 40px; height: 40px; }
    .forecast-period h3 { margin-bottom: 4px; }
  }

`;
