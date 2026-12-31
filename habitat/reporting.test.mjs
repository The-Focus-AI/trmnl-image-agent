import { expect, it } from 'vitest';
import { reporting } from './pipeline.mjs';

const ago = hours => new Date(Date.now() - hours * 3_600_000).toISOString();
const profile = handle => ({ id: 'feed-ig-' + handle, type: 'instagram', enabled: true, policy: 'local',
  url: 'https://www.instagram.com/' + handle + '/' });
const web = { id: 'feed-web-chronicle-exclusives', type: 'website', enabled: true, policy: 'local',
  url: 'https://cornwallchronicle.org/feed/' };
const paper = profile('cornwallchronicle');
const article = (id, title, age) => ({ id, sourceId: web.id, title, text: 'Full reporting for ' + title,
  url: 'https://cornwallchronicle.org/' + id + '/', publishedAt: ago(age), fetchedAt: ago(1) });
const post = (code, text, age, feed = paper) => ({
  id: 'obs-' + code, sourceId: feed.id, nativeId: code, text, url: 'https://www.instagram.com/p/' + code + '/',
  title: feed === paper ? 'Cornwall Chronicle' : 'Another account', publishedAt: ago(age), fetchedAt: ago(1),
});
const interview = article('local-interview', 'Town Clerk: On the Record', 120);
const teaser = post('teaser', '*Web Exclusive*\n\nTown Clerk — ON THE RECORD\n\nVisit the link in our bio.', 1);

it('keeps distinct current Chronicle reports above a full slate of posts and below editor promotions', () => {
  const local = Array.from({ length: 24 }, (_, i) => profile('farm' + i));
  const ordinary = local.map((feed, i) => post('new' + i, 'Farm news', 1, feed));
  const chosen = post('pick', 'Editors’ pick', 10, local[0]);
  const second = article('bridge-repairs', 'Covered bridge repairs', 60);
  const update = post('update', 'Town Clerk: Election dates', 2);
  const photos = post('photos', 'Cornwall in winter', 3);
  const rows = [...ordinary, chosen, teaser, photos, interview, update, second];
  const reviews = new Map([['post-pick', { action: 'promote', at: 10 }]]);
  const reports = reporting(rows, [...local, web, paper], reviews);
  expect(reports.slice(0, 5).map(r => r.id)).toEqual([chosen, second, interview, update, photos].map(r => r.id));
  expect(reports.slice(0, 6).map(r => r.priority))
    .toEqual(['editor', 'chronicle', 'chronicle', 'chronicle', 'chronicle', undefined]);
  expect(reports[2]).toMatchObject({ url: interview.url, excerpt: interview.text, source: web.id });
  expect(reports).toHaveLength(local.length + 4);
  expect(reports.some(r => r.id === teaser.id || r.id === ordinary[0].id)).toBe(false);
});

it('never rewrites a recently covered article or its matching teaser, even when promoted', () => {
  const other = article('other-news', 'Library hours', 1);
  for (const existing of [teaser, interview]) {
    const recent = new Set([existing.id]);
    expect(reporting([interview, teaser, other], [paper, web], new Map(), recent).map(r => r.id)).toEqual([other.id]);
    const promoted = new Map([['item-' + interview.id, { action: 'promote', at: 1 }]]);
    expect(reporting([interview, teaser, other], [paper, web], promoted, recent).map(r => r.id)).toEqual([other.id]);
  }
  const updated = { ...interview, id: 'updated', text: 'The date has changed.' };
  expect(reporting([updated, teaser], [paper, web], new Map(), new Set([interview.id])).map(r => r.id))
    .toEqual([updated.id]);
});

it('carries a promoted teaser’s priority to its article, but can still use the post on its own', () => {
  const other = article('ski-opening', 'Ski area opens', 2);
  const reviews = new Map([['post-teaser', { action: 'promote', at: 10 }]]);
  expect(reporting([other, teaser, interview], [web, paper], reviews).map(r => r.id))
    .toEqual([interview.id, other.id]);
  expect(reporting([other, teaser, interview], [web, paper], reviews).map(r => r.featuredExclusive))
    .toEqual([true, undefined]);
  expect(reporting([interview], [web], new Map([['item-' + interview.id, { action: 'promote', at: 1 }]]))[0])
    .toMatchObject({ featuredExclusive: true, priority: 'editor' });
  expect(reporting([teaser], [paper])[0]).toMatchObject({ id: teaser.id, url: teaser.url });
});

it('never gives Chronicle priority to stale, undated, future, or misattributed material', () => {
  const rows = [
    { ...interview, fetchedAt: ago(49) },
    { ...interview, url: 'https://cornwallchronicle.org.example.com/local-interview/' },
    { ...interview, publishedAt: undefined },
    { ...teaser, url: 'https://www.instagram.com/p/somethingelse/' },
    post('empty', 'Instagram post by @cornwallchronicle', 1),
    post('old', 'Last month', 15 * 24), article('old-news', 'Last month', 15 * 24),
    article('next-month', 'Next month', -24),
  ];
  expect(reporting(rows, [web, paper])).toEqual([]);
});

it('prevents either channel bypassing an explicit hold and honors independent feed policies', () => {
  const rows = [interview, teaser];
  expect(reporting(rows, [web, paper], new Map([['item-local-interview', { action: 'hold' }]]))).toEqual([]);
  expect(reporting(rows, [web, paper], new Map([['post-teaser', { action: 'dismiss' }]]))).toEqual([]);
  expect(reporting(rows, [{ ...web, policy: 'regional' }, { ...paper, policy: 'monitor' }])).toEqual([]);
  expect(reporting(rows, [{ ...web, enabled: false }, paper]).map(r => r.id)).toEqual([teaser.id]);
});
