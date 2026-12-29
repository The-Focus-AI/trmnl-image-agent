import { DISPATCH_NAME } from '../brand.js';
import { activeBanner, type MarketBanner } from '../market-content.js';
import { bannerTimer } from './banner.js';
import { renderSVG } from 'uqr';
import { CORNWALL_TZ, getCornwallClock } from '../seasonal.js';
import { storyPath } from '../stories.js';
import type { ArchetypeId, Daypart, Edition } from '../types.js';
import { DISPLAY_PATH, PREVIEW_PATH, PUBLIC_ORIGIN } from './navigation.js';
import { dispatchWordmark } from './dispatch-wordmark.js';
import { NOTEBOOK_FONTS_HEAD_TAGS } from './notebook.js';
import { DISPATCH_STYLES, PREVIEW_STYLES } from './styles.js';
import {
  escapeHtml,
  renderHourlyChartSvg,
  renderMoonMedallionSvg,
  renderWeatherGlyphSvg,
} from './svg.js';

const CALENDAR = '/whats-on#calendar';
const WEATHER = '/whats-on#weather';

function scanLink(path: string, label: string): string {
  const qr = renderSVG(PUBLIC_ORIGIN + path, {
    ecc: 'M', border: 4, pixelSize: 3, blackColor: '#000', whiteColor: '#fff',
  });
  return `<a class="scan-link" href="${escapeHtml(path)}">
    ${qr}
    <span>${escapeHtml(label)}</span>
  </a>`;
}

function headline(text: string, path: string): string {
  return `<a href="${escapeHtml(path)}">${escapeHtml(text)}</a>`;
}

// Simplify the compass for the 1-bit display. Small color ticks disappear
// under the screenshot threshold, so keep only the ring, points and needle.
const MASTHEAD = `<div class="brand-lockup">
  <svg aria-hidden="true" width="34" height="34" viewBox="0 0 34 34" fill="none">
    <g stroke="#000" stroke-width="2.6"><circle cx="17" cy="17" r="13.5"/><path d="M17 0v6m0 22v6M0 17h6m22 0h6"/></g>
    <path d="M22 8 21 19 12 26 13 15Z" fill="#000"/><circle cx="17" cy="17" r="1.8" fill="#fff"/>
  </svg>
  <div class="brand-title">${dispatchWordmark(true)}</div>
</div>`;

function renderTopBar(ed: Edition, showWeather = true): string {
  return `<header class="top-bar">
    ${MASTHEAD}
    <div class="top-meta">
      <div class="top-date">${escapeHtml(ed.dateLabel)}</div>
      <div class="weather-pill">${showWeather
        ? `${ed.weather.currentTempF}°F &bull; ${escapeHtml(ed.weather.conditions)}`
        : 'CORNWALL, CT'}</div>
    </div>
  </header>`;
}

const gaugeTime = new Intl.DateTimeFormat('en-US', {
  timeZone: CORNWALL_TZ, hour: 'numeric', minute: '2-digit',
});

function renderRiverPanel({ river, almanac }: Edition): string {
  if (river.dischargeCfs === null) {
    return `<span class="tag-inv">DAYLIGHT</span>
        <strong>${escapeHtml(almanac.dayLengthLabel)}</strong>
        <div>SUNRISE ${escapeHtml(almanac.sunrise)}</div>`;
  }
  const details = [];
  if (river.gageHeightFt !== null) details.push(`${river.gageHeightFt.toFixed(2)} FT`);
  if (river.observedAt && Number.isFinite(Date.parse(river.observedAt))) {
    details.push(gaugeTime.format(new Date(river.observedAt)));
  }
  return `<span class="tag-inv">HOUSATONIC RIVER</span>
        <div><strong>${river.dischargeCfs.toLocaleString('en-US')}</strong> CFS</div>
        <div>${escapeHtml(details.join(' · ') || 'FALLS VILLAGE')}</div>`;
}

