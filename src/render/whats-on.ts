import type { FullDataView } from '../types.js';
import { escapeHtml, renderCoveredBridgeEmblemSvg } from './svg.js';

export type WhatsOnCategory =
  | 'town'
  | 'library'
  | 'arts'
  | 'outdoors'
  | 'community'
  | 'business'
  | 'school';

export interface WhatsOnEvent {
  id: string;
  date: string; // YYYY-MM-DD or recurring label (e.g. "EVERY THU")
  endDate?: string;
  time: string;
  title: string;
  location: string;
  summary: string;
  url?: string;
  category: WhatsOnCategory | string;
  source: string;
  sourceLabel: string;
  status?: 'pending' | 'approved' | 'hidden';
  pinToTrmnl?: boolean;
  isMajor?: boolean;
}

export interface WhatsOnPageProps {
  events: WhatsOnEvent[];
  fullView: FullDataView | null;
  generatedAt: string;
  nowIso?: string;
}

const CORNWALL_TZ = 'America/New_York';

function getCornwallDateParts(date: Date): {
  iso: string;
  weekdayShort: string;
  monthShort: string;
  dayNum: number;
  dayOfWeek: number; // 0=Sun..6=Sat
} {
  const iso = new Intl.DateTimeFormat('en-CA', {
    timeZone: CORNWALL_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);

  const weekdayShort = new Intl.DateTimeFormat('en-US', {
    timeZone: CORNWALL_TZ,
    weekday: 'short',
  }).format(date);

  const monthShort = new Intl.DateTimeFormat('en-US', {
    timeZone: CORNWALL_TZ,
    month: 'short',
  }).format(date);

  const dayNum = Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: CORNWALL_TZ,
      day: 'numeric',
    }).format(date),
  );

  const weekdayIdxMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };

  return {
    iso,
    weekdayShort,
    monthShort,
    dayNum,
    dayOfWeek: weekdayIdxMap[weekdayShort] ?? 0,
  };
}

function addDaysIso(baseDate: Date, offsetDays: number): Date {
  return new Date(baseDate.getTime() + offsetDays * 86_400_000);
}

function formatEventDateBadge(dateStr: string): { top: string; bottom: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const parts = dateStr.trim().split(/\s+/);
    return {
      top: (parts[0] ?? 'SCHED').slice(0, 6).toUpperCase(),
      bottom: (parts[1] ?? '•').slice(0, 6).toUpperCase(),
    };
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1, 12, 0, 0));
  const month = new Intl.DateTimeFormat('en-US', {
    timeZone: CORNWALL_TZ,
    month: 'short',
  })
    .format(dt)
    .toUpperCase();
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: CORNWALL_TZ,
    weekday: 'short',
  })
    .format(dt)
    .toUpperCase();
  return {
    top: `${month} ${d}`,
    bottom: weekday,
  };
}

function normalizeCategory(cat: string): string {
  const c = (cat || 'community').toLowerCase().trim();
  if (
    c === 'town' ||
    c === 'library' ||
    c === 'arts' ||
    c === 'outdoors' ||
    c === 'community' ||
    c === 'business' ||
    c === 'school'
  ) {
    return c;
  }
  return 'community';
}

function categoryLabel(cat: string): string {
  const c = normalizeCategory(cat);
  return c.charAt(0).toUpperCase() + c.slice(1);
}

