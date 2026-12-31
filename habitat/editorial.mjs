import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
import { feedPolicy, instagramHandle, isChronicleWebFeed } from '../src/calendar/default-sources.ts';
import { chronicleArticleUrl } from './chronicle-web.mjs';
import { instagramPostCode, MAX_STORY_PHOTOS, validFrontPhoto } from '../src/front-photo.ts';
import { sourceLink, storyAnchor } from '../src/stories.ts';
import { currentDisplayOrder } from '../src/current-edition.ts';
import { validHeadline, validStoryText } from '../src/editorial-order.ts';

// Decisions stay in the private data directory across collections and restarts.
// A decision targets the original post (never its whole account), a captured
// item, or an individual headline when a single PDF covers several stories.
export function editorialId(url, title, recordId) {
  const code = instagramPostCode(url);
  if (code) return 'post-' + code;
  if (recordId) return 'item-' + recordId;
  return 'copy-' + createHash('sha256').update(JSON.stringify([url, title.trim().toLowerCase()])).digest('hex');
}

const database = dir => join(dir, 'editorial.sqlite');

export function editorialState(dir) {
  const path = database(dir);
  if (!existsSync(path)) return { reviews: new Map(), headlines: new Map(), texts: new Map() };
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const reviews = new Map(db.prepare('SELECT * FROM decisions').all().map(row => [row.id, row]));
    const edits = db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='headline_edits'").get()
      ? db.prepare('SELECT id, headline FROM headline_edits').all() : [];
    const stories = db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='story_edits'").get()
      ? db.prepare('SELECT id, deck, paragraphs FROM story_edits').all() : [];
    const texts = new Map(stories.map(row => [row.id, { deck: row.deck, paragraphs: JSON.parse(row.paragraphs) }]));
    return { reviews, headlines: new Map(edits.map(row => [row.id, row.headline])), texts };
  } finally { db.close(); }
}

export function decisions(dir) {
  return editorialState(dir).reviews;
}

function editHeadline(db, item, { expectedHeadline, headline }) {
  const original = item.originalTitle ?? item.title;
  const title = typeof headline === 'string' ? headline.trim() : headline;
  if (title !== null && !validHeadline(title)) return 'Use a single line of plain text, up to 100 characters.';
  db.exec('CREATE TABLE IF NOT EXISTS headline_edits (id TEXT PRIMARY KEY, headline TEXT NOT NULL, at INTEGER NOT NULL)');
  db.exec('BEGIN IMMEDIATE');
  try {
    const current = db.prepare('SELECT headline FROM headline_edits WHERE id = ?').get(item.id)?.headline ?? original;
    if (current !== expectedHeadline) return 'This headline has changed. Reload the page before editing again.';
    if (title === null || title === original) db.prepare('DELETE FROM headline_edits WHERE id = ?').run(item.id);
    else db.prepare('INSERT OR REPLACE INTO headline_edits (id, headline, at) VALUES (?, ?, ?)')
      .run(item.id, title, Date.now());
    db.exec('COMMIT');
  } finally { if (db.isTransaction) db.exec('ROLLBACK'); }
}

