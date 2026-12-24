import { describe, expect, it } from 'vitest';
import { calendarGaps, chronicleGrid, recoverPrintedDates } from '../sources/chronicle.js';
import { filterUpcomingChronicleEvents } from '../synthesize.js';

describe('Chronicle calendar extraction', () => {
  it('reassembles out-of-order PDF cells and checks repeated dates against the extracted listings', () => {
    const text = (str: string, x: number, y: number, height = 10) =>
      ({ str, height, transform: [1, 0, 0, 1, x, y] });
    // June 2026 starts on a Monday. Sunday is a weekly notice, not a date.
    const items = [
      text('JUNE 2026', 230, 540, 20), text('SUNDAY', 20, 520),
      ...Array.from({ length: 30 }, (_, i) => text(String(i + 1),
        20 + ((i + 1) % 7) * 70, 500 - Math.floor((i + 1) / 7) * 60)),
      text('• Every Tuesday', 30, 485, 6),
      text('• Lap Swim', 170, 237, 6), text('11 am', 170, 230, 6),
      text('• ZBA', 100, 245, 6), text('• Lap Swim', 170, 303, 6),
      text('• Library talk', 170, 255, 6),
    ];
    const grid = chronicleGrid([...items].reverse());
    expect(grid?.text).toContain('Undated notes • Every Tuesday');
    expect(grid?.text).toContain('2026-06-29 • ZBA');
    expect(grid?.text).toContain('2026-06-30 • Library talk • Lap Swim 11 am');
    expect(calendarGaps(grid!.listingDates, [{ date: '2026-06-23' }, { date: '2026-06-30' }]))
      .toEqual([expect.stringContaining('2026-06-29'), expect.stringContaining('2026-06-30')]);
    // Never assign dates from a partial or misaligned grid.
    expect(chronicleGrid(items.filter(item => item.str !== '15'))).toBeUndefined();
  });

  it('keeps a routine meeting out of the direct digest path before the weekly import', () => {
    const events = ['ZBA', 'Board of Education', 'Water survey', 'Annual Town Meeting', 'ZBA public hearing']
      .map(title => ({ title, date: '2026-06-01', time: '7 PM', summary: '', location: '',
        isMajor: false, excludeFromTrmnl: title === 'Water survey' }));
    expect(filterUpcomingChronicleEvents(events, '2026-06-01').map(e => e.title))
      .toEqual(['Annual Town Meeting', 'ZBA public hearing']);
  });
});

it('recovers complete missing grid dates only, once, and retains a zoning footnote', () => {
  const grid = { text: [
    'Undated notes Every Thursday • Open gym 6 pm CCS * Check with Zoning Office For additions, visit the website',
    '2026-12-23 • Lap Swim 11 am –Noon Canaan YMCA',
    '2026-12-24 • Walk 2 pm Green • Skating 4 pm Rink',
    '2026-12-25 christmas day',
    '2026-12-26 • Canceled reading 4 pm Church',
    '2026-12-27 • Meeting 4 pm',
    '2026-12-28 • ZBA* 7 pm Zoom or In Person',
    '2026-12-29 • Book launch 5 pm Center 7 pm',
    '2026-12-30 • Lap Swim 11 am –Noon Canaan YMCA',
  ].join('\n'), listingDates: [], article: '' };
  const known = [{ date: '2026-12-23' }];
  const found = recoverPrintedDates(grid, known);
  expect(found).toEqual([
    expect.objectContaining({ date: '2026-12-28', title: 'ZBA', time: '7 pm', location: 'Zoom or In Person',
      summary: 'Check with Zoning Office', excludeFromTrmnl: true }),
    expect.objectContaining({ date: '2026-12-30', title: 'Lap Swim', time: '11 am–Noon', location: 'Canaan YMCA' }),
  ]);
  expect(recoverPrintedDates(grid, [...known, ...found])).toEqual([]);
});
