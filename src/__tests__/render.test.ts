import { renderSVG } from 'uqr';
import { describe, expect, it, vi } from 'vitest';
import { renderEditionHtml } from '../render/archetypes.js';
import { renderWhatsOnHtml, type WhatsOnPageProps } from '../render/whats-on.js';
import { fetchCornwallWeather } from '../sources/weather.js';
import { buildAlmanacData } from '../sources/almanac.js';
import { publishStories, sourceLink, storyPath, storySource, supportsFigures } from '../stories.js';
import { prepareEditionCopy } from '../synthesize.js';
import type { ArchetypeId, Edition, FullDataView } from '../types.js';

function makeFixtureEdition(archetype: ArchetypeId): Edition {
  return {
    generatedAt: '2026-11-15T12:30:00.000Z',
    dateLabel: 'SUN, NOV 15',
    editionLabel: 'WEEKEND MORNING EDITION',
    volumeLabel: 'CORNWALL VILLAGE • WEST CORNWALL • CORNWALL BRIDGE',
    daypart: 'morning',
    archetype,
    alertBanner: null,
    leadStory: {
      kicker: 'AROUND CORNWALL',
      headline: 'Town Launches New CornwallCT.gov Civic Portal',
      deck: 'Fresh municipal calendar & boards live as crisp November sun clears Mohawk Ridge.',
      body: 'Cornwall residents have a cleaner digital front door at cornwallct.gov while stone walls along Cream Hill catch bright late-autumn light.',
    },
    weatherCallout: {
      summaryLine: 'Bright Litchfield Hills sun with a brisk northwest breeze.',
      lookaheadLine: 'Clear & frosty tonight near 27°; sunny Monday near 46°.',
    },
    dispatches: [
      {
        kicker: 'LIBRARY',
        headline: 'Author Talk & Cider at 4 PM',
        body: 'Neighbors gather on Pine Street this afternoon for local history & warm cider.',
      },
      {
        kicker: 'COVERED BRIDGE',
        headline: 'Housatonic Running Clear & Steady',
        body: 'Late-autumn trout water holds at 640 CFS beneath West Cornwall bridge.',
      },
      {
        kicker: 'SAVE THE DATE',
        headline: 'UCC Holiday Fair Set for Nov 28',
        body: 'Handcrafts, wreaths, and soup lunch return Thanksgiving Saturday.',
      },
    ],
    upcomingEvents: [
      {
        whenLabel: 'TODAY',
        title: 'Sunday Author Talk & Cider',
        whereAndTime: 'Cornwall Library • 4 PM',
      },
      {
        whenLabel: 'FRI NOV 20',
        title: 'Community Potluck Supper',
        whereAndTime: 'Town Hall • 6 PM',
      },
      {
        whenLabel: 'SAT NOV 28',
        title: 'Holiday Artisans Fair',
        whereAndTime: 'UCC Parish House • 10 AM',
      },
      {
        whenLabel: 'SAT DEC 5',
        title: 'Cornwall Reads Cornwall',
        whereAndTime: 'Library • 5 PM',
      },
    ],
    seasonalSpotlight: {
      windowId: 'winter_hearth',
      kicker: 'STICK SEASON',
      headline: 'Late-Autumn Woods & Stone Walls',
      metric: '45° / 27°',
      body: 'Bare hardwood ridges open long views across the Housatonic valley.',
    },
    almanacFeature: {
      title: 'November Beavers & Ice Rims',
      note: 'Thin skim ice forms in sheltered Cream Hill coves before melting by mid-morning.',
    },
    weather: {
      fetchedAt: '2026-11-15T12:30:00.000Z',
      currentTempF: 42,
      conditions: 'Mostly Sunny',
      wind: 'NW 9 mph',
      highF: 45,
      lowF: 27,
      todayPrecipPct: 10,
      tonightPrecipPct: 5,
      todaySummary: 'Mostly sunny, with a high near 45.',
      tonightSummary: 'Mostly clear, with a low around 27.',
      tomorrowSummary: 'Sunny, with a high near 46.',
      hourly: Array.from({ length: 12 }, (_, idx) => ({
        hourLabel: `${((8 + idx - 1) % 12) + 1}${8 + idx >= 12 ? 'P' : 'A'}`,
        isoTime: `2026-11-15T${String(13 + idx).padStart(2, '0')}:00:00Z`,
        tempF: 36 + Math.round(Math.sin((idx / 11) * Math.PI) * 9),
        precipPct: idx === 5 ? 25 : 5,
        shortForecast: 'Sunny',
        isDaytime: idx < 9,
      })),
      periods: [],
      alerts: [],
    },
    river: {
      siteName: 'Housatonic River near Falls Village, CT',
      siteCode: '01199000',
      dischargeCfs: 640,
      gageHeightFt: 2.84,
      waterTempF: 44,
      statusLabel: 'IDEAL WADING',
      anglerNote: 'Crisp pocket water through West Cornwall & Housatonic Meadows.',
      observedAt: '2026-11-15T12:15:00.000Z',
    },
    almanac: {
      dateIso: '2026-11-15',
      weekdayShort: 'SUN',
      weekdayLong: 'Sunday',
      monthDayLabel: 'NOV 15',
      fullDateLabel: 'Sunday, November 15, 2026',
      editionTimeLabel: '7:30 AM',
      daypart: 'morning',
      sunrise: '6:43 AM',
      sunset: '4:34 PM',
      dayLengthLabel: '9h 51m',
      daylightDeltaLabel: '-2m 08s',
      moonPhaseName: 'Waxing Crescent',
      moonIlluminationPct: 28,
      moonPhaseFraction: 0.18,
      phenologyNote: 'Woodsmoke in the hollows and bare stone-wall ridgelines.',
    },
    routingMeta: {
      decisionProvider: 'parallel',
      chronicleIssue: 'NOVEMBER 2026',
    },
  };
}

