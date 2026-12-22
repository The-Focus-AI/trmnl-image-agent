import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as screen } from '../../api/index.js';
import { GET as state } from '../../api/state.js';
import { getLatestFullDataView, listHistory, recordSynthesisRun } from '../history.js';
import { buildStorefrontFullView } from '../synthesize.js';
import type { DispatchHistoryEntry, FullDataView } from '../types.js';

const disk = vi.hoisted(() => ({ json: '', jobs: [] as Promise<unknown>[] }));
vi.mock('@vercel/functions', () => ({
  waitUntil: (job: Promise<unknown>) => disk.jobs.push(job),
}));
vi.mock('@vercel/blob', () => ({
  get: async () => disk.json ? { statusCode: 200, stream: new Response(disk.json).body } : null,
  put: async (_: string, json: string) => { disk.json = json; },
}));
vi.mock('../synthesize.js', () => ({ buildStorefrontFullView: vi.fn() }));
vi.mock('../render/archetypes.js', () => ({ renderEditionHtml: JSON.stringify }));

function view(iso: string): FullDataView {
  const capturedAt = '2026-12-21T' + iso + 'Z';
  return {
    capturedAt, leadArchetype: 'dispatch',
    edition: {
      generatedAt: capturedAt, archetype: 'poster', daypart: 'morning',
      almanac: { dateIso: '2026-12-21' }, seasonalSpotlight: {}, routingMeta: {},
    },
  } as FullDataView;
}
const req = (suffix = '') => new Request('https://example.com/dispatch' + suffix);
const setClock = (t: string) => vi.setSystemTime(new Date('2026-12-21T' + t + 'Z'));

describe('shared TRMNL rotation', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv('CORNWALL_LOCAL_DIR', '');
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'test');
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    disk.json = JSON.stringify({ history: [], latestView: view('12:01:00') });
    disk.jobs.length = 0;
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetAllMocks();
    vi.useRealTimers();
  });

  it('repairs the original QR placements immediately and saves the corrections with the next edition', async () => {
    const story = { headline: 'News', deck: '', paragraphs: [] };
    const issue = (anchor: string) => ({
      id: anchor, timestamp: new Date(parseInt(anchor.slice(1), 36)).toISOString(),
      stories: [{ ...story, source: { label: 'Incorrect', url: 'https://example.org/incorrect' } }, story, story, story],
    });
    const history = [issue('smxxeocay'), issue('smxxdnufx'), issue('smxxbb2tp'), issue('smxxeocaz')];
    disk.json = JSON.stringify({ history, latestView: view('12:01:00') });
    const rows = await listHistory();
    const urls = (i: number) => rows[i].stories?.map(s => s.source?.url);
    expect(urls(0)).toEqual([
      expect.stringMatching(/\/359\/.*#page=2$/), expect.stringMatching(/\/359\/.*#page=1$/),
      expect.stringMatching(/December_2026.pdf#page=3$/), expect.stringMatching(/\/Home\/Detail\/31$/),
    ]);
    expect(urls(1)?.[0]).toEqual(urls(0)?.[0]);
    expect(urls(1)?.[2]).toContain('/View/354/');
    expect(urls(2)?.[2]).toContain('/event/zumba-library-2/2026-12-21/');
    expect(urls(2)?.[3]).toContain('/event/lap-swim-canaan-ymca/2026-12-23/');
    expect(rows[3]).toEqual(history[3]);
    expect(JSON.parse(disk.json).history).toEqual(history);
    await recordSynthesisRun({ id: 'next' } as DispatchHistoryEntry, view('12:31:00'));
    expect(JSON.parse(disk.json).history.slice(1)).toEqual(rows);
  });

  it('rotates on the first request, with no previous poster or stale grace period', async () => {
    setClock('12:14:55');
    const last = await screen(req());
    expect(last.headers.get('x-dispatch-archetype')).toBe('dispatch');
    expect(last.headers.get('cache-control')).toContain('s-maxage=5, must-revalidate');
    setClock('12:15:00');
    const market = await screen(req());
    expect(market.headers.get('x-dispatch-archetype')).toBe('broadsheet');
    expect(market.headers.get('x-dispatch-slot')).toBe('2026-12-21T12:15:00.000Z');
    expect(market.headers.get('cache-control')).not.toContain('stale');
    setClock('12:23:00');
    const cafe = await screen(req());
    expect(await market.text()).toBe(await cafe.text());
    const json = await state(req());
    expect((await json.json()).archetype).toBe('broadsheet');
    expect(buildStorefrontFullView).not.toHaveBeenCalled();
  });

  it('keeps the current slot consistent across a background publish and switches at the boundary', async () => {
    setClock('12:31:00');
    const fresh = view('12:31:00');
    vi.mocked(buildStorefrontFullView).mockImplementationOnce(async options => {
      await recordSynthesisRun({ id: 'next' } as DispatchHistoryEntry, fresh, options?.activeDisplay);
      return fresh;
    });
    const market = await screen(req());
    expect(market.headers.get('x-dispatch-archetype')).toBe('handbill');
    await Promise.all(disk.jobs);
    expect(await getLatestFullDataView(true)).toEqual(fresh);
    expect((await getLatestFullDataView('published'))?.capturedAt).toBe(view('12:01:00').capturedAt);
    setClock('12:39:00');
    const cafe = await screen(req());
    expect(await cafe.text()).toBe(await market.text());
    expect(cafe.headers.get('x-dispatch-generated')).toBe(view('12:01:00').capturedAt);
    expect(buildStorefrontFullView).toHaveBeenCalledTimes(1);
    setClock('12:45:00');
    const next = await screen(req());
    expect(next.headers.get('x-dispatch-archetype')).toBe('almanac');
    expect(next.headers.get('x-dispatch-generated')).toBe(fresh.capturedAt);
    expect(await getLatestFullDataView('published')).toEqual(fresh);
  });

  it('prepares the next daypart before it starts and keeps preview choices out of publication', async () => {
    setClock('15:46:00');
    disk.json = JSON.stringify({ history: [], latestView: view('15:44:00') });
    const custom = await state(req('?daypart=evening'));
    expect((await custom.json()).daypart).toBe('evening');
    expect(buildStorefrontFullView).not.toHaveBeenCalled();
    vi.mocked(buildStorefrontFullView).mockResolvedValueOnce(view('15:46:00'));
    const current = await state(req());
    await Promise.all(disk.jobs);
    expect((await current.json()).daypart).toBe('morning');
    expect(buildStorefrontFullView).toHaveBeenCalledWith(expect.objectContaining({
      activeDisplay: expect.objectContaining({ until: Date.parse('2026-12-21T16:00:00Z') }),
    }));
  });

  it('selects the new slot after slow synthesis, and never caches overrides', async () => {
    setClock('12:59:58');
    vi.mocked(buildStorefrontFullView).mockImplementationOnce(async () => {
      setClock('13:00:01');
      return view('12:59:58');
    });
    const result = await screen(req());
    expect(result.headers.get('x-dispatch-archetype')).toBe('dispatch');
    expect(result.headers.get('cache-control')).toContain('s-maxage=899');
    setClock('12:15:00');
    const override = await screen(req('?frame=1&archetype=almanac'));
    expect(override.headers.get('cache-control')).toBe('private, no-store');
    expect(override.headers.get('x-dispatch-archetype')).toBe('almanac');
    expect((await screen(req())).headers.get('x-dispatch-archetype')).toBe('broadsheet');
  });
});
