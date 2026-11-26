import { escapeHtml } from '../../render/svg.js';
import {
  renderEmailEventsRows,
  renderEmailFooter,
  renderEmailHeaderAndPreheader,
  type EmailPalette,
} from '../email-helpers.js';
import type { MockupDefinition, TownPublicationData } from '../types.js';

function renderCivicDiagramSvg(data: TownPublicationData): string {
  const pts = data.weather.hourly.slice(0, 8);
  const w = 360;
  const h = 110;
  const minT = Math.min(...pts.map((p) => p.tempF));
  const maxT = Math.max(...pts.map((p) => p.tempF));
  const span = Math.max(1, maxT - minT + 4);
  const xAt = (i: number) => 28 + (i / Math.max(1, pts.length - 1)) * (w - 56);
  const yAt = (t: number) => 20 + (1 - (t - (minT - 2)) / span) * (h - 46);
  const line = pts.map((p, i) => `${xAt(i).toFixed(1)},${yAt(p.tempF).toFixed(1)}`).join(' ');
  const labels = pts
    .map((p, i) =>
      i % 2 === 0
        ? `<text x="${xAt(i).toFixed(1)}" y="${h - 6}" text-anchor="middle" font-family="'IBM Plex Sans', sans-serif" font-size="11" fill="#475569">${escapeHtml(p.hourLabel)} (${p.tempF}°)</text>`
        : '',
    )
    .join('');

  return `<svg viewBox="0 0 ${w} ${h}" width="100%" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="8 hour Cornwall temperature trend">
    <line x1="20" y1="${h - 24}" x2="${w - 20}" y2="${h - 24}" stroke="#cbd5e1" stroke-width="1" />
    <polyline fill="none" stroke="#0369a1" stroke-width="2.5" points="${line}" />
    ${pts.map((p, i) => `<circle cx="${xAt(i).toFixed(1)}" cy="${yAt(p.tempF).toFixed(1)}" r="3.5" fill="#0d1b2a" />`).join('')}
    ${labels}
  </svg>`;
}

