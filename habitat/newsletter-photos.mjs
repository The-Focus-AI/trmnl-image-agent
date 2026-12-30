import { frontPhotoBytes } from '../src/front-photo.ts';
import { decisions } from './editorial.mjs';
import { candidates, photoAlt, prepare, verifiedPost } from './front-photo.mjs';
import { readInstagram } from './ontology/publish.mjs';
import { hash } from './warehouse/provenance.mjs';

// The picker covers the Instagram archive independently of the lead photo,
// seven-day story window and 21-day automatic front-page selection. Keep
// references to immutable slides private. No image is decoded just to list it.
async function indexPhotos(dir, snapshot, feeds, reviews) {
  const graph = await readInstagram(dir);
  const items = candidates(snapshot, graph, feeds, undefined, Date.now(), reviews, Infinity)
    .sort((a, b) => b.time - a.time || a.slide.position - b.slide.position);
  const choices = new Map();
  const used = new Set();
  for (const slides of Map.groupBy(items, item => item.post.nativeId).values()) {
    // The same post and slide can occur in many six-hour captures. Use the
    // newest capture of the post and check the original account before listing.
    const current = slides.reduce((a, b) => a.post.fetchedAt < b.post.fetchedAt ? b : a);
    const raw = await verifiedPost(dir, current).catch(() => null);
    if (!raw) continue;
    for (const item of slides) {
      const { post, slide, handle, url } = item;
      if (post !== current.post || used.has(slide.artifactId)) continue;
      used.add(slide.artifactId);
      const id = hash('newsletter:' + post.nativeId + ':' + slide.artifactId);
      choices.set(id, { item, info: {
        id, handle, url, alt: photoAlt(raw, item), publishedAt: post.publishedAt,
      } });
    }
  }
  return choices;
}

export function createNewsletterPhotos(dir, context) {
  let cache;
  const rendered = new Map();
  async function index() {
    const { snapshot, feeds } = await context();
    const commit = snapshot?.report?.graph?.commitId;
    if (!commit) return new Map();
    const reviews = decisions(dir);
    const key = JSON.stringify([commit, feeds.filter(f => f.enabled && f.type === 'instagram')
      .map(f => [f.id, f.url, f.policy]), [...reviews.values()]]);
    if (cache?.key !== key) {
      cache = { key, pending: indexPhotos(dir, snapshot, feeds, reviews) };
      cache.pending.catch(() => { if (cache?.key === key) cache = undefined; });
    }
    return cache.pending;
  }

  async function list() {
    return Array.from((await index()).values(), choice => choice.info);
  }

  async function photo(id) {
    // Always look up a permitted item before using a cached rendition.
    const choice = (await index()).get(id);
    if (!choice) return;
    if (!rendered.has(id)) {
      if (rendered.size >= 32) rendered.delete(rendered.keys().next().value);
      rendered.set(id, prepare(dir, choice.item).catch(() => undefined));
    }
    const result = await rendered.get(id);
    if (!result) rendered.delete(id);
    return result;
  }

  async function bytes(id) {
    // Normal Pressroom thumbnails should never trigger an archive scan.
    if (!cache || !(await cache.pending).has(id)) return null;
    const image = await photo(id);
    return image ? frontPhotoBytes(image, image.id) : null;
  }
  return { list, photo, bytes };
}
