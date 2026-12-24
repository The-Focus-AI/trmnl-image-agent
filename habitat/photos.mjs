import { dispatchWordmark } from '../src/render/dispatch-wordmark.ts';
import { PAPER_TYPE } from '../src/render/notebook.ts';
import { DISPATCH_NAME } from '../src/brand.ts';
import { LEDGER_CSS_VARS, sanitizeLedgerText } from '../src/design/ledger-tokens.ts';
import { escapeHtml, renderCoveredBridgeEmblemSvg } from '../src/render/svg.ts';
import { socialDirectory } from './social-directory.mjs';
import { readInstagram } from './ontology/publish.mjs';

const text = value => escapeHtml(sanitizeLedgerText(value));
const plural = (count, name) => Number.isSafeInteger(count) && count >= 0
  ? count.toLocaleString('en-US') + ' ' + name + (count === 1 ? '' : 's') : '';
const formatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric',
  hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
});

function date(value) {
  const when = new Date(value);
  return value && Number.isFinite(when.getTime())
    ? `<time datetime="${when.toISOString()}">${text(formatter.format(when))}</time>` : '';
}

// Never expose a CDN URL, query parameter, raw post payload or filesystem
// path. Open only the Instagram permalink verified for this observation.
function instagram(value) {
  const url = typeof value === 'string' && URL.parse(value);
  if (url && ['https://www.instagram.com', 'https://instagram.com'].includes(url.origin) &&
      !url.username && !url.password) return url;
}

function account(feed) {
  const handle = /^\/([\w.]{1,30})\/?$/.exec(instagram(feed?.url)?.pathname ?? '')?.[1]
    ?? /^@?([\w.]{1,30})$/.exec(feed?.handleOrUrl ?? '')?.[1];
  return handle ? '@' + handle : text(feed?.name);
}

function original(post) {
  const url = instagram(post.url);
  const code = /^\/(?:[\w.]+\/)?(?:p|reel|tv)\/([\w-]+)\/?$/.exec(url?.pathname ?? '')?.[1];
  return code && code === post.nativeId
    ? `<a href="${escapeHtml(url.origin + url.pathname)}" target="_blank" rel="noopener noreferrer">Original post ↗</a>` : '';
}

function profile(feed, check) {
  const status = feed.enabled === false ? 'Disabled' : check?.status === 'ok' ? plural(check.count, 'post') || 'Received'
    : check?.status === 'error' ? 'Failed' : check?.status === 'empty' ? 'No posts'
    : check?.status === 'skipped' ? 'Skipped' : 'Not checked';
  const issue = check?.status === 'error' || Boolean(check?.detail);
  return `<li><strong>${account(feed)}</strong><span class="${issue ? 'warning' : ''}">${status}</span>
    <small>${text(feed.name)}${check?.detail ? ' · ' + text(check.detail) : ''}</small></li>`;
}

function gallery(post, slides, front, edit) {
  const images = slides.filter(m => /^[a-f0-9]{64}$/.test(m.artifactId)
    && Number.isSafeInteger(m.position) && m.position >= 0)
    .toSorted((a, b) => a.position - b.position);
  const warning = post.mediaErrors > 0
    ? `<p class="warning">${plural(post.mediaErrors, 'photo')} unavailable</p>` : '';
  if (!images.length) return warning || '<p class="meta">No archived photo</p>';
  return `<div class="photos" role="group" aria-label="Post photos">${images.map(m => {
    const path = '/api/dispatch/photo/' + m.artifactId;
    const selected = front?.post === post.nativeId && front?.image === m.artifactId;
    const pin = edit && original(post) && front && !(selected && front.mode === 'pin');
    return `<div class="slide">
      <a href="${path}" target="_blank" rel="noopener noreferrer">
        <img src="${path}" alt="${text(post.title)} · Photo ${m.position + 1}" loading="lazy" decoding="async">
      </a>
      <div class="tools">${selected ? '<strong>On front page</strong>' : ''}
        ${pin ? `<button type="button" data-choice="pin" data-post="${text(post.nativeId)}" data-image="${m.artifactId}">${selected ? 'Keep this photo' : 'Pin to front page'}</button>` : ''}
      </div></div>`;
  }).join('')}</div>${warning}`;
}

