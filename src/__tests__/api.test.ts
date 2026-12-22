import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../synthesize.js', () => {
  const edition = {
    dateLabel: 'SUNDAY, NOV 15, 2026',
    editionLabel: 'MORNING EDITION',
    archetype: 'dispatch',
    seasonalSpotlight: { windowId: 'late-autumn' },
    routingMeta: {
      decisionProvider: 'parallel',
      chronicleIssue: 'NOVEMBER 2026',
    },
  };
  return {
    buildStorefrontEdition: vi.fn(async () => edition),
    buildStorefrontFullView: vi.fn(async () => ({
      edition, capturedAt: new Date().toISOString(), leadArchetype: 'dispatch',
    })),
  };
});

vi.mock('../history.js', () => ({
  getStorageStatus: () => ({ persistentInCloud: false }),
}));

vi.mock('../render/archetypes.js', () => ({
  renderEditionHtml: vi.fn(() => '<html><body>ok</body></html>'),
}));

import { GET as handleCron } from '../../api/cron.js';
import { GET as handleHealth } from '../../api/health.js';
import { GET as handleIndex } from '../../api/index.js';
import { computeSlotAlignedSMaxAge } from '../display.js';

describe('/api/health and /api/cron contracts', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.clearAllMocks();
  });

  it('returns boolean-only configuration status on /api/health without leaking secret values', async () => {
    process.env.PARALLEL_API_KEY = 'test-parallel-value-never-echo';
    delete process.env.CRON_SECRET;

    const res = await handleHealth();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');

    const rawText = await res.text();
    expect(rawText).not.toContain('test-parallel-value-never-echo');

    const body = JSON.parse(rawText);
    expect(body).toEqual({
      ok: true,
      service: 'cornwall-dispatch',
      configured: {
        parallelApiKey: true,
        cronSecret: false,
      },
    });
  });

  it('rejects unauthenticated or wrong-token /api/cron calls when CRON_SECRET is set', async () => {
    process.env.CRON_SECRET = 'expected-cron-secret';

    const missingRes = await handleCron(new Request('http://localhost:3000/api/cron'));
    expect(missingRes.status).toBe(401);

    const wrongRes = await handleCron(
      new Request('http://localhost:3000/api/cron', {
        headers: { Authorization: 'Bearer wrong-secret' },
      }),
    );
    expect(wrongRes.status).toBe(401);

    const validRes = await handleCron(
      new Request('http://localhost:3000/api/cron', {
        headers: { Authorization: 'Bearer expected-cron-secret' },
      }),
    );
    expect(validRes.status).toBe(200);
    const body = await validRes.json();
    expect(body.ok).toBe(true);
    expect(body.archetype).toBe('dispatch');
  });

  it('expires the cache at the next quarter hour even in the last 30 seconds', () => {
    expect(computeSlotAlignedSMaxAge(Date.UTC(2026, 10, 25, 12, 0, 0))).toBe(900);
    expect(computeSlotAlignedSMaxAge(Date.UTC(2026, 10, 25, 12, 5, 0))).toBe(600);
    expect(computeSlotAlignedSMaxAge(Date.UTC(2026, 10, 25, 12, 14, 30))).toBe(30);
    expect(computeSlotAlignedSMaxAge(Date.UTC(2026, 10, 25, 12, 14, 50))).toBe(10);
    expect(computeSlotAlignedSMaxAge(Date.UTC(2026, 10, 25, 12, 14, 59, 10))).toBe(0);
  });

  it('sets slot-aligned Cache-Control on GET /api and private no-store for custom queries', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(Date.UTC(2026, 10, 25, 12, 10, 0));
      const publicRes = await handleIndex(new Request('http://localhost:3000/api'));
      expect(publicRes.status).toBe(200);
      expect(publicRes.headers.get('cache-control')).toBe(
        'public, max-age=0, s-maxage=300, must-revalidate',
      );

      const customRes = await handleIndex(
        new Request('http://localhost:3000/api?archetype=poster'),
      );
      expect(customRes.status).toBe(200);
      expect(customRes.headers.get('cache-control')).toBe('private, no-store');
      expect(customRes.headers.get('x-dispatch-archetype')).toBe('poster');
      vi.setSystemTime(Date.UTC(2026, 10, 25, 12, 14, 59, 999));
      const lastMs = await handleIndex(new Request('http://localhost:3000/dispatch'));
      expect(lastMs.headers.get('cache-control')).toBe('private, no-store');
    } finally {
      vi.useRealTimers();
    }
  });
});
