import { CHRONICLE_WEB_URL, isChronicleWebFeed } from '../src/calendar/default-sources.ts';

// WordPress publishes dated Web Exclusives separately from the monthly PDF.
const origin = new URL(CHRONICLE_WEB_URL).origin;
export { isChronicleWebFeed };
export const CHRONICLE_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

export function chronicleArticleUrl(value) {
  const url = typeof value === 'string' && URL.parse(value);
  if (!url || url.origin !== origin || url.protocol !== 'https:' || url.username || url.password) return;
  const slug = /^\/([a-z0-9][a-z0-9-]*)\/?$/.exec(url.pathname)?.[1];
  if (slug && slug !== 'feed') return origin + '/' + slug + '/';
}

function plain(value = '') {
  const entities = { amp: '&', nbsp: ' ', quot: '"', apos: "'", lt: '<', gt: '>' };
  return value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<(style|script|figcaption)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<p\b[^>]*>\s*(?:Above|Pictured|Photo):[\s\S]*?<\/p>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(amp|nbsp|quot|apos|lt|gt|#\d{1,7}|#x[\da-fA-F]{1,6});/g, (_, key) => {
      if (key[0] !== '#') return entities[key];
      const n = key[1] === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ' ';
    }).replace(/\s+/g, ' ').trim();
}

// Parse only this site's RSS 2.0 item fields. Neither links nor media in the
// article HTML are fetched, and an old item never inherits the collection date.
export function chronicleArticles(xml, now = Date.now()) {
  if (!/<rss\b/i.test(xml) || !/<\/channel>\s*<\/rss>/i.test(xml)) throw new Error('Invalid Chronicle RSS');
  const pages = new Map();
  for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const categories = [...item.matchAll(/<category>([\s\S]*?)<\/category>/gi)];
    if (!categories.some(([, name]) => plain(name) === 'Web Exclusives')) continue;
    const date = Date.parse(plain(item.match(/<pubDate>(.*?)<\/pubDate>/i)?.[1]));
    if (!Number.isFinite(date) || date > now || now - date > CHRONICLE_MAX_AGE_MS) continue;
    const url = chronicleArticleUrl(plain(item.match(/<link>(.*?)<\/link>/i)?.[1]));
    if (!url || pages.has(url)) continue;
    const title = plain(item.match(/<title>([\s\S]*?)<\/title>/i)?.[1]).slice(0, 240);
    const body = plain(item.match(/<content:encoded>([\s\S]*?)<\/content:encoded>/i)?.[1]);
    const text = (body || plain(item.match(/<description>([\s\S]*?)<\/description>/i)?.[1])).slice(0, 3000);
    if (title && text) pages.set(url, { url, title, text, publishedAt: new Date(date).toISOString() });
  }
  return [...pages.values()];
}

export async function readChronicleWeb() {
  const response = await fetch(CHRONICLE_WEB_URL, { redirect: 'error', signal: AbortSignal.timeout(12_000) });
  if (!response.ok || !response.body) throw new Error('Chronicle RSS unavailable');
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > 2 * 1024 * 1024) throw new Error('Chronicle RSS too large');
    chunks.push(chunk);
  }
  return chronicleArticles(Buffer.concat(chunks).toString('utf8'));
}