// Keep story copy independent of headline edits, feature choices and source
// snapshots. Compare the actual saved text inside the write transaction.
function editStory(db, item, input) {
  const { summary, paragraphs, expectedSummary, expectedParagraphs } = input;
  const requested = { deck: typeof summary === 'string' ? summary.trim() : summary, paragraphs };
  const restore = summary === null && paragraphs === null;
  if (!restore && !validStoryText(requested)) return 'Use a plain-text summary (up to 240 characters) and up to 12 paragraphs (6,000 characters total).';
  const original = { deck: item.originalSummary ?? item.summary, paragraphs: item.originalParagraphs ?? item.paragraphs };
  db.exec('CREATE TABLE IF NOT EXISTS story_edits (id TEXT PRIMARY KEY, deck TEXT NOT NULL, paragraphs TEXT NOT NULL, at INTEGER NOT NULL)');
  db.exec('BEGIN IMMEDIATE');
  try {
    const saved = db.prepare('SELECT deck, paragraphs FROM story_edits WHERE id = ?').get(item.id);
    const current = saved ? { deck: saved.deck, paragraphs: JSON.parse(saved.paragraphs) } : original;
    if (current.deck !== expectedSummary || !isDeepStrictEqual(current.paragraphs, expectedParagraphs))
      return 'This story has changed. Copy your work and reload the page before editing again.';
    if (restore || isDeepStrictEqual(requested, original)) db.prepare('DELETE FROM story_edits WHERE id = ?').run(item.id);
    else db.prepare('INSERT OR REPLACE INTO story_edits (id, deck, paragraphs, at) VALUES (?, ?, ?, ?)')
      .run(item.id, requested.deck, JSON.stringify(requested.paragraphs), Date.now());
    db.exec('COMMIT');
  } finally { if (db.isTransaction) db.exec('ROLLBACK'); }
}

export function decide(dir, queue, input) {
  const item = queue.stories.find(s => s.id === input?.id);
  if (!item) return 'Choose a story from the review queue.';
  const { action, cornwallRelevant } = input;
  if (!['promote', 'hold', 'dismiss', 'reset', 'headline', 'story'].includes(action)) return 'Unknown editorial decision.';
  if ((action === 'headline' || action === 'story') && item.kind !== 'story') return 'Only written stories can be edited.';
  if (action === 'promote') {
    if (!item.enabled) return 'Enable this feed first.';
    if (item.policy === 'regional' && cornwallRelevant !== true)
      return 'Confirm this story is relevant to Cornwall before promoting it.';
  }
  const db = new DatabaseSync(database(dir));
  try {
    db.exec('CREATE TABLE IF NOT EXISTS decisions (id TEXT PRIMARY KEY, action TEXT NOT NULL, relevant INTEGER, at INTEGER, owner TEXT)');
    if (!db.prepare('PRAGMA table_info(decisions)').all().some(c => c.name === 'owner'))
      db.exec('ALTER TABLE decisions ADD COLUMN owner TEXT');
    if (action === 'headline') return editHeadline(db, item, input);
    if (action === 'story') return editStory(db, item, input);
    if (action === 'reset') db.prepare('DELETE FROM decisions WHERE id = ?').run(item.id);
    else db.prepare('INSERT OR REPLACE INTO decisions (id,action,relevant,at,owner) VALUES (?,?,?,?,?)')
      .run(item.id, action, Number(action === 'promote' && cornwallRelevant === true), Date.now(), item.sourceId);
  } finally { db.close(); }
}

function status(feed, review) {
  if (review?.action === 'dismiss') return 'dismissed';
  if (review?.action === 'hold' || feed?.enabled === false) return 'held';
  const policy = feedPolicy(feed ?? {});
  const sameSource = review?.owner === undefined || review.owner === (feed?.id ?? '');
  if (review?.action === 'promote' && sameSource && (policy !== 'regional' || review.relevant === 1)) return 'promoted';
  return policy === 'local' ? 'eligible' : 'pending';
}

export function permitted(feed, id, reviews) {
  const result = status(feed, reviews.get(id));
  return result === 'promoted' || result === 'eligible';
}

function host(url) {
  return URL.parse(url ?? '')?.hostname.replace(/^www\./, '');
}