function article(post, feed, slides, stories, front, edit) {
  const published = date(post.publishedAt);
  return `<article>
    <div class="byline">
      <h3>${text(post.title)}</h3>
      ${original(post)}
    </div>
    <div class="meta">${[account(feed), published || 'Saved ' + date(post.fetchedAt)].filter(Boolean).join(' · ')}</div>
    ${gallery(post, slides, front, edit && feed?.enabled)}
    <p class="caption">${escapeHtml(post.text)}</p>
    ${stories.length ? `<div class="coverage"><strong>Dispatch coverage</strong>
      ${stories.map(item => `<a href="/whats-on#${encodeURIComponent(String(item.anchor).toWellFormed())}">${text(item.headline)}</a>`).join('')}
    </div>` : ''}
  </article>`;
}

function frontPage(front, edit) {
  const { photo, mode } = front;
  const status = mode === 'pin' ? 'Pinned' : mode === 'bridge' ? 'Covered bridge' : mode === 'auto' ? 'Automatic' : 'Selection unavailable';
  const reason = { lead: 'From the lead story', edition: 'From this edition', town: 'Around town' };
  const byline = photo ? `${reason[photo.placement]} · <a href="${text(photo.url)}" target="_blank" rel="noreferrer">@${text(photo.handle)} ↗</a>`
    : mode === 'bridge' ? 'Using the original illustration.' : 'No eligible photo. Showing the covered bridge.';
  return `<section class="front-choice" aria-labelledby="front-title">
    <a href="/whats-on" target="_blank" rel="noreferrer"><img src="${photo ? '/whats-on?photo=' + photo.id : '/mockup-assets/covered-bridge.png'}" alt="${text(photo?.alt || 'West Cornwall Covered Bridge')}"></a>
    <div><h2 id="front-title">Front page · ${status}</h2><p>${byline}</p>
      <p class="meta">${mode === 'pin' ? 'This choice stays pinned until you change it.' : mode === 'auto' ?
        'The Dispatch looks for a lead story photo, then another story in the edition, then a recent local post.' : ''}
      <a href="/whats-on" target="_blank" rel="noreferrer">View the front page ↗</a></p>
      ${edit ? `<div class="tools">
        ${mode !== 'auto' ? '<button type="button" data-choice="auto">Choose automatically</button>' : ''}
        ${mode !== 'bridge' ? '<button type="button" data-choice="bridge">Use the bridge</button>' : ''}
      </div>` : ''}
    </div></section>`;
}

export async function photos(dir, feeds, report, managed = false, options = {}) {
  const review = managed ? '/api/dispatch/newsroom' : '/newsroom';
  const graph = await readInstagram(dir);
  const { posts, media, subjects } = graph;
  const front = await options.selection?.(graph);
  const profiles = new Map(feeds.filter(f => f.type === 'instagram').map(f => [f.id, f]));
  const checks = new Map((report?.checks ?? []).filter(c => profiles.has(c.sourceId)).map(c => [c.sourceId, c]));
  const attempted = [...checks.values()].filter(c => c.status !== 'skipped').length;
  const slides = Map.groupBy(media, m => m.observationId);
  const groups = new Map((report?.groups ?? []).map(group => [group.id, group.items]));
  const coverage = new Map(subjects.map(s => [s.observationId, groups.get(s.subjectId)]));
  // The query returns most recently captured first. Group before sorting by
  // publication so an older observation can't replace an updated caption.
  const byPost = Map.groupBy(posts, p => p.nativeId);
  const show = p => article(p, profiles.get(p.sourceId), slides.get(p.observationId) ?? [], coverage.get(p.observationId) ?? [], front, options.edit);
  const rows = [...byPost.values()].sort(([a], [b]) =>
    Date.parse(b.publishedAt || b.fetchedAt) - Date.parse(a.publishedAt || a.fetchedAt)
  ).map(([latest, ...earlier]) =>
    show(latest) + (earlier.length ? `<details><summary>${plural(earlier.length, 'earlier capture')}</summary>
      ${earlier.map(show).join('')}</details>` : '')).join('');
  return `<!doctype html>
<html lang="en"><head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer"><meta name="robots" content="noindex,nofollow">
  <title>Instagram review | ${DISPATCH_NAME}</title>
  <style>${LEDGER_CSS_VARS}${styles}${PAPER_TYPE}</style>
</head><body>
  <header>
    <div class="mast">
      <div><span aria-hidden="true">${renderCoveredBridgeEmblemSvg(58, 24)}</span>Cornwall, CT</div>
      <a class="wordmark" href="/whats-on">${dispatchWordmark()}</a>
      <span>${managed ? 'Newsroom' : 'Local newsroom'}</span>
    </div>
    <nav aria-label="Newsroom">
      <a href="${review}">Source reports</a><a href="${review}/instagram" aria-current="page">Instagram</a>
      ${options.edit ? `<a href="${managed ? '/api/admin' : '/admin'}#instagram">Instagram feeds</a><a href="${managed ? '/api/admin' : '/admin'}#review">Today’s Dispatch</a>` : ''}
      <a href="/shell/">Habitat shell ↗</a>
    </nav>
  </header>
  <main>
    <h1>Instagram review</h1>
    <p class="meta">${plural(byPost.size, 'post')} · ${plural(new Set(media.map(m => m.artifactId)).size, 'archived photo')} · <a href="#accounts">Account checks</a></p>
    ${front ? frontPage(front, options.edit) : ''}
    ${options.nonce ? socialDirectory(feeds, options.edit) : ''}
    <p role="status" id="result"></p>
    <div class="columns">
      <section><h2>Archived posts</h2>
        ${rows || '<p>No Instagram posts in the published graph yet.</p>'}
      </section>
      <aside id="accounts"><h2>Accounts</h2>
        <p class="meta">${attempted} of ${profiles.size} accounts checked${report?.checkedAt ? ' · ' + date(report.checkedAt) : ''}</p>
        <ul>${[...profiles.values()].map(f => profile(f, checks.get(f.id))).join('')}</ul>
        ${profiles.size ? '' : '<p>No Instagram accounts configured.</p>'}
      </aside>
    </div>
  </main>
  ${options.nonce ? `<script nonce="${options.nonce}">${controls}</script>` : ''}
</body></html>`;
}

