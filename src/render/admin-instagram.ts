import type { InstagramReport } from '../admin-instagram.js';
import { instagramHandle } from '../calendar/default-sources.js';
import type { FollowedFeedRecord } from '../calendar/types.js';
import { escapeHtml as escape } from './svg.js';

export interface InstagramPanel {
  feeds: FollowedFeedRecord[];
  report?: InstagramReport;
  managed: boolean;
}

const villages = ['Cornwall', 'West Cornwall', 'Cornwall Bridge'];
const subjects = ['Arts', 'Business', 'Community', 'Library', 'Outdoors', 'School', 'Town'];
const dates = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric',
  hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
});

function village(town: string) {
  return villages.find(v => v.toLowerCase() === town.trim().toLowerCase()) ?? 'Other towns';
}

function account(feed: FollowedFeedRecord) {
  const handle = instagramHandle(feed.url);
  return handle ? `<a href="https://www.instagram.com/${handle}/" target="_blank" rel="noreferrer">@${handle} ↗</a>`
    : `<span class="ig-warn">${escape(feed.handleOrUrl)} · Check profile URL</span>`;
}

export function renderInstagramPanel({ feeds, report, managed }: InstagramPanel) {
  const review = (managed ? '/api/dispatch' : '') + '/newsroom/instagram';
  const checks = new Map(report?.checks.map(c => [c.sourceId, c]));
  const rows = feeds.filter(f => f.type === 'instagram').map(feed => {
    const check = checks.get(feed.id);
    const outcome = !feed.enabled ? 'Disabled' : !report ? 'Unknown' : check?.status === 'ok' ? 'With posts'
      : check?.status === 'error' ? 'Failed' : check?.status === 'empty' ? 'No posts'
      : check?.status === 'skipped' ? 'Skipped' : 'Not checked';
    return { feed, area: village(feed.town), check, outcome };
  });
  const active = rows.filter(r => r.feed.enabled);
  const local = active.filter(r => r.area !== 'Other towns');
  const withPosts = (group: typeof rows) => group.filter(r => r.outcome === 'With posts').length;
  const checkedAt = report?.checkedAt && Number.isFinite(Date.parse(report.checkedAt))
    ? dates.format(new Date(report.checkedAt)) : '';
  const groups = [...villages, 'Other towns'];
  const results = report ? ['With posts', 'No posts', 'Failed', 'Skipped', 'Not checked', 'Disabled'] : ['Unknown', 'Disabled'];
  const options = (values: string[], field: 'area' | 'outcome') => values.map(v =>
    `<option value="${v}">${v} (${rows.filter(r => r[field] === v).length})</option>`).join('');
  const subjectTotals = subjects.map(label => ({
    label, count: local.filter(r => r.feed.category === label.toLowerCase()).length,
  }));
  const missing = subjectTotals.filter(s => !s.count).map(s => s.label);
  return `<section id="tab-instagram" class="tab-panel section" role="tabpanel" aria-labelledby="ig-title">
    <div class="section-header">
      <h2 id="ig-title" class="section-title">Instagram feeds</h2>
      <div class="ig-nav">
        <a class="btn btn-primary" href="${review}">Posts &amp; photos ↗</a>
        <a class="btn" href="${review}#directory">Local feed directory</a>
        <button type="button" class="btn" id="ig-manage">Manage feeds</button>
      </div>
    </div>
    <div class="section-body">
      <p><strong>${local.length} local feeds enabled${report ? ' · ' + withPosts(local) + ' returned posts' : ''}</strong> · ${active.length - local.length} in other towns · ${rows.length - active.length} disabled</p>
      <p class="ig-meta">${!report ? 'Instagram checks could not be loaded.' :
        `${checkedAt ? 'Last Apify check ' + checkedAt + '. ' : ''}Each result reflects the last check for that account and covers up to 21 days.`}</p>
      <div class="ig-areas">${groups.map(group => {
        const members = active.filter(r => r.area === group);
        return `<div><strong>${group}</strong><span>${report ? withPosts(members) + ' with posts · ' : ''}${members.length} enabled</span></div>`;
      }).join('')}</div>
      <p><strong>Local feeds by subject</strong> · ${subjectTotals.filter(s => s.count).map(s => s.label + ' ' + s.count).join(' · ') || 'None enabled'}</p>
      ${missing.length ? `<p class="ig-warn">No active local Instagram feeds for ${missing.map(m => m === 'School' ? 'schools' : m.toLowerCase()).join(', ')}.</p>` : ''}
      <div id="ig-filters">
        <input class="filter-input" type="search" aria-label="Search Instagram feeds" placeholder="Search by name, @handle or subject" />
        <select class="filter-input" aria-label="Area"><option value="">All areas</option>${options(groups, 'area')}</select>
        <select class="filter-input" aria-label="Account result"><option value="">All results</option>${options(results, 'outcome')}</select>
        <span role="status">${rows.length} accounts</span>
      </div>
      <ul id="ig-accounts">${rows.map(({ feed, area, outcome, check }) => {
        const warning = outcome === 'Failed' || (feed.enabled && check?.detail);
        const result = outcome === 'With posts' ? check?.count + (check?.count === 1 ? ' post' : ' posts') : outcome;
        return `<li data-area="${area}" data-result="${outcome}">
          <div>${account(feed)}<span>${escape(feed.name)}</span></div>
          <div>${escape(feed.town)}<span>${escape(feed.category)}</span></div>
          <div class="${warning ? 'ig-warn' : ''}"><strong>${escape(result)}</strong>
          ${feed.enabled && check?.detail ? `<span>${escape(check.detail)}</span>` : ''}
          ${checkedAt && feed.enabled && check && !check.checkedAt && check.status !== 'skipped' ? '<span>Earlier check</span>' : ''}</div>
        </li>`;
      }).join('')}</ul>
    </div>
  </section>`;
}

export const instagramStyles = `
  #tab-instagram p { margin:0 }
  .ig-nav,#ig-filters { display:flex; flex-wrap:wrap; gap:8px; align-items:center }
  .ig-areas { display:grid; grid-template-columns:repeat(4,1fr); margin-block:18px; gap:16px }
  .ig-areas div { border-top:2px solid var(--accent); padding-top:10px }
  .ig-areas strong { font:700 var(--text-heading)/1.2 var(--serif) }
  .ig-areas span,#ig-accounts span,.ig-meta { display:block; color:var(--muted); font-size:var(--text-sm) }
  #ig-accounts { list-style:none; margin:0; padding:0; overflow-wrap:anywhere }
  #ig-accounts a { color:var(--accent); font-weight:600; text-underline-offset:3px }
  #ig-accounts li:not([hidden]) { display:grid; grid-template-columns:2fr 1fr 1fr; gap:8px; padding-block:12px; border-top:1px solid var(--border) }
  .ig-warn,#ig-accounts .ig-warn span { color:var(--warn) }
  #ig-filters { margin:20px 0 12px; font-size:var(--text-sm); color:var(--muted) }
  #ig-filters input { flex:1 1 270px; min-width:0 }
  #ig-filters select { width:auto; max-width:100% }
  @media(max-width:760px) {
    .ig-areas { grid-template-columns:1fr 1fr }
    #ig-accounts li:not([hidden]) { grid-template-columns:1fr 1fr }
    #ig-accounts li>div:first-child { grid-column:1/-1 }
    #ig-filters select { flex:1 1 110px; min-width:0 }
  }`;
