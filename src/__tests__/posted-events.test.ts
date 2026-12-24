import { describe, expect, it } from 'vitest';
import { renderWhatsOnHtml, type WhatsOnEvent } from '../render/whats-on.js';
import type { FullDataView } from '../types.js';

const generatedAt = '2026-12-17T16:30:00Z';
const approved: WhatsOnEvent = {
  id: '1', title: 'Annual Community Christmas Pageant', date: '2026-12-19',
  time: '7:30 PM', location: 'UCC', summary: 'Carols and gifts', category: 'arts',
  source: 'manual', sourceLabel: 'UCC', status: 'approved',
};

function renderCalendar(nowIso = generatedAt, extraEvents: WhatsOnEvent[] = [], extraTitle = '') {
  const fullView = {
    edition: {
      generatedAt,
      almanac: { dateIso: '2026-12-17' },
      leadStory: { headline: 'Morning', deck: '', body: '' }, dispatches: [],
      weather: { periods: [], alerts: [] }, river: { dischargeCfs: null },
      weatherCallout: {}, seasonalSpotlight: {},
      upcomingEvents: [
        ...(extraTitle ? [{ whenLabel: 'TODAY', title: extraTitle, whereAndTime: 'Town • 5 PM' }] : []),
        { whenLabel: 'FRI DEC 18', title: 'Open Adult Fitness Club', whereAndTime: 'CCS Gym • 7 PM' },
        { whenLabel: 'SAT DEC 19', title: 'Annual Christmas Pageant', whereAndTime: 'UCC • 7:30 PM' },
        { whenLabel: 'EVERY THU', title: 'Weekly walk', whereAndTime: 'Green • 4 PM' },
      ],
      almanacFeature: { whenLabel: 'TOMORROW', title: 'Art show', note: 'Gallery • 2 PM' },
    },
    parallel: { decisions: { hasSchoolDisruption: false } },
  } as unknown as FullDataView;
  return renderWhatsOnHtml({
    fullView, generatedAt, nowIso,
    events: [approved, { ...approved, id: '2', title: 'Private draft', status: 'pending' }, ...extraEvents],
  });
}

