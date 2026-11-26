import { escapeHtml, renderCoveredBridgeEmblemSvg } from '../../render/svg.js';
import {
  renderEmailEventsRows,
  renderEmailFooter,
  renderEmailHeaderAndPreheader,
  type EmailPalette,
} from '../email-helpers.js';
import type { MockupDefinition, TownPublicationData } from '../types.js';

function renderVillageBulletinWeb(data: TownPublicationData) {
  const styles = `
    :root {
      --bg: #f7f2e7;
      --surface: #ede5d4;
      --ink: #1c1917;
      --muted: #574f47;
      --accent: #8c2d19;
      --rule: #c8bea9;
      --text-heading: 1.375rem;
      --text-body: 1rem;
      --text-sm: 0.875rem;
    }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--ink);
      font-family: 'Public Sans', -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: var(--text-body);
      line-height: 1.56;
      font-variant-numeric: tabular-nums;
    }
    .vb-frame {
      max-width: 1080px;
      margin: 24px auto 64px;
      padding: 28px;
      border: 3px double var(--ink);
      background: var(--bg);
    }
    .vb-masthead {
      text-align: center;
      padding-bottom: 18px;
      border-bottom: 2px solid var(--ink);
    }
    .vb-emblem {
      display: inline-block;
      margin-bottom: 8px;
    }
    .vb-title {
      font-family: 'Bitter', Georgia, serif;
      font-size: clamp(2.2rem, 4.8vw, 3.6rem);
      font-weight: 800;
      line-height: 0.98;
      letter-spacing: -0.025em;
    }
    .vb-sub {
      font-size: var(--text-sm);
      color: var(--muted);
      margin-top: 8px;
    }
    .vb-notice-bar {
      margin-top: 14px;
      padding: 10px 14px;
      background: var(--accent);
      color: #ffffff;
      font-size: var(--text-sm);
      font-weight: 600;
      text-align: center;
    }
    .vb-grid {
      display: grid;
      grid-template-columns: 7fr 5fr;
      gap: 32px;
      margin-top: 26px;
      padding-bottom: 28px;
      border-bottom: 2px solid var(--ink);
    }
    .vb-lead h1 {
      font-family: 'Bitter', Georgia, serif;
      font-size: clamp(1.85rem, 3.2vw, 2.5rem);
      line-height: 1.1;
      letter-spacing: -0.02em;
      margin: 0 0 12px;
    }
    .vb-deck {
      font-family: 'Bitter', Georgia, serif;
      font-size: var(--text-heading);
      color: var(--muted);
      line-height: 1.38;
      margin: 0 0 16px;
    }
    .vb-art {
      margin: 0 0 16px;
      border: 1.5px solid var(--ink);
      padding: 8px;
      background: #ffffff;
    }
    .vb-art img {
      width: 100%;
      aspect-ratio: 3 / 2;
      object-fit: cover;
    }
    .vb-caption {
      font-size: var(--text-sm);
      color: var(--muted);
      margin-top: 8px;
    }
    .vb-prose p {
      margin: 0 0 13px;
      max-width: 65ch;
    }
    .vb-pinboard {
      background: var(--surface);
      padding: 20px;
      border: 1.5px solid var(--ink);
      align-self: start;
    }
    .vb-pinboard h2 {
      font-family: 'Bitter', Georgia, serif;
      font-size: var(--text-heading);
      margin: 0 0 12px;
      padding-bottom: 8px;
      border-bottom: 1.5px solid var(--ink);
      color: var(--accent);
    }
    .vb-pin {
      padding: 11px 0;
      border-bottom: 1px dashed var(--rule);
    }
    .vb-pin:last-child {
      border-bottom: 0;
    }
    .vb-pin-when {
      font-size: var(--text-sm);
      font-weight: 700;
      color: var(--accent);
    }
    .vb-pin-title {
      font-family: 'Bitter', Georgia, serif;
      font-weight: 700;
      font-size: var(--text-body);
      margin: 2px 0;
    }
    .vb-pin-where {
      font-size: var(--text-sm);
      color: var(--muted);
    }
    .vb-three-col {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 24px;
      margin-top: 26px;
    }
    .vb-note h3 {
      font-family: 'Bitter', Georgia, serif;
      font-size: var(--text-body);
      margin: 0 0 6px;
    }
    .vb-note p {
      margin: 0;
      font-size: var(--text-sm);
      color: var(--muted);
      max-width: 65ch;
    }
    .vb-subscribe {
      margin-top: 32px;
      padding: 22px;
      background: var(--surface);
      border-top: 2px solid var(--ink);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }
    .vb-subscribe h2 {
      font-family: 'Bitter', Georgia, serif;
      font-size: var(--text-heading);
      margin: 0 0 4px;
    }
    .vb-subscribe p {
      margin: 0;
      font-size: var(--text-sm);
      color: var(--muted);
    }
    .vb-form {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .vb-form input[type="email"] {
      padding: 10px 14px;
      border: 1.5px solid var(--ink);
      background: #ffffff;
      color: var(--ink);
      font-size: var(--text-body);
      min-width: 230px;
      font-family: inherit;
    }
    .vb-form button {
      padding: 10px 18px;
      border: 0;
      background: var(--accent);
      color: #ffffff;
      font-size: var(--text-body);
      font-weight: 700;
      cursor: pointer;
      font-family: inherit;
      transition: background-color 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .vb-form button:hover {
      background: #6c2112;
    }
    .vb-sub-status {
      width: 100%;
      font-size: var(--text-sm);
      color: var(--accent);
      font-weight: 700;
    }
    @media (max-width: 860px) {
      .vb-frame {
        margin: 12px;
        padding: 18px;
      }
      .vb-grid, .vb-three-col {
        grid-template-columns: 1fr;
      }
    }
  `;

  const bodyHtml = `
  <main class="vb-frame">
    <header class="vb-masthead">
      <div class="vb-emblem">${renderCoveredBridgeEmblemSvg(76, 30)}</div>
      <div class="vb-title">West Cornwall Village Bulletin</div>
      <div class="vb-sub">${escapeHtml(data.issueDate)} · ${escapeHtml(data.weather.currentTempF)}°F ${escapeHtml(data.weather.conditions)} · Housatonic ${escapeHtml(data.river.readingLabel)}</div>
      ${data.alertBanner ? `<div class="vb-notice-bar">${escapeHtml(data.alertBanner)}</div>` : ''}
    </header>

    <section class="vb-grid">
      <article class="vb-lead">
        <h1>${escapeHtml(data.leadStory.headline)}</h1>
        <p class="vb-deck">${escapeHtml(data.leadStory.deck)}</p>
        <figure class="vb-art">
          <img src="/mockup-assets/library-gathering.png" alt="Two-color woodblock linocut print of Cornwall neighbors walking up the village library steps" />
          <figcaption class="vb-caption">Winter programs and Saturday gatherings continue on Pine Street and across West Cornwall.</figcaption>
        </figure>
        <div class="vb-prose">
          ${data.leadStory.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}
        </div>
      </article>

      <aside class="vb-pinboard" aria-label="Post office noticeboard">
        <h2>Post office noticeboard</h2>
        ${data.events
          .slice(0, 7)
          .map(
            (ev) => `
          <div class="vb-pin">
            <div class="vb-pin-when">${escapeHtml(ev.dayShort)}, ${escapeHtml(ev.dateLabel)} · ${escapeHtml(ev.time)}</div>
            <div class="vb-pin-title">${escapeHtml(ev.title)}</div>
            <div class="vb-pin-where">${escapeHtml(ev.location)}</div>
          </div>`,
          )
          .join('')}
      </aside>
    </section>

    <section class="vb-three-col" aria-label="Notes around the three Cornwalls">
      ${data.briefs
        .slice(0, 3)
        .map(
          (b) => `
        <article class="vb-note">
          <h3>${escapeHtml(b.headline)}</h3>
          <p>${escapeHtml(b.body)}</p>
        </article>`,
        )
        .join('')}
    </section>

    <section class="vb-subscribe" aria-label="Handbill newsletter signup">
      <div>
        <h2>Get the Friday Village Handbill</h2>
        <p>Printable weekend notices, church fairs, library talks, and local reminders.</p>
      </div>
      <form class="vb-form" data-newsletter-form>
        <input type="email" required placeholder="village@cornwallct.org" aria-label="Email address" />
        <button type="submit">Mail me the handbill</button>
        <div class="vb-sub-status" data-subscribe-status hidden></div>
      </form>
    </section>
  </main>`;

  return {
    title: 'West Cornwall Village Bulletin',
    fontsHref:
      'https://fonts.googleapis.com/css2?family=Bitter:wght@600;700;800&family=Public+Sans:wght@400;600;700&display=swap',
    styles,
    bodyHtml,
  };
}

