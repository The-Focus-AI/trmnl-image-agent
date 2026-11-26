import { escapeHtml, renderMoonMedallionSvg } from '../../render/svg.js';
import type { HourlyPoint } from '../../types.js';
import {
  renderEmailEventsRows,
  renderEmailFooter,
  renderEmailHeaderAndPreheader,
  type EmailPalette,
} from '../email-helpers.js';
import type { MockupDefinition, TownPublicationData } from '../types.js';

function renderSwissHourlySvg(hourly: HourlyPoint[]): string {
  const pts = hourly.slice(0, 12);
  const w = 440;
  const h = 210;
  const padL = 40;
  const padR = 16;
  const padT = 28;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const temps = pts.map((p) => p.tempF);
  const minT = Math.min(...temps);
  const maxT = Math.max(...temps);
  const lo = minT - 3;
  const hi = maxT + 3;
  const span = Math.max(1, hi - lo);
  const xAt = (i: number) => padL + (i / Math.max(1, pts.length - 1)) * plotW;
  const yAt = (t: number) => padT + (1 - (t - lo) / span) * plotH;

  const polyline = pts.map((p, i) => `${xAt(i).toFixed(1)},${yAt(p.tempF).toFixed(1)}`).join(' ');
  const bars = pts
    .map((p, i) => {
      if (p.precipPct < 15) return '';
      const bw = Math.max(8, plotW / pts.length - 6);
      const bh = Math.max(6, (p.precipPct / 100) * (plotH * 0.45));
      const bx = xAt(i) - bw / 2;
      const by = padT + plotH - bh;
      return `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" fill="#d9381e" opacity="0.22" />`;
    })
    .join('');

  const labels = pts
    .map((p, i) => {
      if (i % 3 !== 0 && i !== pts.length - 1) return '';
      return `<text x="${xAt(i).toFixed(1)}" y="${h - 10}" text-anchor="middle" font-family="'Space Grotesk', sans-serif" font-size="13" font-weight="600" fill="#4e4e52">${escapeHtml(p.hourLabel)}</text>`;
    })
    .join('');

  const nodes = pts
    .map((p, i) => {
      const cx = xAt(i).toFixed(1);
      const cy = yAt(p.tempF).toFixed(1);
      const isEnd = i === 0 || i === pts.length - 1;
      return `<circle cx="${cx}" cy="${cy}" r="${isEnd ? 5 : 3}" fill="${isEnd ? '#d9381e' : '#0b0b0c'}" />`;
    })
    .join('');

  return `<svg viewBox="0 0 ${w} ${h}" width="100%" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="12 hour temperature and precipitation curve from ${maxT} to ${minT} degrees">
    <line x1="${padL}" y1="${padT}" x2="${w - padR}" y2="${padT}" stroke="#d5d5cf" stroke-width="1" />
    <line x1="${padL}" y1="${padT + plotH / 2}" x2="${w - padR}" y2="${padT + plotH / 2}" stroke="#d5d5cf" stroke-width="1" stroke-dasharray="4 4" />
    <line x1="${padL}" y1="${padT + plotH}" x2="${w - padR}" y2="${padT + plotH}" stroke="#0b0b0c" stroke-width="2" />
    <text x="${padL - 8}" y="${padT + 5}" text-anchor="end" font-family="'Space Grotesk', sans-serif" font-size="13" font-weight="700" fill="#0b0b0c">${maxT}°</text>
    <text x="${padL - 8}" y="${padT + plotH}" text-anchor="end" font-family="'Space Grotesk', sans-serif" font-size="13" font-weight="700" fill="#0b0b0c">${minT}°</text>
    ${bars}
    <polyline fill="none" stroke="#0b0b0c" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" points="${polyline}" />
    ${nodes}
    ${labels}
  </svg>`;
}

