import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { listCalendarEvents } from '../src/calendar/store.ts';
import { instagramHandle, isChronicleWebFeed } from '../src/calendar/default-sources.ts';
import { instagramPostCode } from '../src/front-photo.ts';
import { getLatestFullDataView, listHistory, recordSynthesisRun } from '../src/history.ts';
import { getChronicleDigestWithMeta } from '../src/sources/chronicle.ts';
import { buildStorefrontFullView } from '../src/synthesize.ts';
import {
  briefId, evaluate, groupCoverage, linkedReadings, originalSources,
  placementsFrom, previouslyCovered, selectStories,
} from './coverage.mjs';
import { stage } from './warehouse/stage.mjs';
import { enrichPhotos } from './warehouse/ocr.mjs';
import { publish, readPlacements } from './ontology/publish.mjs';
import { decisions, editorialId, permitted } from './editorial.mjs';
import { CHRONICLE_MAX_AGE_MS, chronicleArticleUrl } from './chronicle-web.mjs';
import reference from './review-fixture.json' with { type: 'json' };

function captureSources(feeds, batch, digest) {
  const observations = [...(batch?.observations ?? [])];
  const checks = [...(batch?.checks ?? [])];
  const paper = feeds.find(feed => feed.enabled && feed.type === 'chronicle');
  if (paper) {
    const briefs = (digest?.briefs ?? []).filter(b => b.headline?.trim() && b.detail?.trim());
    for (const b of briefs) observations.push({
      id: briefId(digest.pdfUrl, b), sourceId: paper.id, title: b.headline,
      text: b.detail, url: digest.pdfUrl, fetchedAt: digest.fetchedAt,
    });
    checks.push({ sourceId: paper.id, status: briefs.length ? 'ok' : 'empty', count: briefs.length,
      detail: digest ? digest.issueLabel + ' · extracted briefs' : 'No digest available' });
  }
  const names = new Map(feeds.map(f => [f.id, f.name]));
  for (const f of feeds) if (f.enabled && !checks.some(c => c.sourceId === f.id))
    checks.push({ sourceId: f.id, status: 'skipped', count: 0 });
  return { observations, checks: checks.map(c => ({ ...c, name: names.get(c.sourceId) ?? c.sourceId })) };
}

// Chronicle teasers usually put “Web Exclusive” on the line above the
// headline. Match the actual title, never just a shared person or topic.
function headlineKey(text) {
  return text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    .replace(/^web exclusives? /, '');
}

