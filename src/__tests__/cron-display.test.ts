import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET as handleCron } from '../../api/cron.js';

describe('Production Dispatch warmer', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each([
    { archetype: 'handbill', status: 200 },
    { archetype: null, status: 502 },
  ])('warms /dispatch and requires a poster header ($archetype)', async ({ archetype, status }) => {
    vi.stubEnv('CRON_SECRET', 'test-only');
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json({ issueLabel: 'DECEMBER 2026' }))
      .mockResolvedValueOnce(new Response('<html></html>', {
        headers: archetype ? { 'x-dispatch-archetype': archetype } : {},
      }));
    vi.stubGlobal('fetch', fetch);

    const res = await handleCron(new Request('https://store.example/api/cron', {
      headers: { Authorization: 'Bearer test-only' },
    }));

    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      'https://store.example/api/chronicle',
      'https://store.example/dispatch',
    ]);
    expect(res.status).toBe(status);
    expect(await res.json()).toMatchObject({ ok: status === 200, archetype });
  });
});