function renderAlmanacWeb(data: TownPublicationData) {
  const styles = `
    :root {
      --bg: #f2f5f2;
      --surface: #e5ece6;
      --ink: #13261d;
      --muted: #42574c;
      --accent: #2d5a43;
      --rule: #c2d1c6;
      --text-heading: 1.375rem;
      --text-body: 1.0625rem;
      --text-sm: 0.875rem;
    }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--ink);
      font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: var(--text-body);
      line-height: 1.62;
      font-variant-numeric: tabular-nums;
    }
    .alm-page {
      max-width: 1080px;
      margin: 0 auto;
      padding: 32px 24px 72px;
    }
    .alm-masthead {
      display: grid;
      grid-template-columns: 1fr auto;
      align-items: center;
      gap: 24px;
      padding-bottom: 24px;
      border-bottom: 2px solid var(--ink);
    }
    .alm-title {
      font-family: 'Fraunces', Georgia, serif;
      font-size: clamp(2.4rem, 5vw, 3.9rem);
      font-weight: 700;
      line-height: 0.96;
      letter-spacing: -0.03em;
      margin: 0 0 8px;
    }
    .alm-subline {
      font-size: var(--text-sm);
      color: var(--muted);
    }
    .alm-moon {
      display: flex;
      align-items: center;
      gap: 14px;
      background: var(--surface);
      padding: 10px 16px;
      border-radius: 999px;
    }
    .alm-moon-meta {
      font-size: var(--text-sm);
      line-height: 1.35;
    }
    .alm-moon-meta strong {
      display: block;
      color: var(--ink);
    }
    .alm-spread {
      display: grid;
      grid-template-columns: 4fr 8fr;
      gap: 36px;
      margin-top: 28px;
    }
    .alm-ledger {
      background: var(--surface);
      padding: 22px;
      border-radius: 10px;
      align-self: start;
    }
    .alm-ledger h2 {
      font-family: 'Fraunces', Georgia, serif;
      font-size: var(--text-heading);
      margin: 0 0 14px;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--rule);
    }
    .alm-row {
      padding: 10px 0;
      border-bottom: 1px solid var(--rule);
    }
    .alm-row:last-child {
      border-bottom: 0;
    }
    .alm-row-label {
      font-size: var(--text-sm);
      color: var(--muted);
    }
    .alm-row-val {
      font-weight: 700;
      font-size: var(--text-body);
      margin-top: 2px;
    }
    .alm-essay h1 {
      font-family: 'Fraunces', Georgia, serif;
      font-size: clamp(1.9rem, 3.6vw, 2.7rem);
      line-height: 1.08;
      letter-spacing: -0.025em;
      margin: 0 0 12px;
    }
    .alm-deck {
      font-family: 'Fraunces', Georgia, serif;
      font-size: var(--text-heading);
      color: var(--muted);
      line-height: 1.4;
      margin: 0 0 20px;
    }
    .alm-art {
      margin: 0 0 20px;
    }
    .alm-art img {
      width: 100%;
      aspect-ratio: 3 / 2;
      object-fit: cover;
      border-radius: 8px;
    }
    .alm-caption {
      font-size: var(--text-sm);
      color: var(--muted);
      margin-top: 8px;
    }
    .alm-prose p {
      margin: 0 0 14px;
      max-width: 65ch;
    }
    .alm-lower {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 36px;
      margin-top: 38px;
      padding-top: 28px;
      border-top: 1px solid var(--rule);
    }
    .alm-lower h2 {
      font-family: 'Fraunces', Georgia, serif;
      font-size: var(--text-heading);
      margin: 0 0 14px;
    }
    .alm-event {
      padding: 12px 0;
      border-bottom: 1px solid var(--rule);
    }
    .alm-event-when {
      font-size: var(--text-sm);
      font-weight: 600;
      color: var(--accent);
    }
    .alm-event-title {
      font-family: 'Fraunces', Georgia, serif;
      font-weight: 700;
      font-size: var(--text-body);
      margin: 2px 0;
    }
    .alm-event-where {
      font-size: var(--text-sm);
      color: var(--muted);
    }
    .alm-subscribe {
      margin-top: 40px;
      padding: 26px;
      background: var(--surface);
      border-radius: 10px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 18px;
    }
    .alm-subscribe h2 {
      font-family: 'Fraunces', Georgia, serif;
      font-size: var(--text-heading);
      margin: 0 0 4px;
    }
    .alm-subscribe p {
      margin: 0;
      font-size: var(--text-sm);
      color: var(--muted);
    }
    .alm-form {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .alm-form input[type="email"] {
      padding: 10px 14px;
      border: 1px solid var(--rule);
      border-radius: 6px;
      background: #ffffff;
      color: var(--ink);
      font-size: var(--text-body);
      min-width: 240px;
      font-family: inherit;
    }
    .alm-form button {
      padding: 10px 18px;
      border: 0;
      border-radius: 6px;
      background: var(--ink);
      color: #ffffff;
      font-size: var(--text-body);
      font-weight: 600;
      cursor: pointer;
      font-family: inherit;
      transition: background-color 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .alm-form button:hover {
      background: var(--accent);
    }
    .alm-sub-status {
      width: 100%;
      font-size: var(--text-sm);
      color: var(--accent);
      font-weight: 600;
    }
    @media (max-width: 860px) {
      .alm-masthead, .alm-spread, .alm-lower {
        grid-template-columns: 1fr;
      }
      .alm-moon {
        justify-self: start;
      }
    }
  `;

  const bodyHtml = `
  <main class="alm-page">
    <header class="alm-masthead">
      <div>
        <div class="alm-title">The Housatonic Almanac</div>
        <div class="alm-subline">${escapeHtml(data.issueDate)} · ${escapeHtml(data.townLine)}</div>
      </div>
      <div class="alm-moon">
        ${renderMoonMedallionSvg(data.almanac.moonPhaseFraction, 68)}
        <div class="alm-moon-meta">
          <strong>${escapeHtml(data.almanac.moonPhaseName)}</strong>
          <span>${data.almanac.moonIlluminationPct}% illuminated · ${escapeHtml(data.almanac.dayLengthLabel)} daylight</span>
        </div>
      </div>
    </header>

    <section class="alm-spread">
      <aside class="alm-ledger" aria-label="Seasonal field conditions">
        <h2>Field conditions</h2>
        <div class="alm-row">
          <div class="alm-row-label">Seasonal window</div>
          <div class="alm-row-val">${escapeHtml(data.seasonalSpotlight.headline)}</div>
        </div>
        <div class="alm-row">
          <div class="alm-row-label">Sky and temperature</div>
          <div class="alm-row-val">${data.weather.currentTempF}°F · High ${data.weather.highF}° / Low ${data.weather.lowF}°</div>
        </div>
        <div class="alm-row">
          <div class="alm-row-label">Wind advisory</div>
          <div class="alm-row-val">${escapeHtml(data.weather.wind)}</div>
        </div>
        <div class="alm-row">
          <div class="alm-row-label">Housatonic at Falls Village</div>
          <div class="alm-row-val">${escapeHtml(data.river.readingLabel)} · ${escapeHtml(data.river.statusLabel)}</div>
        </div>
        <div class="alm-row">
          <div class="alm-row-label">Sunrise and sunset</div>
          <div class="alm-row-val">${escapeHtml(data.almanac.sunrise)} / ${escapeHtml(data.almanac.sunset)}</div>
        </div>
        <div class="alm-row">
          <div class="alm-row-label">Town brief highlight</div>
          <div class="alm-row-val">${escapeHtml(data.leadStory.headline)}</div>
        </div>
      </aside>

      <article class="alm-essay">
        <h1>${escapeHtml(data.natureColumn.title)}</h1>
        <p class="alm-deck">${escapeHtml(data.natureColumn.summary)}</p>
        <figure class="alm-art">
          <img src="/mockup-assets/housatonic-woods.png" alt="Botanical gouache illustration of granite stone walls, eastern hemlock branches, and the Housatonic valley" />
          <figcaption class="alm-caption">${escapeHtml(data.almanac.phenologyNote)}</figcaption>
        </figure>
        <div class="alm-prose">
          ${data.natureColumn.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}
        </div>
      </article>
    </section>

    <section class="alm-lower">
      <div>
        <h2>Town notes and civic record</h2>
        <div class="alm-prose">
          <p><strong>${escapeHtml(data.leadStory.headline)}.</strong> ${escapeHtml(data.leadStory.paragraphs[0] ?? '')}</p>
          ${data.briefs
            .slice(0, 4)
            .map((b) => `<p><strong>${escapeHtml(b.headline)}.</strong> ${escapeHtml(b.body)}</p>`)
            .join('')}
        </div>
      </div>

      <div>
        <h2>Gatherings around Cornwall</h2>
        ${data.events
          .slice(0, 6)
          .map(
            (ev) => `
          <div class="alm-event">
            <div class="alm-event-when">${escapeHtml(ev.dayShort)}, ${escapeHtml(ev.dateLabel)} · ${escapeHtml(ev.time)}</div>
            <div class="alm-event-title">${escapeHtml(ev.title)}</div>
            <div class="alm-event-where">${escapeHtml(ev.location)}</div>
          </div>`,
          )
          .join('')}
      </div>
    </section>

    <section class="alm-subscribe" aria-label="Almanac newsletter signup">
      <div>
        <h2>Receive the Sunday Field Letter</h2>
        <p>Seasonal phenology notes, river flows, and calm weekend gatherings across Cornwall.</p>
      </div>
      <form class="alm-form" data-newsletter-form>
        <input type="email" required placeholder="woods@cornwallct.org" aria-label="Email address" />
        <button type="submit">Join the letter</button>
        <div class="alm-sub-status" data-subscribe-status hidden></div>
      </form>
    </section>
  </main>`;

  return {
    title: 'The Housatonic Almanac',
    fontsHref:
      'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,700&family=Source+Sans+3:wght@400;600;700&display=swap',
    styles,
    bodyHtml,
  };
}