export function reporting(rows, feeds, reviews = new Map(), recentlyUsed = new Set()) {
  const now = Date.now();
  const enabled = new Map(feeds.filter(f => f.enabled).map(f => [f.id, f]));
  const id = row => editorialId(row.url, row.title, row.id);
  const current = rows.filter(o => enabled.has(o.sourceId) && !o.id.startsWith('brief-')
    && now - Date.parse(o.fetchedAt) < 48 * 3600_000);
  const rank = row => {
    const review = reviews.get(id(row));
    return review?.action === 'promote' && (review.owner === undefined || review.owner === row.sourceId)
      ? review.at : 0;
  };
  const articles = new Map(), posts = [], social = [], sites = [];
  const withheld = new Set();
  for (const row of current) {
    if (row.nativeId && !row.ocrText && row.text.startsWith('Instagram post by @')) continue;
    const feed = enabled.get(row.sourceId);
    const web = isChronicleWebFeed(feed);
    const instagram = feed.type === 'instagram' && instagramHandle(feed.url) === 'cornwallchronicle';
    if (!permitted(feed, id(row), reviews)) {
      // Retain only enough to match an explicit hold across both channels.
      if (!(web || instagram) || !['hold', 'dismiss'].includes(reviews.get(id(row))?.action)) continue;
      withheld.add(row);
    }
    if (!web && !instagram) {
      if (row.nativeId) social.push(row);
      else sites.push(row);
      continue;
    }
    // A fresh fetch of an old article must not reset its publication date.
    const age = now - Date.parse(row.publishedAt);
    if (!Number.isFinite(age) || age < 0 || age > CHRONICLE_MAX_AGE_MS) continue;
    if (web) {
      if (!chronicleArticleUrl(row.url)) continue;
      const key = headlineKey(row.title);
      const existing = articles.get(key);
      if (key && (!existing || row.publishedAt > existing.publishedAt)) articles.set(key, row);
    } else if (row.nativeId && instagramPostCode(row.url) === row.nativeId) posts.push(row);
  }

  // Keep the article's own evidence and permalink when both channels cover
  // it. A promotion of its Instagram teaser still moves the article up.
  const news = new Map([...articles.values()].map(row => [row, rank(row)]));
  const covered = new Set(recentlyUsed);
  for (const post of posts) {
    const lines = post.text.split('\n').filter(line => line.trim()).slice(0, 3);
    const article = lines.map(line => articles.get(headlineKey(line))).find(Boolean);
    const item = article ?? post;
    news.set(item, Math.max(news.get(item) ?? 0, rank(post)));
    if (withheld.has(post)) withheld.add(item);
    if (recentlyUsed.has(post.id)) covered.add(item.id);
  }

  social.sort((a, b) => Date.parse(b.publishedAt || b.fetchedAt) - Date.parse(a.publishedAt || a.fetchedAt));
  sites.sort((a,b) =>
    Number(/events|calendar|notices/i.test(b.title)) - Number(/events|calendar|notices/i.test(a.title)));
  const sources = new Map();
  // Use the most recently promoted item from a feed before the default
  // selection. This also protects promotions from the synthesis item cap.
  for (const row of [...social, ...sites].sort((a,b) => rank(b) - rank(a)))
    if (!sources.has(row.sourceId)) sources.set(row.sourceId, row);
  const priority = row => news.get(row) ?? rank(row);
  // Promotions already keep the verified story visible. Don't rewrite it
  // every hour. Updated source text gets a new ID, so corrections can surface.
  const ordered = [...news.keys()]
    .filter(row => !withheld.has(row) && !covered.has(row.id))
    .sort((a, b) => Number(Boolean(a.nativeId)) - Number(Boolean(b.nativeId))
      || b.publishedAt.localeCompare(a.publishedAt));
  const selected = [...ordered, ...sources.values()].sort((a, b) => priority(b) - priority(a));
  return selected.map(row => ({ id: row.id, url: row.url, title: row.title,
    source: row.sourceId, publishedAt: row.publishedAt,
    ...(priority(row) ? { priority: 'editor' } : news.has(row) ? { priority: 'chronicle' } : {}),
    ...(priority(row) && news.has(row) && !row.nativeId ? { featuredExclusive: true } : {}),
    excerpt: row.ocrText ? row.text.slice(0, 550) + '\nPhoto text (OCR, may contain errors)\n' + row.ocrText.slice(0, 550)
      : row.text.slice(0, 1100) }));
}

