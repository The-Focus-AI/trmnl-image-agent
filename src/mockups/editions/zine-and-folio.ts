import {
  escapeHtml,
  renderCoveredBridgeEmblemSvg,
  renderHourlyChartSvg,
  renderMoonMedallionSvg,
} from '../../render/svg.js';
import { PREVIEW_PATH } from '../../render/navigation.js';
import {
  renderEmailEventsRows,
  renderEmailFooter,
  renderEmailHeaderAndPreheader,
  type EmailPalette,
} from '../email-helpers.js';
import type { MockupDefinition, TownPublicationData } from '../types.js';

function renderLocalSheetWeb(data: TownPublicationData) {
  const styles = `
    :root {
      --bg: #fffdf7;
      --surface: #fef3c7;
      --ink: #18181b;
      --muted: #52525b;
      --accent: #0d7a5f;
      --rule: #e4decb;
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
      line-height: 1.58;
      font-variant-numeric: tabular-nums;
    }
    .lsz-wrap {
      max-width: 1100px;
      margin: 0 auto;
      padding: 26px 24px 72px;
    }
    .lsz-masthead {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      justify-content: space-between;
      gap: 14px;
      padding-bottom: 16px;
      border-bottom: 5px solid var(--accent);
    }
    .lsz-title {
      font-family: 'Bricolage Grotesque', sans-serif;
      font-size: clamp(2.5rem, 5.2vw, 4.1rem);
      font-weight: 800;
      line-height: 0.94;
      letter-spacing: -0.035em;
    }
    .lsz-sub {
      font-size: var(--text-sm);
      color: var(--muted);
      font-weight: 500;
    }
    .lsz-spotlight {
      margin-top: 24px;
      background: var(--surface);
      border-radius: 14px;
      padding: 24px;
      display: grid;
      grid-template-columns: 6fr 6fr;
      gap: 28px;
      align-items: center;
    }
    .lsz-spotlight img {
      width: 100%;
      aspect-ratio: 16 / 9;
      object-fit: cover;
      border-radius: 10px;
    }
    .lsz-spotlight h1 {
      font-family: 'Bricolage Grotesque', sans-serif;
      font-size: clamp(1.9rem, 3.3vw, 2.6rem);
      line-height: 1.05;
      letter-spacing: -0.025em;
      margin: 0 0 12px;
    }
    .lsz-spotlight p {
      margin: 0 0 12px;
      max-width: 65ch;
    }
    .lsz-quick-row {
      display: flex;
      flex-wrap: wrap;
      gap: 20px;
      margin-top: 14px;
      padding-top: 14px;
      border-top: 1px solid #e7d494;
      font-size: var(--text-sm);
      font-weight: 600;
      color: var(--accent);
    }
    .lsz-columns {
      display: grid;
      grid-template-columns: 5fr 7fr;
      gap: 34px;
      margin-top: 34px;
    }
    .lsz-columns h2 {
      font-family: 'Bricolage Grotesque', sans-serif;
      font-size: var(--text-heading);
      margin: 0 0 14px;
      color: var(--accent);
    }
    .lsz-brief {
      padding: 14px 0;
      border-bottom: 1px solid var(--rule);
    }
    .lsz-brief h3 {
      font-family: 'Bricolage Grotesque', sans-serif;
      font-size: var(--text-body);
      font-weight: 700;
      margin: 0 0 5px;
    }
    .lsz-brief p {
      margin: 0;
      font-size: var(--text-sm);
      color: var(--muted);
      max-width: 65ch;
    }
    .lsz-pin {
      display: grid;
      grid-template-columns: 132px 1fr;
      gap: 14px;
      padding: 13px 0;
      border-bottom: 1px solid var(--rule);
      align-items: baseline;
    }
    .lsz-pin-date {
      font-weight: 700;
      color: var(--accent);
      font-size: var(--text-sm);
    }
    .lsz-pin-title {
      font-family: 'Bricolage Grotesque', sans-serif;
      font-weight: 700;
      font-size: var(--text-body);
    }
    .lsz-pin-where {
      font-size: var(--text-sm);
      color: var(--muted);
      margin-top: 2px;
    }
    .lsz-subscribe {
      margin-top: 38px;
      padding: 24px;
      background: var(--accent);
      color: #ffffff;
      border-radius: 14px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 18px;
    }
    .lsz-subscribe h2 {
      font-family: 'Bricolage Grotesque', sans-serif;
      font-size: var(--text-heading);
      margin: 0 0 4px;
    }
    .lsz-subscribe p {
      margin: 0;
      font-size: var(--text-sm);
      color: #d1fae5;
    }
    .lsz-form {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .lsz-form input[type="email"] {
      padding: 10px 14px;
      border: 0;
      border-radius: 8px;
      font-size: var(--text-body);
      min-width: 240px;
      font-family: inherit;
    }
    .lsz-form button {
      padding: 10px 18px;
      border: 0;
      border-radius: 8px;
      background: #18181b;
      color: #ffffff;
      font-size: var(--text-body);
      font-weight: 700;
      cursor: pointer;
      font-family: inherit;
      transition: opacity 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .lsz-form button:hover {
      opacity: 0.9;
    }
    .lsz-sub-status {
      width: 100%;
      font-size: var(--text-sm);
      color: #fef3c7;
      font-weight: 600;
    }
    @media (max-width: 860px) {
      .lsz-spotlight, .lsz-columns {
        grid-template-columns: 1fr;
      }
      .lsz-pin {
        grid-template-columns: 1fr;
        gap: 4px;
      }
    }
  `;

  const featuredEvent = data.events[2] ?? data.events[0];

  const bodyHtml = `
  <main class="lsz-wrap">
    <header class="lsz-masthead">
      <div class="lsz-title">The Local Sheet</div>
      <div class="lsz-sub">${escapeHtml(data.issueDate)} · Cornwall Weekend Guide</div>
    </header>

    <section class="lsz-spotlight">
      <div>
        <h1>${escapeHtml(featuredEvent?.title ?? 'Cornwall Reads Cornwall')}</h1>
        <p>${escapeHtml(featuredEvent?.summary ?? data.leadStory.deck)}</p>
        <p><strong>${escapeHtml(featuredEvent?.dayShort ?? 'Sat')}, ${escapeHtml(featuredEvent?.dateLabel ?? 'Nov 28')} at ${escapeHtml(featuredEvent?.time ?? '4:00 pm')}</strong> · ${escapeHtml(featuredEvent?.location ?? 'United Church of Christ')}</p>
        <div class="lsz-quick-row">
          <span>Outside: ${data.weather.currentTempF}°F, ${escapeHtml(data.weather.conditions)}</span>
          <span>Housatonic: ${escapeHtml(data.river.readingLabel)}</span>
          <span>Town budget: In the black</span>
        </div>
      </div>
      <img src="/mockup-assets/cornwall-riso.png" alt="Two-color risograph print of a dog trotting down a Cornwall country road past a covered bridge" />
    </section>

    <section class="lsz-columns">
      <div>
        <h2>Word around town</h2>
        <div class="lsz-brief">
          <h3>${escapeHtml(data.leadStory.headline)}</h3>
          <p>${escapeHtml(data.leadStory.paragraphs[0] ?? '')}</p>
        </div>
        ${data.briefs
          .slice(0, 4)
          .map(
            (b) => `
          <div class="ls-brief lsz-brief">
            <h3>${escapeHtml(b.headline)}</h3>
            <p>${escapeHtml(b.body)}</p>
          </div>`,
          )
          .join('')}
      </div>

      <div>
        <h2>This week's pinboard</h2>
        ${data.events
          .slice(0, 8)
          .map(
            (ev) => `
          <div class="lsz-pin">
            <div class="lsz-pin-date">${escapeHtml(ev.dayShort)}, ${escapeHtml(ev.dateLabel)} · ${escapeHtml(ev.time)}</div>
            <div>
              <div class="lsz-pin-title">${escapeHtml(ev.title)}</div>
              <div class="lsz-pin-where">${escapeHtml(ev.location)}</div>
            </div>
          </div>`,
          )
          .join('')}
      </div>
    </section>

    <section class="lsz-subscribe" aria-label="Local Sheet newsletter signup">
      <div>
        <h2>Get The Local Sheet on Friday mornings</h2>
        <p>One neighborly email with weekend outings, library picks, and Cornwall fairs.</p>
      </div>
      <form class="lsz-form" data-newsletter-form>
        <input type="email" required placeholder="neighbor@cornwallct.org" aria-label="Email address" />
        <button type="submit">Send Friday guide</button>
        <div class="lsz-sub-status" data-subscribe-status hidden></div>
      </form>
    </section>
  </main>`;

  return {
    title: 'The Local Sheet',
    fontsHref:
      'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@700;800&family=DM+Sans:wght@400;500;700&display=swap',
    styles,
    bodyHtml,
  };
}

