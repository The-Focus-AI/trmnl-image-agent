import {
  LEDGER_CSS_VARS,
  LEDGER_EMAIL_PALETTE,
  LEDGER_FONTS_HREF,
  LEDGER_TOKENS,
} from '../../design/ledger-tokens.js';
import { escapeHtml } from '../../render/svg.js';
import {
  renderEmailFooter,
  renderEmailHeaderAndPreheader,
  renderEmailEventsRows,
  type EmailPalette,
} from '../email-helpers.js';
import type { MockupDefinition, TownPublicationData } from '../types.js';

function renderLedgerWeb(data: TownPublicationData) {
  const styles = `
    ${LEDGER_CSS_VARS}
    :root {
      --bg: var(--ledger-bg);
      --surface: var(--ledger-surface);
      --ink: var(--ledger-ink);
      --muted: var(--ledger-muted);
      --accent: var(--ledger-accent);
      --rule: var(--ledger-rule);
    }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--ink);
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: var(--text-body);
      line-height: 1.58;
      font-variant-numeric: tabular-nums;
    }
    .ledger-sheet {
      max-width: 1180px;
      margin: 0 auto;
      padding: 28px 28px 72px;
    }
    .ledger-masthead {
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      align-items: end;
      gap: 20px;
      padding-bottom: 18px;
      border-bottom: 4px double var(--ink);
    }
    .ledger-meta-left, .ledger-meta-right {
      font-size: var(--text-sm);
      color: var(--muted);
      line-height: 1.45;
    }
    .ledger-meta-right {
      text-align: right;
    }
    .ledger-wordmark {
      font-family: 'Newsreader', Georgia, serif;
      font-size: clamp(2.5rem, 5.2vw, 4.1rem);
      font-weight: 700;
      line-height: 0.95;
      letter-spacing: -0.03em;
      text-align: center;
      color: var(--ink);
    }
    .ledger-alert {
      margin-top: 14px;
      padding: 10px 16px;
      background: var(--surface);
      border-left: 4px solid var(--accent);
      font-size: var(--text-sm);
      color: var(--ink);
      font-weight: 500;
    }
    .ledger-front {
      display: grid;
      grid-template-columns: 6fr 3fr 3fr;
      gap: 28px;
      margin-top: 26px;
      padding-bottom: 30px;
      border-bottom: 1px solid var(--rule);
    }
    .ledger-lead h1 {
      font-family: 'Newsreader', Georgia, serif;
      font-size: clamp(2rem, 3.4vw, 2.85rem);
      font-weight: 700;
      line-height: 1.06;
      letter-spacing: -0.025em;
      margin: 0 0 12px;
    }
    .ledger-deck {
      font-family: 'Newsreader', Georgia, serif;
      font-size: var(--text-heading);
      line-height: 1.38;
      color: var(--muted);
      margin: 0 0 18px;
    }
    .ledger-figure {
      margin: 0 0 16px;
    }
    .ledger-figure img {
      width: 100%;
      aspect-ratio: 16 / 9;
      object-fit: cover;
    }
    .ledger-caption {
      font-size: var(--text-sm);
      color: var(--muted);
      margin-top: 7px;
    }
    .ledger-byline {
      font-size: var(--text-sm);
      color: var(--muted);
      margin: 0 0 14px;
      font-weight: 500;
    }
    .ledger-prose p {
      margin: 0 0 14px;
      max-width: 65ch;
      font-size: var(--text-body);
    }
    .ledger-col-rail {
      border-left: 1px solid var(--rule);
      padding-left: 24px;
    }
    .ledger-section-title {
      font-family: 'Newsreader', Georgia, serif;
      font-size: var(--text-heading);
      font-weight: 700;
      letter-spacing: -0.02em;
      margin: 0 0 14px;
      padding-bottom: 8px;
      border-bottom: 1.5px solid var(--ink);
    }
    .ledger-brief {
      padding-bottom: 14px;
      margin-bottom: 14px;
      border-bottom: 1px solid var(--rule);
    }
    .ledger-brief:last-child {
      border-bottom: 0;
      margin-bottom: 0;
      padding-bottom: 0;
    }
    .ledger-brief h3 {
      font-family: 'Newsreader', Georgia, serif;
      font-size: var(--text-body);
      font-weight: 700;
      margin: 0 0 4px;
      line-height: 1.3;
    }
    .ledger-brief p {
      margin: 0;
      font-size: var(--text-sm);
      color: var(--muted);
      max-width: 65ch;
    }
    .ledger-desk-block {
      padding: 14px 16px;
      background: var(--surface);
      margin-bottom: 16px;
    }
    .ledger-desk-block h3 {
      margin: 0 0 6px;
      font-size: var(--text-body);
      font-weight: 700;
      color: var(--accent);
    }
    .ledger-desk-stat {
      font-family: 'Newsreader', Georgia, serif;
      font-size: var(--text-heading);
      font-weight: 700;
      margin-bottom: 4px;
    }
    .ledger-desk-note {
      font-size: var(--text-sm);
      color: var(--muted);
      margin: 0;
    }
    .ledger-lower {
      display: grid;
      grid-template-columns: 7fr 5fr;
      gap: 36px;
      margin-top: 30px;
    }
    .ledger-events-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px 24px;
    }
    .ledger-event-item {
      padding-bottom: 14px;
      border-bottom: 1px solid var(--rule);
    }
    .ledger-event-when {
      font-size: var(--text-sm);
      font-weight: 600;
      color: var(--accent);
      margin-bottom: 3px;
    }
    .ledger-event-item h3 {
      font-family: 'Newsreader', Georgia, serif;
      font-size: var(--text-body);
      font-weight: 700;
      margin: 0 0 3px;
      line-height: 1.3;
    }
    .ledger-event-where {
      font-size: var(--text-sm);
      color: var(--muted);
    }
    .ledger-nature p {
      margin: 0 0 12px;
      max-width: 65ch;
    }
    .ledger-subscribe {
      margin-top: 36px;
      padding: 24px;
      background: var(--surface);
      border-top: 2px solid var(--ink);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 18px;
    }
    .ledger-subscribe h2 {
      font-family: 'Newsreader', Georgia, serif;
      font-size: var(--text-heading);
      margin: 0 0 4px;
    }
    .ledger-subscribe p {
      margin: 0;
      font-size: var(--text-sm);
      color: var(--muted);
    }
    .ledger-form {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
    }
    .ledger-form input[type="email"] {
      padding: 10px 14px;
      font-size: var(--text-body);
      border: 1px solid var(--ink);
      background: #ffffff;
      color: var(--ink);
      min-width: 240px;
      font-family: inherit;
    }
    .ledger-form button {
      padding: 10px 18px;
      font-size: var(--text-body);
      font-weight: 600;
      border: 0;
      background: var(--accent);
      color: #ffffff;
      cursor: pointer;
      font-family: inherit;
      transition: background-color 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .ledger-form button:hover {
      background: #14382b;
    }
    .ledger-sub-status {
      width: 100%;
      font-size: var(--text-sm);
      color: var(--accent);
      font-weight: 600;
      margin-top: 4px;
    }
    @media (max-width: 960px) {
      .ledger-front {
        grid-template-columns: 1fr;
      }
      .ledger-col-rail {
        border-left: 0;
        border-top: 1px solid var(--rule);
        padding-left: 0;
        padding-top: 22px;
      }
      .ledger-lower {
        grid-template-columns: 1fr;
      }
    }
    @media (max-width: 680px) {
      .ledger-sheet {
        padding: 20px 16px 56px;
      }
      .ledger-masthead {
        grid-template-columns: 1fr;
        text-align: center;
        gap: 8px;
      }
      .ledger-meta-left, .ledger-meta-right {
        text-align: center;
      }
      .ledger-events-grid {
        grid-template-columns: 1fr;
      }
    }
  `;

  const bodyHtml = `
  <main class="ledger-sheet">
    <header class="ledger-masthead">
      <div class="ledger-meta-left">
        <div>${escapeHtml(data.townLine)}</div>
        <div>${escapeHtml(data.volumeLabel)}</div>
      </div>
      <div class="ledger-wordmark">The Cornwall Ledger</div>
      <div class="ledger-meta-right">
        <div>${escapeHtml(data.issueDate)}</div>
        <div>${data.weather.currentTempF}°F · ${escapeHtml(data.weather.conditions)}</div>
      </div>
    </header>
    ${data.alertBanner ? `<div class="ledger-alert" role="status">${escapeHtml(data.alertBanner)}</div>` : ''}

    <section class="ledger-front">
      <article class="ledger-lead">
        <h1>${escapeHtml(data.leadStory.headline)}</h1>
        <p class="ledger-deck">${escapeHtml(data.leadStory.deck)}</p>
        <figure class="ledger-figure">
          <img src="/mockup-assets/covered-bridge.png" alt="West Cornwall Covered Bridge spanning the Housatonic River in late autumn" />
          <figcaption class="ledger-caption">The West Cornwall Covered Bridge over the Housatonic River (${escapeHtml(data.river.readingLabel)}).</figcaption>
        </figure>
        <p class="ledger-byline">${escapeHtml(data.leadStory.byline)}</p>
        <div class="ledger-prose">
          ${data.leadStory.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}
        </div>
      </article>

      <aside class="ledger-col-rail" aria-label="Town briefs">
        <h2 class="ledger-section-title">Town briefs</h2>
        ${data.briefs
          .map(
            (b) => `
          <div class="ledger-brief">
            <h3>${escapeHtml(b.headline)}</h3>
            <p>${escapeHtml(b.body)}</p>
          </div>`,
          )
          .join('')}
      </aside>

      <aside class="ledger-col-rail" aria-label="Conditions and almanac">
        <h2 class="ledger-section-title">Valley desk</h2>
        <div class="ledger-desk-block">
          <h3>Weather and wind</h3>
          <div class="ledger-desk-stat">${data.weather.currentTempF}°F · High ${data.weather.highF}° / Low ${data.weather.lowF}°</div>
          <p class="ledger-desk-note">${escapeHtml(data.weather.summaryLine)} ${escapeHtml(data.weather.lookaheadLine)}</p>
        </div>
        <div class="ledger-desk-block">
          <h3>Housatonic River</h3>
          <div class="ledger-desk-stat">${escapeHtml(data.river.readingLabel)} · ${escapeHtml(data.river.statusLabel)}</div>
          <p class="ledger-desk-note">${escapeHtml(data.river.anglerNote)}</p>
        </div>
        <div class="ledger-desk-block">
          <h3>Almanac</h3>
          <div class="ledger-desk-stat">${escapeHtml(data.almanac.sunrise)} to ${escapeHtml(data.almanac.sunset)}</div>
          <p class="ledger-desk-note">${escapeHtml(data.almanac.moonPhaseName)} (${data.almanac.moonIlluminationPct}% lit). ${escapeHtml(data.almanac.phenologyNote)}</p>
        </div>
        <div class="ledger-desk-block">
          <h3>Region 1 schools</h3>
          <div class="ledger-desk-stat">${escapeHtml(data.schools.statusLabel)}</div>
          <p class="ledger-desk-note">${escapeHtml(data.schools.detail)}</p>
        </div>
      </aside>
    </section>

    <section class="ledger-lower">
      <div>
        <h2 class="ledger-section-title">Upcoming town calendar</h2>
        <div class="ledger-events-grid">
          ${data.events
            .slice(0, 8)
            .map(
              (ev) => `
            <article class="ledger-event-item">
              <div class="ledger-event-when">${escapeHtml(ev.dayShort)}, ${escapeHtml(ev.dateLabel)} · ${escapeHtml(ev.time)}</div>
              <h3>${escapeHtml(ev.title)}</h3>
              <div class="ledger-event-where">${escapeHtml(ev.location)}</div>
            </article>`,
            )
            .join('')}
        </div>
      </div>

      <article class="ledger-nature">
        <h2 class="ledger-section-title">${escapeHtml(data.natureColumn.title)}</h2>
        <p class="ledger-byline">${escapeHtml(data.natureColumn.byline)}</p>
        ${data.natureColumn.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}
      </article>
    </section>

    <section class="ledger-subscribe" aria-label="Weekly newsletter signup">
      <div>
        <h2>Receive the Wednesday Ledger by email</h2>
        <p>Weekly Cornwall civic notes, river conditions, and upcoming gatherings in one clean broadsheet digest.</p>
      </div>
      <form class="ledger-form" data-newsletter-form>
        <input type="email" required placeholder="neighbor@cornwallct.org" aria-label="Email address" />
        <button type="submit">Subscribe</button>
        <div class="ledger-sub-status" data-subscribe-status hidden></div>
      </form>
    </section>
  </main>`;

  return {
    title: 'The Cornwall Ledger',
    fontsHref: LEDGER_FONTS_HREF,
    styles,
    bodyHtml,
  };
}