// Keep the old placement map beyond the Vercel history limit. Never rebuild an
// old QR target from newer copy. A candidate can only add new placements.
export async function buildSnapshot({ dir, active, feeds, batch, mode, progress, refreshChronicle = false }) {
  progress('Loading editions');
  const live = mode !== 'replay';
  const history = await listHistory(100);
  let view = await getLatestFullDataView(true) ?? active?.view;
  const existing = existsSync(join(dir, 'graph/.dispatch-schema')) ? await readPlacements(dir) : [];
  const archive = new Map(existing.map(p => [p.anchor, p]));
  const seed = join(dir, 'published-readings.json');
  if (existsSync(seed)) {
    const imported = JSON.parse(await readFile(seed, 'utf8'));
    for (const p of placementsFrom(imported)) {
      if (!archive.has(p.anchor)) archive.set(p.anchor, p);
    }
  }
  for (const p of placementsFrom(history)) if (!archive.has(p.anchor)) archive.set(p.anchor, p);
  const previous = groupCoverage([...archive.values()]);
  progress('Reading Chronicle');
  const digest = live ? (await getChronicleDigestWithMeta(undefined, refreshChronicle)).digest : view?.parallel.chronicle.digest;
  const sources = captureSources(feeds, batch, digest);
  progress('Checking Parquet and DuckDB');
  const warehouse = await stage(sources, dir);
  const currentIds = new Set(sources.observations.map(o => o.id));
  const recentRows = warehouse.observations.filter(o => currentIds.has(o.id));
  progress('Reading text on Instagram photos');
  const enriched = await enrichPhotos(dir, recentRows);
  const events = await listCalendarEvents({ status: 'approved' });
  const resolveSource = originalSources(warehouse.observations, events);
  const links = { ...active?.links };
  let held = [], usedPrevious = false;
  let candidate;
  if (live) {
    progress('Writing with Parallel');
    const recent = previous.groups.filter(g => Date.now() - Date.parse(g.items[0].timestamp) < 72 * 3600_000)
      .slice(0, 12).map(g => g.title);
    const reviews = decisions(dir);
    const prior = previous.placements.filter(p => Date.now() - Date.parse(p.timestamp) < 72 * 3600_000);
    const excludedBriefs = new Set(prior.map(p => links[p.anchor]).filter(Boolean));
    const evidence = reporting(enriched, feeds, reviews, excludedBriefs);
    for (const b of digest?.briefs ?? []) {
      const paper = feeds.find(f => f.type === 'chronicle');
      const recordId = briefId(digest.pdfUrl, b);
      if (!paper || !permitted(paper, editorialId(digest.pdfUrl, b.headline, recordId), reviews) ||
          previouslyCovered({ headline: b.headline, deck: b.detail }, prior))
        excludedBriefs.add(briefId(digest.pdfUrl, b));
    }
    let recordIds;
    const previousView = view;
    view = await buildStorefrontFullView({ forceRefresh: true, trigger: 'admin-refresh', candidate: {
      evidence, recent, briefId, excludedBriefs,
      capture(entry, records) {
        candidate = entry;
        recordIds = records;
      },
    } });
    if (!candidate?.stories?.length) throw new Error('No verified reading');
    const selection = selectStories(view.edition, candidate, recordIds, previousView ? prior : []);
    held = selection.held;
    if (!selection.kept.length) {
      candidate = undefined;
      view = previousView;
      usedPrevious = true;
    } else {
      for (const { anchor, record, copy } of selection.kept) {
        const source = resolveSource(copy, record);
        if (!source) throw new Error('Cannot publish a new story without an original source');
        copy.source = source;
        if (currentIds.has(record) || record?.startsWith('calendar:')) links[anchor] = record;
      }
      for (const p of placementsFrom([candidate])) archive.set(p.anchor, p);
    }
  }

  const { groups, placements, review } = groupCoverage([...archive.values()]);
  const byRecord = new Map();
  for (const p of placements) {
    const record = links[p.anchor];
    if (record) {
      const ids = byRecord.get(record) ?? new Set();
      ids.add(p.subjectId);
      byRecord.set(record, ids);
    }
  }
  // A source can support multiple stories. Only assert a unique link when unambiguous.
  const observations = warehouse.observations.map(row => {
    const ids = byRecord.get(row.id);
    return ids?.size === 1 ? { ...row, subjectId: [...ids][0] } : row;
  });
  for (const event of events) {
    const ids = byRecord.get('calendar:' + event.id);
    if (ids?.size === 1) event.subjectId = [...ids][0];
  }
  const subjects = groups.map(({ id, title }) => ({ id, title }));
  progress('Verifying the candidate graph');
  const graph = await publish({ subjects, observations, placements, events }, dir);
  const stored = await readPlacements(dir);
  const readings = [...Map.groupBy(stored, p => p.timestamp)].map(([generatedAt, rows]) => ({
    generatedAt, stories: rows.toSorted((a,b) => a.slot - b.slot).map(p => p.copy),
  }));
  if (candidate) await recordSynthesisRun(candidate, view);
  const report = { generatedAt: new Date().toISOString(), mode, graph, groups, review, held, usedPrevious, checks: sources.checks,
    batchId: warehouse.batchId, postsWithPhotoText: enriched.filter(o => o.ocrText).length,
    evaluation: evaluate(groups, reference) };
  // Keep the original feed identity after the next sync replaces the batch.
  // An Instagram permalink by itself does not identify the owning feed.
  const sourceIds = Object.fromEntries(observations.filter(o => byRecord.has(o.id)).map(o => [o.id, o.sourceId]));
  return { report, links, sourceIds, readings: linkedReadings({ readings, links }, resolveSource), view };
}