function profiles(feeds, observations, photos, sourceIds) {
  const byId = new Map(feeds.map(f => [f.id, f]));
  const byHandle = new Map(feeds.filter(f => f.type === 'instagram').map(f => [instagramHandle(f.url), f]));
  const exclusives = feeds.find(isChronicleWebFeed);
  const bySite = new Map(feeds.filter(f => ['website', 'chronicle'].includes(f.type) && f !== exclusives).map(f => [host(f.url), f]));
  const codes = new Map();
  for (const photo of photos) {
    const handle = photo.handle.toLowerCase();
    codes.set(instagramPostCode(photo.url), byHandle.get(handle) ?? { enabled: false, name: '@' + handle });
  }
  const records = new Map(Object.entries(sourceIds));
  for (const item of observations) {
    records.set(item.id, item.sourceId);
    if (item.nativeId) codes.set(item.nativeId, byId.get(item.sourceId) ?? { enabled: false });
  }
  return (url, record) => {
    const sourceId = records.get(record);
    if (sourceId) return byId.get(sourceId) ?? { id: sourceId, enabled: false };
    const code = instagramPostCode(url);
    if (!code) return exclusives && chronicleArticleUrl(url) ? exclusives : bySite.get(host(url));
    // Old public QR archives retain links without account IDs. Do not infer
    // the owner of a post from wording in an article or the account's town.
    return codes.get(code) ?? { name: 'Instagram · unverified account', policy: 'monitor' };
  };
}