function renderLedgerEmail(data: TownPublicationData) {
  const palette: EmailPalette = LEDGER_EMAIL_PALETTE;

  const subject = `The Cornwall Ledger: ${data.leadStory.headline}`;
  const preheader = `${data.weather.currentTempF}°F in Cornwall, river ${data.river.readingLabel}, and ${data.events.length} upcoming town gatherings.`;

  const html = `${renderEmailHeaderAndPreheader(preheader, subject, palette)}
          <tr>
            <td style="padding:26px 28px 18px;border-bottom:4px double #111214;text-align:center;">
              <div style="font-size:13px;color:${palette.muted};margin-bottom:6px;">${escapeHtml(data.townLine)} &middot; ${escapeHtml(data.issueDate)}</div>
              <div style="font-family:${palette.fontDisplay};font-size:34px;font-weight:700;line-height:1.05;color:${palette.ink};">The Cornwall Ledger</div>
            </td>
          </tr>
          ${
            data.alertBanner
              ? `<tr><td style="padding:12px 28px;background-color:${palette.tintBg};border-bottom:1px solid ${palette.border};font-size:14px;color:${palette.ink};border-left:4px solid ${palette.accent};">${escapeHtml(data.alertBanner)}</td></tr>`
              : ''
          }
          <tr>
            <td style="padding:24px 28px;">
              <h1 style="font-family:${palette.fontDisplay};font-size:26px;line-height:1.15;margin:0 0 10px;color:${palette.ink};">${escapeHtml(data.leadStory.headline)}</h1>
              <p style="font-family:${palette.fontDisplay};font-size:17px;line-height:1.4;color:${palette.muted};margin:0 0 16px;">${escapeHtml(data.leadStory.deck)}</p>
              <img src="http://localhost:3000/mockup-assets/covered-bridge.png" alt="West Cornwall Covered Bridge" width="564" style="width:100%;max-width:564px;height:auto;display:block;margin:0 0 16px;" />
              <p style="font-size:15px;line-height:1.58;margin:0 0 12px;">${escapeHtml(data.leadStory.paragraphs[0] ?? '')}</p>
              <p style="font-size:15px;line-height:1.58;margin:0;">${escapeHtml(data.leadStory.paragraphs[1] ?? '')}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;background-color:${palette.tintBg};border-top:1px solid ${palette.border};border-bottom:1px solid ${palette.border};">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                <tr>
                  <td style="width:33%;vertical-align:top;padding-right:10px;">
                    <div style="font-size:13px;font-weight:700;color:${palette.accent};">Weather</div>
                    <div style="font-size:15px;font-weight:700;color:${palette.ink};margin-top:2px;">${data.weather.currentTempF}°F · H ${data.weather.highF}° / L ${data.weather.lowF}°</div>
                  </td>
                  <td style="width:33%;vertical-align:top;padding:0 10px;border-left:1px solid ${palette.border};">
                    <div style="font-size:13px;font-weight:700;color:${palette.accent};">Housatonic River</div>
                    <div style="font-size:15px;font-weight:700;color:${palette.ink};margin-top:2px;">${escapeHtml(data.river.readingLabel)} · ${escapeHtml(data.river.statusLabel)}</div>
                  </td>
                  <td style="width:33%;vertical-align:top;padding-left:10px;border-left:1px solid ${palette.border};">
                    <div style="font-size:13px;font-weight:700;color:${palette.accent};">Daylight</div>
                    <div style="font-size:15px;font-weight:700;color:${palette.ink};margin-top:2px;">${escapeHtml(data.almanac.sunrise)} to ${escapeHtml(data.almanac.sunset)}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:22px 28px;">
              <h2 style="font-family:${palette.fontDisplay};font-size:20px;margin:0 0 12px;border-bottom:1px solid ${palette.ink};padding-bottom:6px;">Town briefs</h2>
              ${data.briefs
                .slice(0, 4)
                .map(
                  (b) =>
                    `<p style="margin:0 0 10px;font-size:14px;line-height:1.5;"><strong>${escapeHtml(b.headline)}:</strong> ${escapeHtml(b.body)}</p>`,
                )
                .join('')}
            </td>
          </tr>
          <tr>
            <td style="padding:4px 28px 24px;">
              <h2 style="font-family:${palette.fontDisplay};font-size:20px;margin:0 0 10px;border-bottom:1px solid ${palette.ink};padding-bottom:6px;">Upcoming calendar</h2>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                ${renderEmailEventsRows(data.events, palette, 6)}
              </table>
            </td>
          </tr>
          ${renderEmailFooter('The Cornwall Ledger', data, palette)}`;

  return { subject, preheader, html };
}

