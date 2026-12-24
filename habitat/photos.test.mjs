import { expect, it, vi } from 'vitest';
import { photos } from './photos.mjs';
import { readInstagram } from './ontology/publish.mjs';

vi.mock('./ontology/publish.mjs', () => ({ readInstagram: vi.fn() }));

const feed = { id: 'market', type: 'instagram', name: 'Cornwall Market', enabled: true,
  url: 'https://www.instagram.com/cornwallmarket/' };
const post = { nativeId: 'AB_1', observationId: 'new', sourceId: feed.id,
  url: 'https://www.instagram.com/cornwallmarket/reel/AB_1/?tracking=omit',
  title: 'Cornwall Market', text: 'Tonight on the green!', mediaErrors: 1,
  publishedAt: '2026-12-01T13:00:00Z', fetchedAt: '2026-12-02T19:00:00Z' };
const graph = { posts: [], media: [], subjects: [], originals: [] };

it('shows one post with earlier captures, ordered archived photos, exact permalink and matched stories', async () => {
  const first = 'a'.repeat(64), third = 'b'.repeat(64);
  readInstagram.mockResolvedValueOnce({
    posts: [post, { ...post, observationId: 'old', text: 'Earlier caption', mediaErrors: 0,
      fetchedAt: '2026-12-01T19:00:00Z', publishedAt: '' }],
    media: [
      { observationId: 'new', position: 2, artifactId: third },
      { observationId: 'new', position: 0, artifactId: first, path: 'lake/original/omit' },
      { observationId: 'old', position: 0, artifactId: first },
    ],
    originals: [{ observationId: 'new', artifactId: 'c'.repeat(64), path: 'lake/original/omit.json' }],
    subjects: [{ observationId: 'new', subjectId: 'match' }],
  });
  const html = await photos('/example', [feed], { groups: [
    { id: 'match', items: [{ anchor: 's123-1', headline: 'Music on the green' }] },
    { id: 'other', items: [{ anchor: 's123-2', headline: 'Another story' }] },
  ] });
  expect(readInstagram).toHaveBeenCalledWith('/example');
  expect(html).toContain('1 post · 2 archived photos');
  expect(html).toContain('href="https://www.instagram.com/cornwallmarket/reel/AB_1/"');
  expect(html).toContain('href="/whats-on#s123-1">Music on the green');
  expect(html).toContain('1 photo unavailable');
  expect(html).toContain('1 earlier capture');
  expect(html.indexOf('Tonight on the green!')).toBeLessThan(html.indexOf('Earlier caption'));
  expect([...html.matchAll(/<img src="([^"]+)"/g)].map(m => m[1]))
    .toEqual([first, third, first].map(id => '/api/dispatch/photo/' + id));
  expect(html).toContain('Photo 3');
  expect(html).not.toMatch(/tracking|lake\/original|Another story|cccccccccc/);
});

it('lists all and only Instagram handles with partial, empty, failed, skipped and disabled checks', async () => {
  readInstagram.mockResolvedValueOnce(graph);
  const feeds = [feed, ...['private', 'none', 'skip', 'off'].map(id => ({
    ...feed, id, enabled: id !== 'off', url: 'https://instagram.com/' + id + '/',
  })), { id: 'other', name: 'Other site', type: 'website' }];
  const html = await photos('/example', feeds, { checkedAt: '2026-12-02T20:00:00Z', checks: [
    { sourceId: 'market', status: 'ok', count: 2, detail: 'Photos unavailable: 1' },
    { sourceId: 'private', status: 'error', detail: 'Instagram profile unavailable' },
    { sourceId: 'none', status: 'empty' },
    { sourceId: 'skip', status: 'skipped' },
    { sourceId: 'other', status: 'ok', count: 100 },
  ] });
  expect(html).toContain('3 of 5 accounts checked');
  expect(html).toContain('2026-12-02T20:00:00.000Z');
  for (const label of ['@cornwallmarket', '@private', '@none', '@skip', '@off', '2 posts',
    'Photos unavailable: 1', 'Failed', 'No posts', 'Disabled', 'Skipped']) expect(html).toContain(label);
  expect(html).not.toContain('Other site');
});

it('escapes source and story copy and rejects unsafe paths and nonmatching originals', async () => {
  readInstagram.mockResolvedValueOnce({ ...graph, posts: [
    { ...post, url: 'https://instagram.com/p/OTHER/', text: '<script>alert(1)</script>', title: '"><iframe>' },
    { ...post, observationId: 'bad', nativeId: 'XYZ', url: 'https://instagram.com.example.org/p/XYZ/' },
  ], media: [{ observationId: 'new', position: 1, artifactId: '../evil' }],
  subjects: [{ observationId: 'new', subjectId: 'match' }] });
  const html = await photos('/example', [feed], {
    checks: [{ sourceId: 'market', status: 'error', detail: '<img>' }],
    groups: [{ id: 'match', items: [{ anchor: '" onclick="bad', headline: '<a>' }] }],
  });
  expect(html).toContain('&lt;script&gt;');
  expect(html).toContain('&lt;a&gt;');
  expect(html).toContain('&lt;img&gt;');
  expect(html).not.toMatch(/<script|<iframe|<img| onclick=|Original post|\.\.\/evil/);
});

it('opens before first publication with return links and no external media', async () => {
  readInstagram.mockResolvedValueOnce(graph);
  const html = await photos('/example', [], undefined);
  expect(html).toContain('No Instagram posts');
  expect(html).toContain('No Instagram accounts configured');
  expect(html).toContain('href="/newsroom"');
  expect(html).toContain('href="/shell/"');
  expect(html).not.toContain('<img');
});

it('links editors back to the Instagram feeds tab on the correct admin surface', async () => {
  readInstagram.mockResolvedValue(graph);
  expect(await photos('/example', [], undefined, true, { edit: true })).toContain('href="/api/admin#instagram"');
  expect(await photos('/example', [], undefined, false, { edit: true })).toContain('href="/admin#instagram"');
  expect(await photos('/example', [], undefined, true, { edit: false })).not.toContain('admin#instagram');
});