const controls = `
  const search = document.getElementById('find-feed');
  function revealDirectory() {
    if (location.hash !== '#directory') return;
    const directory = document.getElementById('directory');
    directory.open = true;
    directory.scrollIntoView();
  }
  revealDirectory();
  window.addEventListener('hashchange', revealDirectory);
  search.addEventListener('input', () => {
    let matches = 0;
    for (const item of document.querySelectorAll('#directory li')) {
      item.hidden = !item.textContent.toLowerCase().includes(search.value.trim().toLowerCase());
      if (!item.hidden) matches++;
    }
    document.getElementById('no-feeds').hidden = matches > 0;
  });
  const statusLine = document.getElementById('result');
  let busy = false;
  document.addEventListener('click', async event => {
    const button = event.target.closest('button[data-choice],button[data-account]');
    if (busy || !button) return;
    const { choice, image, post, account, name, town } = button.dataset;
    const params = new URLSearchParams({ mode: choice });
    if (choice === 'pin') { params.set('image', image); params.set('post', post); }
    const request = { method: 'POST', headers: { 'x-dispatch-local': '1' } };
    if (account) {
      request.headers['Content-Type'] = 'application/json';
      request.body = JSON.stringify({ name, town, handleOrUrl: '@' + account, type: 'instagram', enabled: false, autoApprove: false });
    }
    const label = button.textContent;
    busy = true;
    button.disabled = true;
    button.textContent = 'Saving…';
    statusLine.textContent = '';
    try {
      const response = await fetch(account ? '/api/sources' : '/api/dispatch/front-photo?' + params, request);
      if (!response.ok || !(await response.json()).ok) throw new Error();
      if (account) {
        button.textContent = 'Saved · disabled';
      } else {
        location.replace(location.pathname + '#front-title');
        location.reload();
      }
    } catch {
      statusLine.textContent = account ? 'Could not save the feed. Check Pressroom access.' : 'Could not save this photo choice. Check your access or try another image.';
      button.after(statusLine);
      button.textContent = label;
      button.disabled = false;
    } finally { busy = false; }
  });
`;