function renderPineStreetWeb(data: TownPublicationData) {
  const styles = `
    :root {
      --bg: #ffffff;
      --surface: #f3f5f8;
      --ink: #0f172a;
      --muted: #475569;
      --accent: #1e40af;
      --rule: #e2e8f0;
      --text-heading: 1.375rem;
      --text-body: 1rem;
      --text-sm: 0.875rem;
    }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--ink);
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: var(--text-body);
      line-height: 1.6;
      font-variant-numeric: tabular-nums;
    }
    .psm-header {
      border-bottom: 1px solid var(--rule);
      padding: 20px 24px;
    }
    .psm-header-inner {
      max-width: 920px;
      margin: 0 auto;
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
    }
    .psm-brand {
      font-size: clamp(1.75rem, 3.4vw, 2.35rem);
      font-weight: 800;
      letter-spacing: -0.03em;
      color: var(--ink);
    }
    .psm-dateline {
      font-size: var(--text-sm);
      color: var(--muted);
      font-weight: 500;
    }
    .psm-container {
      max-width: 780px;
      margin: 0 auto;
      padding: 24px 24px 72px;
    }
    .psm-status-strip {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      background: var(--surface);
      border-radius: 8px;
      margin-bottom: 24px;
    }
    .psm-stat {
      padding: 14px 16px;
      border-right: 1px solid var(--rule);
    }
    .psm-stat:last-child {
      border-right: 0;
    }
    .psm-stat-label {
      font-size: var(--text-sm);
      color: var(--muted);
      font-weight: 500;
    }
    .psm-stat-val {
      font-size: var(--text-body);
      font-weight: 700;
      color: var(--ink);
      margin-top: 2px;
    }
    .psm-alert {
      padding: 12px 16px;
      border-left: 4px solid var(--accent);
      background: var(--surface);
      font-size: var(--text-sm);
      margin-bottom: 24px;
    }
    .psm-lead h1 {
      font-size: clamp(2rem, 4vw, 2.75rem);
      font-weight: 800;
      line-height: 1.08;
      letter-spacing: -0.03em;
      margin: 0 0 12px;
    }
    .psm-lead-deck {
      font-size: var(--text-heading);
      color: var(--muted);
      line-height: 1.42;
      margin: 0 0 20px;
    }
    .psm-photo {
      margin: 0 0 20px;
    }
    .psm-photo img {
      width: 100%;
      aspect-ratio: 16 / 9;
      object-fit: cover;
      border-radius: 8px;
    }
    .psm-caption {
      font-size: var(--text-sm);
      color: var(--muted);
      margin-top: 8px;
    }
    .psm-prose p {
      margin: 0 0 14px;
      max-width: 65ch;
    }
    .psm-section {
      margin-top: 36px;
      padding-top: 28px;
      border-top: 1px solid var(--rule);
    }
    .psm-section h2 {
      font-size: var(--text-heading);
      font-weight: 700;
      letter-spacing: -0.02em;
      margin: 0 0 16px;
    }
    .psm-brief-list {
      list-style: none;
      padding: 0;
      margin: 0;
    }
    .psm-brief-list li {
      padding: 12px 0;
      border-bottom: 1px solid var(--rule);
      max-width: 65ch;
      font-size: var(--text-body);
    }
    .psm-brief-list li:last-child {
      border-bottom: 0;
    }
    .psm-brief-list strong {
      color: var(--accent);
    }
    .psm-agenda-row {
      display: grid;
      grid-template-columns: 140px 1fr;
      gap: 16px;
      padding: 12px 0;
      border-bottom: 1px solid var(--rule);
      align-items: baseline;
    }
    .psm-agenda-when {
      font-size: var(--text-sm);
      font-weight: 600;
      color: var(--accent);
    }
    .psm-agenda-title {
      font-weight: 700;
      color: var(--ink);
    }
    .psm-agenda-where {
      font-size: var(--text-sm);
      color: var(--muted);
      margin-top: 2px;
    }
    .psm-subscribe {
      margin-top: 40px;
      padding: 24px;
      background: var(--surface);
      border-radius: 10px;
    }
    .psm-subscribe h2 {
      font-size: var(--text-heading);
      margin: 0 0 6px;
    }
    .psm-subscribe p {
      margin: 0 0 16px;
      font-size: var(--text-sm);
      color: var(--muted);
    }
    .psm-form {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .psm-form input[type="email"] {
      flex: 1 1 240px;
      padding: 10px 14px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      font-size: var(--text-body);
      font-family: inherit;
    }
    .psm-form button {
      padding: 10px 18px;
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
    .psm-form button:hover {
      background: #1e3a8a;
    }
    .psm-sub-status {
      width: 100%;
      font-size: var(--text-sm);
      color: var(--accent);
      font-weight: 600;
    }
    @media (max-width: 720px) {
      .psm-status-strip {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .psm-stat {
        border-bottom: 1px solid var(--rule);
      }
      .psm-agenda-row {
        grid-template-columns: 1fr;
        gap: 4px;
      }
    }
  `;

  const bodyHtml = `
  <header class="psm-header">
    <div class="psm-header-inner">
      <div class="psm-brand">Pine Street Morning</div>
      <div class="psm-dateline">${escapeHtml(data.issueDate)} · Cornwall, Connecticut</div>
    </div>
  </header>
  <main class="psm-container">
    <section class="psm-status-strip" aria-label="Morning conditions">
      <div class="psm-stat">
        <div class="psm-stat-label">Weather</div>
        <div class="psm-stat-val">${data.weather.currentTempF}°F · ${escapeHtml(data.weather.conditions)}</div>
      </div>
      <div class="psm-stat">
        <div class="psm-stat-label">Housatonic</div>
        <div class="psm-stat-val">${escapeHtml(data.river.readingLabel)}</div>
      </div>
      <div class="psm-stat">
        <div class="psm-stat-label">Region 1 schools</div>
        <div class="psm-stat-val">${escapeHtml(data.schools.statusLabel)}</div>
      </div>
      <div class="psm-stat">
        <div class="psm-stat-label">Sunset</div>
        <div class="psm-stat-val">${escapeHtml(data.almanac.sunset)}</div>
      </div>
    </section>

    ${data.alertBanner ? `<div class="psm-alert" role="status">${escapeHtml(data.alertBanner)}</div>` : ''}

    <article class="psm-lead">
      <h1>${escapeHtml(data.leadStory.headline)}</h1>
      <p class="psm-lead-deck">${escapeHtml(data.leadStory.deck)}</p>
      <figure class="psm-photo">
        <img src="/mockup-assets/town-hall-morning.png" alt="White clapboard New England village town hall in morning light" />
        <figcaption class="psm-caption">Cornwall Town Hall on Pine Street. Offices close at noon Wednesday ahead of Thanksgiving.</figcaption>
      </figure>
      <div class="psm-prose">
        ${data.leadStory.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}
      </div>
    </article>

    <section class="psm-section">
      <h2>Five things to know around town</h2>
      <ul class="psm-brief-list">
        ${data.briefs
          .map(
            (b) => `<li><strong>${escapeHtml(b.topic)}:</strong> ${escapeHtml(b.headline)}. ${escapeHtml(b.body)}</li>`,
          )
          .join('')}
      </ul>
    </section>

    <section class="psm-section">
      <h2>Coming up this week and next</h2>
      ${data.events
        .slice(0, 7)
        .map(
          (ev) => `
        <div class="psm-agenda-row">
          <div class="psm-agenda-when">${escapeHtml(ev.dayShort)}, ${escapeHtml(ev.dateLabel)} · ${escapeHtml(ev.time)}</div>
          <div>
            <div class="psm-agenda-title">${escapeHtml(ev.title)}</div>
            <div class="psm-agenda-where">${escapeHtml(ev.location)}</div>
          </div>
        </div>`,
        )
        .join('')}
    </section>

    <section class="psm-subscribe" aria-label="Morning briefing signup">
      <h2>Get Pine Street Morning at 7:00 am</h2>
      <p>A two-minute read on Cornwall town hall, library hours, school notices, and local gatherings.</p>
      <form class="psm-form" data-newsletter-form>
        <input type="email" required placeholder="you@cornwallct.org" aria-label="Email address" />
        <button type="submit">Send me the briefing</button>
        <div class="psm-sub-status" data-subscribe-status hidden></div>
      </form>
    </section>
  </main>`;

  return {
    title: 'Pine Street Morning',
    fontsHref:
      'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap',
    styles,
    bodyHtml,
  };
}

