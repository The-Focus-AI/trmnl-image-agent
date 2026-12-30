import { randomUUID } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { instagramPostCode, MAX_FRONT_BYTES, MAX_STORY_PHOTOS, validFrontPhoto } from '../src/front-photo.ts';
import { storyAnchor } from '../src/stories.ts';
import { readInstagram } from './ontology/publish.mjs';
import { hash, isDigest, originalBytes } from './warehouse/provenance.mjs';
import { imageType } from './instagram-media.mjs';
import { decisions, editorialId, permitted } from './editorial.mjs';

const day = 86_400_000;
const instagram = /^https:\/\/(?:www\.)?instagram\.com\/(?:[\w.]+\/)?(p|reel|tv)\/([\w-]{1,64})\/?$/i;

function permalink(url) {
  const parsed = URL.parse(url);
  return parsed && !parsed.username && !parsed.password && instagram.exec(parsed.origin + parsed.pathname);
}

// Prefer the lead's original source, then a post connected to the current
// edition through the verified graph. Unrelated photos get their own credit.
export function candidates(snapshot, graph, feeds, pin, now = Date.now(), reviews = new Map(), maxAge = 21 * day) {
  const profiles = new Map(feeds.filter(f => f.enabled && f.type === 'instagram').map(f => [f.id, f]));
  const current = snapshot.readings.find(r => r.generatedAt === snapshot.view.capturedAt);
  const sources = current?.stories.map(s => instagramPostCode(s.source?.url)) ?? [];
  const groups = new Map(snapshot.report.groups.map(g => [g.id, g.items]));
  const subjects = new Map(graph.subjects.map(s => [s.observationId, groups.get(s.subjectId)]));
  const posts = new Map(graph.posts.map(p => [p.observationId, p]));
  const originals = new Map(graph.originals.map(r => [r.observationId, r.artifactId]));
  const choices = [];
  for (const slide of graph.media) {
    const post = posts.get(slide.observationId);
    const feed = profiles.get(post?.sourceId);
    const match = permalink(post?.url);
    const handle = /^https:\/\/(?:www\.)?instagram\.com\/([\w.]{1,30})\/?$/i.exec(feed?.url)?.[1];
    const rawId = originals.get(slide.observationId);
    if (!handle || !match || match[2] !== post.nativeId || slide.nativeId !== post.nativeId ||
        !isDigest(slide.artifactId) || !isDigest(rawId)) continue;
    if (!permitted(feed, editorialId(post.url), reviews)) continue;
    if (pin && (post.nativeId !== pin.post || slide.artifactId !== pin.image)) continue;
    const time = Date.parse(post.publishedAt);
    if (!Number.isFinite(time) || time > now || (!pin && now - time > maxAge)) continue;
    const references = subjects.get(post.observationId)?.filter(p => p.timestamp === snapshot.view.capturedAt);
    let slot = sources.indexOf(post.nativeId);
    if (slot < 0 && references?.length) {
      slot = sources.findIndex((_, i) => references.some(r => r.anchor === storyAnchor(snapshot.view.capturedAt, i)));
    }
    const rank = slot === 0 ? 0 : slot > 0 ? 1 : 2;
    const url = 'https://www.instagram.com/' + match[1] + '/' + match[2] + '/';
    choices.push({ post, slide, rawId, handle, url, time, rank, slot });
  }
  return choices.sort((a, b) => a.rank - b.rank || b.time - a.time ||
    a.slide.position - b.slide.position || a.slide.artifactId.localeCompare(b.slide.artifactId));
}

export async function verifiedPost(dir, { post, rawId, handle }) {
  const raw = JSON.parse(await originalBytes(dir, rawId, true));
  if (raw.isPrivate || raw.error || raw.shortCode !== post.nativeId ||
      raw.ownerUsername?.toLowerCase() !== handle.toLowerCase()) return;
  return raw;
}

export function photoAlt(raw, { slide, handle }) {
  const alt = raw.childPosts?.[slide.position]?.alt || (slide.position === 0 && raw.alt);
  return typeof alt === 'string' && alt.trim() && alt.length <= 240 && !/https?:|www\./i.test(alt)
    ? alt.trim() : 'Photo from @' + handle + ' on Instagram';
}

export async function prepare(dir, item) {
  const raw = await verifiedPost(dir, item);
  if (!raw) return;
  const { post, slide, handle, url, rank, slot } = item;
  const bytes = await originalBytes(dir, slide.artifactId);
  if (bytes.length !== slide.byteLength || !imageType(bytes) || imageType(bytes) !== slide.mimeType) return;
  // Decode only a bounded raster, discard metadata, and never publish the
  // original or its location. Missing encoder support must not block news.
  const { default: sharp } = await import('sharp');
  const raster = sharp(bytes, { limitInputPixels: 32_000_000 }).rotate();
  const { width, height } = await raster.metadata();
  if (Math.min(width, height) < 320) return;
  for (const [size, quality] of [[1200, 80], [900, 72], [640, 65]]) {
    const { data: image, info } = await raster.clone().resize({ width: size, height: size, fit: 'inside',
      withoutEnlargement: true }).webp({ quality }).toBuffer({ resolveWithObject: true });
    if (image.length > MAX_FRONT_BYTES) continue;
    const photo = {
      id: hash(image), webp: image.toString('base64'), handle, url,
      width: info.width, height: info.height, slot,
      publishedAt: post.publishedAt, placement: ['lead','edition','town'][rank],
      alt: photoAlt(raw, item),
    };
    if (validFrontPhoto(photo)) return photo;
  }
}