function renderAlmanacEmail(data: TownPublicationData) {
  const palette: EmailPalette = {
    outerBg: '#e4ebe5',
    cardBg: '#f2f5f2',
    headerBg: '#f2f5f2',
    headerInk: '#13261d',
    ink: '#13261d',
    muted: '#42574c',
    accent: '#2d5a43',
    border: '#c2d1c6',
    tintBg: '#e5ece6',
    fontBody: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    fontDisplay: 'Georgia, "Times New Roman", serif',
    maxWidth: 600,
  };

  const subject = `The Housatonic Almanac: ${data.natureColumn.title}`;
  const preheader = `Moon ${data.almanac.moonPhaseName} (${data.almanac.moonIlluminationPct}%), river ${data.river.readingLabel}, and Cornwall weekend walks.`;

  const html = `${renderEmailHeaderAndPreheader(preheader, subject, palette)}
          <tr>
            <td style="padding:26px 28px 18px;border-bottom:2px solid ${palette.ink};">
              <div style="font-family:${palette.fontDisplay};font-size:30px;font-weight:700;color:${palette.ink};line-height:1.05;">The Housatonic Almanac</div>
              <div style="font-size:13px;color:${palette.muted};margin-top:6px;">${escapeHtml(data.issueDate)} &middot; ${escapeHtml(data.almanac.moonPhaseName)} (${data.almanac.moonIlluminationPct}% lit)</div>
            </td>
          </tr>
          <tr>
            <td style="padding:22px 28px;">
              <img src="http://localhost:3000/mockup-assets/housatonic-woods.png" alt="Cornwall woodland gouache" width="544" style="width:100%;max-width:544px;height:auto;display:block;border-radius:6px;margin:0 0 18px;" />
              <h1 style="font-family:${palette.fontDisplay};font-size:24px;line-height:1.15;margin:0 0 10px;color:${palette.ink};">${escapeHtml(data.natureColumn.title)}</h1>
              <p style="font-size:15px;line-height:1.6;margin:0 0 12px;">${escapeHtml(data.natureColumn.paragraphs[0] ?? '')}</p>
              <p style="font-size:15px;line-height:1.6;margin:0;">${escapeHtml(data.natureColumn.paragraphs[1] ?? '')}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px;background-color:${palette.tintBg};border-top:1px solid ${palette.border};border-bottom:1px solid ${palette.border};">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                <tr>
                  <td style="font-size:13px;color:${palette.ink};padding:4px 0;"><strong>Sun:</strong> ${escapeHtml(data.almanac.sunrise)} to ${escapeHtml(data.almanac.sunset)} (${escapeHtml(data.almanac.dayLengthLabel)})</td>
                  <td style="font-size:13px;color:${palette.ink};padding:4px 0;text-align:right;"><strong>River:</strong> ${escapeHtml(data.river.readingLabel)} (${escapeHtml(data.river.statusLabel)})</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 28px;">
              <h2 style="font-family:${palette.fontDisplay};font-size:19px;margin:0 0 10px;color:${palette.ink};">In town this week</h2>
              <p style="font-size:14px;line-height:1.55;margin:0 0 14px;"><strong>${escapeHtml(data.leadStory.headline)}:</strong> ${escapeHtml(data.leadStory.deck)}</p>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                ${renderEmailEventsRows(data.events, palette, 5)}
              </table>
            </td>
          </tr>
          ${renderEmailFooter('The Housatonic Almanac', data, palette)}`;

  return { subject, preheader, html };
}