function renderLocalSheetEmail(data: TownPublicationData) {
  const palette: EmailPalette = {
    outerBg: '#f4efe2',
    cardBg: '#fffdf7',
    headerBg: '#0d7a5f',
    headerInk: '#ffffff',
    ink: '#18181b',
    muted: '#52525b',
    accent: '#0d7a5f',
    border: '#e4decb',
    tintBg: '#fef3c7',
    fontBody: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    fontDisplay: '"Helvetica Neue", Arial, sans-serif',
    maxWidth: 600,
  };

  const featuredEvent = data.events[2] ?? data.events[0];
  const subject = `The Local Sheet: ${featuredEvent?.title ?? 'Cornwall Weekend Plans'}`;
  const preheader = `Weekend pick in Cornwall plus ${data.events.length} neighborhood gatherings.`;

  const html = `${renderEmailHeaderAndPreheader(preheader, subject, palette)}
          <tr>
            <td style="padding:24px 28px;background-color:${palette.headerBg};color:${palette.headerInk};">
              <div style="font-family:${palette.fontDisplay};font-size:30px;font-weight:800;letter-spacing:-0.02em;">The Local Sheet</div>
              <div style="font-size:13px;color:#d1fae5;margin-top:4px;">${escapeHtml(data.issueDate)} &middot; Cornwall Weekend Guide</div>
            </td>
          </tr>
          <tr>
            <td style="padding:22px 28px;background-color:${palette.tintBg};border-bottom:1px solid ${palette.border};">
              <img src="http://localhost:3000/mockup-assets/cornwall-riso.png" alt="Cornwall risograph dog illustration" width="544" style="width:100%;max-width:544px;height:auto;display:block;border-radius:8px;margin:0 0 16px;" />
              <h1 style="font-family:${palette.fontDisplay};font-size:22px;line-height:1.15;margin:0 0 8px;color:${palette.ink};">${escapeHtml(featuredEvent?.title ?? 'Cornwall Reads Cornwall')}</h1>
              <p style="font-size:14px;line-height:1.55;margin:0 0 8px;">${escapeHtml(featuredEvent?.summary ?? '')}</p>
              <div style="font-size:13px;font-weight:700;color:${palette.accent};">${escapeHtml(featuredEvent?.dayShort ?? 'Sat')}, ${escapeHtml(featuredEvent?.dateLabel ?? 'Nov 28')} at ${escapeHtml(featuredEvent?.time ?? '4:00 pm')} &middot; ${escapeHtml(featuredEvent?.location ?? '')}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:22px 28px;">
              <h2 style="font-family:${palette.fontDisplay};font-size:18px;margin:0 0 10px;color:${palette.accent};">This week's pinboard</h2>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                ${renderEmailEventsRows(data.events, palette, 7)}
              </table>
            </td>
          </tr>
          ${renderEmailFooter('The Local Sheet', data, palette)}`;

  return { subject, preheader, html };
}