function renderVillageBulletinEmail(data: TownPublicationData) {
  const palette: EmailPalette = {
    outerBg: '#e8e0cf',
    cardBg: '#f7f2e7',
    headerBg: '#f7f2e7',
    headerInk: '#1c1917',
    ink: '#1c1917',
    muted: '#574f47',
    accent: '#8c2d19',
    border: '#1c1917',
    tintBg: '#ede5d4',
    fontBody: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    fontDisplay: 'Georgia, "Times New Roman", serif',
    maxWidth: 600,
  };

  const subject = `Village Bulletin: ${data.events[2]?.title ?? 'Cornwall Weekend Events'}`;
  const preheader = `Pin to the fridge: ${data.events.length} gatherings ahead plus Town Hall budget update.`;

  const html = `${renderEmailHeaderAndPreheader(preheader, subject, palette)}
          <tr>
            <td style="height:6px;background-color:${palette.accent};font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:24px 28px 16px;text-align:center;border-bottom:2px solid ${palette.ink};">
              <div style="font-family:${palette.fontDisplay};font-size:28px;font-weight:700;color:${palette.ink};line-height:1.08;">West Cornwall Village Bulletin</div>
              <div style="font-size:13px;color:${palette.muted};margin-top:6px;">${escapeHtml(data.issueDate)} &middot; ${data.weather.currentTempF}°F &middot; River ${escapeHtml(data.river.readingLabel)}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:22px 28px;">
              <img src="http://localhost:3000/mockup-assets/library-gathering.png" alt="Cornwall library linocut" width="544" style="width:100%;max-width:544px;height:auto;display:block;border:1px solid ${palette.ink};margin:0 0 18px;" />
              <h1 style="font-family:${palette.fontDisplay};font-size:22px;line-height:1.18;margin:0 0 10px;color:${palette.ink};">${escapeHtml(data.leadStory.headline)}</h1>
              <p style="font-size:15px;line-height:1.58;margin:0 0 14px;">${escapeHtml(data.leadStory.paragraphs[0] ?? '')}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px 24px;background-color:${palette.tintBg};border-top:2px solid ${palette.ink};">
              <h2 style="font-family:${palette.fontDisplay};font-size:19px;margin:0 0 10px;color:${palette.accent};">Pin to the fridge: upcoming dates</h2>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                ${renderEmailEventsRows(data.events, palette, 7)}
              </table>
            </td>
          </tr>
          ${renderEmailFooter('West Cornwall Village Bulletin', data, palette)}`;

  return { subject, preheader, html };
}