function renderSwissWeb(data: TownPublicationData) {
  const styles = `
    :root {
      --bg: #f5f5f3;
      --surface: #eaeae6;
      --ink: #0b0b0c;
      --muted: #4e4e52;
      --accent: #d9381e;
      --rule: #c8c8c2;
      --text-heading: 1.375rem;
      --text-body: 1rem;
      --text-sm: 0.875rem;
    }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--ink);
      font-family: 'DM Sans', -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: var(--text-body);
      line-height: 1.55;
      font-variant-numeric: tabular-nums;
    }
    .sw-wrap {
      max-width: 1180px;
      margin: 0 auto;
      padding: 28px 24px 72px;
    }
    .sw-masthead {
      border-bottom: 3px solid var(--ink);
      padding-bottom: 18px;
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px;
    }
    .sw-wordmark {
      font-family: 'Space Grotesk', sans-serif;
      font-size: clamp(2.5rem, 5.4vw, 4.4rem);
      font-weight: 700;
      line-height: 0.92;
      letter-spacing: -0.04em;
    }
    .sw-dateline {
      font-size: var(--text-sm);
      font-weight: 500;
      color: var(--muted);
      text-align: right;
    }
    .sw-kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      border-bottom: 1.5px solid var(--ink);
    }
    .sw-kpi {
      padding: 16px 18px;
      border-right: 1px solid var(--rule);
    }
    .sw-kpi:last-child {
      border-right: 0;
    }
    .sw-kpi-label {
      font-size: var(--text-sm);
      color: var(--muted);
      font-weight: 500;
    }
    .sw-kpi-value {
      font-family: 'Space Grotesk', sans-serif;
      font-size: var(--text-heading);
      font-weight: 700;
      letter-spacing: -0.02em;
      margin-top: 4px;
    }
    .sw-kpi.is-alert .sw-kpi-value {
      color: var(--accent);
    }
    .sw-main-grid {
      display: grid;
      grid-template-columns: 7fr 5fr;
      gap: 32px;
      margin-top: 28px;
      padding-bottom: 32px;
      border-bottom: 1.5px solid var(--ink);
    }
    .sw-lead {
      border-left: 5px solid var(--accent);
      padding-left: 22px;
    }
    .sw-lead h1 {
      font-family: 'Space Grotesk', sans-serif;
      font-size: clamp(2rem, 3.6vw, 2.9rem);
      line-height: 1.04;
      letter-spacing: -0.03em;
      margin: 0 0 12px;
    }
    .sw-deck {
      font-size: var(--text-heading);
      line-height: 1.38;
      color: var(--muted);
      margin: 0 0 18px;
    }
    .sw-lead p {
      margin: 0 0 14px;
      max-width: 65ch;
    }
    .sw-chart-box {
      background: var(--surface);
      padding: 20px;
    }
    .sw-chart-box h2 {
      font-family: 'Space Grotesk', sans-serif;
      font-size: var(--text-heading);
      letter-spacing: -0.02em;
      margin: 0 0 6px;
    }
    .sw-chart-sub {
      font-size: var(--text-sm);
      color: var(--muted);
      margin: 0 0 12px;
    }
    .sw-timetable {
      margin-top: 32px;
    }
    .sw-timetable h2 {
      font-family: 'Space Grotesk', sans-serif;
      font-size: var(--text-heading);
      letter-spacing: -0.02em;
      margin: 0 0 14px;
    }
    .sw-table {
      width: 100%;
      border-collapse: collapse;
      border-top: 2px solid var(--ink);
    }
    .sw-table th {
      text-align: left;
      padding: 10px 12px;
      font-size: var(--text-sm);
      font-weight: 600;
      color: var(--muted);
      border-bottom: 1.5px solid var(--ink);
    }
    .sw-table td {
      padding: 12px;
      border-bottom: 1px solid var(--rule);
      vertical-align: top;
      font-size: var(--text-body);
    }
    .sw-td-date {
      font-weight: 700;
      white-space: nowrap;
      color: var(--accent);
    }
    .sw-td-time {
      white-space: nowrap;
      color: var(--muted);
    }
    .sw-briefs-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 24px;
      margin-top: 32px;
      padding-top: 26px;
      border-top: 1.5px solid var(--ink);
    }
    .sw-brief-cell h3 {
      font-family: 'Space Grotesk', sans-serif;
      font-size: var(--text-body);
      font-weight: 700;
      margin: 0 0 6px;
    }
    .sw-brief-cell p {
      margin: 0;
      font-size: var(--text-sm);
      color: var(--muted);
      max-width: 65ch;
    }
    .sw-subscribe {
      margin-top: 36px;
      padding: 24px;
      background: var(--ink);
      color: #ffffff;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 18px;
    }
    .sw-subscribe h2 {
      font-family: 'Space Grotesk', sans-serif;
      font-size: var(--text-heading);
      margin: 0 0 4px;
    }
    .sw-subscribe p {
      margin: 0;
      font-size: var(--text-sm);
      color: #d4d4d8;
    }
    .sw-form {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .sw-form input[type="email"] {
      padding: 10px 14px;
      border: 0;
      background: #ffffff;
      color: var(--ink);
      font-size: var(--text-body);
      min-width: 240px;
      font-family: inherit;
    }
    .sw-form button {
      padding: 10px 18px;
      border: 0;
      background: var(--accent);
      color: #ffffff;
      font-size: var(--text-body);
      font-weight: 700;
      cursor: pointer;
      font-family: inherit;
      transition: opacity 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .sw-form button:hover {
      opacity: 0.9;
    }
    .sw-sub-status {
      width: 100%;
      font-size: var(--text-sm);
      color: #fca5a5;
      font-weight: 600;
    }
    @media (max-width: 860px) {
      .sw-kpi-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .sw-kpi {
        border-bottom: 1px solid var(--rule);
      }
      .sw-main-grid, .sw-briefs-grid {
        grid-template-columns: 1fr;
      }
      .sw-dateline {
        text-align: left;
      }
    }
    @media (max-width: 600px) {
      .sw-table th:nth-child(4), .sw-table td:nth-child(4) {
        display: none;
      }
    }
  `;

  const bodyHtml = `
  <main class="sw-wrap">
    <header class="sw-masthead">
      <div class="sw-wordmark">Northwest Signal</div>
      <div class="sw-dateline">
        <div>${escapeHtml(data.townLine)}</div>
        <div>${escapeHtml(data.issueDate)}</div>
      </div>
    </header>

    <section class="sw-kpi-grid" aria-label="Civic and weather signals">
      <div class="sw-kpi is-alert">
        <div class="sw-kpi-label">Advisory status</div>
        <div class="sw-kpi-value">Wind Advisory · 40 to 50 mph</div>
      </div>
      <div class="sw-kpi">
        <div class="sw-kpi-label">Temperature</div>
        <div class="sw-kpi-value">${data.weather.currentTempF}°F (${data.weather.highF}° / ${data.weather.lowF}°)</div>
      </div>
      <div class="sw-kpi">
        <div class="sw-kpi-label">Housatonic gage 01199000</div>
        <div class="sw-kpi-value">${escapeHtml(data.river.readingLabel)} · ${escapeHtml(data.river.statusLabel)}</div>
      </div>
      <div class="sw-kpi">
        <div class="sw-kpi-label">Region 1 schools</div>
        <div class="sw-kpi-value">${escapeHtml(data.schools.statusLabel)}</div>
      </div>
    </section>

    <section class="sw-main-grid">
      <article class="sw-lead">
        <h1>${escapeHtml(data.leadStory.headline)}</h1>
        <p class="sw-deck">${escapeHtml(data.leadStory.deck)}</p>
        ${data.leadStory.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}
      </article>

      <aside class="sw-chart-box" aria-label="12 hour weather curve">
        <h2>Twelve-hour sky and temperature</h2>
        <p class="sw-chart-sub">${escapeHtml(data.weather.summaryLine)} ${escapeHtml(data.weather.lookaheadLine)}</p>
        ${renderSwissHourlySvg(data.weather.hourly)}
        <p class="sw-chart-sub" style="margin-top:12px;margin-bottom:0;">${escapeHtml(data.alertBanner ?? '')}</p>
      </aside>
    </section>

    <section class="sw-timetable">
      <h2>Cornwall schedule timetable</h2>
      <table class="sw-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Time</th>
            <th>Event</th>
            <th>Location</th>
          </tr>
        </thead>
        <tbody>
          ${data.events
            .slice(0, 8)
            .map(
              (ev) => `
            <tr>
              <td class="sw-td-date">${escapeHtml(ev.dayShort)}, ${escapeHtml(ev.dateLabel)}</td>
              <td class="sw-td-time">${escapeHtml(ev.time)}</td>
              <td><strong>${escapeHtml(ev.title)}</strong></td>
              <td>${escapeHtml(ev.location)}</td>
            </tr>`,
            )
            .join('')}
        </tbody>
      </table>
    </section>

    <section class="sw-briefs-grid" aria-label="Civic dispatches">
      ${data.briefs
        .slice(0, 3)
        .map(
          (b) => `
        <article class="sw-brief-cell">
          <h3>${escapeHtml(b.headline)}</h3>
          <p>${escapeHtml(b.body)}</p>
        </article>`,
        )
        .join('')}
    </section>

    <section class="sw-subscribe" aria-label="Signal newsletter signup">
      <div>
        <h2>Receive Northwest Signal in your inbox</h2>
        <p>Zero clutter, pure civic timetable and telemetry for Cornwall.</p>
      </div>
      <form class="sw-form" data-newsletter-form>
        <input type="email" required placeholder="signal@cornwallct.org" aria-label="Email address" />
        <button type="submit">Subscribe</button>
        <div class="sw-sub-status" data-subscribe-status hidden></div>
      </form>
    </section>
  </main>`;

  return {
    title: 'Northwest Signal',
    fontsHref:
      'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700&family=Space+Grotesk:wght@500;700&display=swap',
    styles,
    bodyHtml,
  };
}