function renderCornwallFolioWeb(data: TownPublicationData) {
  const styles = `
    :root {
      --bg: #ffffff;
      --surface: #f4f4f4;
      --ink: #000000;
      --muted: #4a4a4a;
      --accent: #000000;
      --rule: #d4d4d4;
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
      line-height: 1.58;
      font-variant-numeric: tabular-nums;
    }
    .cf-page {
      max-width: 1120px;
      margin: 0 auto;
      padding: 32px 24px 72px;
    }
    .cf-masthead {
      display: grid;
      grid-template-columns: auto 1fr auto;
      align-items: center;
      gap: 20px;
      padding-bottom: 18px;
      border-bottom: 2px solid var(--ink);
    }
    .cf-wordmark {
      font-family: 'Instrument Serif', Georgia, serif;
      font-size: clamp(2.8rem, 5.8vw, 4.6rem);
      font-weight: 400;
      line-height: 0.92;
      letter-spacing: -0.02em;
      text-align: center;
    }
    .cf-meta {
      font-size: var(--text-sm);
      color: var(--muted);
    }
    .cf-meta-right {
      text-align: right;
    }
    .cf-triptych {
      display: grid;
      grid-template-columns: 6fr 6fr;
      gap: 36px;
      margin-top: 28px;
      padding-bottom: 30px;
      border-bottom: 1px solid var(--ink);
      align-items: start;
    }
    .cf-lead h1 {
      font-family: 'Instrument Serif', Georgia, serif;
      font-size: clamp(2.2rem, 4vw, 3.15rem);
      font-weight: 400;
      line-height: 1.02;
      letter-spacing: -0.02em;
      margin: 0 0 14px;
    }
    .cf-deck {
      font-size: var(--text-heading);
      line-height: 1.38;
      color: var(--muted);
      margin: 0 0 18px;
    }
    .cf-lead p {
      margin: 0 0 14px;
      max-width: 65ch;
    }
    .cf-svg-stage {
      border: 2px solid var(--ink);
      padding: 20px;
      background: #ffffff;
    }
    .cf-svg-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding-bottom: 14px;
      border-bottom: 1.5px solid var(--ink);
      margin-bottom: 14px;
    }
    .cf-svg-stat {
      font-family: 'Instrument Serif', Georgia, serif;
      font-size: 2.2rem;
      line-height: 1;
    }
    .cf-svg-meta {
      font-size: var(--text-sm);
      color: var(--muted);
      margin-top: 4px;
    }
    .cf-chart-wrap {
      overflow: hidden;
    }
    .cf-chart-wrap svg {
      width: 100%;
      height: auto;
      display: block;
    }
    .cf-lower {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 36px;
      margin-top: 30px;
    }
    .cf-lower h2 {
      font-family: 'Instrument Serif', Georgia, serif;
      font-size: 1.9rem;
      font-weight: 400;
      margin: 0 0 14px;
      padding-bottom: 8px;
      border-bottom: 1.5px solid var(--ink);
    }
    .cf-row {
      padding: 12px 0;
      border-bottom: 1px solid var(--rule);
    }
    .cf-row-meta {
      font-size: var(--text-sm);
      color: var(--muted);
    }
    .cf-row-title {
      font-weight: 700;
      margin: 2px 0;
    }
    .cf-subscribe {
      margin-top: 38px;
      padding: 24px;
      border: 2px solid var(--ink);
      background: var(--surface);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 18px;
    }
    .cf-subscribe h2 {
      font-family: 'Instrument Serif', Georgia, serif;
      font-size: 1.8rem;
      font-weight: 400;
      margin: 0 0 4px;
    }
    .cf-subscribe p {
      margin: 0;
      font-size: var(--text-sm);
      color: var(--muted);
    }
    .cf-form {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .cf-form input[type="email"] {
      padding: 10px 14px;
      border: 1.5px solid var(--ink);
      background: #ffffff;
      color: var(--ink);
      font-size: var(--text-body);
      min-width: 240px;
      font-family: inherit;
    }
    .cf-form button {
      padding: 10px 18px;
      border: 1.5px solid var(--ink);
      background: var(--ink);
      color: #ffffff;
      font-size: var(--text-body);
      font-weight: 600;
      cursor: pointer;
      font-family: inherit;
      transition: background-color 160ms cubic-bezier(0.22, 1, 0.36, 1), color 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .cf-form button:hover {
      background: #ffffff;
      color: var(--ink);
    }
    .cf-sub-status {
      width: 100%;
      font-size: var(--text-sm);
      color: var(--ink);
      font-weight: 600;
    }
    @media (max-width: 860px) {
      .cf-masthead, .cf-triptych, .cf-lower {
        grid-template-columns: 1fr;
      }
      .cf-masthead {
        text-align: center;
      }
      .cf-meta-right {
        text-align: center;
      }
    }
  `;

  const bodyHtml = `
  <main class="cf-page">
    <header class="cf-masthead">
      <div class="cf-meta">${renderCoveredBridgeEmblemSvg(72, 28)}</div>
      <div class="cf-wordmark">The Cornwall Folio</div>
      <div class="cf-meta cf-meta-right">
        <div>${escapeHtml(data.issueDate)}</div>
        <div><a href="${PREVIEW_PATH}" style="color:inherit;">View 800x480 e-ink display</a></div>
      </div>
    </header>

    <section class="cf-triptych">
      <article class="cf-lead">
        <h1>${escapeHtml(data.leadStory.headline)}</h1>
        <p class="cf-deck">${escapeHtml(data.leadStory.deck)}</p>
        ${data.leadStory.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}
      </article>

      <aside class="cf-svg-stage" aria-label="One-bit woodcut and telemetry panel">
        <div class="cf-svg-top">
          <div>
            <div class="cf-svg-stat">${data.weather.currentTempF}°F · ${escapeHtml(data.weather.conditions)}</div>
            <div class="cf-svg-meta">Housatonic River ${escapeHtml(data.river.readingLabel)} · Sunset ${escapeHtml(data.almanac.sunset)}</div>
          </div>
          ${renderMoonMedallionSvg(data.almanac.moonPhaseFraction, 72)}
        </div>
        <div class="cf-chart-wrap">
          ${renderHourlyChartSvg(data.weather.hourly, 520, 175, 'folio')}
        </div>
        <div class="cf-svg-meta" style="margin-top:10px;">${escapeHtml(data.alertBanner ?? data.weather.lookaheadLine)}</div>
      </aside>
    </section>

    <section class="cf-lower">
      <div>
        <h2>Town record and nature notes</h2>
        ${data.briefs
          .slice(0, 4)
          .map(
            (b) => `
          <div class="cf-row">
            <div class="cf-row-title">${escapeHtml(b.headline)}</div>
            <div class="cf-row-meta">${escapeHtml(b.body)}</div>
          </div>`,
          )
          .join('')}
        <div class="cf-row">
          <div class="cf-row-title">${escapeHtml(data.natureColumn.title)}</div>
          <div class="cf-row-meta">${escapeHtml(data.natureColumn.paragraphs[0] ?? '')}</div>
        </div>
      </div>

      <div>
        <h2>Calendar ledger</h2>
        ${data.events
          .slice(0, 7)
          .map(
            (ev) => `
          <div class="cf-row">
            <div class="cf-row-meta">${escapeHtml(ev.dayShort)}, ${escapeHtml(ev.dateLabel)} · ${escapeHtml(ev.time)}</div>
            <div class="cf-row-title">${escapeHtml(ev.title)}</div>
            <div class="cf-row-meta">${escapeHtml(ev.location)}</div>
          </div>`,
          )
          .join('')}
      </div>
    </section>

    <section class="cf-subscribe" aria-label="Monochrome folio signup">
      <div>
        <h2>Receive The Cornwall Folio</h2>
        <p>Stark monochrome print edition, sister to the 800x480 e-ink display on the store counter.</p>
      </div>
      <form class="cf-form" data-newsletter-form>
        <input type="email" required placeholder="folio@cornwallct.org" aria-label="Email address" />
        <button type="submit">Subscribe</button>
        <div class="cf-sub-status" data-subscribe-status hidden></div>
      </form>
    </section>
  </main>`;

  return {
    title: 'The Cornwall Folio',
    fontsHref:
      'https://fonts.googleapis.com/css2?family=Instrument+Serif&family=Inter:wght@400;600;700&display=swap',
    styles,
    bodyHtml,
  };
}