function renderPineStreetEmail(data: TownPublicationData) {
  const palette: EmailPalette = {
    outerBg: '#eef2f7',
    cardBg: '#ffffff',
    headerBg: '#ffffff',
    headerInk: '#0f172a',
    ink: '#0f172a',
    muted: '#475569',
    accent: '#1e40af',
    border: '#e2e8f0',
    tintBg: '#f3f5f8',
    fontBody: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    fontDisplay: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    maxWidth: 600,
  };

  const subject = `Pine Street Morning: ${data.weather.currentTempF}°F in Cornwall, and town budget news`;
  const preheader = `${data.leadStory.headline} Plus ${data.events.length} upcoming local events.`;

  const html = `${renderEmailHeaderAndPreheader(preheader, subject, palette)}
          <tr>
            <td style="height:5px;background-color:${palette.accent};font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:22px 28px 16px;border-bottom:1px solid ${palette.border};">
              <div style="font-size:26px;font-weight:800;letter-spacing:-0.02em;color:${palette.ink};">Pine Street Morning</div>
              <div style="font-size:13px;color:${palette.muted};margin-top:4px;">${escapeHtml(data.issueDate)} &middot; Cornwall, Connecticut</div>
            </td>
          </tr>
          <tr>
            <td style="padding:14px 28px;background-color:${palette.tintBg};border-bottom:1px solid ${palette.border};">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                <tr>
                  <td style="font-size:13px;color:${palette.ink};"><strong>Sky:</strong> ${data.weather.currentTempF}°F (${escapeHtml(data.weather.conditions)})</td>
                  <td style="font-size:13px;color:${palette.ink};"><strong>River:</strong> ${escapeHtml(data.river.readingLabel)}</td>
                  <td style="font-size:13px;color:${palette.ink};"><strong>Schools:</strong> ${escapeHtml(data.schools.statusLabel)}</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 28px;">
              <h1 style="font-size:24px;line-height:1.18;font-weight:800;margin:0 0 10px;color:${palette.ink};">${escapeHtml(data.leadStory.headline)}</h1>
              <p style="font-size:16px;line-height:1.45;color:${palette.muted};margin:0 0 16px;">${escapeHtml(data.leadStory.deck)}</p>
              <img src="http://localhost:3000/mockup-assets/town-hall-morning.png" alt="Cornwall Town Hall" width="544" style="width:100%;max-width:544px;height:auto;display:block;border-radius:6px;margin:0 0 16px;" />
              <p style="font-size:15px;line-height:1.58;margin:0 0 12px;">${escapeHtml(data.leadStory.paragraphs[0] ?? '')}</p>
              <p style="font-size:15px;line-height:1.58;margin:0;">${escapeHtml(data.leadStory.paragraphs[1] ?? '')}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;border-top:1px solid ${palette.border};">
              <h2 style="font-size:18px;font-weight:700;margin:0 0 12px;color:${palette.ink};">Five things to know</h2>
              ${data.briefs
                .map(
                  (b) =>
                    `<p style="margin:0 0 10px;font-size:14px;line-height:1.5;"><strong style="color:${palette.accent};">${escapeHtml(b.topic)}:</strong> ${escapeHtml(b.headline)}. ${escapeHtml(b.body)}</p>`,
                )
                .join('')}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px 24px;border-top:1px solid ${palette.border};">
              <h2 style="font-size:18px;font-weight:700;margin:0 0 10px;color:${palette.ink};">Coming up this week</h2>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                ${renderEmailEventsRows(data.events, palette, 6)}
              </table>
            </td>
          </tr>
          ${renderEmailFooter('Pine Street Morning', data, palette)}`;

  return { subject, preheader, html };
}