describe('Poster links and phone stories', () => {
  it('does not turn a calendar date or a time into an unsupported figure', () => {
    const evidence = '2026-12-17. Lunch is $12 at 12 PM. The project runs for 2 years.';
    expect(supportsFigures('She retires after 12 years.', evidence)).toBe(false);
    expect(supportsFigures('The rate is 12%.', evidence)).toBe(false);
    expect(supportsFigures('Lunch costs $12.', evidence)).toBe(true);
    expect(supportsFigures('The project lasts 2 years.', evidence)).toBe(true);
  });

  function reader(edition: Edition, readings?: WhatsOnPageProps['readings']) {
    return renderWhatsOnHtml({
      events: [],
      generatedAt: edition.generatedAt,
      nowIso: edition.generatedAt,
      fullView: { edition, parallel: { decisions: { hasSchoolDisruption: false } } } as FullDataView,
      readings,
    });
  }

  it('keeps old QR destinations while linking only to the reviewed stories from the new lead', () => {
    const original = makeFixtureEdition('broadsheet');
    const ids = [0, 1, 2].map(i => storyPath(original, i).split('#')[1]);
    const selected = { ...original, storyAnchors: [ids[1], ids[0]],
      leadStory: { ...original.dispatches[0], deck: original.dispatches[0].body },
      dispatches: [original.leadStory] };
    const page = reader(selected, [{ generatedAt: original.generatedAt, stories: publishStories(original) }]);
    expect(page).toContain(`id="${ids[2]}" class="reader"`);
    expect(page).not.toContain(`href="#${ids[2]}"`);
    expect(page).toContain(`href="#${ids[1]}">Lead story</a>`);
    expect(page).toContain(`href="#${ids[0]}">${original.leadStory.headline}</a>`);
  });

  it('pairs each relative preview link with a cornwallmarket.com QR and a matching page anchor', () => {
    const ed = makeFixtureEdition('broadsheet');
    const page = reader(ed);
    expect(page).toContain('href="/">Cornwall Market</a>');
    expect(page).toContain('href="/dispatch?frame=1">E-ink display</a>');
    const destinations: Record<ArchetypeId, string> = {
      broadsheet: storyPath(ed),
      poster: storyPath(ed),
      dispatch: '/whats-on#weather',
      handbill: '/whats-on#calendar',
      almanac: '/whats-on#calendar',
    };
    for (const arch of Object.keys(destinations) as ArchetypeId[]) {
      const path = destinations[arch];
      const html = renderEditionHtml({ ...ed, archetype: arch });
      const scan = html.match(/<a class="scan-link" href="([^"]+)">\s*(<svg.*?<\/svg>)/s);
      expect(scan?.[1], arch).toBe(path);
      expect(scan?.[2], arch).toBe(renderSVG('https://cornwallmarket.com' + path, {
        ecc: 'M', border: 4, pixelSize: 3, blackColor: '#000', whiteColor: '#fff',
      }));
      expect(html, arch).toMatch(new RegExp(`<h[12]><a href="${path}">`));
      expect(page, arch).toContain(`id="${path.split('#')[1]}"`);
    }
  });

  it('keeps distinct headline links valid after the poster rotates or a new edition arrives', () => {
    const ed = makeFixtureEdition('broadsheet');
    const next = {
      ...ed,
      generatedAt: '2026-11-15T13:00:00.000Z',
      leadStory: { ...ed.leadStory, body: 'The new portal also lists board meetings.' },
    };
    const paths = [ed.leadStory, ...ed.dispatches].map((_, i) => storyPath(ed, i));
    expect(new Set(paths).size).toBe(4);
    expect(storyPath({ ...ed, archetype: 'poster' })).toBe(paths[0]);
    expect(paths).not.toContain(storyPath(next));
    const html = renderEditionHtml(ed);
    const page = reader(next, [{ generatedAt: ed.generatedAt, stories: publishStories(ed) }]);
    for (const path of paths) {
      expect(html).toContain(`<a href="${path}">`);
      expect(page).toContain(`<article id="${path.split('#')[1]}"`);
    }
    // The new edition has no published readings yet. Its original body must still be readable.
    expect(page).toContain(`<article id="${storyPath(next).split('#')[1]}"`);
    expect(page).toContain(`<p>${next.leadStory.body}</p>`);
  });

  it('dates each story and forecast from its own source and keeps the calendar filters collapsible', () => {
    const ed = makeFixtureEdition('broadsheet');
    const archivedAt = '2026-11-14T11:30:00.000Z';
    ed.weather.fetchedAt = '2026-11-15T12:25:00.000Z';
    const page = reader(ed, [{ generatedAt: archivedAt, stories: publishStories(ed) }]);
    const article = page.split('<article id="')[1].split('</article>')[0];
    expect(article).toContain(`datetime="${archivedAt}"`);
    expect(article).toContain('6:30 AM ET');
    expect(article).not.toContain(ed.generatedAt);
    const forecast = page.split('id="weather"')[1].split('class="ledger-front"')[0];
    expect(forecast).toContain(`datetime="${ed.weather.fetchedAt}"`);
    const filters = page.split('<details class="calendar-filters">')[1].split('</details>')[0];
    expect(filters).toContain('<summary>Search and filter');
    expect(filters).toContain('id="whats-on-search"');
    expect(filters).not.toContain('id="events-list"');
  });

  it('opens one weather and almanac reader from either sign, with current sky data on an old edition', () => {
    const edition = makeFixtureEdition('almanac');
    const nowIso = '2026-12-28T02:00:00Z'; // Still Sunday evening in Cornwall
    const today = buildAlmanacData(new Date(nowIso));
    const page = renderWhatsOnHtml({
      fullView: { edition, parallel: { decisions: { hasSchoolDisruption: false } } } as FullDataView,
      generatedAt: edition.generatedAt, events: [], nowIso,
    });
    const section = page.split('id="weather"')[1].split('class="ledger-front"')[0];
    expect(page.match(/id="almanac"/g)).toHaveLength(1);
    expect(section).toContain('id="almanac"');
    expect(section).toContain('<h1>Weather &amp; almanac</h1>');
    expect(page).toContain('Sunday, December 27, 2026');
    expect(page).toContain('href="#weather">Weather &amp; almanac</a>');
    expect(page).not.toContain('href="#almanac"');
    for (const label of [today.sunrise, today.sunset, today.moonPhaseName, today.dayLengthLabel]) {
      expect(section).toContain(label);
    }
    expect(section).not.toContain(edition.seasonalSpotlight.headline);
    expect(section).not.toContain(edition.almanac.moonPhaseName);
    expect(section).toContain('Forecast delayed');
    expect(section).not.toContain('42°F');
    expect(page).toContain(`id="${storyPath(edition).split('#')[1]}"`);
    expect(edition.almanac.dateIso).toBe('2026-11-15');
  });

  it('can show new NWS data without reviving an old warning or yesterday’s listings', () => {
    const edition = makeFixtureEdition('dispatch');
    const nowIso = '2026-11-16T12:30:00Z';
    edition.alertBanner = 'Expired town advisory';
    edition.weather.fetchedAt = nowIso;
    edition.weather.hourly[0].isoTime = '2026-11-16T12:00:00Z';
    const page = renderWhatsOnHtml({
      fullView: { edition, parallel: { decisions: { hasSchoolDisruption: true } } } as FullDataView,
      generatedAt: edition.generatedAt, events: [], nowIso,
    });
    expect(page).toContain('42°F · Mostly Sunny');
    expect(page).toContain(`datetime="${nowIso}"`);
    expect(page).not.toContain('Expired town advisory');
    expect(page).not.toContain('Check Region 1 school notices');
    expect(page).not.toContain(edition.upcomingEvents[0].title);
  });

  it('upgrades town documents but never accepts untrusted HTTP, credentials or an index as an original', () => {
    const path = '/DocumentCenter/View/359?bidId=#page=2';
    expect(storySource('', 'http://www.cornwallct.gov' + path)).toEqual({
      label: 'Town of Cornwall', url: 'https://www.cornwallct.gov' + path,
    });
    for (const url of [
      'http://cornwallct.gov.example.org/news', 'http://www.cornwallct.gov:8080/news',
      'http://user@cornwallct.gov/news', 'https://u:p@www.cornwallct.gov/story', 'javascript:void(0)',
      'https://cornwallct.org/', 'https://cornwallct.org/events/list/', 'https://cornwallct.org/organizer/library/',
      'https://www.cornwallct.gov/m/newsflash', 'https://www.instagram.com/cornwallmarket/',
    ]) expect(storySource('', url)).toBeUndefined();
    expect(storySource('', 'https://www.cornwallct.gov/Calendar.aspx?EID=482')).toBeDefined();
    expect(storySource('', 'https://www.instagram.com/reel/abc_123/')).toBeDefined();
  });

  it('keeps the reviewed source on a current QR even when history is temporarily missing', () => {
    const ed = makeFixtureEdition('broadsheet');
    ed.generatedAt = '2026-12-21T15:04:21.322Z';
    const page = reader(ed);
    expect(page.match(/class="reader-source"/g)).toHaveLength(4);
    expect(page.split('id="smxxeocay"')[1].split('</article>')[0]).toContain('Town-Hall-News#page=2');
    expect(page.split('id="smxxeocay-3"')[1].split('</article>')[0]).toContain('/Home/Detail/31');
    expect(page).toContain('Read original');
  });

  it('escapes and deduplicates phone-only paragraphs and only links approved HTTPS sources', () => {
    const ed = makeFixtureEdition('broadsheet');
    ed.leadStory.headline = 'Library adds <new> hours';
    const sources = new Map([
      ['web0', sourceLink('Town & <Library>', 'https://cornwallct.gov/news?a=1&b=2')],
      ['web1', sourceLink('Invalid', 'http://example.org/unsafe')],
    ]);
    const stories = publishStories(ed, [
      { sourceId: 'web0', more: ed.leadStory.body + '\n\n<script>extra</script>\nOpen at noon.' },
      { sourceId: 'https://example.org/not-in-evidence', more: 'Bring a book & a friend.' },
      { sourceId: 'web1' },
    ], sources);
    expect(stories[0].paragraphs).toEqual([ed.leadStory.body, '<script>extra</script>', 'Open at noon.']);
    expect(stories[1].source).toBeUndefined();
    expect(stories[2].source).toBeUndefined();
    stories[3].source = { label: 'Unsafe stored link', url: 'javascript:alert(1)' };
    const page = reader(ed, [{ generatedAt: ed.generatedAt, stories }]);
    expect(page).toContain('<h1>Library adds &lt;new&gt; hours</h1>');
    expect(page).toContain('<p>&lt;script&gt;extra&lt;/script&gt;</p>');
    expect(page).toContain('<p>Bring a book &amp; a friend.</p>');
    expect(page).toContain('href="https://cornwallct.gov/news?a=1&amp;b=2"');
    expect(page).toContain('Town &amp; &lt;Library&gt;');
    expect(page).not.toContain('<script>extra</script>');
    expect(page).not.toContain('javascript:alert(1)');
    expect(renderEditionHtml(ed)).not.toContain('Open at noon.');
  });
});