function renderMohawkDuskWeb(data: TownPublicationData) {
  const styles = `
    :root {
      --bg: #11161b;
      --surface: #1a222a;
      --ink: #eef2f5;
      --muted: #a6b4c2;
      --accent: #e5a93c;
      --rule: #2c3844;
      --text-heading: 1.375rem;
      --text-body: 1rem;
      --text-sm: 0.875rem;
    }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--ink);
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: var(--text-body);
      line-height: 1.6;
      font-variant-numeric: tabular-nums;
    }
    .mk-page {
      max-width: 1120px;
      margin: 0 auto;
      padding: 28px 24px 72px;
    }
    .mk-header {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 14px;
      padding-bottom: 18px;
      border-bottom: 2px solid var(--accent);
    }
    .mk-brand {
      font-family: 'Syne', sans-serif;
      font-size: clamp(2.1rem, 4.4vw, 3.4rem);
      font-weight: 800;
      line-height: 0.96;
      letter-spacing: -0.03em;
    }
    .mk-dateline {
      font-size: var(--text-sm);
      color: var(--muted);
    }
    .mk-ledger {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 14px;
      margin-top: 20px;
    }
    .mk-cell {
      background: var(--surface);
      padding: 14px 16px;
      border-radius: 8px;
      border: 1px solid var(--rule);
    }
    .mk-cell-label {
      font-size: var(--text-sm);
      color: var(--muted);
    }
    .mk-cell-val {
      font-family: 'Syne', sans-serif;
      font-size: var(--text-body);
      font-weight: 700;
      color: var(--accent);
      margin-top: 4px;
    }
    .mk-feature {
      margin-top: 24px;
      display: grid;
      grid-template-columns: 7fr 5fr;
      gap: 28px;
      align-items: start;
    }
    .mk-photo {
      margin: 0;
    }
    .mk-photo img {
      width: 100%;
      aspect-ratio: 16 / 9;
      object-fit: cover;
      border-radius: 10px;
    }
    .mk-caption {
      font-size: var(--text-sm);
      color: var(--muted);
      margin-top: 8px;
    }
    .mk-lead h1 {
      font-family: 'Syne', sans-serif;
      font-size: clamp(1.85rem, 3.3vw, 2.55rem);
      line-height: 1.08;
      letter-spacing: -0.025em;
      margin: 0 0 12px;
    }
    .mk-deck {
      font-size: var(--text-heading);
      color: var(--muted);
      line-height: 1.38;
      margin: 0 0 16px;
    }
    .mk-lead p {
      margin: 0 0 13px;
      max-width: 65ch;
    }
    .mk-lower {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 32px;
      margin-top: 34px;
      padding-top: 26px;
      border-top: 1px solid var(--rule);
    }
    .mk-lower h2 {
      font-family: 'Syne', sans-serif;
      font-size: var(--text-heading);
      margin: 0 0 14px;
      color: var(--accent);
    }
    .mk-item {
      padding: 12px 0;
      border-bottom: 1px solid var(--rule);
    }
    .mk-item:last-child {
      border-bottom: 0;
    }
    .mk-item-meta {
      font-size: var(--text-sm);
      color: var(--accent);
      font-weight: 600;
    }
    .mk-item-title {
      font-weight: 700;
      margin: 2px 0;
    }
    .mk-item-sub {
      font-size: var(--text-sm);
      color: var(--muted);
    }
    .mk-subscribe {
      margin-top: 36px;
      padding: 24px;
      background: var(--surface);
      border: 1px solid var(--rule);
      border-radius: 10px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 18px;
    }
    .mk-subscribe h2 {
      font-family: 'Syne', sans-serif;
      font-size: var(--text-heading);
      margin: 0 0 4px;
    }
    .mk-subscribe p {
      margin: 0;
      font-size: var(--text-sm);
      color: var(--muted);
    }
    .mk-form {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .mk-form input[type="email"] {
      padding: 10px 14px;
      border: 1px solid var(--rule);
      border-radius: 6px;
      background: var(--bg);
      color: var(--ink);
      font-size: var(--text-body);
      min-width: 240px;
      font-family: inherit;
    }
    .mk-form button {
      padding: 10px 18px;
      border: 0;
      border-radius: 6px;
      background: var(--accent);
      color: #11161b;
      font-size: var(--text-body);
      font-weight: 700;
      cursor: pointer;
      font-family: inherit;
      transition: opacity 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .mk-form button:hover {
      opacity: 0.9;
    }
    .mk-sub-status {
      width: 100%;
      font-size: var(--text-sm);
      color: var(--accent);
      font-weight: 600;
    }
    @media (max-width: 860px) {
      .mk-ledger {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .mk-feature, .mk-lower {
        grid-template-columns: 1fr;
      }
    }
  `;

  const bodyHtml = `
  <main class="mk-page">
    <header class="mk-header">
      <div class="mk-brand">Mohawk Ridge Dispatch</div>
      <div class="mk-dateline">${escapeHtml(data.issueDate)} · Dusk and Valley Edition</div>
    </header>

    <section class="mk-ledger" aria-label="Ridge and valley conditions">
      <div class="mk-cell">
        <div class="mk-cell-label">Sky and gusts</div>
        <div class="mk-cell-val">${data.weather.currentTempF}°F · Low ${data.weather.lowF}°F</div>
      </div>
      <div class="mk-cell">
        <div class="mk-cell-label">Housatonic flow</div>
        <div class="mk-cell-val">${escapeHtml(data.river.readingLabel)} · ${escapeHtml(data.river.statusLabel)}</div>
      </div>
      <div class="mk-cell">
        <div class="mk-cell-label">Ridge spotlight</div>
        <div class="mk-cell-val">${escapeHtml(data.seasonalSpotlight.label)}</div>
      </div>
      <div class="mk-cell">
        <div class="mk-cell-label">Moon and dusk</div>
        <div class="mk-cell-val">${escapeHtml(data.almanac.sunset)} · ${data.almanac.moonIlluminationPct}% lit</div>
      </div>
    </section>

    <section class="mk-feature">
      <figure class="mk-photo">
        <img src="/mockup-assets/mohawk-dusk.png" alt="Blue-hour view across Mohawk Mountain ridgelines in Litchfield County with a warm lit window in the valley" />
        <figcaption class="mk-caption">${escapeHtml(data.seasonalSpotlight.body)} ${escapeHtml(data.weather.lookaheadLine)}</figcaption>
      </figure>

      <article class="mk-lead">
        <h1>${escapeHtml(data.leadStory.headline)}</h1>
        <p class="mk-deck">${escapeHtml(data.leadStory.deck)}</p>
        <p>${escapeHtml(data.leadStory.paragraphs[0] ?? '')}</p>
        <p>${escapeHtml(data.leadStory.paragraphs[2] ?? '')}</p>
      </article>
    </section>

    <section class="mk-lower">
      <div>
        <h2>Valley and trail notes</h2>
        <div class="mk-item">
          <div class="mk-item-meta">Wildlife note</div>
          <div class="mk-item-title">${escapeHtml(data.natureColumn.title)}</div>
          <div class="mk-item-sub">${escapeHtml(data.natureColumn.paragraphs[0] ?? '')}</div>
        </div>
        ${data.briefs
          .slice(0, 3)
          .map(
            (b) => `
          <div class="mk-item">
            <div class="mk-item-meta">${escapeHtml(b.topic)}</div>
            <div class="mk-item-title">${escapeHtml(b.headline)}</div>
            <div class="mk-item-sub">${escapeHtml(b.body)}</div>
          </div>`,
          )
          .join('')}
      </div>

      <div>
        <h2>Evening and weekend gatherings</h2>
        ${data.events
          .slice(0, 6)
          .map(
            (ev) => `
          <div class="mk-item">
            <div class="mk-item-meta">${escapeHtml(ev.dayShort)}, ${escapeHtml(ev.dateLabel)} · ${escapeHtml(ev.time)}</div>
            <div class="mk-item-title">${escapeHtml(ev.title)}</div>
            <div class="mk-item-sub">${escapeHtml(ev.location)}</div>
          </div>`,
          )
          .join('')}
      </div>
    </section>

    <section class="mk-subscribe" aria-label="Evening dispatch signup">
      <div>
        <h2>Receive the Evening Valley Dispatch</h2>
        <p>Sent at 5:00 pm with overnight lows, trail and river notes, and tonight's gatherings.</p>
      </div>
      <form class="mk-form" data-newsletter-form>
        <input type="email" required placeholder="ridge@cornwallct.org" aria-label="Email address" />
        <button type="submit">Send evening note</button>
        <div class="mk-sub-status" data-subscribe-status hidden></div>
      </form>
    </section>
  </main>`;

  return {
    title: 'Mohawk Ridge Dispatch',
    fontsHref:
      'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Syne:wght@700;800&display=swap',
    styles,
    bodyHtml,
  };
}

