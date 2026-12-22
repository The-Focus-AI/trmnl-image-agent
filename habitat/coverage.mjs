import { createHash } from 'node:crypto';
import { storyAnchor, sourceLink } from '../src/stories.ts';

const ignored = new Set(('the and for with from are will that these those this its their his her now you ' +
  'has have can may cornwall village town new today tonight free hosts offers announces available official ' +
  'monday tuesday wednesday thursday friday saturday sunday').split(' '));

function terms(text) {
  return new Set((text.toLowerCase().match(/[a-z0-9]+/g) ?? [])
    .filter(t => t.length >= 3 && !ignored.has(t))
    .map(t => t.replace(/^technology$/, 'tech').replace(/^launches$/, 'launch').replace(/s$/, '')));
}

function overlap(a, b) {
  const shared = [...a].filter(t => b.has(t));
  return { shared, ratio: shared.length / Math.max(1, Math.min(a.size, b.size)) };
}

function features({ headline, deck, source }) {
  const url = URL.parse(source?.url ?? '');
  const id = url?.origin === 'https://www.cornwallct.gov' && url.pathname === '/Calendar.aspx'
    && url.searchParams.getAll('EID').length === 1 && /^\d+$/.test(url.searchParams.get('EID'))
    ? url.searchParams.get('EID') : null;
  const summary = headline + ' ' + deck;
  return {
    id, headline, title: terms(headline), all: terms(summary),
    domains: new Set(summary.toLowerCase().match(/\b[a-z0-9-]+\.(?:gov|org|com|edu)\b/g)),
    times: new Set(summary.toLowerCase().match(/\b\d{1,2}(?::\d{2})? *[ap]\.?m\b/g)?.map(t => t.replace(/:00|[. ]/g, ''))),
    update: /\b(cancel\w*|postpon\w*|reschedul\w*|clos(?:ed|ure)|reopen\w*|correction)\b/i.exec(summary)?.[0].toLowerCase(),
    dates: new Set(summary.toLowerCase().match(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? +\d{1,2}\b|\b20\d\d-\d\d-\d\d\b/g)?.map(t => t.replace(/^([a-z]{3})[a-z.]+ /,'$1 '))),
  };
}

// Resolve only the record selected for this QR placement. A related subject
// or another story in the same edition is not evidence for its source URL.
export function originalSources(observations = [], events = []) {
  const approved = events.filter(e => e.status === 'approved' && e.url);
  const byId = new Map(observations.filter(o => o.id).map(o => [o.id, o]));
  for (const e of approved) byId.set('calendar:' + e.id, e);

  return (story, record) => {
    const saved = sourceLink(story.source?.label ?? '', story.source?.url);
    const row = byId.get(record);
    if (!row || (saved && saved.url !== row.url)) return saved;
    const label = saved?.label ?? '';
    const page = URL.parse(row.url);
    // A program listing may point to several events. Only accept an approved
    // permalink present verbatim in the original observation under its title.
    if (page && /^\/(events|calendar)\/?$/i.test(page.pathname)) {
      const evidence = row.text ?? row.excerpt ?? '';
      const matches = new Set(approved.filter(e => e.title
        && story.headline.toLowerCase().includes(e.title.toLowerCase())
        && URL.parse(e.url)?.origin === page.origin
        && evidence.includes(`[${e.title}](${e.url})`)).map(e => e.url));
      if (matches.size === 1) return sourceLink(label, [...matches][0]);
    }
    return saved ?? sourceLink('', row.url);
  };
}

export function linkedReadings({ readings = [], links }, resolve) {
  return readings.map(({ generatedAt, stories }) => ({
    generatedAt,
    stories: stories.map((story, slot) => {
      const source = resolve(story, links?.[storyAnchor(generatedAt, slot)]);
      return source ? { ...story, source } : story;
    }),
  }));
}

// Score a placement against prior coverage, never against an issue URL alone.
// A cancellation, distinct calendar record or conflicting date needs review.
function compare(a, b) {
  const title = overlap(a.title, b.title);
  const summary = overlap(a.all, b.all);
  const sameRecord = a.id && a.id === b.id;
  const domain = overlap(a.domains, b.domains).shared[0];
  if (!(sameRecord || domain || title.shared.length >= 2 || summary.shared.length >= 4)) return;
  if ((a.id && b.id && !sameRecord) || a.update !== b.update ||
      (a.times.size && b.times.size && !overlap(a.times, b.times).shared.length) ||
      (a.dates.size && b.dates.size && !overlap(a.dates, b.dates).shared.length)) {
    return { score: 0, reason: 'Different date, status or town record' };
  }
  if (sameRecord) return { score: 4, reason: 'Town calendar record ' + a.id };
  // The address has to occur in both summaries. A shared publisher is insufficient.
  if (domain && title.shared.length && summary.shared.length >= 4 && summary.ratio >= 0.6)
    return { score: 2, reason: 'Named site and matching details · ' + domain };
  if (a.headline.toLowerCase() === b.headline.toLowerCase() && title.shared.length >= 3)
    return { score: 3, reason: 'Same headline' };
  if (title.shared.length >= 3 && title.ratio >= 0.74)
    return { score: 2, reason: 'Headline overlap · ' + title.shared.slice(0, 5).join(', ') };
  if (summary.shared.length >= 5 && summary.ratio >= 0.65 ||
      title.shared.length >= 2 && summary.shared.length >= 3 && summary.ratio >= 0.75)
    return { score: 1, reason: 'Supporting details · ' + summary.shared.slice(0, 5).join(', ') };
  if (title.ratio >= 0.5 || summary.ratio >= 0.48)
    return { score: 0, reason: 'Related wording with too few matching details' };
}