function renderCornwallFolioEmail(data: TownPublicationData) {
  const palette: EmailPalette = {
    outerBg: '#efefef',
    cardBg: '#ffffff',
    headerBg: '#ffffff',
    headerInk: '#000000',
    ink: '#000000',
    muted: '#4a4a4a',
    accent: '#000000',
    border: '#000000',
    tintBg: '#f4f4f4',
    fontBody: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    fontDisplay: 'Georgia, "Times New Roman", serif',
    maxWidth: 600,
  };

  const subject = `The Cornwall Folio: ${data.issueDate}`;
  const preheader = `Monochrome town edition: ${data.leadStory.headline}`;

  const html = `${renderEmailHeaderAndPreheader(preheader, subject, palette)}
          <tr>
            <td style="padding:28px 28px 18px;border-bottom:2px solid #000000;text-align:center;">
              <div style="font-family:${palette.fontDisplay};font-size:34px;font-weight:400;color:#000000;line-height:1;">The Cornwall Folio</div>
              <div style="font-size:13px;color:${palette.muted};margin-top:8px;">${escapeHtml(data.issueDate)} &middot; ${data.weather.currentTempF}°F &middot; River ${escapeHtml(data.river.readingLabel)}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 28px;">
              <h1 style="font-family:${palette.fontDisplay};font-size:26px;font-weight:400;line-height:1.1;margin:0 0 10px;color:#000000;">${escapeHtml(data.leadStory.headline)}</h1>
              <p style="font-size:15px;line-height:1.58;color:${palette.muted};margin:0 0 14px;">${escapeHtml(data.leadStory.deck)}</p>
              <p style="font-size:15px;line-height:1.58;margin:0;">${escapeHtml(data.leadStory.paragraphs[0] ?? '')}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px 24px;border-top:1.5px solid #000000;">
              <h2 style="font-family:${palette.fontDisplay};font-size:20px;font-weight:400;margin:0 0 10px;color:#000000;">Calendar ledger</h2>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                ${renderEmailEventsRows(data.events, palette, 7)}
              </table>
            </td>
          </tr>
          ${renderEmailFooter('The Cornwall Folio', data, palette)}`;

  return { subject, preheader, html };
}