function renderMohawkDuskEmail(data: TownPublicationData) {
  const palette: EmailPalette = {
    outerBg: '#11161b',
    cardBg: '#ffffff',
    headerBg: '#11161b',
    headerInk: '#eef2f5',
    ink: '#11161b',
    muted: '#475569',
    accent: '#b45309',
    border: '#d6dde5',
    tintBg: '#f3f6f9',
    fontBody: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    fontDisplay: '"Helvetica Neue", Arial, sans-serif',
    maxWidth: 620,
  };

  const subject = `Mohawk Ridge Dispatch: ${data.seasonalSpotlight.headline}`;
  const preheader = `Tonight near ${data.weather.lowF}°F across Cornwall hills, plus weekend community gatherings.`;

  const html = `${renderEmailHeaderAndPreheader(preheader, subject, palette)}
          <tr>
            <td style="padding:26px 28px;background-color:${palette.headerBg};color:${palette.headerInk};border-bottom:4px solid #e5a93c;">
              <div style="font-family:${palette.fontDisplay};font-size:28px;font-weight:800;letter-spacing:-0.02em;color:#eef2f5;">Mohawk Ridge Dispatch</div>
              <div style="font-size:13px;color:#a6b4c2;margin-top:4px;">${escapeHtml(data.issueDate)} &middot; Overnight Low ${data.weather.lowF}°F &middot; River ${escapeHtml(data.river.readingLabel)}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:22px 28px;">
              <img src="http://localhost:3000/mockup-assets/mohawk-dusk.png" alt="Mohawk Mountain at dusk" width="564" style="width:100%;max-width:564px;height:auto;display:block;border-radius:6px;margin:0 0 18px;" />
              <h1 style="font-family:${palette.fontDisplay};font-size:23px;line-height:1.15;margin:0 0 8px;color:${palette.ink};">${escapeHtml(data.leadStory.headline)}</h1>
              <p style="font-size:15px;line-height:1.58;margin:0 0 12px;color:${palette.muted};">${escapeHtml(data.leadStory.deck)}</p>
              <p style="font-size:15px;line-height:1.58;margin:0;">${escapeHtml(data.weather.lookaheadLine)} ${escapeHtml(data.seasonalSpotlight.body)}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px 24px;border-top:1px solid ${palette.border};">
              <h2 style="font-family:${palette.fontDisplay};font-size:18px;margin:0 0 10px;color:${palette.ink};">Upcoming evening and weekend events</h2>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                ${renderEmailEventsRows(data.events, palette, 6)}
              </table>
            </td>
          </tr>
          ${renderEmailFooter('Mohawk Ridge Dispatch', data, palette)}`;

  return { subject, preheader, html };
}