export function previouslyCovered(copy, prior) {
  const candidate = features(copy);
  return prior.find(p => compare(candidate, features(p.copy))?.score > 0);
}

// Run before assigning permanent QR links. Preserve the source and slot even
// when a fresh brief takes the lead. An urgent warning keeps priority.
export function selectStories(edition, entry, records, prior) {
  const kept = [], held = [];
  const print = [edition.leadStory, ...edition.dispatches];
  for (const [i, copy] of entry.stories.entries()) {
    const duplicate = previouslyCovered(copy, [...kept, ...prior]);
    if (duplicate && !(i === 0 && edition.alertBanner)) {
      held.push({ headline: copy.headline, anchor: duplicate.anchor });
      continue;
    }
    kept.push({ copy, record: records[i], print: print[i], anchor: storyAnchor(entry.timestamp, kept.length) });
  }
  if (!kept.length) return { held, kept };
  const [lead, ...others] = kept;
  if (lead.print !== edition.leadStory) {
    edition.leadStory = { ...lead.print, deck: lead.copy.deck, body: lead.copy.paragraphs[0] ?? '' };
  }
  edition.dispatches = others.map(item => item.print);
  entry.stories = kept.map(item => item.copy);
  entry.headline = edition.leadStory.headline;
  return { held, kept };
}

export function placementsFrom(history) {
  return history.flatMap(({ timestamp, stories }) => (stories ?? []).map((item, slot) => {
    const { headline, deck, paragraphs, source } = item;
    const link = sourceLink(source?.label ?? '', source?.url);
    return { anchor: storyAnchor(timestamp, slot), timestamp, slot,
      copy: { headline, deck, paragraphs, ...(link ? { source: link } : {}) } };
  }));
}

export function groupCoverage(input) {
  const ordered = input.toSorted((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp) || a.slot - b.slot);
  const groups = new Map(), recent = [], placements = [], review = [];
  for (const row of ordered) {
    const item = { anchor: row.anchor, headline: row.copy.headline, timestamp: row.timestamp, url: row.copy.source?.url };
    const info = features(row.copy);
    while (recent.length && Date.parse(row.timestamp) - Date.parse(recent[0].item.timestamp) > 14 * 86400000) recent.shift();
    let best, near;
    const blocked = new Set();
    for (const other of recent) {
      const match = compare(info, other.info);
      if (!match) continue;
      if (!match.score) {
        near = { left: other.item, right: item, reason: match.reason };
        if (match.reason.startsWith('Different')) blocked.add(other.id);
      } else if (!best || match.score > best.score) best = { ...match, id: other.id };
    }
    if (best && blocked.has(best.id)) best = undefined;
    if (!best && near) review.push(near);
    const id = best?.id ?? 'story-' + row.anchor;
    item.reason = best?.reason ?? 'First appearance';
    if (!groups.has(id)) groups.set(id, { id, items: [] });
    const group = groups.get(id);
    group.title = item.headline;
    group.items.unshift(item);
    recent.push({ item, info, id });
    placements.push({ ...row, subjectId: id });
  }
  const sorted = [...groups.values()].sort((a, b) => b.items[0].timestamp.localeCompare(a.items[0].timestamp));
  return { groups: sorted, placements, review: review.reverse() };
}

export function evaluate(groups, fixture) {
  const truth = new Map(fixture.flatMap(({ anchors }, i) => anchors.map(a => [a, i])));
  const labels = new Map(groups.flatMap(g => g.items.map(item => [item.anchor, g.id])));
  const rows = [...truth.keys()].filter(anchor => labels.has(anchor));
  if (rows.length < 2) return;
  let correct = 0, missed = 0, falseMatches = 0;
  for (const [i, a] of rows.entries()) for (const b of rows.slice(i + 1)) {
    const same = labels.get(a) === labels.get(b);
    if (truth.get(a) === truth.get(b)) same ? correct++ : missed++;
    else if (same) falseMatches++;
  }
  return { placements: rows.length, pairs: correct + missed, correct, missed, falseMatches,
    precision: correct / Math.max(1, correct + falseMatches), recall: correct / Math.max(1, correct + missed) };
}

export function briefId(url, brief) {
  return 'brief-' + createHash('sha256').update(JSON.stringify([url, brief.headline.trim().toLowerCase(), brief.detail]))
    .digest('hex').slice(0, 16);
}