function renderSkyAndRiverPoster(ed: Edition): string {
  const { weather, weatherCallout } = ed;
  const outlook = [...new Set([weatherCallout.summaryLine, weatherCallout.lookaheadLine])];

  return `${renderTopBar(ed, false)}
    <section class="conditions">
      ${renderWeatherGlyphSvg(weather.conditions, 74)}
      <div class="temperature">${weather.currentTempF}°</div>
      <div class="sky-report" data-fit>
        <h1>${headline(weather.conditions, WEATHER)}</h1>
        <div>HIGH ${weather.highF}° &bull; LOW ${weather.lowF}°</div>
        <div>WIND ${escapeHtml(weather.wind)}</div>
      </div>
      <div class="river-report">
        ${renderRiverPanel(ed)}
        <div>SUNSET ${escapeHtml(ed.almanac.sunset)}</div>
      </div>
    </section>
    <section class="forecast-curve">
      ${renderHourlyChartSvg(weather.hourly, 615, 182, 'sky')}
      ${scanLink(WEATHER, 'Forecast')}
    </section>
    <footer class="outlook" data-fit>
      ${outlook.filter(Boolean).map((line) => `<p>${escapeHtml(line)}</p>`).join('')}
    </footer>`;
}

// Keep the original story indices. Calendar listings are display-only and
// must never claim a story's permanent QR destination.
function bulletinItems(ed: Edition, slotStart: string) {
  const items = ed.dispatches.slice(0, 3).map((brief, i) => ({
    ...brief, path: storyPath(ed, i + 1),
  }));
  if (items.length === 3 || !ed.upcomingEvents.length) return items;

  const clock = getCornwallClock(new Date(slotStart));
  const titleKey = (text: string) => text.toLowerCase()
    .replace(/^(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s+/, '')
    .replace(/\s+at\s+\d{1,2}(:\d\d)?\s*[ap]m\b/i, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const covered = new Set([ed.leadStory, ...items].map(item => titleKey(item.headline)));
  const today = [ed.dateLabel, ed.almanac.monthDayLabel, 'TODAY', 'TONIGHT'].filter(Boolean)
    .map(label => label.toUpperCase().replace(',', ''));
  for (const event of ed.upcomingEvents) {
    const { whenLabel, whereAndTime } = event;
    if (!event.title?.trim() || !whenLabel?.trim() || !whereAndTime?.trim()) continue;
    // The calendar sometimes includes the venue in both title and detail.
    const venue = whereAndTime.split(/[•·]/, 1)[0].trim();
    const parts = event.title.match(/^(.+)\s+[-–—]\s+(.+)$/);
    const title = parts && parts[2].trim() === venue ? parts[1] : event.title;
    const key = titleKey(title);
    if (!key || covered.has(key)) continue;

    // Compare against the slot, so Market and Cafe make the same choice
    // even if one screenshot is taken a few minutes later.
    const label = whenLabel.trim().toUpperCase().replace(',', '');
    if (today.includes(label)) {
      if (clock.dateIso !== ed.almanac.dateIso) continue;
      const time = /\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*([AP])\.?M\.?$/i.exec(whereAndTime.trim());
      if (time) {
        const hour = Number(time[1]) % 12 + (time[3].toUpperCase() === 'P' ? 12 : 0);
        if (hour * 60 + Number(time[2] ?? 0) < clock.hour * 60 + clock.minute) continue;
      }
    }
    items.push({ kicker: whenLabel, headline: title, body: whereAndTime, path: CALENDAR });
    covered.add(key);
    if (items.length === 3) break;
  }
  return items;
}

function renderTownBulletinPoster(ed: Edition, slotStart: string) {
  const items = bulletinItems(ed, slotStart);
  return `${renderTopBar(ed)}
    <section class="town-lead with-scan">
      <div class="lead-copy" data-fit>
        <div class="story-meta">
          <span class="tag-inv">${escapeHtml(ed.leadStory.kicker)}</span>
          ${escapeHtml(ed.editionLabel)}
        </div>
        <h1>${headline(ed.leadStory.headline, storyPath(ed))}</h1>
        <p>${escapeHtml(ed.leadStory.deck)}</p>
        ${!items.length && ed.leadStory.body && ed.leadStory.body !== ed.leadStory.deck
          ? `<p data-extra>${escapeHtml(ed.leadStory.body)}</p>` : ''}
      </div>
      ${scanLink(storyPath(ed), 'Full story')}
    </section>
    ${items.length ? `<section class="bulletins">
      ${items.map((d, i) => `<article data-fit${d.path === CALENDAR ? ' class="bulletin-event"' : ''}${i === 2 ? ' data-extra hidden' : ''}>
        <div><span class="${d.path === CALENDAR ? 'tag-inv' : 'tag-outline'}">${escapeHtml(d.kicker)}</span></div>
        <h2>${headline(d.headline, d.path)}</h2>
        <p>${escapeHtml(d.body)}</p>
      </article>`).join('')}
    </section>` : ''}`;
}

function renderEventsPoster(ed: Edition): string {
  return `${renderTopBar(ed)}
    <div class="calendar-heading">
      <h1>COMING UP IN CORNWALL</h1>
      <span>TOWN &amp; CHRONICLE CALENDAR</span>
    </div>
    <section class="with-scan calendar-body">
      <div class="events">
        ${ed.upcomingEvents.slice(0, 4).map((ev, i) => `<article data-fit${i === 3 ? ' data-extra' : ''}>
          <div class="event-date">${escapeHtml(ev.whenLabel)}</div>
          <div>
            <h2>${headline(ev.title, CALENDAR)}</h2>
            <p>${escapeHtml(ev.whereAndTime)}</p>
          </div>
        </article>`).join('')}
      </div>
      ${scanLink(CALENDAR, 'Calendar')}
    </section>`;
}

function renderAlmanacPoster(ed: Edition): string {
  return `${renderTopBar(ed)}
    <section class="celestial">
      ${renderMoonMedallionSvg(ed.almanac.moonPhaseFraction, 116)}
      <div>
        <span class="tag-inv">CORNWALL ALMANAC</span>
        <h1>${headline(ed.almanac.moonPhaseName, '/whats-on#almanac')}</h1>
        ${ed.almanac.moonIlluminationPct}% LIT &bull; DAY ${escapeHtml(ed.almanac.dayLengthLabel)}
      </div>
      <div class="daylight">
        <div>SUNRISE <span>${escapeHtml(ed.almanac.sunrise)}</span></div>
        <div>SUNSET <span>${escapeHtml(ed.almanac.sunset)}</span></div>
        <div>DAILY SHIFT <span>${escapeHtml(ed.almanac.daylightDeltaLabel)}</span></div>
      </div>
      ${scanLink(CALENDAR, 'Calendar')}
    </section>

    <section class="almanac-notes">
      <article data-fit>
        <div class="story-meta">
          <span class="tag-inv">${escapeHtml(ed.seasonalSpotlight.kicker)}</span>
          <span>${escapeHtml(ed.seasonalSpotlight.metric)}</span>
        </div>
        <h2>${headline(ed.seasonalSpotlight.headline, '/whats-on#almanac')}</h2>
        <p>${escapeHtml(ed.seasonalSpotlight.body)}</p>
      </article>
      <article data-fit>
        <div class="story-meta">
          <span class="tag-outline">ON THE CALENDAR</span>
          <span>${escapeHtml(ed.almanacFeature.whenLabel || ed.upcomingEvents[0]?.whenLabel || 'COMING UP')}</span>
        </div>
        <h2>${headline(ed.almanacFeature.title, CALENDAR)}</h2>
        <p>${escapeHtml(ed.almanacFeature.note)}</p>
      </article>
    </section>`;
}

function renderSpecialPoster(ed: Edition): string {
  const { leadStory, weather, river } = ed;
  const banner = ed.alertBanner || `${leadStory.kicker} • SPECIAL DISPATCH`;

  return `<div class="hazard-stripe"></div>
    <header class="top-bar">
      ${MASTHEAD}
      <div class="top-date">${escapeHtml(ed.dateLabel)} &bull; ${escapeHtml(ed.editionLabel)}</div>
    </header>
    <div class="advisory">▲ ${escapeHtml(banner)}</div>
    <section class="special-lead with-scan">
      <div class="lead-copy" data-fit>
        <h1>${headline(leadStory.headline, storyPath(ed))}</h1>
        <p>${escapeHtml(leadStory.deck)}</p>
        ${leadStory.body && leadStory.body !== leadStory.deck
          ? `<p data-extra>${escapeHtml(leadStory.body)}</p>` : ''}
      </div>
      ${scanLink(storyPath(ed), 'Full story')}
    </section>
    <footer class="readings">
      <div>
        NOW IN CORNWALL
        <strong>${weather.currentTempF}°F ${escapeHtml(weather.conditions)}</strong>
      </div>
      <div>
        TODAY RANGE
        <strong>HIGH ${weather.highF}° / LOW ${weather.lowF}°</strong>
      </div>
      <div>
        ${river.dischargeCfs === null
          ? `SUNSET<strong>${escapeHtml(ed.almanac.sunset)}</strong>`
          : `HOUSATONIC<strong>${river.dischargeCfs.toLocaleString('en-US')} CFS</strong>`}
      </div>
    </footer>
    <div class="hazard-stripe"></div>`;
}

const ARCHETYPE_LABELS: Record<ArchetypeId, string> = {
  dispatch: '1. Sky & River',
  broadsheet: '2. Town Bulletin',
  handbill: '3. Coming Up',
  almanac: '4. Almanac & Woods',
  poster: '5. Special Poster',
};

const DAYPART_LABELS: Record<Daypart, string> = {
  morning: 'Morning',
  midday: 'Midday',
  evening: 'Evening',
  weekend: 'Weekend',
};

function renderPreviewToolbar(ed: Edition, einkSim: boolean): string {
  const einkParam = einkSim ? '1' : '0';
  const archLinks = (Object.keys(ARCHETYPE_LABELS) as ArchetypeId[])
    .map((id) => {
      const active = ed.archetype === id ? ' aria-current="true"' : '';
      return `<a class="preview-link"${active} href="${PREVIEW_PATH}&amp;eink=${einkParam}&amp;archetype=${id}&amp;daypart=${ed.daypart}">${ARCHETYPE_LABELS[id]}</a>`;
    })
    .join('');

  const dayLinks = (Object.keys(DAYPART_LABELS) as Daypart[])
    .map((dp) => {
      const active = ed.daypart === dp ? ' aria-current="true"' : '';
      return `<a class="preview-link"${active} href="${PREVIEW_PATH}&amp;eink=${einkParam}&amp;archetype=${ed.archetype}&amp;daypart=${dp}">${DAYPART_LABELS[dp]}</a>`;
    })
    .join('');

  const toggleEinkHref = `${PREVIEW_PATH}&amp;eink=${einkSim ? '0' : '1'}&amp;archetype=${ed.archetype}&amp;daypart=${ed.daypart}`;

  return `<header class="preview-header">
    <a class="preview-wordmark" href="/whats-on">${dispatchWordmark()}</a>
    <div class="preview-subtitle">Storefront preview <span>800 × 480 · E-ink</span></div>
  </header>
  <nav class="preview-toolbar" aria-label="E-ink display controls">
    <div class="preview-group" role="group" aria-label="Poster">
      <h2>Poster</h2>
      ${archLinks}
    </div>
    <div class="preview-group dayparts" role="group" aria-label="Daypart">
      <h2>Daypart</h2>
      ${dayLinks}
    </div>
    <a class="preview-sim" href="${toggleEinkHref}">1-bit simulation <span>${einkSim ? 'On' : 'Off'}</span></a>
    <a class="preview-raw" href="${DISPLAY_PATH}">Raw 800×480 <span aria-hidden="true">↗</span></a>
  </nav>`;
}

const EINK_SVG_FILTER = `<svg width="0" height="0" style="position:absolute;pointer-events:none;" aria-hidden="true">
  <defs>
    <filter id="trmnl-1bit-threshold" color-interpolation-filters="sRGB">
      <feColorMatrix type="matrix" values="0.299 0.587 0.114 0 0  0.299 0.587 0.114 0 0  0.299 0.587 0.114 0 0  0 0 0 1 0"/>
      <feComponentTransfer>
        <feFuncR type="discrete" tableValues="0 1"/>
        <feFuncG type="discrete" tableValues="0 1"/>
        <feFuncB type="discrete" tableValues="0 1"/>
      </feComponentTransfer>
    </filter>
  </defs>
</svg>`;

// Measure both the initial system font and the final web font. Prefer fewer
// complete items to an overflow or a third brief in fine print.
const FIT_COPY = `<script>
  function fitBlock(block, minimum) {
    block.style.removeProperty('font-size');
    let size = parseFloat(getComputedStyle(block).fontSize);
    while (block.scrollHeight > block.clientHeight || block.scrollWidth > block.clientWidth) {
      if (size <= minimum) return false;
      block.style.fontSize = --size + 'px';
    }
    return true;
  }

  function fitCopy() {
    const notice = document.querySelector('.market-notice span');
    if (notice) {
      // Use complete wording or point to the full notice. Never cut off a
      // closing time, date or exception to make a message fit.
      notice.textContent = notice.parentElement.title;
      if (!fitBlock(notice, 14)) {
        notice.textContent = 'Read today’s notice at cornwallmarket.com';
        notice.style.removeProperty('font-size');
      }
    }
    const extra = document.querySelector('[data-extra]');
    if (extra) extra.hidden = false;
    const blocks = document.querySelectorAll('[data-fit]');
    let fits = true;
    for (const block of blocks) {
      const minimum = extra && block.closest('.bulletins') ? 16 : 14;
      if (!fitBlock(block, minimum)) fits = false;
    }
    if (!fits && extra) {
      extra.hidden = true;
      for (const block of blocks) fitBlock(block, 14);
    }
  }
  fitCopy();
  document.fonts.ready.then(fitCopy);
</script>`;

export function renderEditionHtml(
  edition: Edition,
  options?: { previewFrame?: boolean; einkSim?: boolean; slotStart?: string; market?: MarketBanner },
): string {
  const previewFrame = Boolean(options?.previewFrame);
  const einkSim = options?.einkSim ?? true;

  const banner = activeBanner(options?.market);
  const text = banner ? escapeHtml(banner.text.replace(/\s+/g, ' ').trim()) : '';
  const notice = banner
    ? `<a class="market-notice" href="/" title="${text}"><strong>At the Market</strong><span>${text}</span></a>`
    : '';
  const screen = (card: string, content: string) =>
    `<main class="screen card-${card}">${content}${notice}</main>`;

  let screenMarkup: string;
  switch (edition.archetype) {
    case 'dispatch':
      screenMarkup = screen('sky', renderSkyAndRiverPoster(edition));
      break;
    case 'handbill':
      screenMarkup = screen('events', renderEventsPoster(edition));
      break;
    case 'almanac':
      screenMarkup = screen('almanac', renderAlmanacPoster(edition));
      break;
    case 'poster':
      screenMarkup = screen('poster', renderSpecialPoster(edition));
      break;
    case 'broadsheet':
    default:
      screenMarkup = screen('town', renderTownBulletinPoster(edition, options?.slotStart ?? edition.generatedAt));
      break;
  }

  // Scale the preview only. Text fitting and QR generation use the raw
  // 800×480 dimensions on every screen.
  const bodyContent = previewFrame
    ? `${EINK_SVG_FILTER}
       ${renderPreviewToolbar(edition, einkSim)}
       <div class="device-bezel">
         <div class="preview-viewport">${screenMarkup}</div>
         <script>
           const viewport = document.querySelector('.preview-viewport');
           const poster = viewport.querySelector('.screen');
           function sizePoster() {
             poster.style.transform = 'scale(' + viewport.clientWidth / poster.offsetWidth + ')';
           }
           sizePoster();
           new ResizeObserver(sizePoster).observe(viewport);
         </script>
         <div class="device-caption">
           <span>${escapeHtml(edition.editionLabel.toLowerCase())}</span>
           <span>Rotates every 15 minutes</span>
         </div>
       </div>
       <footer class="preview-footer">
         <nav aria-label="Explore Cornwall">
           <a href="/whats-on">What's happening</a>
           <a href="/">Cornwall Market</a>
           <a href="/mockups">Design system</a>
           <a href="/admin">Admin</a>
         </nav>
         <span>Decisions · ${escapeHtml(edition.routingMeta.decisionProvider)} · Chronicle · ${escapeHtml(edition.routingMeta.chronicleIssue)}</span>
       </footer>`
    : screenMarkup;

  const bodyClasses = [
    previewFrame ? 'preview-mode' : '',
    previewFrame && einkSim ? 'eink-sim' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=${previewFrame ? 'device-width' : '800'}, initial-scale=1" />
  <title>${DISPATCH_NAME}: ${escapeHtml(edition.dateLabel)} (${escapeHtml(edition.editionLabel)})</title>
  ${NOTEBOOK_FONTS_HEAD_TAGS}
  <style>${DISPATCH_STYLES}${previewFrame ? PREVIEW_STYLES : ''}</style>
</head>
<body class="${bodyClasses}" data-archetype="${escapeHtml(edition.archetype)}" data-daypart="${escapeHtml(edition.daypart)}">
  ${bodyContent}
  ${FIT_COPY}
  ${banner ? bannerTimer(banner.expires, 'display') : ''}
</body>
</html>`;
}