export const handbillAndDuskMockups: MockupDefinition[] = [
  {
    slug: 'village-bulletin',
    name: 'West Cornwall Village Bulletin',
    formatLabel: 'Letterpress handbill and noticeboard',
    category: 'print',
    audienceNote:
      'Cotton-rag letterpress broadside with woodblock library art and a Post Office Noticeboard built for printable Friday emails.',
    palette: {
      bg: '#f7f2e7',
      surface: '#ede5d4',
      ink: '#1c1917',
      accent: '#8c2d19',
    },
    fontPairing: 'Bitter + Public Sans',
    previewImage: '/mockup-assets/library-gathering.png',
    renderWeb: renderVillageBulletinWeb,
    renderEmail: renderVillageBulletinEmail,
  },
  {
    slug: 'mohawk-ridge-dispatch',
    name: 'Mohawk Ridge Dispatch',
    formatLabel: 'Twilight outdoor gazette',
    category: 'visual',
    audienceNote:
      'High-contrast slate-pine dark edition with hearth-amber accents that pairs with a dark-header evening email.',
    palette: {
      bg: '#11161b',
      surface: '#1a222a',
      ink: '#eef2f5',
      accent: '#e5a93c',
    },
    fontPairing: 'Syne + Inter',
    previewImage: '/mockup-assets/mohawk-dusk.png',
    renderWeb: renderMohawkDuskWeb,
    renderEmail: renderMohawkDuskEmail,
  },
];
