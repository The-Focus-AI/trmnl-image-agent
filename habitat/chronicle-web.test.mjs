import { afterEach, expect, it, vi } from 'vitest';
import { createDefaultFollowedFeeds } from '../src/calendar/default-sources.ts';
import { chronicleArticles } from './chronicle-web.mjs';
import { collect } from './collect.mjs';

const feed = createDefaultFollowedFeeds().find(row => row.id === 'feed-web-chronicle-exclusives');
const article = 'https://cornwallchronicle.org/bridge-update/';
const rss = (...items) => '<rss version="2.0"><channel>' + items.join('') + '</channel></rss>';
const now = Date.parse('2026-06-29T12:00:00.000Z');
const item = (url, date = new Date(now).toUTCString()) => `<item>
  <title>Bridge &amp; river</title><link>${url}</link><pubDate>${date}</pubDate>
  <category>Town</category><category><![CDATA[Web Exclusives]]></category>
  <description><![CDATA[<p>Short summary.</p>]]></description>
  <content:encoded><![CDATA[<style>body {}</style><p>Above: the bridge</p>
    <p>Here&#8217;s <strong>more</strong> from Cornwall.</p><script>alert(1)</script>]]></content:encoded>
</item>`;

afterEach(() => vi.unstubAllGlobals());

it('collects each Chronicle article once, with the actual publication time and its own canonical URL', async () => {
  const proxyFetch = vi.fn();
  const published = new Date(Date.now() - 3_600_000).toUTCString();
  const xml = rss(item(article + '?campaign=test#tracking', published), item(article, published));
  const read = vi.fn(async () => new Response(xml));
  vi.stubGlobal('fetch', read);
  const run = () => collect({ feeds: [feed], proxyFetch });
  const first = await run();
  expect(read).toHaveBeenCalledExactlyOnceWith(feed.url, { redirect: 'error', signal: expect.any(AbortSignal) });
  expect(proxyFetch).not.toHaveBeenCalled();
  expect(first.checks).toEqual([{ sourceId: feed.id, status: 'ok', count: 1 }]);
  expect(first.observations).toMatchObject([{ sourceId: feed.id, url: article, title: 'Bridge & river',
    text: 'Here’s more from Cornwall.', publishedAt: new Date(published).toISOString() }]);
  expect((await run()).observations[0].id).toBe(first.observations[0].id);
});

it('only considers dated Web Exclusives within the last 14 days, allowing a description-only item', () => {
  const boundary = 'Mon, 15 Jun 2026 12:00:00 +0000';
  const valid = item(article, boundary).replace(/<content:encoded>[\s\S]*?<\/content:encoded>/, '');
  const xml = rss(item(article, 'Mon, 15 Jun 2026 11:59:59 +0000'), item(article, 'Mon, 29 Jun 2026 12:00:01 +0000'),
    item(article, 'invalid'), item(article, ''), item(article).replace('Web Exclusives', 'Print'), valid);
  expect(chronicleArticles(xml, now)).toMatchObject([{ text: 'Short summary.', publishedAt: '2026-06-15T12:00:00.000Z' }]);
});

it('rejects non-article destinations, other domains and credentials', () => {
  const invalid = [feed.url, 'https://cornwallchronicle.org/', article.replace('https:', 'http:'),
    article.replace('.org', '.org.invalid'), article.replace('https://', 'https://user@')];
  expect(chronicleArticles(rss(...invalid.map(url => item(url))), now)).toEqual([]);
});

it('respects disabled feeds and website limits, and distinguishes empty feeds from bad responses', async () => {
  const read = vi.fn().mockResolvedValueOnce(new Response(rss()))
    .mockResolvedValueOnce(new Response('<html>Not a feed</html>'))
    .mockRejectedValueOnce(new Error('sensitive error body'));
  vi.stubGlobal('fetch', read);
  await collect({ feeds: [{ ...feed, enabled: false }] });
  await collect({ feeds: [feed], websiteLimit: 0 });
  expect(read).not.toHaveBeenCalled();
  const check = async () => (await collect({ feeds: [feed] })).checks[0];
  expect(await check()).toMatchObject({ status: 'empty' });
  expect(await check()).toMatchObject({ status: 'error' });
  expect(await check()).toMatchObject({ status: 'error', detail: expect.not.stringContaining('sensitive') });
});