// Compose the review list from verified QR placements and the current batch.
// Observations without a verified placement can be selected for the next
// synthesis, but their raw captions never cross into a public edition.
export function composeEditorial({ readings, capturedAt, calendar, now, links = {}, sourceIds = {}, observations = [],
    feeds, photos = [], reviews = new Map(), headlines = new Map(), texts = new Map(), pinned = false }) {
  const owner = profiles(feeds, observations, photos, sourceIds);
  const printed = [];
  const headlineByAnchor = {};
  const storyByAnchor = {};
  const rows = new Map();
  const add = (id, feed, metadata) => {
    const review = reviews.get(id);
    const state = status(feed, review);
    const item = { id, ...metadata, policy: feedPolicy(feed ?? {}), status: state,
      sourceId: feed?.id ?? '', source: feed?.name || metadata.source,
      enabled: feed?.enabled !== false, cornwallRelevant: state === 'promoted' && review?.relevant === 1,
      photoIds: [], inEdition: false };
    rows.set(id, item);
    return item;
  };
  for (const { generatedAt, stories } of readings.toSorted((a, b) => b.generatedAt.localeCompare(a.generatedAt))) {
    stories.forEach((story, slot) => {
      const link = sourceLink(story.source?.label, story.source?.url);
      if (!link) return;
      const anchor = storyAnchor(generatedAt, slot);
      const record = links[anchor];
      const id = editorialId(link.url, story.headline, record);
      const edited = headlines.get(id);
      const text = texts.get(id);
      // A single post can appear in several editions with different QR codes.
      if (edited) headlineByAnchor[anchor] = edited;
      if (text) storyByAnchor[anchor] = text;
      if (generatedAt === capturedAt) printed.push({ id, anchor });
      if (rows.has(id)) return;
      add(id, owner(link.url, record), {
        anchor, title: edited ?? story.headline, ...(edited && { originalTitle: story.headline }),
        summary: text?.deck ?? story.deck, paragraphs: text?.paragraphs ?? story.paragraphs,
        ...(text && { originalSummary: story.deck, originalParagraphs: story.paragraphs }),
        url: link.url, source: link.label,
        kind: 'story', publishedAt: generatedAt,
      });
    });
  }
  for (const row of observations) {
    const link = sourceLink(row.title, row.url);
    if (!link || !row.text) continue;
    const id = editorialId(link.url, row.title, row.id);
    const feed = owner(link.url, row.id);
    if (rows.has(id) || !feed?.enabled) continue;
    add(id, feed, { kind: 'observation', title: row.title || feed.name,
      summary: row.text.slice(0, 500), source: link.label, url: link.url, publishedAt: row.publishedAt || row.fetchedAt });
  }

  // A new regional post has no public rendition yet. Use its archived
  // gallery image for review only, separate from publishable photo IDs.
  for (const row of observations) {
    if (!row.nativeId || instagramPostCode(row.url) !== row.nativeId) continue;
    const story = rows.get(editorialId(row.url));
    if (!story?.enabled || story.sourceId !== row.sourceId) continue;
    const slide = row.media?.find(m => /^[a-f0-9]{64}$/.test(m.artifactId));
    if (slide) story.reviewPhoto = { url: '/api/dispatch/photo/' + slide.artifactId,
      credit: story.source, alt: 'Instagram photo from ' + story.source };
  }

  const promoted = [...rows.values()].filter(s => s.status === 'promoted')
    .sort((a, b) => reviews.get(b.id).at - reviews.get(a.id).at);
  const selected = new Map(promoted.filter(s => s.kind === 'story').map(s => [s.id, s.anchor]));
  for (const { id, anchor } of printed) {
    if (rows.get(id)?.status === 'eligible' && !selected.has(id)) selected.set(id, anchor);
  }
  // An archive can be restored before the first local edition is available.
  const visible = calendar && capturedAt && currentDisplayOrder(readings, capturedAt, [...selected.values()],
    calendar, now, new Set(promoted.map(s => s.anchor)));
  const chosen = capturedAt ? [...selected].filter(([, anchor]) => !visible || visible.includes(anchor)).slice(0, 4) : [];
  for (const [id] of chosen) rows.get(id).inEdition = true;
  const anchors = chosen.map(([, anchor]) => anchor);
  const displayOrder = anchors.length === printed.length && printed.every((p, i) => p.anchor === anchors[i])
    ? undefined : anchors;
  const priority = s => s.inEdition ? 0 : s.status === 'pending' ? 1 : s.status === 'dismissed' ? 3 : 2;
  const remaining = [...rows.values()].filter(s => s.status !== 'promoted')
    .sort((a, b) => priority(a) - priority(b) || b.publishedAt.localeCompare(a.publishedAt));
  const stories = [...promoted, ...remaining];

  const media = [];
  const publicPhotos = [];
  for (const photo of photos) {
    if (!validFrontPhoto(photo)) continue;
    const storyId = editorialId(photo.url);
    const story = rows.get(storyId);
    if (story?.enabled) {
      story.photoIds.push(photo.id);
      media.push({ id: photo.id, url: '/api/dispatch/editorial/photo/' + photo.id,
        credit: '@' + photo.handle, sourceUrl: photo.url, storyId, alt: photo.alt });
    }
    const feed = owner(photo.url);
    if (!permitted(feed, storyId, reviews) || (story && !['promoted','eligible'].includes(story.status))) continue;
    const slot = chosen.findIndex(([id]) => id === storyId);
    publicPhotos.push({ ...photo, slot, placement: slot < 0 ? 'town' : slot === 0 ? 'lead' : 'edition' });
  }
  // Keep manual front-photo choices intact. A reviewed lead with a photo
  // otherwise wins. Only other cited, published stories get extra renditions.
  const preferred = pinned ? undefined : publicPhotos.find(p => p.slot === 0 && rows.get(editorialId(p.url))?.status === 'promoted');
  const frontPhoto = preferred ?? publicPhotos[0];
  const storyPhotos = publicPhotos.filter(p => p !== frontPhoto && rows.get(editorialId(p.url))?.anchor).slice(0, MAX_STORY_PHOTOS);
  const editionIds = chosen.map(([id]) => id);
  return { queue: { stories, photos: media, editionIds }, displayOrder, frontPhoto, storyPhotos,
    storyByAnchor: Object.keys(storyByAnchor).length ? storyByAnchor : undefined,
    headlineByAnchor: Object.keys(headlineByAnchor).length ? headlineByAnchor : undefined };
}

export function withEditorial(copy, result) {
  const { frontPhoto, storyPhotos, displayOrder, headlineByAnchor, storyByAnchor } = result;
  return { ...copy, frontPhoto, storyPhotos: storyPhotos.length ? storyPhotos : undefined, displayOrder, headlineByAnchor, storyByAnchor };
}