describe('calendar from the posted edition', () => {
  it('omits a combined listing only if both events are listed on that date', () => {
    const combined = 'Parade of Lights & Vendor Fair';
    const parade = { ...approved, title: 'Cornwall Parade of Lights', date: '2026-12-17', time: '6 PM' };
    const fair = { ...approved, title: 'Festival of Lights Vendor Fair', date: parade.date, time: '5-8 PM' };
    const page = renderCalendar(generatedAt, [parade, fair], combined);
    expect(page).not.toContain('Parade of Lights &amp; Vendor Fair');
    expect(page).toContain('6 PM');
    expect(page).toContain('5-8 PM');
    const otherDay = renderCalendar(generatedAt, [parade, { ...fair, date: '2026-12-18' }], combined);
    expect(otherDay).toContain('Parade of Lights &amp; Vendor Fair');
  });

  it('counts searchable listings once, preserves approved details and leaves undated highlights separate', () => {
    const page = renderCalendar();
    expect(page).toMatch(/data-day-iso="2026-12-18".*?day-chip-count">2 events/s);
    expect(page).toMatch(/data-day-iso="2026-12-19".*?day-chip-count">1 event</s);
    const list = page.split('id="events-list"')[1].split('</section>')[0];
    expect(list.match(/class="event-card"/g)).toHaveLength(3);
    expect(list).toContain('CCS Gym • 7 PM');
    expect(list).toContain('Carols and gifts');
    expect(list).not.toContain('Weekly walk');
    expect(page).toContain('Weekly walk');
    expect(page).not.toContain('Private draft');
  });

  it('never republishes a previous day’s display', () => {
    const page = renderCalendar('2026-12-18T15:00:00Z');
    expect(page).not.toContain('Open Adult Fitness Club');
    expect(page).not.toContain('Weekly walk');
    expect(page).toContain('Carols and gifts');
  });
});

it('matches the abbreviated sign to a complete listing without collapsing separate sessions', () => {
  const afternoon = { ...approved, date: '2026-12-17', title: 'Pickleball – CCS Gym',
    location: 'Cornwall Consolidated School', time: '5:00 pm - 6:00 pm' };
  const page = renderCalendar(generatedAt, [afternoon, { ...afternoon, id: '3', time: '6:30 pm' }], 'Pickleball');
  expect(page.match(/>\s*Pickleball\s*</g)).toHaveLength(2);
  expect(page).not.toContain('Pickleball to CCS');
  expect(page).toContain('6:30 pm');
  expect(page).toContain('5:00 pm');
});

it('keeps the direct listing for a reading also listed in the Chronicle', () => {
  const reading = { ...approved, title: 'Boxing Day Reading', location: 'Meeting House',
    time: '4–5 pm', source: 'chronicle' };
  const town = { ...reading, id: '4', source: 'parallel-extract', title: 'Boxing Day Reading – Meeting House',
    location: 'Meeting House, 5 Main St', time: '4:00 pm - 5:00 pm', url: 'https://cornwalllibrary.org/event/reading/' };
  const page = renderCalendar(generatedAt, [reading, town]);
  expect(page.match(/Boxing Day Reading/g)).toHaveLength(1);
  expect(page).toContain(town.url);
  expect(renderCalendar(generatedAt, [reading, { ...town, time: '7 pm' }]).match(/Boxing Day Reading/g)).toHaveLength(2);
});

it('offers month and list views using the same approved records and retains both sources', () => {
  const url = 'https://cornwallchronicle.org/wp-content/uploads/December_2026.pdf';
  const reading = { ...approved, id: 'grid', title: 'Holiday reading', location: 'Library',
    source: 'chronicle', sourceLabel: 'December 2026', time: '4–5 pm', url };
  const library = { ...reading, id: 'library', source: 'parallel-extract', time: '4:00 pm',
    sourceLabel: 'Library', url: 'https://cornwalllibrary.org/event/holiday/' };
  const past = { ...reading, id: 'past', date: '2026-12-12', title: 'Open studio' };
  const page = renderCalendar(generatedAt, [reading, library, past, { ...past, id: 'hidden', status: 'hidden', title: 'Hidden gathering' }]);
  expect(page).toContain('data-mode="month"');
  expect(page).toContain('data-mode="list"');
  expect(page).toContain('aria-label="Previous month"');
  expect(page).toContain('aria-label="Next month"');
  expect(page).toContain('id="chronicle-only"');
  expect(page).toMatch(/data-date="2026-12-12"[^>]+data-chronicle hidden/);
  expect(page).not.toContain('Hidden gathering');
  const cards = page.split('<article').filter(row => row.split('</article>')[0].includes('Holiday reading'));
  expect(cards).toHaveLength(1);
  expect(cards[0]).toContain(library.url);
  expect(cards[0]).toContain(url);
  expect(cards[0]).toContain('Cornwall Chronicle · December 2026');
});

it('groups duplicate Chronicle summaries without merging distinct times, venues, or editor changes', () => {
  const base = { ...approved, source: 'chronicle', title: 'Senior Breakfast', location: 'Cornwall Inn', time: '9:30 am' };
  const page = renderCalendar(generatedAt, [base,
    { ...base, title: 'Community/Senior Breakfast', time: '9:30–10:30 am' },
    { ...base, location: 'School' }, { ...base, time: '11 am' }, { ...base, time: 'Noon' },
    { ...base, editedByHuman: true, summary: 'Edited schedule' },
    { ...base, title: 'Senior Breakfast at Cornwall Inn', location: 'Cornwall, CT', time: 'TBA' },
    { ...base, title: 'Senior Breakfast at Cornwall Inn on Dec. 19', location: 'Cornwall, CT', time: 'TBA' },
  ]);
  expect(page).toContain('Edited schedule');
  expect(page).toContain('Community/Senior Breakfast');
  expect(page).toContain('11 am');
  expect(page).toContain('Noon');
  expect(page).not.toContain('Senior Breakfast at Cornwall Inn on Dec. 19');
});