export const broadsheetAndBriefingMockups: MockupDefinition[] = [
  {
    slug: 'the-cornwall-ledger',
    name: 'The Cornwall Ledger',
    formatLabel: 'Classic American broadsheet',
    category: 'print',
    audienceNote:
      'Multi-column paper layout with Newsreader serifs and hemlock rules that folds into a structured Wednesday email digest.',
    palette: {
      bg: LEDGER_TOKENS.bg,
      surface: LEDGER_TOKENS.surface,
      ink: LEDGER_TOKENS.ink,
      accent: LEDGER_TOKENS.accent,
    },
    fontPairing: 'Newsreader + Inter',
    previewImage: '/mockup-assets/covered-bridge.png',
    renderWeb: renderLedgerWeb,
    renderEmail: renderLedgerEmail,
  },
  {
    slug: 'pine-street-morning',
    name: 'Pine Street Morning',
    formatLabel: 'Modern daily briefing',
    category: 'daily',
    audienceNote:
      'Single-family geometric sans briefing built for a two-minute morning read on desktop, phone, or inbox.',
    palette: {
      bg: '#ffffff',
      surface: '#f3f5f8',
      ink: '#0f172a',
      accent: '#1e40af',
    },
    fontPairing: 'Plus Jakarta Sans',
    previewImage: '/mockup-assets/town-hall-morning.png',
    renderWeb: renderPineStreetWeb,
    renderEmail: renderPineStreetEmail,
  },
];