function renderStatusStrip(fullView: FullDataView | null): string {
  if (!fullView) {
    return `
    <section class="status-strip" aria-label="Live Town Status">
      <div class="status-header">
        <span class="status-dot status-dot-warn"></span>
        <strong>CORNWALL TOWN STATUS</strong>
        <span class="status-meta">Live telemetry syncing…</span>
      </div>
      <div class="status-grid">
        <div class="status-cell">
          <div class="status-label">NWS Weather</div>
          <div class="status-val">Updating forecast</div>
        </div>
        <div class="status-cell">
          <div class="status-label">Housatonic River</div>
          <div class="status-val">USGS 01199000</div>
        </div>
        <div class="status-cell">
          <div class="status-label">Region 1 Schools</div>
          <div class="status-val">Normal Schedule</div>
        </div>
        <div class="status-cell">
          <div class="status-label">Mohawk / Seasonal</div>
          <div class="status-val">Litchfield Hills</div>
        </div>
      </div>
    </section>`;
  }

  const { edition, parallel } = fullView;
  const { weather, river } = edition;
  const hasAlert = Boolean(edition.alertBanner) || weather.alerts.length > 0;
  const schoolDisruption = parallel.decisions.hasSchoolDisruption;
  const mohawkOpen = parallel.decisions.isMohawkSkiOpen;

  const weatherBadge =
    weather.alerts.length > 0
      ? `<span class="status-pill status-pill-alert">${escapeHtml(weather.alerts[0]?.event ?? 'NWS ALERT')}</span>`
      : `<span class="status-pill status-pill-ok">No Alerts</span>`;

  const riverVal =
    river.dischargeCfs !== null
      ? `${river.dischargeCfs.toLocaleString()} CFS${river.gageHeightFt !== null ? ` · ${river.gageHeightFt.toFixed(1)} ft` : ''}`
      : river.statusLabel || 'Monitoring';

  const schoolStatus = schoolDisruption
    ? `<span class="status-pill status-pill-alert">Delay / Closure</span>`
    : `<span class="status-pill status-pill-ok">Normal</span>`;

  const seasonalText = mohawkOpen
    ? `Mohawk Ski Open · ${edition.seasonalSpotlight.kicker}`
    : `${edition.seasonalSpotlight.kicker}: ${edition.seasonalSpotlight.metric || edition.seasonalSpotlight.headline}`;

  return `
  <section class="status-strip" aria-label="Live Town Status">
    <div class="status-header">
      <span class="status-dot ${hasAlert || schoolDisruption ? 'status-dot-alert' : 'status-dot-ok'}"></span>
      <strong>CORNWALL TOWN STATUS</strong>
      <span class="status-meta">${escapeHtml(edition.dateLabel)} · ${escapeHtml(edition.editionLabel)}</span>
      ${
        edition.alertBanner
          ? `<span class="status-banner-inline">${escapeHtml(edition.alertBanner)}</span>`
          : ''
      }
    </div>
    <div class="status-grid">
      <div class="status-cell">
        <div class="status-label">NWS Weather ${weatherBadge}</div>
        <div class="status-val">${weather.currentTempF}°F · ${escapeHtml(weather.conditions)}</div>
        <div class="status-sub">H ${weather.highF}° / L ${weather.lowF}° · ${escapeHtml(weather.wind)}</div>
      </div>
      <div class="status-cell">
        <div class="status-label">Housatonic River <span class="status-pill status-pill-muted">${escapeHtml(river.statusLabel)}</span></div>
        <div class="status-val">${escapeHtml(riverVal)}</div>
        <div class="status-sub">${escapeHtml(river.siteName)} (${escapeHtml(river.siteCode)})</div>
      </div>
      <div class="status-cell">
        <div class="status-label">Region 1 &amp; Roads ${schoolStatus}</div>
        <div class="status-val">${schoolDisruption ? 'Check Region 1 / Town notices' : 'Schools &amp; town roads normal'}</div>
        <div class="status-sub">Cornwall Consolidated · HVRHS</div>
      </div>
      <div class="status-cell">
        <div class="status-label">Mohawk &amp; Seasonal</div>
        <div class="status-val">${escapeHtml(seasonalText)}</div>
        <div class="status-sub">${escapeHtml(edition.seasonalSpotlight.headline)}</div>
      </div>
    </div>
  </section>`;
}

