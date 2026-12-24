import { DISPATCH_NAME } from '../brand.js';
import { escapeHtml, renderMoonMedallionSvg } from '../render/svg.js';
import { PREVIEW_PATH } from '../render/navigation.js';
import { almanacAndSwissMockups } from './editions/almanac-and-swiss.js';
import { broadsheetAndBriefingMockups } from './editions/broadsheet-and-briefing.js';
import { handbillAndDuskMockups } from './editions/handbill-and-dusk.js';
import { sundayAndCivicMockups } from './editions/sunday-and-civic.js';
import { zineAndFolioMockups } from './editions/zine-and-folio.js';
import type { MockupDefinition, TownPublicationData } from './types.js';

export const ALL_MOCKUPS: MockupDefinition[] = [
  broadsheetAndBriefingMockups[0]!, // the-cornwall-ledger
  broadsheetAndBriefingMockups[1]!, // pine-street-morning
  almanacAndSwissMockups[0]!,       // housatonic-almanac
  almanacAndSwissMockups[1]!,       // northwest-signal
  handbillAndDuskMockups[0]!,       // village-bulletin
  handbillAndDuskMockups[1]!,       // mohawk-ridge-dispatch
  sundayAndCivicMockups[0]!,        // litchfield-sunday
  sundayAndCivicMockups[1]!,        // cornwall-civic-wire
  zineAndFolioMockups[0]!,          // the-local-sheet
  zineAndFolioMockups[1]!,          // the-cornwall-folio
];

export function getMockupBySlug(slug: string): MockupDefinition | undefined {
  return ALL_MOCKUPS.find((item) => item.slug === slug);
}

function renderCardPreviewVisual(def: MockupDefinition, data: TownPublicationData): string {
  if (def.previewImage) {
    return `<img class="card-thumb" src="${escapeHtml(def.previewImage)}" alt="${escapeHtml(def.name)} preview artwork" loading="lazy" />`;
  }
  if (def.slug === 'northwest-signal') {
    return `
      <div class="card-svg-preview" style="background:${def.palette.bg};color:${def.palette.ink};border-bottom:3px solid ${def.palette.accent};">
        <div style="font-weight:700;font-size:18px;letter-spacing:-0.03em;">${data.weather.currentTempF}°F · ${escapeHtml(data.river.readingLabel)}</div>
        <div style="font-size:13.5px;color:#4e4e52;margin-top:4px;">${data.alertBanner ? escapeHtml(data.alertBanner) : 'Swiss Grid Edition'}</div>
      </div>`;
  }
  if (def.slug === 'cornwall-civic-wire') {
    return `
      <div class="card-svg-preview" style="background:#0d1b2a;color:#ffffff;border-bottom:3px solid ${def.palette.accent};">
        <div style="font-weight:700;font-size:17px;">Gage ${escapeHtml(data.river.siteCode)} · ${escapeHtml(data.river.readingLabel)}</div>
        <div style="font-size:13.5px;color:#cbd5e1;margin-top:4px;">${data.events.length} scheduled town items · Public Record</div>
      </div>`;
  }
  return `
    <div class="card-svg-preview" style="background:#ffffff;color:#000000;border-bottom:2px solid #000000;display:flex;align-items:center;justify-content:space-between;gap:12px;">
      <div>
        <div style="font-family:'Instrument Serif',Georgia,serif;font-size:24px;line-height:1;">${data.weather.currentTempF}°F · ${escapeHtml(data.weather.conditions)}</div>
        <div style="font-size:13.5px;color:#4a4a4a;margin-top:4px;">1-bit store counter companion</div>
      </div>
      ${renderMoonMedallionSvg(data.almanac.moonPhaseFraction, 56)}
    </div>`;
}