const styles = `
  * { box-sizing:border-box }
  body { margin:auto; max-width:1210px; padding:24px clamp(16px,4vw,52px); background:var(--ledger-bg); color:var(--ledger-ink); font:var(--text-body)/1.5 var(--ledger-sans); font-variant-numeric:tabular-nums; overflow-wrap:anywhere }
  h1,h2,h3,ul,p { margin:0 }
  h1,h2,h3 { font:700 var(--text-heading)/1.18 var(--ledger-serif) }
  h1 { margin-top:32px; font-size:clamp(2rem,3.4vw,2.85rem); letter-spacing:-.025em }
  h2 { padding-bottom:8px; border-bottom:1.5px solid }
  a,summary { color:var(--ledger-accent); text-underline-offset:3px; font-weight:600; cursor:pointer }
  a:hover,summary:hover { color:var(--ledger-accent-hover); text-decoration:underline }
  :focus-visible { outline:3px solid var(--ledger-accent); outline-offset:3px }
  .mast { display:grid; grid-template-columns:1fr auto 1fr; align-items:center; gap:12px; padding:8px 0 15px; border-bottom:4px double; font-size:var(--text-sm) }
  .mast>div,nav,.byline { display:flex; gap:10px; align-items:center; flex-wrap:wrap }
  .mast>span { text-align:right; color:var(--ledger-muted) }
  .mast svg { display:block }
  :root { --ledger-serif:Georgia, serif; --ledger-accent-hover:#10267e }
  .wordmark { display:block; width:160px; max-width:100%; margin:auto; color:inherit }
  .wordmark svg { display:block; width:100% }
  nav { border-bottom:1px solid var(--ledger-rule); gap:0 20px }
  nav a { color:inherit; padding:12px 0; text-decoration:none; font-size:var(--text-sm) }
  nav a:last-child { margin-left:auto; color:var(--ledger-accent) }
  nav a[aria-current] { color:var(--ledger-accent); box-shadow:inset 0 -3px var(--ledger-accent) }
  .columns { display:grid; grid-template-columns:minmax(0,2fr) minmax(290px,1fr); gap:30px; margin:28px 0 }
  aside { border-left:1px solid var(--ledger-rule); padding-left:28px }
  article,li,details { border-bottom:1px solid var(--ledger-rule); padding:18px 0 }
  article p,aside p { margin-top:12px; max-width:65ch }
  .byline { align-items:baseline; justify-content:space-between; font-size:var(--text-sm) }
  .meta,small { color:var(--ledger-muted); font-size:var(--text-sm); margin-top:4px }
  .photos { display:flex; gap:10px; overflow-x:auto; scroll-snap-type:x proximity; margin-top:14px; padding:5px; background:var(--ledger-surface) }
  .slide { min-width:0; flex:0 0 86%; scroll-snap-align:start }
  .slide:only-child { flex-basis:100% }
  .slide a { display:block }
  .front-choice { display:grid; grid-template-columns:minmax(140px,22%) 1fr; gap:20px; margin-top:22px; padding:18px 0; border-block:1px solid var(--ledger-rule); align-items:center }
  .front-choice img { height:140px; object-fit:contain; background:var(--ledger-surface) }
  .front-choice h2 { border:0 }
  .tools,.source-links { display:flex; align-items:center; gap:8px 14px; flex-wrap:wrap; margin-top:8px; font-size:var(--text-sm) }
  .tools:empty { display:none }
  .tools strong { color:var(--ledger-accent) }
  button,input { border:1px solid var(--ledger-accent); border-radius:4px; padding:10px 14px; font:inherit }
  button { background:var(--ledger-accent); color:white; font-weight:600; cursor:pointer }
  button:hover { background:var(--ledger-accent-hover) }
  button:disabled { cursor:default; color:var(--ledger-ink); background:var(--ledger-surface) }
  #directory label { display:block; margin:14px 0 0 }
  #directory input { width:100%; margin-top:6px }
  #directory p { margin-top:10px }
  #directory li[hidden] { display:none }
  #directory li > div { flex:1 1 65% }
  #directory button { font-size:var(--text-sm) }
  #result { color:var(--ledger-warn) }
  @media(max-width:580px) { .front-choice { grid-template-columns:1fr; gap:12px } .front-choice img { height:200px } }
  img { display:block; width:100%; height:clamp(260px,55vh,480px); object-fit:contain }
  .caption { white-space:pre-wrap }
  .coverage { display:grid; gap:4px; margin-top:16px; padding-left:14px; border-left:3px solid var(--ledger-accent); font-size:var(--text-sm) }
  ul { list-style:none; padding:0 }
  li { display:flex; justify-content:space-between; align-items:baseline; flex-wrap:wrap; gap:0 10px; font-size:var(--text-sm); padding:12px 0 }
  li small { flex-basis:100% }
  .warning { color:var(--ledger-warn); font-weight:600; font-size:var(--text-sm) }
  @media(max-width:860px) {
    .mast { grid-template-columns:1fr 1fr }
    .wordmark { grid-row:1; grid-column:1/-1 }
    .columns { grid-template-columns:minmax(0,1fr) }
    aside { padding:0; border:0 }
    nav a:last-child { margin-left:0 }
  }`;
