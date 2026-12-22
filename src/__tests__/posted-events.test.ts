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