export function renderGalleryHtml(data: TownPublicationData): string {
  const cardsHtml = ALL_MOCKUPS.map((def) => {
    const swatches = [def.palette.bg, def.palette.surface, def.palette.ink, def.palette.accent]
      .map(
        (hex) =>
          `<span class="swatch" style="background:${escapeHtml(hex)};" title="${escapeHtml(hex)}"></span>`,
      )
      .join('');

    return `
      <article class="specimen-card" data-category="${escapeHtml(def.category)}">
        <a class="specimen-media" href="/mockups/${escapeHtml(def.slug)}" aria-label="Open ${escapeHtml(def.name)} web edition">
          <div class="specimen-banner" style="background:${escapeHtml(def.palette.bg)};color:${escapeHtml(def.palette.ink)};border-bottom:2px solid ${escapeHtml(def.palette.accent)};">
            <span class="specimen-banner-name">${escapeHtml(def.name)}</span>
            <span class="specimen-banner-sub">${escapeHtml(def.formatLabel)}</span>
          </div>
          ${renderCardPreviewVisual(def, data)}
        </a>
        <div class="specimen-body">
          <h2><a href="/mockups/${escapeHtml(def.slug)}">${escapeHtml(def.name)}</a></h2>
          <p class="specimen-desc">${escapeHtml(def.audienceNote)}</p>
          <div class="specimen-specs">
            <div class="swatches" aria-label="Color palette">${swatches}</div>
            <span class="specimen-fonts">${escapeHtml(def.fontPairing)}</span>
          </div>
          <div class="specimen-links">
            <a class="link-primary" href="/mockups/${escapeHtml(def.slug)}">Web edition</a>
            <a class="link-secondary" href="/mockups/${escapeHtml(def.slug)}?mode=email">Email newsletter</a>
          </div>
        </div>
      </article>`;
  }).join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${DISPATCH_NAME}: Ten Town Newspaper and Newsletter Editions</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Serif&family=Inter:wght@400;500;600;700&display=swap" />
  <style>
    :root {
      --bg: #f6f6f4;
      --surface: #ffffff;
      --ink: #121316;
      --muted: #52555d;
      --accent: #1d4d3c;
      --rule: #dcdcd6;
      --text-heading: 1.375rem;
      --text-body: 1rem;
      --text-sm: 0.875rem;
    }
    *, *::before, *::after { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--ink);
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: var(--text-body);
      line-height: 1.55;
      font-variant-numeric: tabular-nums;
    }
    .gallery-header {
      border-bottom: 1px solid var(--rule);
      background: var(--surface);
      padding: 20px 28px;
    }
    .gallery-header-inner {
      max-width: 1240px;
      margin: 0 auto;
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 16px;
    }
    .gallery-wordmark {
      font-family: 'Instrument Serif', Georgia, serif;
      font-size: clamp(2.1rem, 4vw, 3rem);
      line-height: 1;
      letter-spacing: -0.02em;
      color: var(--ink);
      text-decoration: none;
    }
    .gallery-nav {
      display: flex;
      flex-wrap: wrap;
      gap: 20px;
      font-size: var(--text-sm);
      font-weight: 500;
    }
    .gallery-nav a {
      color: var(--ink);
      text-decoration: none;
      transition: opacity 150ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .gallery-nav a:hover {
      opacity: 0.7;
    }
    .gallery-main {
      max-width: 1240px;
      margin: 0 auto;
      padding: 28px 28px 72px;
    }
    .gallery-intro {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      justify-content: space-between;
      gap: 20px;
      padding-bottom: 24px;
      border-bottom: 1.5px solid var(--ink);
      margin-bottom: 28px;
    }
    .gallery-intro h1 {
      font-family: 'Instrument Serif', Georgia, serif;
      font-size: clamp(2.1rem, 4.2vw, 3.25rem);
      font-weight: 400;
      line-height: 1.02;
      letter-spacing: -0.02em;
      margin: 0 0 8px;
    }
    .gallery-intro p {
      margin: 0;
      max-width: 62ch;
      color: var(--muted);
    }
    .filter-segmented {
      display: inline-flex;
      flex-wrap: wrap;
      background: #e9e9e4;
      border-radius: 8px;
      padding: 3px;
      gap: 2px;
    }
    .filter-opt {
      border: 0;
      background: transparent;
      color: var(--muted);
      padding: 7px 14px;
      border-radius: 6px;
      font-family: inherit;
      font-size: var(--text-sm);
      font-weight: 500;
      cursor: pointer;
      transition: background-color 160ms cubic-bezier(0.22, 1, 0.36, 1), color 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .filter-opt.is-active {
      background: var(--surface);
      color: var(--ink);
      font-weight: 600;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
    }
    .specimen-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 26px;
    }
    .specimen-card {
      background: var(--surface);
      border: 1px solid var(--rule);
      border-radius: 10px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      transition: border-color 180ms cubic-bezier(0.22, 1, 0.36, 1), transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .specimen-card:hover {
      border-color: var(--ink);
      transform: translateY(-2px);
    }
    .specimen-card[hidden] {
      display: none;
    }
    .specimen-media {
      display: block;
      text-decoration: none;
      color: inherit;
    }
    .specimen-banner {
      padding: 14px 18px;
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
    }
    .specimen-banner-name {
      font-weight: 700;
      font-size: var(--text-body);
    }
    .specimen-banner-sub {
      font-size: var(--text-sm);
      opacity: 0.78;
    }
    .card-thumb {
      width: 100%;
      height: 220px;
      object-fit: cover;
      display: block;
    }
    .card-svg-preview {
      height: 220px;
      padding: 24px 20px;
      display: flex;
      flex-direction: column;
      justify-content: center;
    }
    .specimen-body {
      padding: 20px 22px 22px;
      display: flex;
      flex-direction: column;
      flex: 1 1 auto;
    }
    .specimen-body h2 {
      font-family: 'Instrument Serif', Georgia, serif;
      font-size: 1.75rem;
      font-weight: 400;
      line-height: 1.1;
      margin: 0 0 8px;
    }
    .specimen-body h2 a {
      color: inherit;
      text-decoration: none;
    }
    .specimen-body h2 a:hover {
      text-decoration: underline;
      text-underline-offset: 3px;
    }
    .specimen-desc {
      margin: 0 0 16px;
      color: var(--muted);
      max-width: 65ch;
      flex: 1 1 auto;
    }
    .specimen-specs {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 0;
      border-top: 1px solid var(--rule);
      border-bottom: 1px solid var(--rule);
      margin-bottom: 16px;
      font-size: var(--text-sm);
      color: var(--muted);
    }
    .swatches {
      display: inline-flex;
      gap: 5px;
    }
    .swatch {
      width: 16px;
      height: 16px;
      border-radius: 3px;
      border: 1px solid rgba(0, 0, 0, 0.16);
      display: inline-block;
    }
    .specimen-links {
      display: flex;
      align-items: center;
      gap: 18px;
      font-size: var(--text-sm);
      font-weight: 600;
    }
    .link-primary {
      background: var(--ink);
      color: #ffffff;
      text-decoration: none;
      padding: 8px 14px;
      border-radius: 6px;
      transition: background-color 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .link-primary:hover {
      background: var(--accent);
    }
    .link-secondary {
      color: var(--ink);
      text-decoration: underline;
      text-underline-offset: 3px;
    }
    @media (max-width: 860px) {
      .specimen-grid {
        grid-template-columns: 1fr;
      }
      .gallery-main, .gallery-header {
        padding-left: 16px;
        padding-right: 16px;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        transition-duration: 0.01ms !important;
      }
    }
  </style>
</head>
<body>
  <header class="gallery-header">
    <div class="gallery-header-inner">
      <a class="gallery-wordmark" href="/mockups">${DISPATCH_NAME}</a>
      <nav class="gallery-nav" aria-label="Site navigation">
        <a href="/">Cornwall Market</a>
        <a href="${PREVIEW_PATH}">E-ink display</a>
        <a href="/whats-on">What's on in town</a>
        <a href="/admin">Pressroom admin</a>
      </nav>
    </div>
  </header>

  <main class="gallery-main">
    <section class="gallery-intro">
      <div>
        <h1>Ten town newspapers and matching email newsletters</h1>
        <p>Live Cornwall weather, Housatonic River flows, Chronicle reporting, and local events rendered across ten editorial voices. The Cornwall Ledger serves as our active house design system across What's On, Pressroom Admin, and the weekly newsletter (see DESIGN.md).</p>
      </div>
      <div class="filter-segmented" role="radiogroup" aria-label="Filter editions by style">
        <button type="button" class="filter-opt is-active" data-filter="all" aria-pressed="true">All editions</button>
        <button type="button" class="filter-opt" data-filter="print" aria-pressed="false">Print and literary</button>
        <button type="button" class="filter-opt" data-filter="daily" aria-pressed="false">Daily and civic</button>
        <button type="button" class="filter-opt" data-filter="visual" aria-pressed="false">Seasonal and visual</button>
      </div>
    </section>

    <section class="specimen-grid" aria-label="Newspaper and newsletter gallery">
      ${cardsHtml}
    </section>
  </main>

  <script>
    (function () {
      var buttons = document.querySelectorAll('.filter-opt');
      var cards = document.querySelectorAll('.specimen-card');
      buttons.forEach(function (btn) {
        btn.addEventListener('click', function () {
          var filter = btn.getAttribute('data-filter');
          buttons.forEach(function (b) {
            b.classList.remove('is-active');
            b.setAttribute('aria-pressed', 'false');
          });
          btn.classList.add('is-active');
          btn.setAttribute('aria-pressed', 'true');
          cards.forEach(function (card) {
            if (filter === 'all' || card.getAttribute('data-category') === filter) {
              card.hidden = false;
            } else {
              card.hidden = true;
            }
          });
        });
      });
    })();
  </script>
</body>
</html>`;
}
