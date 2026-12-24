import { DISPLAY_TYPE, PAPER_TYPE } from './notebook.js';

export const NOTEBOOK_STYLES = `
  ${DISPLAY_TYPE}
  ${PAPER_TYPE}
  :root {
    --margin: max(20px, 3.4vw);
    --gutter: clamp(12px, 2.6vw, 32px);
    --sheet: 84rem;
  }
  *, *::before, *::after { box-sizing: border-box; }
  body {
    margin: 0;
    background: var(--ledger-bg);
    color: var(--ledger-ink);
    font: 400 1rem/1.55 var(--font-sans);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }
  [hidden], .hidden-event { display: none !important; }
  img, svg { max-width: 100%; display: block; }
  a { color: inherit; text-underline-offset: .19em; text-decoration-thickness: 1px; }
  a:hover { color: var(--ledger-accent); }
  a:focus-visible, button:focus-visible, summary:focus-visible, input:focus-visible {
    outline: 3px solid var(--ledger-accent); outline-offset: 4px;
  }
  button, input { font: inherit; color: inherit; }
  button { border: 0; background: transparent; padding: 0; cursor: pointer; }
  h1, h2, h3, p, figure { margin: 0; }
  h1, h2, h3 { font-family: var(--font-display); font-weight: 700; line-height: 1.12; letter-spacing: var(--tracking); text-wrap: balance; }
  h1 a, h3 a, .ledger-wordmark, .ledger-nav a { text-decoration: none; }
  h3 a:hover, .ledger-nav a:hover { text-decoration: underline; }
  p { max-width: 65ch; text-wrap: pretty; }
  .ledger-shell {
    position: relative;
    width: min(100%, var(--sheet));
    margin-inline: auto;
    padding: 0 var(--margin) 44px;
    min-height: 100vh;
  }
  .dispatch-ribbon {
    display: flex; align-items: center; justify-content: center; gap: .8em;
    background: var(--ledger-ink); color: var(--ledger-bg); padding: 13px 15px;
    font: 400 clamp(12px, 1vw, 15px)/1.4 var(--mono); text-transform: uppercase;
  }
  .dispatch-ribbon span::after { content: "·"; margin-left: .8em; }
  .ledger-masthead, .ledger-nav, .lead-action, .calendar-heading, .footer-note nav {
    display: flex; align-items: center;
  }
  .ledger-masthead { padding: 28px 0 23px; border-bottom: 1px solid var(--ledger-rule); justify-content: space-between; gap: clamp(15px, 2.6vw, 40px); }
  .ledger-wordmark { display: block; width: clamp(196px, 22vw, 298px); }
  .dispatch-wordmark { width: 100%; height: auto; }
  .ledger-nav, .ledger-masthead > [href="/"], .edition-back {
    font: 700 clamp(15px, 1.45vw, 21px)/1.25 var(--font-sans); text-transform: uppercase;
  }
  .ledger-nav { margin-left: auto; gap: inherit; }
  .ledger-nav a { padding-block: 10px; }
  .ledger-masthead > [href="/"], .edition-back { color: var(--ledger-accent); text-decoration: none; }
  .edition-back { display: none; }
  .ledger-masthead > [href="/"]:hover, .edition-back:hover { text-decoration: underline; }
  .ledger-alert, #expired-story {
    margin-top: 14px; background: #203dbb0a; color: var(--ledger-accent); font-weight: 600; font-size: var(--text-sm);
    border-left: 3px solid; padding: 9px 14px;
  }
  .ledger-lead {
    display: grid; align-items: center; grid-template-columns: minmax(0,1.1fr) minmax(0,1fr);
    gap: clamp(30px,5vw,80px); padding: clamp(40px, 4.8vw, 66px) 0 48px;
  }
  .lead-copy h1 { font-size: clamp(2.5rem, 4.8vw, 4rem); line-height: 1.05; letter-spacing: var(--tracking); text-wrap: balance; }
  .underline { width: min(50%, 224px); margin: .3em 10% 1.1em auto; color: var(--ledger-accent); }
  .ledger-deck { font-size: var(--text-deck); line-height: 1.46; font-weight: 500; }
  .lead-action { justify-content: space-between; margin-top: 20px; gap: 10px; }
  .pine { width: 26%; max-width: 135px; margin-block: -12px -21px; }
  .read-more { display: inline-block; font: 800 var(--text-deck)/1.25 var(--font-sans); text-transform: uppercase;
    color: var(--ledger-accent); text-decoration: none; }
  .read-more span { margin-left: 4px; }
  .read-more:hover { text-decoration: underline; }
  .ledger-figure {
    position: relative; margin-inline: auto;
    transform: rotate(-2.3deg); width: 96%;
    padding: clamp(8px, 1.1vw, 15px) clamp(8px, 1.1vw, 15px) 6px;
    background: var(--print); box-shadow: 1px 2px 2px #1e161921, 2px 7px 15px #1e16191d;
  }
  .ledger-figure::before {
    content: ''; position: absolute; z-index: 1; top: -10px; left: 30%; width: 40%; height: 32px;
    transform: rotate(5deg);
    background: var(--tape);
    clip-path: polygon(1% 0,99% 0,100% 16%,99% 38%,100% 58%,99% 82%,100% 100%,0 100%,1% 82%,0 65%,1% 48%,0 32%,1% 18%);
    pointer-events: none;
  }
  .print-image { display: block; }
  .ledger-figure img { width: 100%; height: auto; }
  .front-print .ledger-figure { width: fit-content; max-width: 96%; }
  .front-print .print-image img { max-height: 455px; width: auto; object-fit: contain; }
  .ledger-caption {
    display: flex; justify-content: space-between; gap: 10px; align-items: center; padding: 6px 4px 1px;
    font: 400 var(--text-caption)/1.4 var(--mono); text-transform: uppercase; color: var(--ledger-muted);
  }
  .ledger-caption a { text-decoration: none; color: var(--ledger-accent); }
  .ledger-caption a:hover { text-decoration: underline; }
  .ledger-caption time { flex: none; }
  .photo-heading { text-align: center; margin-top: 20px; font: 400 var(--text-caption)/1.4 var(--mono); text-transform: uppercase; }
  .ledger-briefs-row, .photo-row { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,230px),1fr)); gap: 32px; }
  .ledger-briefs-row { padding: 28px 0; border-top: 1px solid var(--ledger-rule); }
  .ledger-brief h3, .around-town h3 { font-size: var(--text-heading); }
  .ledger-brief p { margin-top: 9px; }
  .ledger-rail {
    display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); border-block: 1.5px solid;
    padding-block: 22px;
  }
  .ledger-desk-block { position: relative; padding: 0 18px; }
  .ledger-desk-block:first-child { padding-left: 0; }
  .ledger-desk-block:last-child { padding-right: 0; }
  .ledger-desk-block + .ledger-desk-block { border-left: 1px solid var(--ledger-rule); }
  .ledger-desk-block h3 { font: 600 var(--text-body)/1.3 var(--font-sans); color: var(--ledger-accent); letter-spacing: 0; }
  .day-length { font: 400 var(--text-caption)/1.3 var(--mono); text-transform: uppercase; color: var(--ledger-accent); }
  .ledger-desk-block h3 span { font: 500 var(--text-sm) var(--font-sans); }
  .ledger-desk-stat { margin: 9px 0 3px; font: 700 var(--text-deck)/1.18 var(--font-display); letter-spacing: var(--tracking); }
  .field-icon { float: right; width: 16%; max-width: 48px; margin: -24px 0 4px 8px; }
  .field-icon svg { width: 100%; height: auto; }
  :is(.field-icon, .weather-now) svg [fill="#fff"] { fill: var(--ledger-bg); }
  :is(.field-icon, .weather-now) svg [fill="#000"] { fill: currentColor; }
  :is(.field-icon, .weather-now) svg [stroke="#000"] { stroke: currentColor; }
  .ledger-desk-note, .river-level time { font-size: var(--text-sm); color: var(--ledger-muted); }
  .ledger-desk-note a { text-decoration: none; }
  .ledger-desk-note a:hover { text-decoration: underline; }
  .river-level:not(:target) time { display: none; }
  .around-town, .calendar-section { margin-top: 44px; }
  .ledger-section-title { font: 800 var(--text-heading)/1.2 var(--font-sans); color: var(--ledger-accent); text-transform: uppercase; letter-spacing: 0; }
  .photo-row { margin-top: 34px; }
  .photo-row .ledger-figure { padding: 9px 9px 5px; transform: rotate(-1.4deg); max-width: 390px; }
  .photo-row .ledger-figure::before { height: 23px; }
  .photo-row article:nth-child(2) .ledger-figure { transform: rotate(1.7deg); }
  .photo-row img { aspect-ratio: 1.32; object-fit: cover; }
  .photo-row h3 { margin: 20px 4px 0; }
  .calendar-section { border-top: 1.5px solid; padding-top: 28px; }
  .calendar-heading, .tabs-row, .cat-row { justify-content: space-between; gap: 10px; }
  .ledger-ics-link { color: var(--ledger-accent); font-weight: 600; font-size: var(--text-sm); }
  .calendar-filters { margin: 1.25rem 0; }
  .seven-day-strip { display: grid; grid-template-columns: repeat(7, minmax(0,1fr)); gap: 6px; }
  .day-chip {
    display: grid; gap: 1px; padding: 9px 0; font-size: var(--text-sm);
    border: 1px solid var(--ledger-rule); background: #ffffff55;
  }
  .day-chip-num { font: 700 var(--text-heading)/1.1 var(--font-display); }
  .day-chip-count { font-size: var(--text-sm); }
  .tabs-row, .cat-row, .time-tabs, .cat-pills { display: flex; flex-wrap: wrap; align-items: center; }
  .tabs-row, .cat-row { margin-top: 14px; }
  .time-tabs, .cat-pills { gap: 2px; }
  .time-tab, .cat-filter-pill { padding: 8px 12px; font-size: var(--text-sm); font-weight: 600; }
  .day-chip:hover, .time-tab:hover, .cat-filter-pill:hover { box-shadow: inset 0 0 0 1px; }
  button.active { background: var(--ledger-ink); color: var(--print); }
  .time-tab.active { background: var(--ledger-accent); }
  .search-input { padding: 8px 12px; min-width: 0; border: 1px solid var(--ledger-rule); background: var(--print); }
  .results-count, .event-where-when { font-size: var(--text-sm); color: var(--ledger-muted); }
  .events-list { border-top: 1px solid; }
  .event-card {
    display: grid; grid-template-columns: 85px minmax(0, 1fr) auto;
    padding: 22px 0; gap: 20px; align-items: start; border-bottom: 1px solid var(--ledger-rule);
  }
  .event-date-col { color: var(--ledger-accent); }
  .event-date-top { font: 700 var(--text-deck)/1.2 var(--font-display); }
  .event-date-day { font: 600 var(--text-sm)/1.5 var(--font-sans); }
  .event-title { margin-bottom: 6px; font-size: var(--text-heading); }
  .event-summary { margin-top: 5px; }
  .event-cta a { color: var(--ledger-accent); font-weight: 600; font-size: var(--text-sm); }
  .empty-state, .posted-events { display: none; }
  #calendar:target .posted-events, .empty-state.visible { display: block; padding-block: 24px; }
  .posted-events p { margin-top: 12px; }
  .footer-note { margin-top: 36px; font-size: var(--text-sm); color: var(--ledger-muted); }
  .footer-note nav { gap: 8px 20px; flex-wrap: wrap; margin-bottom: 12px; font-weight: 600; }
  @media (max-width: 880px) {
    .ledger-masthead { display: grid; grid-template-columns: auto 1fr; gap: 9px; padding: 20px 0 5px; }
    .ledger-masthead > [href="/"] { justify-self: end; text-align: right; padding-block: 10px; font-weight: 800; }
    .ledger-nav { grid-row: 2; grid-column: 1 / -1; width: 100%; justify-content: space-between; gap: 8px; font-size: var(--text-sm); }
    .ledger-lead { gap: 25px; }
    .ledger-desk-block { padding-inline: 12px; }
    .field-icon { display: none; }
    .photo-row { grid-template-columns: repeat(3,minmax(0,1fr)); gap: 22px; }
    .photo-row .ledger-caption time { display: none; }
    .search-input { width: 100%; }
    .seven-day-strip { grid-template-columns: repeat(4,minmax(0,1fr)); }
    .event-cta, .event-meta { display: none; }
    .event-card { grid-template-columns: 65px minmax(0,1fr); gap: 14px; }
    .event-title a::after { content: ' ↗'; color: var(--ledger-accent); font: 600 var(--text-sm) var(--font-sans); }
  }
  @media (max-width: 680px) {
    .ledger-wordmark { width: clamp(155px, 52vw, 202px); }
    .dispatch-ribbon { font-size: 12px; padding-block: 9px; }
    .dispatch-ribbon span { display: none; }
    .ledger-nav { font-size: clamp(13px, 3.5vw, 15px); flex-wrap: wrap; }
    .ledger-masthead > [href="/"] { max-width: 8em; line-height: 1.1; }
    .ledger-lead { display: flex; flex-direction: column-reverse; align-items: stretch; padding: 30px 0 26px; gap: 28px; }
    .lead-copy h1 { font-size: var(--text-title); }
    .front-print .print-image img { max-height: min(89vw, 440px); }
    :root { --text-caption: .8125rem; }
    .ledger-figure::before { height: 25px; }
    .ledger-alert { margin-top: 9px; padding: 7px 10px; font-size: var(--text-sm); }
    .lead-action { margin-top: 11px; }
    .pine { width: 27%; margin: -8px -4px -16px 0; }
    .underline { margin-bottom: 12px; }
    .ledger-rail { display: block; padding: 0; }
    .ledger-desk-block { padding: 16px 0; }
    .ledger-desk-block + .ledger-desk-block { border-top: 1px solid var(--ledger-rule); border-left: 0; }
    .field-icon { display: block; margin: -12px 4px 0 12px; }
    .around-town, .calendar-section { margin-top: 30px; }
    .photo-row { grid-template-columns: 1fr; gap: 36px; }
    .photo-row .ledger-caption time { display: block; }
    .photo-row h3 { margin-top: 16px; }
    .time-tab, .cat-filter-pill { padding: 9px; }
  }
  @media (max-width: 370px) {
    .calendar-heading { flex-wrap: wrap; }
    .ledger-section-title { font-size: 1.125rem; }
  }
`;