function renderLitchfieldSundayWeb(data: TownPublicationData) {
  const styles = `
    :root {
      --bg: #ffffff;
      --surface: #f4f1f6;
      --ink: #18141f;
      --muted: #575063;
      --accent: #5b2c6f;
      --rule: #ddd6e3;
      --text-heading: 1.4rem;
      --text-body: 1.0625rem;
      --text-sm: 0.875rem;
    }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--ink);
      font-family: 'Lora', Georgia, serif;
      font-size: var(--text-body);
      line-height: 1.66;
      font-variant-numeric: tabular-nums;
    }
    .ls-page {
      max-width: 1100px;
      margin: 0 auto;
      padding: 36px 24px 80px;
    }
    .ls-masthead {
      text-align: center;
      padding-bottom: 24px;
      border-bottom: 1.5px solid var(--accent);
    }
    .ls-wordmark {
      font-family: 'Playfair Display', Georgia, serif;
      font-size: clamp(2.6rem, 5.5vw, 4.3rem);
      font-weight: 700;
      line-height: 0.96;
      letter-spacing: -0.025em;
      color: var(--ink);
    }
    .ls-subline {
      margin-top: 10px;
      font-size: var(--text-sm);
      color: var(--muted);
    }
    .ls-spread {
      display: grid;
      grid-template-columns: 5fr 7fr;
      gap: 40px;
      margin-top: 32px;
      align-items: start;
    }
    .ls-painting {
      margin: 0;
    }
    .ls-painting img {
      width: 100%;
      aspect-ratio: 3 / 4;
      object-fit: cover;
    }
    .ls-caption {
      font-size: var(--text-sm);
      color: var(--muted);
      margin-top: 10px;
      font-style: italic;
    }
    .ls-story h1 {
      font-family: 'Playfair Display', Georgia, serif;
      font-size: clamp(2rem, 3.7vw, 2.9rem);
      line-height: 1.06;
      letter-spacing: -0.025em;
      margin: 0 0 14px;
    }
    .ls-deck {
      font-size: var(--text-heading);
      color: var(--muted);
      line-height: 1.4;
      margin: 0 0 20px;
    }
    .ls-pullquote {
      margin: 22px 0;
      padding: 16px 20px;
      border-left: 3px solid var(--accent);
      background: var(--surface);
      font-family: 'Playfair Display', Georgia, serif;
      font-size: var(--text-heading);
      line-height: 1.38;
      color: var(--ink);
    }
    .ls-story p {
      margin: 0 0 15px;
      max-width: 65ch;
    }
    .ls-lower {
      display: grid;
      grid-template-columns: 7fr 5fr;
      gap: 40px;
      margin-top: 42px;
      padding-top: 30px;
      border-top: 1px solid var(--rule);
    }
    .ls-lower h2 {
      font-family: 'Playfair Display', Georgia, serif;
      font-size: var(--text-heading);
      margin: 0 0 16px;
      color: var(--accent);
    }
    .ls-essay-item {
      margin-bottom: 20px;
      padding-bottom: 18px;
      border-bottom: 1px solid var(--rule);
    }
    .ls-essay-item:last-child {
      border-bottom: 0;
    }
    .ls-essay-item h3 {
      font-family: 'Playfair Display', Georgia, serif;
      font-size: var(--text-heading);
      margin: 0 0 6px;
      line-height: 1.25;
    }
    .ls-essay-item p {
      margin: 0;
      font-size: var(--text-body);
      color: var(--muted);
      max-width: 65ch;
    }
    .ls-cal-item {
      padding: 12px 0;
      border-bottom: 1px solid var(--rule);
    }
    .ls-cal-when {
      font-size: var(--text-sm);
      font-weight: 600;
      color: var(--accent);
    }
    .ls-cal-title {
      font-family: 'Playfair Display', Georgia, serif;
      font-weight: 700;
      margin: 2px 0;
    }
    .ls-cal-where {
      font-size: var(--text-sm);
      color: var(--muted);
    }
    .ls-subscribe {
      margin-top: 40px;
      padding: 28px;
      background: var(--surface);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 18px;
    }
    .ls-subscribe h2 {
      font-family: 'Playfair Display', Georgia, serif;
      font-size: var(--text-heading);
      margin: 0 0 4px;
    }
    .ls-subscribe p {
      margin: 0;
      font-size: var(--text-sm);
      color: var(--muted);
    }
    .ls-form {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .ls-form input[type="email"] {
      padding: 10px 14px;
      border: 1px solid var(--rule);
      background: #ffffff;
      color: var(--ink);
      font-size: var(--text-body);
      min-width: 240px;
      font-family: inherit;
    }
    .ls-form button {
      padding: 10px 18px;
      border: 0;
      background: var(--accent);
      color: #ffffff;
      font-size: var(--text-body);
      font-weight: 600;
      cursor: pointer;
      font-family: inherit;
      transition: background-color 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .ls-form button:hover {
      background: #431f53;
    }
    .ls-sub-status {
      width: 100%;
      font-size: var(--text-sm);
      color: var(--accent);
      font-weight: 600;
    }
    @media (max-width: 860px) {
      .ls-spread, .ls-lower {
        grid-template-columns: 1fr;
      }
    }
  `;

  const bodyHtml = `
  <main class="ls-page">
    <header class="ls-masthead">
      <div class="ls-wordmark">The Litchfield Sunday</div>
      <div class="ls-subline">Cornwall Arts, Letters and Town Life · ${escapeHtml(data.issueDate)} · ${data.weather.currentTempF}°F</div>
    </header>

    <section class="ls-spread">
      <figure class="ls-painting">
        <img src="/mockup-assets/cornwall-sunday.png" alt="Plein-air oil painting of late-autumn rolling hills and stone walls in Cornwall, Connecticut" />
        <figcaption class="ls-caption">Late-autumn light over Cornwall pastureland. Henry Finkelstein's outdoor landscapes remain on view at the Cornwall Library through December.</figcaption>
      </figure>

      <article class="ls-story">
        <h1>${escapeHtml(data.leadStory.headline)}</h1>
        <p class="ls-deck">${escapeHtml(data.leadStory.deck)}</p>
        <p>${escapeHtml(data.leadStory.paragraphs[0] ?? '')}</p>
        <blockquote class="ls-pullquote">${escapeHtml(data.leadStory.pullQuote)}</blockquote>
        <p>${escapeHtml(data.leadStory.paragraphs[1] ?? '')}</p>
        <p>${escapeHtml(data.leadStory.paragraphs[2] ?? '')}</p>
      </article>
    </section>

    <section class="ls-lower">
      <div>
        <h2>Chronicle essays and town life</h2>
        <article class="ls-essay-item">
          <h3>${escapeHtml(data.natureColumn.title)}</h3>
          <p>${escapeHtml(data.natureColumn.paragraphs[0] ?? '')} ${escapeHtml(data.natureColumn.paragraphs[2] ?? '')}</p>
        </article>
        ${data.briefs
          .slice(0, 3)
          .map(
            (b) => `
          <article class="ls-essay-item">
            <h3>${escapeHtml(b.headline)}</h3>
            <p>${escapeHtml(b.body)}</p>
          </article>`,
          )
          .join('')}
      </div>

      <aside aria-label="Arts and library calendar">
        <h2>Arts, library and gatherings</h2>
        ${data.events
          .slice(0, 7)
          .map(
            (ev) => `
          <div class="ls-cal-item">
            <div class="ls-cal-when">${escapeHtml(ev.dayShort)}, ${escapeHtml(ev.dateLabel)} · ${escapeHtml(ev.time)}</div>
            <div class="ls-cal-title">${escapeHtml(ev.title)}</div>
            <div class="ls-cal-where">${escapeHtml(ev.location)}</div>
          </div>`,
          )
          .join('')}
      </aside>
    </section>

    <section class="ls-subscribe" aria-label="Sunday edition signup">
      <div>
        <h2>Read The Litchfield Sunday over coffee</h2>
        <p>Long-form Chronicle dispatches, library talks, gallery openings, and Cornwall's week ahead.</p>
      </div>
      <form class="ls-form" data-newsletter-form>
        <input type="email" required placeholder="sunday@cornwallct.org" aria-label="Email address" />
        <button type="submit">Subscribe</button>
        <div class="ls-sub-status" data-subscribe-status hidden></div>
      </form>
    </section>
  </main>`;

  return {
    title: 'The Litchfield Sunday',
    fontsHref:
      'https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,400;0,600;1,400&family=Playfair+Display:wght@600;700&display=swap',
    styles,
    bodyHtml,
  };
}

