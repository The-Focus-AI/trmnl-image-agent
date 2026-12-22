import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parallelChatJson } from '../sources/parallel.js';
import { buildStorefrontFullView } from '../synthesize.js';

vi.mock('../sources/weather.js', () => ({
  fetchCornwallWeather: async () => ({ highF: 38, lowF: 26, conditions: 'Clear', alerts: [] }),
}));
vi.mock('../sources/river.js', () => ({
  fetchHousatonicRiver: async () => ({ dischargeCfs: null }),
}));
vi.mock('../sources/chronicle.js', () => ({
  getChronicleDigestWithMeta: async () => ({
    digest: {
      pdfUrl: 'https://cornwallchronicle.org/December.pdf',
      issueLabel: 'DECEMBER 2026',
      briefs: [{ headline: 'Library offers laptop loans', detail: 'Loans are free.' }],
      events: [],
      natureAndLore: [],
    },
  }),
}));
vi.mock('../calendar/store.js', () => ({
  listCalendarEvents: async () => [
    { id: 'parade', title: 'Winter parade', date: '2026-12-23', sourceLabel: 'Town',
      url: 'http://cornwallct.gov/Calendar.aspx?EID=482' },
    { id: 'missing', title: 'No link', date: '2026-12-24', sourceLabel: 'Town' },
    { id: 'index', title: 'Event index', date: '2026-12-25', sourceLabel: 'Library',
      url: 'https://cornwalllibrary.org/events/' },
  ],
}));
vi.mock('../history.js', () => ({ recordSynthesisRun: vi.fn() }));
vi.mock('../sources/parallel.js', () => ({
  requireParallelApiKey: vi.fn(),
  routeEditionWithDecisions: async () => ({
    provider: 'parallel', archetype: 'broadsheet', spotlightId: 'winter_hearth', citations: [],
  }),
  gatherLiveLocalEvidenceDetailed: async () => ({
    snippets: [],
    extract: { results: [] },
    search: { results: [
      { url: 'http://cornwallct.gov/CivicAlerts.aspx', excerpts: [
        '## [Holiday hours](/CivicAlerts.aspx?AID=12)\nTown offices close at noon.\n' +
        '[Additional Info](http://cornwallct.gov/DocumentCenter/View/55/Holiday-Hours)\n' +
        '## [Winter parking](/CivicAlerts.aspx?AID=13)\nKeep roads clear during snow removal.',
      ] },
      { url: 'http://untrusted.example/notice', excerpts: ['Insecure source'] },
    ] },
  }),
  parallelChatJson: vi.fn(),
}));

const copy = {
  leadStory: { kicker: 'TOWN', headline: 'Holiday hours', deck: 'Town offices close at noon.',
    body: '', more: '', sourceId: 'web0' },
  dispatches: [
    { kicker: 'EVENT', headline: 'Winter parade', body: 'Wednesday', more: '', sourceId: 'event0' },
    { kicker: 'NOTICE', headline: 'Winter parking', body: 'Keep roads clear.', more: '', sourceId: 'web1' },
    { kicker: 'LIBRARY', headline: 'Laptop loans', body: 'Loans are free.', more: '', sourceId: 'brief0' },
  ],
  alertBanner: '', weatherCallout: {}, upcomingEvents: [], seasonalSpotlight: {}, almanacFeature: {},
};

const chat = vi.mocked(parallelChatJson);
const synthesize = () => buildStorefrontFullView({
  now: new Date('2026-12-21T13:00:00Z'), forceRefresh: true,
});

describe('Standalone story sources', () => {
  beforeEach(() => { chat.mockReset(); });

  it('allows the thirteenth Instagram profile to supply a story and retains its observation ID', async () => {
    const evidence = Array.from({ length: 13 }, (_, index) => ({
      id: 'obs' + index, source: 'ig' + index, title: 'Profile ' + index,
      url: 'https://www.instagram.com/account' + index + '/p/post_' + index + '/',
      excerpt: 'Town offices close at noon. '.repeat(40),
    }));
    chat.mockResolvedValueOnce({ ...copy, leadStory: { ...copy.leadStory, sourceId: 'obs12' }, dispatches: [] });
    const capture = vi.fn();
    await buildStorefrontFullView({
      now: new Date('2026-12-21T13:00:00Z'), forceRefresh: true,
      candidate: { recent: [], excludedBriefs: new Set(), evidence, briefId: () => 'issue1', capture },
    });
    const { userPrompt } = chat.mock.calls[0][0];
    expect(userPrompt.length).toBeLessThan(20_000);
    for (const { id } of evidence) expect(userPrompt).toContain('"' + id + '"');
    expect(capture).toHaveBeenCalledWith(expect.objectContaining({
      stories: [expect.objectContaining({ source: expect.objectContaining({ url: evidence[12].url }) })],
    }), ['obs12']);
  });

  it('limits lead and brief IDs to supplied evidence and retains each original link in reader order', async () => {
    chat.mockResolvedValueOnce(copy);
    const view = await synthesize();
    const { schema, userPrompt } = chat.mock.calls[0][0];
    const story = {
      required: expect.arrayContaining(['sourceId']),
      properties: { sourceId: { type: 'string', enum: ['weather', 'event0', 'web0', 'web1', 'brief0'] } },
    };
    expect(schema).toMatchObject({ properties: { leadStory: story, dispatches: { items: story } } });
    expect(userPrompt).not.toContain('Insecure source');
    expect(view.readerStories?.map(s => [s.headline, s.source?.url])).toEqual([
      ['Holiday hours', 'https://www.cornwallct.gov/DocumentCenter/View/55/Holiday-Hours'],
      ['Winter parade', 'https://www.cornwallct.gov/Calendar.aspx?EID=482'],
      ['Winter parking', 'https://www.cornwallct.gov/m/newsflash/Home/Detail/13'],
      ['Laptop loans', 'https://cornwallchronicle.org/December.pdf'],
    ]);
  });

  it('retries a missing lead source ID and publishes only the corrected copy', async () => {
    const { sourceId: _missing, ...leadStory } = copy.leadStory;
    chat.mockResolvedValueOnce({ ...copy, leadStory }).mockResolvedValueOnce(copy);
    const view = await synthesize();
    expect(chat).toHaveBeenCalledTimes(2);
    expect(view.readerStories?.[0].source?.url).toContain('/DocumentCenter/View/55/');
  });

  it.each(['web999', 'event1', 'event2'])('rejects an unavailable brief source ID (%s) after one retry', async sourceId => {
    chat.mockResolvedValue({ ...copy, dispatches: [{ ...copy.dispatches[0], sourceId }] });
    await expect(synthesize()).rejects.toThrow('Story has no matching original source');
    expect(chat).toHaveBeenCalledTimes(2);
  });
});
