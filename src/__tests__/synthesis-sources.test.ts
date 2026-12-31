import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listCalendarEvents } from '../calendar/store.js';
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
  listCalendarEvents: vi.fn(async () => [
    { id: 'parade', title: 'Winter parade', date: '2026-12-23', sourceLabel: 'Town',
      url: 'http://cornwallct.gov/Calendar.aspx?EID=482' },
    { id: 'missing', title: 'No link', date: '2026-12-24', sourceLabel: 'Town' },
    { id: 'index', title: 'Event index', date: '2026-12-25', sourceLabel: 'Library',
      url: 'https://cornwalllibrary.org/events/' },
  ]),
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

  it('retains editor picks and distinct Chronicle reporting when the calendar fills the writer budget', async () => {
    const now = new Date('2026-12-21T13:00:00Z');
    const stamp = now.toISOString();
    vi.mocked(listCalendarEvents).mockResolvedValueOnce(Array.from({ length: 12 }, (_, i) => ({
      id: 'program' + i, title: 'Winter program ' + i, date: '2026-12-23', time: '6pm', location: 'Library',
      summary: 'Register in advance and bring your own craft materials. '.repeat(18),
      sourceLabel: 'Library', category: 'library', source: 'manual', status: 'approved',
      url: 'https://cornwalllibrary.org/events/program-' + i + '/',
      editedByHuman: false, isMajor: false, pinToTrmnl: false, excludeFromTrmnl: false,
      createdAt: stamp, updatedAt: stamp, lastSeenAt: stamp,
    })));
    const preferred = [
      { id: 'chosen', priority: 'editor', source: 'town', title: 'Winter parade',
        url: 'https://cornwallct.gov/Calendar.aspx?EID=482' },
      { id: 'article', priority: 'chronicle', source: 'paper', title: 'The clerk on the record',
        url: 'https://cornwallchronicle.org/clerk-interview/' },
      { id: 'post', priority: 'chronicle', source: 'instagram', title: 'Library director retires',
        url: 'https://www.instagram.com/p/letter/' },
    ] as const;
    const evidence = [
      ...preferred,
      ...Array.from({ length: 17 }, (_, i) => ({ id: 'other' + i, source: 'farm' + i, title: 'Local farm',
        url: 'https://www.instagram.com/p/farm' + i + '/' })),
    ].map(item => ({ ...item, publishedAt: stamp, excerpt: item.title.repeat(100).slice(0, 1100) }));
    chat.mockResolvedValueOnce({ ...copy, leadStory: { ...copy.leadStory, sourceId: 'article' }, dispatches: [] });
    const capture = vi.fn();
    const view = await buildStorefrontFullView({
      now, forceRefresh: true,
      candidate: { recent: ['Previous headline'], excludedBriefs: new Set(), evidence, briefId: () => 'issue1', capture },
    });
    const { systemPrompt, userPrompt } = chat.mock.calls[0][0];
    expect(systemPrompt.length + userPrompt.length).toBeLessThanOrEqual(20_000);
    expect(userPrompt).toContain('After urgent warnings and closures');
    const context = JSON.parse(userPrompt.split('SOURCE CONTEXT JSON:\n')[1]);
    expect(context.upcomingChronicleEvents.length).toBeGreaterThanOrEqual(4);
    expect(context.recentHeadlines).toEqual(['Previous headline']);
    expect(context.liveLocalWebDispatches.slice(0, preferred.length)).toEqual(preferred.map(({ id, priority }, i) =>
      expect.objectContaining({ sourceId: id, priority, excerpt: evidence[i].excerpt })));
    expect(context.chronicleBriefs).toHaveLength(1);
    expect(context.liveLocalWebDispatches[preferred.length].sourceId).toBe('other0');
    expect(view.parallel.snippetsSentToSynthesis.map(item => item.excerpt))
      .toEqual(context.liveLocalWebDispatches.map((item: { excerpt: string }) => item.excerpt));
    expect(capture).toHaveBeenCalledWith(expect.objectContaining({
      stories: [expect.objectContaining({ source: expect.objectContaining({ url: preferred[1].url }) })],
    }), ['article']);
  });

  it('reserves a cited brief when every ordinary slot skips the featured Web Exclusive', async () => {
    const feature = { id: 'original', priority: 'editor' as const, featuredExclusive: true,
      source: 'paper', title: 'Town clerk on the record', url: 'https://cornwallchronicle.org/clerk/',
      excerpt: 'The town clerk discussed the new registration rules and extended hours.' };
    const other = { id: 'town', source: 'town', title: 'Hours', url: 'https://cornwallct.org/hours/', excerpt: 'Holiday hours' };
    const capture = vi.fn();
    const run = () => buildStorefrontFullView({
      now: new Date('2026-12-21T13:00:00Z'), forceRefresh: true,
      candidate: { recent: [], excludedBriefs: new Set(), evidence: [feature, other], briefId: () => 'issue1', capture },
    });
    const ordinary = { ...copy, leadStory: { ...copy.leadStory, sourceId: other.id },
      dispatches: copy.dispatches.map(d => ({ ...d, sourceId: other.id })) };
    chat.mockResolvedValueOnce({ ...ordinary, featuredArticle: {
      deck: 'The clerk explains new registration rules.', more: 'Hours have been extended.',
    } });
    const first = await run();
    expect(chat.mock.calls[0][0].schema).toMatchObject({ required: expect.arrayContaining(['featuredArticle']) });
    expect(first.edition.leadStory.headline).toBe(copy.leadStory.headline);
    expect(first.edition.dispatches[0].headline).toBe(feature.title);
    expect(first.edition.dispatches).toHaveLength(3);
    expect(capture.mock.calls[0][1]).toEqual(['town', 'original', 'town', 'town']);
    expect(capture.mock.calls[0][0].stories[1]).toMatchObject({
      headline: feature.title, source: { url: feature.url },
      deck: 'The clerk explains new registration rules.', paragraphs: ['Hours have been extended.'],
    });
    chat.mockResolvedValueOnce({ ...ordinary, featuredArticle: { deck: 'Cost is $35.', more: 'Up by 50%.' } });
    await run();
    expect(capture.mock.calls[1][0].stories[1]).toMatchObject({
      deck: 'Read the full story in the Cornwall Chronicle.', paragraphs: [],
    });
    chat.mockResolvedValueOnce({ ...ordinary, leadStory: { ...ordinary.leadStory, sourceId: feature.id },
      dispatches: [{ ...ordinary.dispatches[0], sourceId: feature.id }] });
    await run();
    expect(capture.mock.calls[2][1]).toEqual(['original']);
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
