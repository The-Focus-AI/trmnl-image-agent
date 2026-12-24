import { dispatchWordmark } from '../src/render/dispatch-wordmark.ts';
import { PAPER_TYPE } from '../src/render/notebook.ts';
import { DISPATCH_NAME } from '../src/brand.ts';
import { LEDGER_CSS_VARS, sanitizeLedgerText } from '../src/design/ledger-tokens.ts';
import { escapeHtml, renderCoveredBridgeEmblemSvg } from '../src/render/svg.ts';

const text = value => escapeHtml(sanitizeLedgerText(value));
const count = value => Number.isSafeInteger(value) && value >= 0 ? value.toLocaleString('en-US') : 'N/A';
const plural = (n, label) => `${count(n)} ${label}${n === 1 ? '' : 's'}`;
const percent = n => Number.isFinite(n) && n >= 0 && n <= 1 ? Math.round(n * 1000) / 10 + '%' : 'N/A';
const dateFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric',
  hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
});

function date(value) {
  const d = new Date(value);
  if (!value || !Number.isFinite(d.getTime())) return '';
  return `<time datetime="${d.toISOString()}">${text(dateFormat.format(d))}</time>`;
}

function link(item) {
  const headline = text(item.headline) || 'Untitled story';
  const anchor = encodeURIComponent(String(item.anchor ?? '').toWellFormed());
  return anchor ? `<a href="/whats-on#${escapeHtml(anchor)}">${headline}</a>` : headline;
}

function original(item) {
  const url = typeof item.url === 'string' && URL.parse(item.url);
  const source = url && ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password
    ? `<a href="${escapeHtml(url.href)}" rel="noreferrer noopener" target="_blank">${text(url.hostname.replace(/^www\./, ''))} ↗</a>`
    : '';
  const meta = [date(item.timestamp), text(item.reason), source].filter(Boolean).join(' · ');
  return `<li>${link(item)}${meta ? `<div class="meta">${meta}</div>` : ''}</li>`;
}

function bounded(rows, n, label) {
  if (rows.length <= n) return rows.join('');
  return `${rows.slice(0, n).join('')}<details class="more"><summary>More ${label} (${rows.length - n})</summary>
    ${rows.slice(n).join('')}</details>`;
}

function stories(groups, review) {
  const repeats = groups.filter(g => g.items.length > 1).sort((a, b) => b.items.length - a.items.length);
  const singles = groups.filter(g => g.items.length === 1);
  const rows = repeats.map((g, i) => `
    <details class="group"${i === 0 ? ' open' : ''}>
      <summary><strong>${text(g.title || g.items[0].headline)}</strong><span>${plural(g.items.length, 'appearance')}</span></summary>
      <ol>${g.items.map(original).join('')}</ol>
    </details>`);
  const pairs = review.map(pair => `
    <article class="pair">
      <div>${link(pair.left)}<div class="meta">${date(pair.left.timestamp)}</div></div>
      <div>${link(pair.right)}<div class="meta">${date(pair.right.timestamp)}</div></div>
      <p class="meta">${text(pair.reason)}</p>
    </article>`);
  return `<section>
    <h2>Repeated stories <span>${repeats.length}</span></h2>
    ${rows.length
      ? `<p class="meta">Each story is compared with the previous 14 days. Select a headline to read its original copy.</p>${bounded(rows, 5, 'stories')}`
      : '<p>No repeated stories in this report.</p>'}
    ${singles.length ? `<details class="more"><summary>Stories that appeared once (${singles.length})</summary>
      <ol>${singles.map(g => original(g.items[0])).join('')}</ol></details>` : ''}
  </section>
  <section>
    <h2>Possible matches <span>${review.length}</span></h2>
    ${pairs.length ? `<p class="meta">Compare the originals before treating these as one story.</p>${bounded(pairs, 4, 'pairs')}`
      : '<p>No other pairs need review.</p>'}
  </section>`;
}

const outcomes = new Map([
  ['error', ['Failed', 'alert']],
  ['empty', ['No results', 'warn']],
  ['ok', ['Received', 'good']],
  ['skipped', ['Skipped', 'muted']],
]);