export const zineAndFolioMockups: MockupDefinition[] = [
  {
    slug: 'the-local-sheet',
    name: 'The Local Sheet',
    formatLabel: 'Risograph zine and weekend guide',
    category: 'visual',
    audienceNote:
      'Sunlit marigold and riso-teal weekend bulletin pairing playful illustration with a breezy Friday morning email.',
    palette: {
      bg: '#fffdf7',
      surface: '#fef3c7',
      ink: '#18181b',
      accent: '#0d7a5f',
    },
    fontPairing: 'Bricolage Grotesque + DM Sans',
    previewImage: '/mockup-assets/cornwall-riso.png',
    renderWeb: renderLocalSheetWeb,
    renderEmail: renderLocalSheetEmail,
  },
  {
    slug: 'the-cornwall-folio',
    name: 'The Cornwall Folio',
    formatLabel: 'Monochrome print and e-ink companion',
    category: 'print',
    audienceNote:
      'Pure black-and-white Instrument Serif folio with bespoke 1-bit SVG weather and moon art matching the store display.',
    palette: {
      bg: '#ffffff',
      surface: '#f4f4f4',
      ink: '#000000',
      accent: '#000000',
    },
    fontPairing: 'Instrument Serif + Inter',
    renderWeb: renderCornwallFolioWeb,
    renderEmail: renderCornwallFolioEmail,
  },
];