function renderLitchfieldSundayEmail(data: TownPublicationData) {
  const palette: EmailPalette = {
    outerBg: '#efeaf2',
    cardBg: '#ffffff',
    headerBg: '#ffffff',
    headerInk: '#18141f',
    ink: '#18141f',
    muted: '#575063',
    accent: '#5b2c6f',
    border: '#ddd6e3',
    tintBg: '#f4f1f6',
    fontBody: 'Georgia, "Times New Roman", serif',
    fontDisplay: 'Georgia, "Times New Roman", serif',
    maxWidth: 600,
  };

  const subject = `The Litchfield Sunday: Cornwall stories, essays, and arts calendar`;
  const preheader = `${data.leadStory.headline}, plus ${data.events[2]?.title ?? 'Cornwall Reads Cornwall'}.`;

  const html = `${renderEmailHeaderAndPreheader(preheader, subject, palette)}
          <tr>
            <td style="padding:28px 28px 18px;text-align:center;border-bottom:1.5px solid ${palette.accent};">
              <div style="font-family:${palette.fontDisplay};font-size:32px;font-weight:700;color:${palette.ink};line-height:1.05;">The Litchfield Sunday</div>
              <div style="font-size:13px;color:${palette.muted};margin-top:8px;">${escapeHtml(data.issueDate)} &middot; Cornwall, Connecticut</div>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 28px;">
              <img src="http://localhost:3000/mockup-assets/cornwall-sunday.png" alt="Cornwall hills oil painting" width="544" style="width:100%;max-width:544px;height:auto;display:block;margin:0 0 18px;" />
              <h1 style="font-family:${palette.fontDisplay};font-size:25px;line-height:1.15;margin:0 0 10px;color:${palette.ink};">${escapeHtml(data.leadStory.headline)}</h1>
              <p style="font-size:16px;line-height:1.5;color:${palette.muted};margin:0 0 14px;">${escapeHtml(data.leadStory.deck)}</p>
              <div style="padding:14px 16px;border-left:3px solid ${palette.accent};background-color:${palette.tintBg};font-size:15px;font-style:italic;margin:0 0 16px;color:${palette.ink};">${escapeHtml(data.leadStory.pullQuote)}</div>
              <p style="font-size:15px;line-height:1.62;margin:0;">${escapeHtml(data.natureColumn.paragraphs[0] ?? '')}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px 24px;border-top:1px solid ${palette.border};">
              <h2 style="font-family:${palette.fontDisplay};font-size:19px;margin:0 0 10px;color:${palette.accent};">Arts, library and gatherings</h2>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                ${renderEmailEventsRows(data.events, palette, 6)}
              </table>
            </td>
          </tr>
          ${renderEmailFooter('The Litchfield Sunday', data, palette)}`;

  return { subject, preheader, html };
}