export function renderWhatsOnHtml(props: WhatsOnPageProps): string {
  const now = props.nowIso ? new Date(props.nowIso) : new Date();
  const todayParts = getCornwallDateParts(now);

  // Build 7-day strip (Today + next 6 days)
  const sevenDays = Array.from({ length: 7 }, (_, i) => {
    const dt = addDaysIso(now, i);
    const parts = getCornwallDateParts(dt);
    const count = props.events.filter((ev) => ev.date === parts.iso).length;
    return {
      offset: i,
      iso: parts.iso,
      weekdayShort: i === 0 ? 'Today' : parts.weekdayShort,
      monthShort: parts.monthShort,
      dayNum: parts.dayNum,
      dayOfWeek: parts.dayOfWeek,
      count,
    };
  });

  // Compute This Weekend (upcoming Fri/Sat/Sun or current Sat/Sun) and Next Week boundaries
  const daysUntilFriday = (5 - todayParts.dayOfWeek + 7) % 7;
  const weekendStartOffset =
    todayParts.dayOfWeek === 0 || todayParts.dayOfWeek === 6 ? 0 : daysUntilFriday;
  const weekendEndOffset =
    todayParts.dayOfWeek === 0 ? 0 : todayParts.dayOfWeek === 6 ? 1 : daysUntilFriday + 2;

  const weekendStartIso = getCornwallDateParts(addDaysIso(now, weekendStartOffset)).iso;
  const weekendEndIso = getCornwallDateParts(addDaysIso(now, weekendEndOffset)).iso;

  const daysUntilNextMon = ((8 - todayParts.dayOfWeek) % 7) || 7;
  const nextWeekStartIso = getCornwallDateParts(addDaysIso(now, daysUntilNextMon)).iso;
  const nextWeekEndIso = getCornwallDateParts(addDaysIso(now, daysUntilNextMon + 6)).iso;

  const sortedEvents = [...props.events].sort((a, b) => {
    if (a.pinToTrmnl && !b.pinToTrmnl) return -1;
    if (!a.pinToTrmnl && b.pinToTrmnl) return 1;
    return a.date.localeCompare(b.date) || a.time.localeCompare(b.time);
  });

  const categories: Array<{ id: string; label: string }> = [
    { id: 'all', label: 'All Categories' },
    { id: 'town', label: 'Town' },
    { id: 'library', label: 'Library' },
    { id: 'arts', label: 'Arts' },
    { id: 'outdoors', label: 'Outdoors' },
    { id: 'community', label: 'Community' },
    { id: 'business', label: 'Business' },
    { id: 'school', label: 'School' },
  ];

  const eventCardsHtml = sortedEvents
    .map((ev) => {
      const dateBadge = formatEventDateBadge(ev.date);
      const cat = normalizeCategory(ev.category);
      return `
      <article
        class="event-card"
        data-date="${escapeHtml(ev.date)}"
        data-end-date="${escapeHtml(ev.endDate ?? '')}"
        data-category="${escapeHtml(cat)}"
      >
        <div class="event-date-col">
          <div class="event-date-top">${escapeHtml(dateBadge.top)}</div>
          <div class="event-date-day">${escapeHtml(dateBadge.bottom)}</div>
        </div>
        <div class="event-main">
          <div class="event-meta-top">
            <span class="cat-pill cat-${escapeHtml(cat)}">${escapeHtml(categoryLabel(cat))}</span>
            <span class="source-badge">${escapeHtml(ev.sourceLabel || ev.source)}</span>
            ${ev.pinToTrmnl ? `<span class="featured-badge">ON E-INK DISPLAY</span>` : ''}
          </div>
          <h3 class="event-title">
            ${
              ev.url
                ? `<a href="${escapeHtml(ev.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(ev.title)} &#x2197;</a>`
                : escapeHtml(ev.title)
            }
          </h3>
          <div class="event-where-when">
            <span><strong>${escapeHtml(ev.time || 'See details')}</strong></span>
            <span class="sep">&bull;</span>
            <span>${escapeHtml(ev.location || 'Cornwall, CT')}</span>
          </div>
          ${
            ev.summary
              ? `<p class="event-summary">${escapeHtml(ev.summary)}</p>`
              : ''
          }
        </div>
        ${
          ev.url
            ? `<div class="event-cta">
                <a class="btn-outline" href="${escapeHtml(ev.url)}" target="_blank" rel="noopener noreferrer">Details &#x2197;</a>
              </div>`
            : ''
        }
      </article>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>The Cornwall Dispatch — What's Happening in Cornwall, CT</title>
  <style>
    :root {
      --paper: #f6f3eb;
      --card: #ffffff;
      --ink: #141413;
      --muted: #5b5851;
      --border: #141413;
      --border-soft: #d6d0c3;
      --accent: #1d4d3c;
      --accent-bg: #e5f0eb;
      --warn: #7c4a03;
      --warn-bg: #fef3d6;
      --alert: #8c1d18;
      --alert-bg: #fde8e7;
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      --serif: Georgia, "Times New Roman", serif;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--paper);
      color: var(--ink);
      font-family: var(--sans);
      font-size: 15px;
      line-height: 1.5;
    }
    a { color: inherit; }
    .topbar {
      background: var(--ink);
      color: #fff;
      border-bottom: 3px solid #000;
      padding: 14px 24px;
    }
    .topbar-inner {
      max-width: 1120px;
      margin: 0 auto;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .brand svg {
      background: #fff;
      padding: 2px 4px;
      border-radius: 2px;
      flex-shrink: 0;
    }
    .brand-title {
      font-family: var(--serif);
      font-size: 22px;
      font-weight: 700;
      line-height: 1.15;
    }
    .brand-sub {
      font-family: var(--mono);
      font-size: 11px;
      color: #cfcac0;
      text-transform: uppercase;
      letter-spacing: 0.06em;
    }
    .top-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }
    .nav-btn {
      font-family: var(--mono);
      font-size: 12px;
      font-weight: 600;
      text-decoration: none;
      padding: 7px 12px;
      border: 1.5px solid #5c5952;
      color: #fff;
      background: #232321;
      border-radius: 3px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .nav-btn:hover { background: #373734; border-color: #999; }
    .nav-btn-ics {
      background: #fff;
      color: #000;
      border-color: #fff;
      font-weight: 700;
    }
    .nav-btn-ics:hover { background: #e8e4da; }

    .container {
      max-width: 1120px;
      margin: 0 auto;
      padding: 22px 24px 64px;
    }

    /* incident.io-inspired Live Town Status Strip */
    .status-strip {
      background: var(--card);
      border: 2px solid var(--border);
      margin-bottom: 20px;
    }
    .status-header {
      padding: 9px 14px;
      background: #efebe0;
      border-bottom: 1.5px solid var(--border);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
      font-family: var(--mono);
      font-size: 12px;
    }
    .status-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      display: inline-block;
    }
    .status-dot-ok { background: #1d7a4c; box-shadow: 0 0 0 3px #d2efe0; }
    .status-dot-warn { background: #b4690e; box-shadow: 0 0 0 3px #fef3d6; }
    .status-dot-alert { background: #b8231c; box-shadow: 0 0 0 3px #fde8e7; }
    .status-meta { color: var(--muted); }
    .status-banner-inline {
      margin-left: auto;
      background: var(--alert);
      color: #fff;
      padding: 2px 8px;
      font-weight: 700;
      font-size: 11px;
    }
    .status-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
    .status-cell {
      padding: 11px 14px;
      border-right: 1px solid var(--border-soft);
    }
    .status-cell:last-child { border-right: none; }
    .status-label {
      font-family: var(--mono);
      font-size: 10.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--muted);
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 6px;
      margin-bottom: 3px;
    }
    .status-val {
      font-weight: 700;
      font-size: 14px;
      line-height: 1.25;
    }
    .status-sub {
      font-family: var(--mono);
      font-size: 11px;
      color: var(--muted);
      margin-top: 2px;
    }
    .status-pill {
      font-size: 10px;
      padding: 1px 5px;
      border-radius: 2px;
      font-weight: 700;
    }
    .status-pill-ok { background: var(--accent-bg); color: var(--accent); }
    .status-pill-alert { background: var(--alert-bg); color: var(--alert); }
    .status-pill-muted { background: #eae6dc; color: #3d3b36; }

    /* Sweatpals-inspired 7-day strip */
    .seven-day-strip {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 8px;
      margin-bottom: 18px;
    }
    .day-chip {
      background: var(--card);
      border: 1.5px solid var(--border-soft);
      padding: 10px 8px;
      text-align: center;
      cursor: pointer;
      font-family: var(--sans);
      transition: border-color 0.12s, background 0.12s;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2px;
    }
    .day-chip:hover { border-color: var(--ink); }
    .day-chip.active {
      background: var(--ink);
      color: #fff;
      border-color: var(--ink);
    }
    .day-chip-wk {
      font-family: var(--mono);
      font-size: 10.5px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      opacity: 0.78;
    }
    .day-chip-num {
      font-family: var(--serif);
      font-size: 20px;
      font-weight: 700;
      line-height: 1.1;
    }
    .day-chip-count {
      font-family: var(--mono);
      font-size: 10.5px;
      padding: 1px 6px;
      border-radius: 99px;
      background: #efebe0;
      color: var(--ink);
      margin-top: 2px;
    }
    .day-chip.active .day-chip-count {
      background: #fff;
      color: var(--ink);
    }

    /* Eventbrite-inspired Timeframe Tabs + Category Pills */
    .controls-bar {
      background: var(--card);
      border: 2px solid var(--border);
      padding: 14px 16px;
      margin-bottom: 18px;
    }
    .tabs-row {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--border-soft);
      margin-bottom: 12px;
    }
    .time-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .time-tab {
      font-family: var(--mono);
      font-size: 12px;
      font-weight: 700;
      padding: 6px 12px;
      border: 1.5px solid var(--border);
      background: #fff;
      color: var(--ink);
      cursor: pointer;
    }
    .time-tab.active {
      background: var(--ink);
      color: #fff;
    }
    .search-input {
      font-family: var(--mono);
      font-size: 12px;
      padding: 7px 11px;
      border: 1.5px solid var(--border);
      min-width: 240px;
      background: #fff;
    }
    .cat-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .cat-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .cat-filter-pill {
      font-family: var(--mono);
      font-size: 11.5px;
      padding: 4px 10px;
      border: 1px solid var(--border-soft);
      background: var(--paper);
      cursor: pointer;
      font-weight: 600;
    }
    .cat-filter-pill.active {
      background: var(--accent);
      color: #fff;
      border-color: var(--accent);
    }
    .results-count {
      font-family: var(--mono);
      font-size: 12px;
      color: var(--muted);
    }

    /* Event Cards */
    .events-list {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .event-card {
      background: var(--card);
      border: 2px solid var(--border);
      padding: 14px 16px;
      display: grid;
      grid-template-columns: 84px 1fr auto;
      gap: 16px;
      align-items: start;
    }
    .event-card.hidden-event { display: none; }
    .event-date-col {
      border: 1.5px solid var(--border);
      background: var(--paper);
      text-align: center;
      padding: 8px 6px;
    }
    .event-date-top {
      font-family: var(--mono);
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
    }
    .event-date-day {
      font-family: var(--mono);
      font-size: 11px;
      color: var(--muted);
      margin-top: 2px;
    }
    .event-meta-top {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
      margin-bottom: 5px;
    }
    .cat-pill {
      font-family: var(--mono);
      font-size: 10.5px;
      font-weight: 700;
      text-transform: uppercase;
      padding: 2px 7px;
      background: #efebe0;
      border: 1px solid #cfc9b8;
    }
    .cat-town { background: #e8eef5; border-color: #b7c8dd; color: #193b5c; }
    .cat-library { background: #ede8f5; border-color: #c7bce0; color: #3d246c; }
    .cat-outdoors { background: var(--accent-bg); border-color: #9ec5b5; color: var(--accent); }
    .cat-arts { background: #f8eae4; border-color: #dfc0b2; color: #753017; }
    .cat-business { background: var(--warn-bg); border-color: #e6c677; color: var(--warn); }
    .source-badge {
      font-family: var(--mono);
      font-size: 10.5px;
      color: var(--muted);
    }
    .featured-badge {
      font-family: var(--mono);
      font-size: 10px;
      font-weight: 700;
      background: var(--ink);
      color: #fff;
      padding: 2px 6px;
    }
    .event-title {
      margin: 0 0 4px;
      font-family: var(--serif);
      font-size: 19px;
      font-weight: 700;
      line-height: 1.25;
    }
    .event-title a { text-decoration: none; }
    .event-title a:hover { text-decoration: underline; color: var(--accent); }
    .event-where-when {
      font-family: var(--mono);
      font-size: 12.5px;
      color: #2c2b28;
      margin-bottom: 6px;
    }
    .event-where-when .sep { margin: 0 6px; color: var(--muted); }
    .event-summary {
      margin: 0;
      font-size: 14px;
      color: #32302c;
    }
    .btn-outline {
      font-family: var(--mono);
      font-size: 11.5px;
      font-weight: 700;
      text-decoration: none;
      padding: 6px 10px;
      border: 1.5px solid var(--border);
      background: #fff;
      white-space: nowrap;
      display: inline-block;
    }
    .btn-outline:hover { background: var(--ink); color: #fff; }
    .empty-state {
      background: var(--card);
      border: 2px dashed var(--border-soft);
      padding: 36px 20px;
      text-align: center;
      display: none;
    }
    .empty-state.visible { display: block; }
    .footer-note {
      margin-top: 28px;
      font-family: var(--mono);
      font-size: 11.5px;
      color: var(--muted);
      text-align: center;
    }

    @media (max-width: 820px) {
      .status-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .status-cell { border-bottom: 1px solid var(--border-soft); }
      .seven-day-strip { grid-template-columns: repeat(4, minmax(0, 1fr)); }
      .event-card { grid-template-columns: 1fr; gap: 10px; }
      .event-date-col { display: flex; gap: 10px; align-items: baseline; text-align: left; }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <div class="brand">
        ${renderCoveredBridgeEmblemSvg(54, 24)}
        <div>
          <div class="brand-title">The Cornwall Dispatch — What's Happening</div>
          <div class="brand-sub">Cornwall &amp; West Cornwall, CT · Community Calendar &amp; Town Status</div>
        </div>
      </div>
      <div class="top-actions">
        <a class="nav-btn nav-btn-ics" href="/api/calendar?format=ics">&#x1F4C5; Subscribe .ics</a>
        <a class="nav-btn" href="/?frame=1">E-Ink Display</a>
        <a class="nav-btn" href="/admin">Pressroom Admin</a>
      </div>
    </div>
  </header>

  <main class="container">
    ${renderStatusStrip(props.fullView)}

    <section class="seven-day-strip" aria-label="Next 7 Days">
      ${sevenDays
        .map(
          (d) => `
          <button
            type="button"
            class="day-chip"
            data-day-iso="${escapeHtml(d.iso)}"
          >
            <span class="day-chip-wk">${escapeHtml(d.weekdayShort)}</span>
            <span class="day-chip-num">${d.dayNum}</span>
            <span class="day-chip-count">${d.count} ${d.count === 1 ? 'event' : 'events'}</span>
          </button>`,
        )
        .join('')}
    </section>

    <section class="controls-bar">
      <div class="tabs-row">
        <div class="time-tabs" role="tablist" aria-label="Timeframe">
          <button type="button" class="time-tab active" data-range="all">All Upcoming</button>
          <button type="button" class="time-tab" data-range="today">Today</button>
          <button type="button" class="time-tab" data-range="weekend">This Weekend</button>
          <button type="button" class="time-tab" data-range="next-week">Next Week</button>
        </div>
        <input
          id="whats-on-search"
          class="search-input"
          type="search"
          placeholder="Search events, venues, towns…"
          aria-label="Search events"
        />
      </div>
      <div class="cat-row">
        <div class="cat-pills" role="group" aria-label="Categories">
          ${categories
            .map(
              (c, idx) =>
                `<button type="button" class="cat-filter-pill ${idx === 0 ? 'active' : ''}" data-cat="${escapeHtml(c.id)}">${escapeHtml(c.label)}</button>`,
            )
            .join('')}
        </div>
        <div id="whats-on-count" class="results-count">${sortedEvents.length} upcoming events</div>
      </div>
    </section>

    <section id="events-list" class="events-list">
      ${eventCardsHtml}
    </section>

    <div id="whats-on-empty" class="empty-state ${sortedEvents.length === 0 ? 'visible' : ''}">
      <p style="font-family:var(--serif);font-size:18px;margin:0 0 8px;">No matching events for this filter.</p>
      <p style="color:var(--muted);margin:0 0 14px;font-size:13px;">Try clearing your date or category filter to see all upcoming Cornwall gatherings.</p>
      <button type="button" id="reset-filters-btn" class="time-tab">Reset All Filters</button>
    </div>

    <p class="footer-note">
      Updated ${escapeHtml(props.generatedAt)} · Curated from the Cornwall Chronicle, Town of Cornwall, Cornwall Library &amp; local organizations.
    </p>
  </main>

  <script>
    (function () {
      var TODAY_ISO = ${JSON.stringify(todayParts.iso)};
      var WEEKEND_START = ${JSON.stringify(weekendStartIso)};
      var WEEKEND_END = ${JSON.stringify(weekendEndIso)};
      var NEXT_WEEK_START = ${JSON.stringify(nextWeekStartIso)};
      var NEXT_WEEK_END = ${JSON.stringify(nextWeekEndIso)};

      var state = {
        range: 'all',
        dayIso: '',
        category: 'all',
        query: ''
      };

      var cards = Array.prototype.slice.call(document.querySelectorAll('.event-card'));
      var timeTabs = Array.prototype.slice.call(document.querySelectorAll('.time-tab[data-range]'));
      var dayChips = Array.prototype.slice.call(document.querySelectorAll('.day-chip'));
      var catPills = Array.prototype.slice.call(document.querySelectorAll('.cat-filter-pill'));
      var searchInput = document.getElementById('whats-on-search');
      var countEl = document.getElementById('whats-on-count');
      var emptyEl = document.getElementById('whats-on-empty');
      var resetBtn = document.getElementById('reset-filters-btn');

      function applyFilters() {
        var visible = 0;
        var q = state.query.toLowerCase();

        cards.forEach(function (card) {
          var evDate = card.getAttribute('data-date') || '';
          var evCat = card.getAttribute('data-category') || '';
          var isIso = /^\\d{4}-\\d{2}-\\d{2}$/.test(evDate);

          var matchRange = true;
          if (state.dayIso) {
            matchRange = evDate === state.dayIso;
          } else if (state.range === 'today') {
            matchRange = evDate === TODAY_ISO;
          } else if (state.range === 'weekend') {
            matchRange = isIso && evDate >= WEEKEND_START && evDate <= WEEKEND_END;
          } else if (state.range === 'next-week') {
            matchRange = isIso && evDate >= NEXT_WEEK_START && evDate <= NEXT_WEEK_END;
          }

          var matchCat = state.category === 'all' || evCat === state.category;
          var matchQuery = !q || (card.textContent || '').toLowerCase().indexOf(q) !== -1;

          var show = matchRange && matchCat && matchQuery;
          card.classList.toggle('hidden-event', !show);
          if (show) visible++;
        });

        if (countEl) {
          countEl.textContent = visible + (visible === 1 ? ' upcoming event' : ' upcoming events');
        }
        if (emptyEl) {
          emptyEl.classList.toggle('visible', visible === 0);
        }
      }

      timeTabs.forEach(function (btn) {
        btn.addEventListener('click', function () {
          state.range = btn.getAttribute('data-range') || 'all';
          state.dayIso = '';
          dayChips.forEach(function (c) { c.classList.remove('active'); });
          timeTabs.forEach(function (t) { t.classList.toggle('active', t === btn); });
          applyFilters();
        });
      });

      dayChips.forEach(function (chip) {
        chip.addEventListener('click', function () {
          var iso = chip.getAttribute('data-day-iso') || '';
          if (state.dayIso === iso) {
            state.dayIso = '';
            chip.classList.remove('active');
          } else {
            state.dayIso = iso;
            dayChips.forEach(function (c) { c.classList.toggle('active', c === chip); });
            timeTabs.forEach(function (t) { t.classList.remove('active'); });
          }
          applyFilters();
        });
      });

      catPills.forEach(function (pill) {
        pill.addEventListener('click', function () {
          state.category = pill.getAttribute('data-cat') || 'all';
          catPills.forEach(function (p) { p.classList.toggle('active', p === pill); });
          applyFilters();
        });
      });

      if (searchInput) {
        searchInput.addEventListener('input', function () {
          state.query = searchInput.value.trim();
          applyFilters();
        });
      }

      if (resetBtn) {
        resetBtn.addEventListener('click', function () {
          state.range = 'all';
          state.dayIso = '';
          state.category = 'all';
          state.query = '';
          if (searchInput) searchInput.value = '';
          dayChips.forEach(function (c) { c.classList.remove('active'); });
          timeTabs.forEach(function (t) {
            t.classList.toggle('active', t.getAttribute('data-range') === 'all');
          });
          catPills.forEach(function (p) {
            p.classList.toggle('active', p.getAttribute('data-cat') === 'all');
          });
          applyFilters();
        });
      }
    })();
  </script>
</body>
</html>`;
}