function renderSwissEmail(data: TownPublicationData) {
  const palette: EmailPalette = {
    outerBg: '#e5e5e0',
    cardBg: '#f5f5f3',
    headerBg: '#0b0b0c',
    headerInk: '#ffffff',
    ink: '#0b0b0c',
    muted: '#4e4e52',
    accent: '#d9381e',
    border: '#c8c8c2',
    tintBg: '#eaeae6',
    fontBody: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    fontDisplay: '"Helvetica Neue", Arial, sans-serif',
    maxWidth: 620,
  };

  const subject = `Northwest Signal: ${data.weather.currentTempF}°F, Wind Advisory, and Town Timetable`;
  const preheader = `${data.leadStory.headline} Plus upcoming Cornwall schedule.`;

  const html = `${renderEmailHeaderAndPreheader(preheader, subject, palette)}
          <tr>
            <td style="padding:24px 28px;background-color:${palette.headerBg};color:${palette.headerInk};border-bottom:4px solid ${palette.accent};">
              <div style="font-family:${palette.fontDisplay};font-size:30px;font-weight:700;letter-spacing:-0.03em;">Northwest Signal</div>
              <div style="font-size:13px;color:#d4d4d8;margin-top:4px;">${escapeHtml(data.issueDate)} &middot; ${escapeHtml(data.townLine)}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:14px 28px;background-color:${palette.tintBg};border-bottom:1px solid ${palette.border};">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                <tr>
                  <td style="font-size:13px;color:${palette.accent};font-weight:700;">Wind Advisory 40-50 mph</td>
                  <td style="font-size:13px;color:${palette.ink};font-weight:700;">Temp ${data.weather.currentTempF}°F (${data.weather.highF}°/${data.weather.lowF}°)</td>
                  <td style="font-size:13px;color:${palette.ink};font-weight:700;text-align:right;">River ${escapeHtml(data.river.readingLabel)}</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 28px;">
              <div style="border-left:4px solid ${palette.accent};padding-left:16px;">
                <h1 style="font-family:${palette.fontDisplay};font-size:24px;line-height:1.12;margin:0 0 8px;color:${palette.ink};">${escapeHtml(data.leadStory.headline)}</h1>
                <p style="font-size:15px;line-height:1.5;color:${palette.muted};margin:0 0 12px;">${escapeHtml(data.leadStory.deck)}</p>
                <p style="font-size:14px;line-height:1.55;margin:0;">${escapeHtml(data.leadStory.paragraphs[0] ?? '')}</p>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px 24px;border-top:2px solid ${palette.ink};">
              <h2 style="font-family:${palette.fontDisplay};font-size:18px;margin:0 0 10px;color:${palette.ink};">Cornwall schedule timetable</h2>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                ${renderEmailEventsRows(data.events, palette, 7)}
              </table>
            </td>
          </tr>
          ${renderEmailFooter('Northwest Signal', data, palette)}`;

  return { subject, preheader, html };
}