function sources(checks) {
  const order = [...outcomes.keys()];
  const sorted = checks.toSorted((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  const received = checks.filter(c => c.status === 'ok').length;
  const rows = sorted.map(c => {
    const [label, tone] = outcomes.get(c.status) ?? [c.status || 'Unknown', 'muted'];
    return `<div class="check">
      <strong>${text(c.name || c.sourceId)}</strong>
      <span class="${tone}">${text(label)}${c.status === 'ok' ? ' ' + count(c.count) : ''}</span>
      ${c.detail ? `<small>${text(c.detail)}</small>` : ''}
    </div>`;
  });
  return `<section><h2>Source health</h2>
    ${checks.length ? `<p class="meta">${received} of ${plural(checks.length, 'source')} returned material.</p>${bounded(rows, 6, 'sources')}`
      : '<p>No source checks recorded. Refresh from the web to check websites.</p>'}
  </section>`;
}

function sample(score) {
  if (!score) return '';
  return `<section>
    <h2>Matching accuracy</h2>
    <p class="meta">The agent reviewed a small reference sample of ${plural(score.placements, 'appearance')} with ${plural(score.pairs, 'matching pair')}.</p>
    <dl class="scores">
      <div><dt>Precision</dt><dd>${percent(score.precision)}</dd></div>
      <div><dt>Recall</dt><dd>${percent(score.recall)}</dd></div>
    </dl>
    <p class="meta">${count(score.correct)} correct · ${count(score.missed)} missed · ${count(score.falseMatches)} incorrect</p>
    <details class="more"><summary>How to read these numbers</summary>
      <p>Precision is the share of suggested matches that were right. Recall is the share of known matches the system found. Both describe only this sample.</p>
    </details>
  </section>`;
}

function results(report) {
  const { graph = {}, checks = [], groups = [], review = [], evaluation } = report;
  const { verifiedPlacements, placements } = graph;
  return `<dl class="stats">
    <div><dt>Storefront editions</dt><dd>${count(graph.editions)}</dd></div>
    <div><dt>Distinct subjects</dt><dd>${count(graph.subjects)}</dd></div>
    <div><dt>Source items</dt><dd>${count(graph.observations)}</dd></div>
    <div><dt>Approved events</dt><dd>${count(graph.events)}</dd></div>
    <div><dt>Verified placements</dt><dd class="${verifiedPlacements === placements ? 'good' : 'alert'}">${count(verifiedPlacements)} / ${count(placements)}</dd></div>
  </dl>
  <div class="columns">
    <div>
      ${report.held?.length ? `<section><h2>Held from this edition</h2>
        <p class="meta">${report.usedPrevious ? 'The previous edition remains on display. ' : ''}These drafts matched coverage from the past 72 hours. Each link opens the earlier story.</p>
        <ul>${report.held.map(item => '<li>' + link(item) + '</li>').join('')}</ul></section>` : ''}
      ${stories(groups, review)}
    </div>
    <aside>${sample(evaluation)}${sources(checks)}</aside>
  </div>`;
}

const script = `
  const actions = document.querySelectorAll('button[data-mode]');
  const progress = document.getElementById('progress');
  function update(message, busy, error = false) {
    actions.forEach(button => { button.disabled = busy; });
    progress.textContent = message;
    progress.className = error ? 'alert' : 'good';
  }
  async function poll() {
    try {
      const response = await fetch('/api/dispatch/status', {cache:'no-store', signal:AbortSignal.timeout(12000)});
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!data.busy) return location.reload();
      update('Working · ' + data.phase, true);
      setTimeout(poll, 2000);
    } catch {
      update('Status unavailable. Reload to check the run before trying again.', false, true);
    }
  }
  actions.forEach(button => button.addEventListener('click', async () => {
    if (button.dataset.mode === 'instagram' && !confirm('Sync all enabled Instagram feeds and photos? Apify charge limit $0.15.')) return;
    update('Starting…', true);
    try {
      const response = await fetch('/api/dispatch/refresh?mode=' + button.dataset.mode, {
        method: 'POST', headers: { 'X-Dispatch-Local': '1' }, signal: AbortSignal.timeout(12000),
      });
      if (!response.ok && response.status !== 409) throw new Error();
      await poll();
    } catch {
      update('Could not confirm the run. Reload to check its status.', false, true);
    }
  }));
  if (actions[0]?.disabled) poll();
`;

export function newsroom(report, status = {}, busy = false, managed = false, edit = !managed) {
  const review = managed ? '/api/dispatch/newsroom' : '/newsroom';
  const failed = status.phase === 'failed';
  const mode = report?.mode === 'replay' ? 'History replay' : 'Newsroom report';
  const message = busy ? 'Working · ' + text(status.phase)
    : failed ? ['Run failed', text(status.step), text(status.reason)].filter(Boolean).join(' · ')
    : report ? [mode, date(report.generatedAt)].filter(Boolean).join(' · ') : 'Ready for the first report';
  return `<!doctype html>
  <html lang="en"><head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Source reports | ${DISPATCH_NAME}</title>
    <style>${LEDGER_CSS_VARS}${styles}${PAPER_TYPE}</style>
  </head><body>
    <header>
      <div class="mast">
        <div><span aria-hidden="true">${renderCoveredBridgeEmblemSvg(58, 24)}</span>Cornwall, CT</div>
        <a class="wordmark" href="/whats-on">${dispatchWordmark()}</a>
        <span>Newsroom</span>
      </div>
      <nav aria-label="Newsroom">
        <a href="${review}" aria-current="page">Source reports</a>
        <a href="${review}/instagram">Instagram photos</a>
        ${edit ? `<a href="${managed ? '/api/admin' : '/admin'}#review">Today’s Dispatch</a>` : ''}
        <a href="/dispatch?frame=1">Storefront preview</a>
        <a href="/whats-on">What’s on</a><a href="/shell/">Habitat shell ↗</a>
      </nav>
    </header>
    <main>
      <div class="intro">
        <div><h1>Source reports</h1>
          <div id="progress" role="status" class="${failed ? 'alert' : 'good'}">${message}</div>
        </div>
        ${edit ? `<div class="actions">
          <button data-mode="refresh"${busy ? ' disabled' : ''}>Refresh from web</button>
          <button data-mode="instagram"${busy ? ' disabled' : ''}>Sync Instagram</button>
          <button data-mode="replay"${busy ? ' disabled' : ''}>Replay history</button>
        </div>` : '<span>View only</span>'}
      </div>
      ${report ? results(report) : `<section class="empty"><h2>Build the first report</h2>
        <p>Refresh from the web to collect reports and build a local edition. Replay history to compare saved headlines without contacting any sources.</p></section>`}
    </main>
    <footer>Instagram sync saves posts and photos for the next edition. Refresh checks websites and writes an edition. Replay uses saved history.</footer>
    <script>${script}</script>
  </body></html>`;
}

const styles = `
  * { box-sizing:border-box }
  body { margin:auto; max-width:1260px; padding:24px clamp(18px,4vw,54px); background:var(--ledger-bg); color:var(--ledger-ink); font:var(--text-body)/1.5 var(--ledger-sans); font-variant-numeric:tabular-nums; overflow-wrap:anywhere }
  a,summary { color:var(--ledger-accent); text-underline-offset:3px; text-decoration-thickness:1px }
  a:hover,summary:hover { color:var(--ledger-accent-hover); text-decoration:underline }
  :focus-visible { outline:3px solid var(--ledger-accent); outline-offset:4px }
  .mast { display:grid; grid-template-columns:1fr auto 1fr; align-items:center; gap:12px; border-bottom:4px double; padding:8px 0 15px; font-size:var(--text-sm) }
  .mast div,nav,.actions,.intro,summary,.check { display:flex; align-items:center; gap:10px }
  .mast svg { display:block }
  .mast>span { text-align:right; color:var(--ledger-muted) }
  :root { --ledger-serif:Georgia, serif; --ledger-accent-hover:#10267e }
  .wordmark { display:block; width:160px; max-width:100%; margin:auto; color:inherit }
  .wordmark svg { display:block; width:100% }
  nav,.actions { flex-wrap:wrap }
  nav { gap:0 clamp(14px,2.4vw,34px); border-bottom:1px solid var(--ledger-rule) }
  nav a { color:inherit; text-decoration:none; padding:12px 0; font:600 var(--text-sm)/1.3 var(--ledger-sans) }
  nav a:last-child { margin-left:auto; color:var(--ledger-accent) }
  nav a[aria-current] { box-shadow:inset 0 -3px var(--ledger-accent); color:var(--ledger-accent) }
  .intro { margin:32px 0 22px; justify-content:space-between; align-items:end; flex-wrap:wrap; gap:18px }
  h1,h2,p,dl,dd { margin:0 }
  h1 { font:700 clamp(2rem,3.4vw,2.85rem)/1.06 var(--ledger-serif); letter-spacing:-.025em }
  h2 { display:flex; justify-content:space-between; align-items:baseline; font:700 var(--text-heading)/1.2 var(--ledger-serif); border-bottom:1.5px solid; padding-bottom:8px }
  h2 span,summary span,.check span { font:600 var(--text-sm)/1.5 var(--ledger-sans); white-space:nowrap }
  h2 span,summary span,.good { color:var(--ledger-accent) }
  .alert { color:var(--ledger-alert) }
  .warn { color:var(--ledger-warn) }
  .meta,small,.muted,dt,footer { color:var(--ledger-muted); font-size:var(--text-sm) }
  #progress { margin-top:6px; font-size:var(--text-sm); font-weight:600 }
  #progress.alert { border-left:4px solid; padding:6px 10px; background:var(--ledger-alert-bg) }
  button { background:var(--ledger-card); color:var(--ledger-accent); border:1px solid var(--ledger-accent); padding:11px 16px; border-radius:3px; cursor:pointer; font:600 var(--text-sm)/1.4 var(--ledger-sans); transition:background-color 160ms cubic-bezier(.22,1,.36,1) }
  button:hover { background:var(--ledger-accent-soft) }
  button:first-child { background:var(--ledger-accent); color:white }
  button:first-child:hover { background:var(--ledger-accent-hover) }
  button:disabled { opacity:.65; cursor:wait }
  dl { display:grid; grid-template-columns:repeat(2,1fr); gap:16px 0; padding:15px 0 }
  .stats { grid-template-columns:repeat(5,1fr); background:var(--ledger-surface); border-block:1px solid var(--ledger-rule) }
  dl div { display:flex; flex-direction:column-reverse; align-items:flex-start; padding:0 16px; border-left:1px solid var(--ledger-rule) }
  dl div:first-child { border:0 }
  .scores div:first-child { padding-left:0 }
  dd { font:700 var(--text-heading)/1.2 var(--ledger-sans); margin-bottom:4px }
  .columns { display:grid; grid-template-columns:minmax(0,1.95fr) minmax(290px,1fr); gap:clamp(24px,3vw,44px); margin:32px 0 }
  aside { border-left:1px solid var(--ledger-rule); padding-left:clamp(24px,3vw,44px) }
  section + section { margin-top:32px }
  p { max-width:65ch; margin-top:10px }
  details,article,.check { border-bottom:1px solid var(--ledger-rule) }
  summary { cursor:pointer; list-style:none; padding:14px 0; font-weight:600 }
  summary::-webkit-details-marker { display:none }
  summary::before { content:'+'; display:inline-block; min-width:1em; line-height:1; text-align:center }
  details[open]>summary::before { content:'−' }
  summary strong { flex:1; color:var(--ledger-ink); font:700 var(--text-heading)/1.2 var(--ledger-serif) }
  .more summary { font-size:var(--text-sm) }
  .more p { margin:0 0 14px }
  ol { list-style:none; margin:0 0 18px 8px; border-left:2px solid var(--ledger-rule); padding:0 0 0 18px }
  li+li { margin-top:14px }
  li>a,.pair a { font-weight:600; text-decoration:none }
  li .meta { margin-top:2px }
  .pair { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); padding:16px 0; column-gap:22px }
  .pair .meta { grid-column:1/-1 }
  .check { align-items:baseline; justify-content:space-between; flex-wrap:wrap; gap:2px 12px; padding:12px 0; font-size:var(--text-sm) }
  .check strong { flex:1 1 50%; font-weight:600 }
  small { flex-basis:100% }
  .empty { background:var(--ledger-surface); padding:24px; border-left:4px solid var(--ledger-accent) }
  footer { border-top:4px double; padding:14px 0; margin-top:36px }
  @media(max-width:940px){
    .mast { grid-template-columns:1fr 1fr }
    .wordmark { grid-row:1; grid-column:1/-1 }
    .stats { grid-template-columns:repeat(3,1fr) }
    .stats div:nth-child(4) { border:0 }
  }
  @media(max-width:760px){
    .columns { grid-template-columns:1fr }
    aside { padding:0; border:0 }
    .pair { grid-template-columns:1fr; gap:8px }
    nav a:last-child { margin-left:0 }
    .intro { margin:24px 0 18px }
  }
  @media(max-width:550px){
    .mast div svg { display:none }
    .mast div { gap:0 }
    .stats { grid-template-columns:repeat(2,1fr) }
    .stats div { padding:0 10px }
    .stats div:nth-child(4) { border-left:1px solid var(--ledger-rule) }
    .stats div:nth-child(odd) { border:0 }
    .stats div:last-child { grid-column:1/-1; flex-direction:row-reverse; justify-content:flex-end; gap:10px; align-items:baseline }
    button { padding-inline:10px }
    .group summary { display:grid; grid-template-columns:auto 1fr; gap:4px 8px }
    .group summary span { grid-column:2 }
  }
`;
