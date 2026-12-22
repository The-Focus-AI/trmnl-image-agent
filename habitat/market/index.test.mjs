import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '../../api/market.ts';
import { getLatestFullDataView } from '../../src/history.ts';
import { marketHome } from '../../src/render/market.ts';
import { serveMarketAsset } from '../../src/market-assets.ts';
import { storyPath } from '../../src/stories.ts';

vi.mock('../../src/history.ts', () => ({ getLatestFullDataView: vi.fn() }));

describe('Cornwall Market home', () => {
  beforeEach(() => {
    getLatestFullDataView.mockReset();
  });

  it('opens before the first edition with navigation and no broken story anchor', () => {
    const html = marketHome();
    expect(html).toContain('Cornwall Market');
    for (const href of ['/whats-on', '/whats-on#calendar', '/whats-on#weather', '/dispatch?frame=1']) {
      expect(html).toContain(`href="${href}"`);
    }
    expect(html).not.toContain('/whats-on#s');
    expect(html).not.toMatch(/<iframe|wix-site-host|undefined/);
  });

  it('shows the stored lead on campaign links and escapes incoming copy', async () => {
    const edition = {
      generatedAt: '2026-12-20T15:04:00.000Z',
      dateLabel: 'SUN, DEC 20',
      leadStory: { headline: 'Tea & <coffee>', deck: '<script>alert("x")</script>' },
    };
    getLatestFullDataView.mockResolvedValue({ edition });
    const response = await GET(new Request('https://example.org/?utm_source=market'));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
    expect(getLatestFullDataView).toHaveBeenCalledWith('published');
    const html = await response.text();
    expect(html).toEqual(marketHome(edition));
    expect(html).toContain(`href="${storyPath(edition)}">Tea &amp; &lt;coffee&gt;</a>`);
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
  });

  it('keeps the shop available when the archive is offline', async () => {
    getLatestFullDataView.mockRejectedValue(new Error('offline'));
    const response = await GET(new Request('https://example.org/'));
    expect(response.status).toBe(200);
    expect(await response.text()).toEqual(marketHome());
  });

  it('preserves legacy preview controls without reading the archive', async () => {
    const query = '?frame=1&archetype=handbill&daypart=evening';
    const response = await GET(new Request('https://example.org/' + query));
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toEqual('/dispatch' + query);
    expect(getLatestFullDataView).not.toHaveBeenCalled();
  });

  it('only serves the public artwork and stylesheet', async () => {
    for (const [asset, type] of [['logo.png', 'image/png'], ['map-preview.jpg', 'image/jpeg'], ['market.css', 'text/css']]) {
      const path = '/market/' + asset;
      expect(marketHome()).toContain('="' + path + '"');
      const response = { writeHead: vi.fn(), end: vi.fn() };
      expect(await serveMarketAsset(path, response)).toBe(true);
      expect(response.writeHead).toHaveBeenCalledWith(200, expect.objectContaining({
        'Content-Type': expect.stringContaining(type),
      }));
      expect(response.end.mock.calls[0][0].length).toBeGreaterThan(0);
    }
    for (const path of ['/market/index.mjs', '/market/../server.mjs', '/market/unknown.jpg']) {
      expect(await serveMarketAsset(path)).toBe(false);
    }
  });
});