// Only enrich posts already cited by the Dispatch. The retained QR story
// never changes when the post ages out or its feed is turned off.
async function storyPhotos(dir, snapshot, graph, feeds, front, reviews) {
  const codes = new Set();
  const cutoff = Date.now() - 7 * day;
  for (const { generatedAt, stories } of snapshot.readings.toSorted((a, b) => b.generatedAt.localeCompare(a.generatedAt))) {
    if (Date.parse(generatedAt) < cutoff) break;
    for (const story of stories) {
      const code = instagramPostCode(story.source?.url);
      if (code && code !== front.post) codes.add(code);
    }
  }
  const choices = Map.groupBy(candidates(snapshot, graph, feeds, undefined, Date.now(), reviews), item => item.post.nativeId);
  const used = new Set([front.image]);
  const photos = [];
  let attempts = 0;
  for (const code of codes) {
    for (const item of choices.get(code) ?? []) {
      if (used.has(item.slide.artifactId)) continue;
      if (++attempts > MAX_STORY_PHOTOS * 2) return photos;
      used.add(item.slide.artifactId);
      const photo = await prepare(dir, item).catch(() => undefined);
      if (!photo || photo.id === front.photo.id || photos.some(other => other.id === photo.id)) continue;
      photos.push(photo);
      break;
    }
    if (photos.length === MAX_STORY_PHOTOS) break;
  }
  return photos;
}

export function createFrontPage(dir) {
  const file = join(dir, 'front-photo.json');
  let cache;
  async function choose(snapshot, feeds, pin, graph, reviews = decisions(dir)) {
    const choices = candidates(snapshot, graph ?? await readInstagram(dir), feeds, pin, Date.now(), reviews);
    const tried = new Set();
    for (const item of choices) {
      if (tried.has(item.slide.artifactId)) continue;
      tried.add(item.slide.artifactId);
      const photo = await prepare(dir, item).catch(() => undefined);
      if (photo) return { photo, image: item.slide.artifactId, post: item.post.nativeId };
      if (tried.size >= 12) break;
    }
    if (tried.size) console.warn('No usable Dispatch front photo. Using the covered bridge.');
  }

  async function current(snapshot, feeds, graph, reviews = decisions(dir)) {
    if (!snapshot?.view) return { mode: 'auto' };
    try {
      const setting = await readFile(file, 'utf8').then(JSON.parse, error => {
        if (error.code !== 'ENOENT') throw error;
        return { mode: 'auto' };
      });
      if (setting.mode === 'bridge') return { mode: 'bridge' };
      if (!['auto', 'pin'].includes(setting.mode)) throw new Error('Invalid choice');
      const key = JSON.stringify([snapshot.report.graph.commitId, snapshot.view.capturedAt, setting,
        feeds.filter(f => f.enabled && f.type === 'instagram').map(f => [f.id, f.url, f.policy]), [...reviews.values()]]);
      if (cache?.key !== key || cache.until <= Date.now()) {
        const selection = (async () => {
          const archive = graph ?? await readInstagram(dir);
          const front = await choose(snapshot, feeds, setting.mode === 'pin' ? setting : null, archive, reviews);
          if (!front) return;
          return { ...front, storyPhotos: await storyPhotos(dir, snapshot, archive, feeds, front, reviews) };
        })();
        cache = { key, until: Date.now() + 15 * 60_000, selection };
      }
      return { mode: setting.mode, ...await cache.selection };
    } catch {
      cache = undefined;
      console.warn('Dispatch photo selection unavailable. Using the covered bridge.');
      return { mode: 'unavailable' };
    }
  }

  async function update(snapshot, feeds, { mode, post, image }) {
    if (!['auto','bridge','pin'].includes(mode)) return false;
    const choice = mode === 'pin' ? { mode, post, image } : { mode };
    if (mode === 'pin' && (!snapshot?.view || !isDigest(image) || !/^[\w-]{1,64}$/.test(post ?? '') ||
        !await choose(snapshot, feeds, choice))) return false;
    const temp = file + '.' + randomUUID();
    await writeFile(temp, JSON.stringify(choice), { mode: 0o600, flag: 'wx' });
    await rename(temp, file);
    cache = undefined;
    return true;
  }
  return { current, update };
}