export const almanacAndSwissMockups: MockupDefinition[] = [
  {
    slug: 'housatonic-almanac',
    name: 'The Housatonic Almanac',
    formatLabel: 'Naturalist field journal',
    category: 'visual',
    audienceNote:
      'Pale-birch seasonal journal with lunar medallion, river ledger, and woodland gouache art translated into a Sunday letter.',
    palette: {
      bg: '#f2f5f2',
      surface: '#e5ece6',
      ink: '#13261d',
      accent: '#2d5a43',
    },
    fontPairing: 'Fraunces + Source Sans 3',
    previewImage: '/mockup-assets/housatonic-woods.png',
    renderWeb: renderAlmanacWeb,
    renderEmail: renderAlmanacEmail,
  },
  {
    slug: 'northwest-signal',
    name: 'Northwest Signal',
    formatLabel: 'Swiss modernist civic bulletin',
    category: 'daily',
    audienceNote:
      'Grid-driven Swiss typography, vermilion rules, and inline temperature SVG that maps directly to a zero-photo email timetable.',
    palette: {
      bg: '#f5f5f3',
      surface: '#eaeae6',
      ink: '#0b0b0c',
      accent: '#d9381e',
    },
    fontPairing: 'Space Grotesk + DM Sans',
    renderWeb: renderSwissWeb,
    renderEmail: renderSwissEmail,
  },
];