function renderCivicWireWeb(data: TownPublicationData) {
  const styles = `
    :root {
      --bg: #f3f6fa;
      --surface: #ffffff;
      --ink: #0d1b2a;
      --muted: #475569;
      --accent: #0369a1;
      --rule: #cbd5e1;
      --text-heading: 1.25rem;
      --text-body: 0.9375rem;
      --text-sm: 0.875rem;
    }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--ink);
      font-family: 'IBM Plex Sans', -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: var(--text-body);
      line-height: 1.54;
      font-variant-numeric: tabular-nums;
    }
    .cw-header {
      background: var(--ink);
      color: #ffffff;
      padding: 20px 24px;
    }
    .cw-header-inner {
      max-width: 1180px;
      margin: 0 auto;
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
    }
    .cw-brand {
      font-size: clamp(1.65rem, 3.2vw, 2.25rem);
      font-weight: 700;
      letter-spacing: -0.025em;
    }
    .cw-meta {
      font-size: var(--text-sm);
      color: #cbd5e1;
    }
    .cw-wrap {
      max-width: 1180px;
      margin: 0 auto;
      padding: 24px 24px 72px;
    }
    .cw-status-panel {
      background: var(--surface);
      border: 1px solid var(--rule);
      border-radius: 8px;
      padding: 18px 20px;
      margin-bottom: 24px;
    }
    .cw-status-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 18px;
      align-items: start;
    }
    .cw-stat-label {
      font-size: var(--text-sm);
      color: var(--muted);
      font-weight: 600;
    }
    .cw-stat-val {
      font-size: var(--text-heading);
      font-weight: 700;
      margin: 3px 0;
    }
    .cw-stat-sub {
      font-size: var(--text-sm);
      color: var(--muted);
    }
    .cw-grid {
      display: grid;
      grid-template-columns: 5fr 7fr;
      gap: 24px;
      align-items: start;
    }
    .cw-sheet {
      background: var(--surface);
      border: 1px solid var(--rule);
      border-radius: 8px;
      padding: 22px;
    }
    .cw-sheet h1 {
      font-size: clamp(1.65rem, 2.8vw, 2.2rem);
      line-height: 1.12;
      letter-spacing: -0.025em;
      margin: 0 0 10px;
    }
    .cw-sheet h2 {
      font-size: var(--text-heading);
      margin: 0 0 14px;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--rule);
    }
    .cw-deck {
      font-size: var(--text-body);
      color: var(--muted);
      margin: 0 0 14px;
    }
    .cw-prose p {
      margin: 0 0 12px;
      max-width: 65ch;
    }
    .cw-brief-item {
      padding: 11px 0;
      border-top: 1px solid var(--rule);
    }
    .cw-brief-item h3 {
      font-size: var(--text-body);
      font-weight: 700;
      margin: 0 0 4px;
      color: var(--accent);
    }
    .cw-brief-item p {
      margin: 0;
      font-size: var(--text-sm);
      color: var(--muted);
    }
    .cw-table {
      width: 100%;
      border-collapse: collapse;
    }
    .cw-table th {
      text-align: left;
      padding: 9px 10px;
      font-size: var(--text-sm);
      font-weight: 600;
      color: var(--muted);
      border-bottom: 1.5px solid var(--ink);
    }
    .cw-table td {
      padding: 11px 10px;
      border-bottom: 1px solid var(--rule);
      vertical-align: top;
      font-size: var(--text-body);
    }
    .cw-date-cell {
      white-space: nowrap;
      font-weight: 600;
      color: var(--accent);
    }
    .cw-subscribe {
      margin-top: 24px;
      background: var(--surface);
      border: 1px solid var(--rule);
      border-radius: 8px;
      padding: 20px 22px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }
    .cw-subscribe h2 {
      font-size: var(--text-heading);
      margin: 0 0 4px;
    }
    .cw-subscribe p {
      margin: 0;
      font-size: var(--text-sm);
      color: var(--muted);
    }
    .cw-form {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .cw-form input[type="email"] {
      padding: 9px 14px;
      border: 1px solid var(--rule);
      border-radius: 6px;
      font-size: var(--text-body);
      min-width: 240px;
      font-family: inherit;
    }
    .cw-form button {
      padding: 9px 16px;
      border: 0;
      border-radius: 6px;
      background: var(--accent);
      color: #ffffff;
      font-size: var(--text-body);
      font-weight: 600;
      cursor: pointer;
      font-family: inherit;
      transition: background-color 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .cw-form button:hover {
      background: #075985;
    }
    .cw-sub-status {
      width: 100%;
      font-size: var(--text-sm);
      color: var(--accent);
      font-weight: 600;
    }
    @media (max-width: 920px) {
      .cw-status-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .cw-grid {
        grid-template-columns: 1fr;
      }
    }
    @media (max-width: 600px) {
      .cw-status-grid {
        grid-template-columns: 1fr;
      }
      .cw-table th:nth-child(4), .cw-table td:nth-child(4) {
        display: none;
      }
    }
  `;

  const bodyHtml = `
  <header class="cw-header">
    <div class="cw-header-inner">
      <div class="cw-brand">Cornwall Civic Wire</div>
      <div class="cw-meta">${escapeHtml(data.issueDate)} · Public Record and Municipal Ledger</div>
    </div>
  </header>

  <main class="cw-wrap">
    <section class="cw-status-panel" aria-label="Municipal status ledger">
      <div class="cw-status-grid">
        <div>
          <div class="cw-stat-label">NWS forecast and wind</div>
          <div class="cw-stat-val">${data.weather.currentTempF}°F · ${escapeHtml(data.weather.conditions)}</div>
          <div class="cw-stat-sub">${escapeHtml(data.weather.wind)}</div>
        </div>
        <div>
          <div class="cw-stat-label">Housatonic gage ${escapeHtml(data.river.siteCode)}</div>
          <div class="cw-stat-val">${escapeHtml(data.river.readingLabel)}${data.river.gageHeightFt !== null ? ` (${data.river.gageHeightFt} ft)` : ''}</div>
          <div class="cw-stat-sub">${escapeHtml(data.river.statusLabel)}</div>
        </div>
        <div>
          <div class="cw-stat-label">Region 1 and Town Hall</div>
          <div class="cw-stat-val">${escapeHtml(data.schools.statusLabel)}</div>
          <div class="cw-stat-sub">Offices close noon Wednesday</div>
        </div>
        <div>
          <div class="cw-stat-label">Eight-hour temperature curve</div>
          ${renderCivicDiagramSvg(data)}
        </div>
      </div>
    </section>

    <section class="cw-grid">
      <article class="cw-sheet">
        <h1>${escapeHtml(data.leadStory.headline)}</h1>
        <p class="cw-deck">${escapeHtml(data.leadStory.deck)}</p>
        <div class="cw-prose">
          ${data.leadStory.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}
        </div>
        ${data.briefs
          .map(
            (b) => `
          <div class="cw-brief-item">
            <h3>${escapeHtml(b.headline)}</h3>
            <p>${escapeHtml(b.body)}</p>
          </div>`,
          )
          .join('')}
      </article>

      <section class="cw-sheet" aria-label="Public calendar table">
        <h2>Public meetings and community calendar</h2>
        <table class="cw-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Time</th>
              <th>Item</th>
              <th>Venue</th>
            </tr>
          </thead>
          <tbody>
            ${data.events
              .map(
                (ev) => `
              <tr>
                <td class="cw-date-cell">${escapeHtml(ev.dayShort)}, ${escapeHtml(ev.dateLabel)}</td>
                <td>${escapeHtml(ev.time)}</td>
                <td><strong>${escapeHtml(ev.title)}</strong></td>
                <td>${escapeHtml(ev.location)}</td>
              </tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </section>
    </section>

    <section class="cw-subscribe" aria-label="Civic Wire newsletter signup">
      <div>
        <h2>Subscribe to the weekly Civic Wire</h2>
        <p>Selectmen highlights, Planning and Zoning hearings, and every approved Cornwall calendar item.</p>
      </div>
      <form class="cw-form" data-newsletter-form>
        <input type="email" required placeholder="civic@cornwallct.org" aria-label="Email address" />
        <button type="submit">Subscribe</button>
        <div class="cw-sub-status" data-subscribe-status hidden></div>
      </form>
    </section>
  </main>`;

  return {
    title: 'Cornwall Civic Wire',
    fontsHref:
      'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&display=swap',
    styles,
    bodyHtml,
  };
}

function renderCivicWireEmail(data: TownPublicationData) {
  const palette: EmailPalette = {
    outerBg: '#e6ecf4',
    cardBg: '#ffffff',
    headerBg: '#0d1b2a',
    headerInk: '#ffffff',
    ink: '#0d1b2a',
    muted: '#475569',
    accent: '#0369a1',
    border: '#cbd5e1',
    tintBg: '#f3f6fa',
    fontBody: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    fontDisplay: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    maxWidth: 640,
  };

  const subject = `Cornwall Civic Wire: Town Budget Update and ${data.events.length} Scheduled Items`;
  const preheader = `Town status, municipal notices, and full Cornwall event table for ${data.weekRange}.`;

  const html = `${renderEmailHeaderAndPreheader(preheader, subject, palette)}
          <tr>
            <td style="padding:20px 28px;background-color:${palette.headerBg};color:${palette.headerInk};">
              <div style="font-size:24px;font-weight:700;letter-spacing:-0.02em;">Cornwall Civic Wire</div>
              <div style="font-size:13px;color:#cbd5e1;margin-top:4px;">${escapeHtml(data.issueDate)} &middot; Municipal &amp; Community Record</div>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px;background-color:${palette.tintBg};border-bottom:1px solid ${palette.border};">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                <tr>
                  <td style="font-size:13px;padding:3px 0;"><strong>NWS Sky:</strong> ${data.weather.currentTempF}°F (${escapeHtml(data.weather.conditions)})</td>
                  <td style="font-size:13px;padding:3px 0;"><strong>Housatonic:</strong> ${escapeHtml(data.river.readingLabel)}</td>
                  <td style="font-size:13px;padding:3px 0;text-align:right;"><strong>Schools:</strong> ${escapeHtml(data.schools.statusLabel)}</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:22px 28px;">
              <h1 style="font-size:21px;line-height:1.18;margin:0 0 8px;color:${palette.ink};">${escapeHtml(data.leadStory.headline)}</h1>
              <p style="font-size:14px;line-height:1.55;margin:0 0 12px;color:${palette.muted};">${escapeHtml(data.leadStory.deck)}</p>
              <p style="font-size:14px;line-height:1.55;margin:0;">${escapeHtml(data.leadStory.paragraphs[0] ?? '')} ${escapeHtml(data.leadStory.paragraphs[1] ?? '')}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px 24px;border-top:1px solid ${palette.border};">
              <h2 style="font-size:17px;margin:0 0 10px;color:${palette.ink};">Public schedule</h2>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                ${renderEmailEventsRows(data.events, palette, 8)}
              </table>
            </td>
          </tr>
          ${renderEmailFooter('Cornwall Civic Wire', data, palette)}`;

  return { subject, preheader, html };
}

export const sundayAndCivicMockups: MockupDefinition[] = [
  {
    slug: 'litchfield-sunday',
    name: 'The Litchfield Sunday',
    formatLabel: 'Literary weekend magazine',
    category: 'print',
    audienceNote:
      'Gallery-white literary edition with Playfair Display serifs, plein-air landscape art, and long-form Sunday essays.',
    palette: {
      bg: '#ffffff',
      surface: '#f4f1f6',
      ink: '#18141f',
      accent: '#5b2c6f',
    },
    fontPairing: 'Playfair Display + Lora',
    previewImage: '/mockup-assets/cornwall-sunday.png',
    renderWeb: renderLitchfieldSundayWeb,
    renderEmail: renderLitchfieldSundayEmail,
  },
  {
    slug: 'cornwall-civic-wire',
    name: 'Cornwall Civic Wire',
    formatLabel: 'Public record and town tracker',
    category: 'daily',
    audienceNote:
      'Structured municipal record with IBM Plex Sans tables and telemetry that mirrors cleanly in a 640px civic digest.',
    palette: {
      bg: '#f3f6fa',
      surface: '#ffffff',
      ink: '#0d1b2a',
      accent: '#0369a1',
    },
    fontPairing: 'IBM Plex Sans',
    renderWeb: renderCivicWireWeb,
    renderEmail: renderCivicWireEmail,
  },
];