describe('800x480 Room-Readable Single-Focus Posters (ADR 0002)', () => {
  const expectations: Array<{ arch: ArchetypeId; mustInclude: string }> = [
    { arch: 'dispatch', mustInclude: 'HOUSATONIC RIVER' },
    { arch: 'broadsheet', mustInclude: 'Town Launches New CornwallCT.gov Civic Portal' },
    { arch: 'handbill', mustInclude: 'Sunday Author Talk &amp; Cider' },
    { arch: 'almanac', mustInclude: 'CORNWALL ALMANAC' },
    { arch: 'poster', mustInclude: 'AROUND CORNWALL • SPECIAL DISPATCH' },
  ];

  for (const { arch, mustInclude } of expectations) {
    it(`renders ${arch} single-focus poster cleanly at 800x480`, () => {
      const ed = makeFixtureEdition(arch);
      const html = renderEditionHtml(ed);

      expect(html).toContain('<!DOCTYPE html>');
      expect(html).toContain(`data-archetype="${arch}"`);
      expect(html).toContain('The Cornwall Market Dispatch');
      expect(html).toContain(mustInclude);
      expect(html).not.toContain('preview-mode"');
    });

    it(`keeps the Market notice, advisory and QR separate on ${arch} and its simulator`, () => {
      const ed = { ...makeFixtureEdition(arch), alertBanner: 'FLOOD WATCH' };
      const market = { announcement: 'Bread & pie\n<today> "only"', announcementThrough: '2099-01-01' };
      const original = renderEditionHtml(ed);
      for (const previewFrame of [false, true]) {
        const html = renderEditionHtml(ed, { previewFrame, market });
        expect(html).toContain('<span>Bread &amp; pie &lt;today&gt; &quot;only&quot;</span></a></main>');
        expect(html).not.toContain('<today>');
        expect(html.match(/class="market-notice"/g)).toHaveLength(1);
        expect(html.match(/<a class="scan-link"[\s\S]*?<\/a>/)?.[0]).toBe(original.match(/<a class="scan-link"[\s\S]*?<\/a>/)?.[0]);
        if (arch === 'poster') expect(html).toContain('▲ FLOOD WATCH');
      }
      for (const announcementThrough of ['', 'invalid', '2000-01-01']) {
        expect(renderEditionHtml(ed, { market: { ...market, announcementThrough } })).toBe(original);
      }
    });
  }

  it.each([0, 1, 2, 3])('keeps %i story briefs and fills only vacant Town Bulletin columns with events', count => {
    const ed = makeFixtureEdition('broadsheet');
    ed.dispatches = ed.dispatches.slice(0, count);
    const before = structuredClone(ed);
    const html = renderEditionHtml(ed);
    const row = html.split('<section class="bulletins">')[1].split('</section>')[0];
    const links = [...row.matchAll(/<h2><a href="([^"]+)">/g)].map(m => m[1]);
    expect(links).toEqual([
      ...ed.dispatches.map((_, i) => storyPath(ed, i + 1)),
      ...Array(3 - count).fill('/whats-on#calendar'),
    ]);
    expect(html).toContain(`class="scan-link" href="${storyPath(ed)}"`);
    expect(row).toContain('data-extra hidden');
    expect(row.includes('Sunday Author Talk &amp; Cider')).toBe(count === 0);
    if (count < 3) {
      expect(row).toContain('Community Potluck Supper');
      expect(row).toContain('FRI NOV 20');
      expect(row).toContain('Town Hall • 6 PM');
    }
    expect(ed).toEqual(before);
  });

  it('skips earlier Cornwall times but keeps later and future events in the same rotation slot', () => {
    const ed = makeFixtureEdition('broadsheet');
    ed.dispatches = [];
    ed.upcomingEvents = [
      { whenLabel: 'TODAY', title: 'Lap swim', whereAndTime: 'Pool • 11:00 AM' },
      { whenLabel: 'SUN NOV 15', title: 'Lunch', whereAndTime: 'Hall • 12 p.m.' },
      { whenLabel: 'TODAY', title: 'Recital', whereAndTime: 'Library • 1:30 PM' },
      { whenLabel: 'MON NOV 16', title: 'Breakfast – Hall', whereAndTime: 'Hall • 8 AM' },
    ];
    const html = renderEditionHtml(ed, { slotStart: '2026-11-15T18:15:00Z', previewFrame: true });
    expect(html).not.toContain('Lap swim');
    expect(html).not.toContain('Lunch');
    expect(html).toContain('Recital');
    expect(html).toContain('>Breakfast</a>');
    expect(html).toContain('Hall • 8 AM');
    expect(renderEditionHtml(ed, { slotStart: '2026-11-15T18:45:00Z' })).not.toContain('Recital');
  });

  it('avoids duplicate or incomplete listings, escapes calendar text and collapses an empty row', () => {
    const ed = makeFixtureEdition('broadsheet');
    ed.dispatches = [];
    ed.upcomingEvents = [
      { whenLabel: 'TODAY', title: ed.leadStory.headline, whereAndTime: 'Town Hall • 4 PM' },
      { whenLabel: '', title: 'Missing date', whereAndTime: 'Library • 3 PM' },
      { whenLabel: 'FRI NOV 20', title: 'Crafts & <Cider>', whereAndTime: 'Hall <B> • 2 PM' },
      { whenLabel: 'FRI NOV 20', title: 'CRAFTS & CIDER', whereAndTime: 'Hall • 2 PM' },
    ];
    const html = renderEditionHtml(ed);
    expect(html.match(/class="bulletin-event"/g)).toHaveLength(1);
    expect(html).toContain('Crafts &amp; &lt;Cider&gt;');
    expect(html).toContain('Hall &lt;B&gt; • 2 PM');
    ed.upcomingEvents = [];
    const leadOnly = renderEditionHtml(ed);
    expect(leadOnly).not.toContain('<section class="bulletins">');
    expect(leadOnly).toContain(ed.leadStory.body);
  });

  it('includes interactive switcher toolbar and 1-bit simulator in preview mode', () => {
    const ed = makeFixtureEdition('broadsheet');
    const html = renderEditionHtml(ed, { previewFrame: true });
    expect(html).toContain('preview-mode eink-sim');
    expect(html).toContain('archetype=handbill');
  });

  it('prints the observation time in Cornwall and uses daylight when the flow is missing', () => {
    const ed = makeFixtureEdition('dispatch');
    const sky = renderEditionHtml(ed);
    expect(sky).toContain('2.84 FT · 7:15 AM');
    ed.river = { ...ed.river, statusLabel: 'UNAVAILABLE', dischargeCfs: null, observedAt: null };
    const daylight = renderEditionHtml(ed);
    expect(daylight).toContain('DAYLIGHT');
    expect(daylight).toContain('SUNRISE 6:43 AM');
    expect(daylight).toContain('SUNSET 4:34 PM');
    expect(daylight).not.toContain('UNAVAILABLE');
    const poster = renderEditionHtml({ ...ed, archetype: 'poster' });
    expect(poster).toContain('SUNSET<strong>4:34 PM');
    expect(poster).not.toContain('UNAVAILABLE');
  });

  it('scales only the interactive preview and keeps the raw poster at print size', () => {
    const ed = makeFixtureEdition('poster');
    const raw = renderEditionHtml(ed);
    expect(raw).toContain('content="width=800, initial-scale=1"');
    expect(raw).not.toContain('class="preview-viewport"');
    expect(raw).not.toContain('href="/">Cornwall Market');
    const preview = renderEditionHtml(ed, { previewFrame: true });
    expect(preview).toContain('class="preview-viewport"');
    expect(preview).toContain('width=device-width');
    expect(preview).toContain('href="/dispatch">Raw 800×480');
    expect(preview).toContain('href="/dispatch?frame=1&amp;eink=1&amp;archetype=dispatch');
    expect(preview).toContain('href="/">Cornwall Market');
  });

  it('keeps complete sentences through synthesis and rendering, including the final word', () => {
    const ed = makeFixtureEdition('broadsheet');
    ed.leadStory.deck =
      'In the November 2026 state midterm election, 870 of 1,160 registered town voters cast ballots.';
    ed.dispatches[0].body =
      'Barbara Russ joins town offices as the new land-use clerk following recent staff changes.';
    ed.almanacFeature.note =
      'The Cornwall Library opens its doors on Pine Street for an evening of stories, cider, and carols at 7:30 PM.';
    const copy = prepareEditionCopy(ed, 'winter_hearth', false, 2026);
    const html = renderEditionHtml({ ...ed, ...copy });
    expect(html).toContain(ed.leadStory.deck);
    expect(html).toContain(ed.dispatches[0].body);
    expect(html).toContain(ed.dispatches[2].headline);
    expect(html).not.toContain(ed.leadStory.body);
    expect(renderEditionHtml({ ...ed, ...copy, archetype: 'almanac' })).toContain(ed.almanacFeature.note);
    expect(html).not.toContain('line-clamp');
  });

  it('shows a fourth event with the complete venue and time, and escapes copy', () => {
    const ed = makeFixtureEdition('handbill');
    ed.upcomingEvents[3] = {
      whenLabel: 'SAT DEC 5',
      title: 'Cornwall Reads Cornwall <Winter Edition>',
      whereAndTime: 'Cornwall Consolidated School • 6:30 PM',
    };
    const copy = prepareEditionCopy(ed, 'winter_hearth', false, 2026);
    const html = renderEditionHtml({ ...ed, ...copy });
    expect(html).toContain('Cornwall Reads Cornwall &lt;Winter Edition&gt;');
    expect(html).toContain('Cornwall Consolidated School • 6:30 PM');
    expect(html.indexOf('Holiday Artisans Fair')).toBeLessThan(html.indexOf('Cornwall Reads Cornwall'));
  });

  it('keeps the full advisory and second sentence only on the Special Poster', () => {
    const ed = makeFixtureEdition('poster');
    ed.alertBanner = 'Wind Advisory today with 50 mph gusts through 11 PM Wednesday';
    const copy = prepareEditionCopy(ed, 'winter_hearth', true, 2026);
    const html = renderEditionHtml({ ...ed, ...copy });
    expect(html).toContain(ed.alertBanner);
    expect(html).toContain(ed.leadStory.body);
    expect(prepareEditionCopy(ed, 'winter_hearth', false, 2026).alertBanner).toBeNull();
  });

  it('preserves a qualified forecast from the NWS hourly feed to the display', async () => {
    const shortForecast = 'Slight Chance Rain And Snow Showers';
    const periods = [{ startTime: '2026-11-15T13:00:00Z', temperature: 33, shortForecast }];
    const request = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      Response.json({ properties: { periods } }),
    );
    try {
      const ed = makeFixtureEdition('poster');
      ed.weather = await fetchCornwallWeather();
      expect(renderEditionHtml(ed)).toContain(shortForecast);
      expect(renderEditionHtml({ ...ed, archetype: 'dispatch' })).toContain(shortForecast);
    } finally {
      request.mockRestore();
    }
  });

  it('renders both outlook lines and avoids duplicate copy', () => {
    const ed = makeFixtureEdition('dispatch');
    const html = renderEditionHtml(ed);
    expect(html).toContain(ed.weatherCallout.summaryLine);
    expect(html).toContain('Clear &amp; frosty tonight');
    ed.weatherCallout.lookaheadLine = ed.weatherCallout.summaryLine;
    expect(renderEditionHtml(ed).split(ed.weatherCallout.summaryLine)).toHaveLength(2);
  });

  it('enforces >= 14px font-size floor and >= 2.5px SVG stroke-width floor across all 5 raw posters', () => {
    const archetypes: ArchetypeId[] = ['dispatch', 'broadsheet', 'handbill', 'almanac', 'poster'];
    for (const arch of archetypes) {
      const ed = makeFixtureEdition(arch);
      if (arch === 'dispatch') {
        // Exercise both max and min callouts (minIdx > 1) and precipitation bars
        ed.weather.hourly = ed.weather.hourly.map((pt, idx) => ({
          ...pt,
          tempF: 48 - idx * 2,
          precipPct: idx === 4 ? 45 : pt.precipPct,
        }));
      }
      const html = renderEditionHtml(ed);
      const screenCss = html.split('\n  .screen {')[1]?.split('</style>')[0] ?? '';
      const bodyMarkup = html.split('<body')[1] ?? '';

      const cssFontSizes = [
        ...screenCss.matchAll(/font-size:\s*([0-9.]+)px/g),
        ...bodyMarkup.matchAll(/font-size:\s*([0-9.]+)px/g),
        ...bodyMarkup.matchAll(/font-size="([0-9.]+)"/g),
      ].map((m) => Number(m[1]));

      expect(cssFontSizes.length).toBeGreaterThan(0);
      for (const px of cssFontSizes) {
        expect(px, `${arch} font-size ${px}px must be >= 14px`).toBeGreaterThanOrEqual(14);
      }

      const svgStrokeWidths = [...bodyMarkup.matchAll(/stroke-width="([0-9.]+)"/g)].map((m) =>
        Number(m[1]),
      );
      if (arch !== 'poster') {
        expect(svgStrokeWidths.length).toBeGreaterThan(0);
      }
      for (const sw of svgStrokeWidths) {
        expect(sw, `${arch} stroke-width ${sw} must be >= 2.5`).toBeGreaterThanOrEqual(2.5);
      }
    }
  });
});
