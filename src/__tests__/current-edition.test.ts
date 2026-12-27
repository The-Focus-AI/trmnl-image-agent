import { describe, expect, it } from 'vitest';
import { currentDisplayOrder, currentSign, expiredEventDay } from '../current-edition.js';
import { applyDisplayOrder } from '../editorial-order.js';
import type { WhatsOnEvent } from '../render/whats-on.js';
import { buildAlmanacData } from '../sources/almanac.js';
import { storyAnchor, storyPath } from '../stories.js';
import type { Edition } from '../types.js';

const now = new Date('2026-12-27T15:00:00Z');
const url = 'https://cornwalllibrary.org/event/boxing-day-reading-2026/';
const reading: WhatsOnEvent = {
  id: 'reading', date: '2026-12-26', title: 'Boxing Day Reading', status: 'approved', category: 'library',
  source: 'parallel-extract', sourceLabel: 'Library', url, location: 'Meeting House', time: '4 PM', summary: '',
};
const walk = {
  ...reading, id: 'walk', date: '2027-01-02', source: 'field', title: 'New Year’s walk',
  url: 'https://cornwallconservationtrust.org/event/walk/', location: 'Cooley Preserve', time: '10 AM',
};
const capturedAt = '2026-12-26T12:00:00Z';
const archive = '2026-12-20T15:04:28.478Z';
const stories = [
  { headline: reading.title, source: { label: 'Library', url }, deck: 'Saturday', paragraphs: [] },
  { headline: 'New footbridge', deck: 'Open to hikers', paragraphs: [] },
];
const readings = [capturedAt, archive].map(generatedAt => ({ generatedAt, stories }));
const edition: Edition = {
  generatedAt: capturedAt, almanac: buildAlmanacData(new Date(capturedAt)), alertBanner: 'Expired warning',
  dateLabel: 'SAT, DEC 26', editionLabel: 'Morning', daypart: 'morning', volumeLabel: 'Cornwall', archetype: 'handbill',
  leadStory: { ...stories[0], kicker: 'News', body: '' }, dispatches: [{ ...stories[1], kicker: 'Brief', body: '' }],
  upcomingEvents: [{ title: reading.title, whenLabel: 'TODAY', whereAndTime: '4 PM' }],
  almanacFeature: { title: reading.title, note: '4 PM' },
  weather: { fetchedAt: capturedAt, alerts: [{ headline: 'Expired warning', event: 'Snow', severity: 'Moderate', description: '' }],
    currentTempF: 28, conditions: 'Snow', wind: 'Calm', highF: 30, lowF: 20, todayPrecipPct: 60, tonightPrecipPct: 0,
    todaySummary: '', tonightSummary: '', tomorrowSummary: '', hourly: [], periods: [] },
  weatherCallout: { summaryLine: '', lookaheadLine: '' },
  river: { siteName: '', siteCode: '', dischargeCfs: null, gageHeightFt: null, waterTempF: null,
    statusLabel: '', anglerNote: '', observedAt: null },
  seasonalSpotlight: { headline: 'Yesterday’s snow', windowId: 'winter_hearth', metric: '', kicker: '', body: '' },
  routingMeta: { decisionProvider: 'parallel', chronicleIssue: '' },
};

describe('current edition order', () => {
  it('uses only an unambiguous source with a confirmed past end day', () => {
    const end = (events: WhatsOnEvent[], link = url) => expiredEventDay(link, events, '2026-12-27');
    expect(end([reading])).toBe('2026-12-26');
    expect(end([{ ...reading, endDate: '2026-12-27' }])).toBeUndefined();
    expect(end([{ ...reading, status: 'pending' }])).toBeUndefined();
    expect(end([reading, { ...reading, date: '2027-01-01' }])).toBeUndefined();
    for (const link of ['https://cornwalllibrary.org/events/', 'https://cornwallchronicle.org/issue.pdf']) {
      expect(end([{ ...reading, url: link }], link)).toBeUndefined();
    }
  });

  it('moves the next story up after Cornwall midnight without changing the printed anchors', () => {
    const before = new Date('2026-12-27T04:59:59Z');
    expect(currentDisplayOrder(readings, capturedAt, undefined, [reading], before)).toBeUndefined();
    const order = currentDisplayOrder(readings, capturedAt, undefined, [reading], now);
    const projected = applyDisplayOrder({ edition }, readings, order).edition;
    expect(storyPath(projected)).toBe('/whats-on#' + storyAnchor(capturedAt, 1));
    expect(storyPath(edition)).toBe('/whats-on#' + storyAnchor(capturedAt));
    expect(readings[0].stories[0].headline).toBe(reading.title);
  });

  it('falls back after 48 hours, preserving only promotions that have not expired', () => {
    const later = new Date('2026-12-29T15:00:00Z');
    const prior = storyAnchor(archive, 1), brief = storyAnchor(capturedAt, 1);
    expect(currentDisplayOrder(readings, capturedAt, undefined, [], later)).toEqual([]);
    expect(currentDisplayOrder(readings, capturedAt, [prior, brief], [], later)).toEqual([prior]);
    expect(currentDisplayOrder(readings, capturedAt, undefined, [reading], later,
      new Set([storyAnchor(capturedAt), brief]))).toEqual([brief]);
  });
});

describe('e-ink calendar rollover', () => {
  it('keeps today’s edition intact and discards stale notices when the day changes', () => {
    expect(currentSign(edition, [walk], new Date(capturedAt))).toBe(edition);
    const copy = currentSign(edition, [reading, walk], now);
    expect(copy.almanac.dateIso).toBe('2026-12-27');
    expect(copy.generatedAt).toBe(capturedAt);
    expect(copy.alertBanner).toBeNull();
    expect(copy.almanacFeature.title).toBe(walk.title);
    expect(copy.seasonalSpotlight.headline).toContain('daylight');
    expect(edition.almanacFeature.title).toBe(reading.title);
  });

  it('uses the next approved outing as the calendar lead and keeps the QR pointed at the calendar', () => {
    const calendar = applyDisplayOrder({ edition }, readings, []).edition;
    const copy = currentSign(calendar, [reading, { ...walk, date: '2026-12-27', time: '9 AM' },
      { ...walk, date: '2026-12-28', excludeFromTrmnl: true }, { ...walk, status: 'hidden' }, walk], now);
    expect(copy.upcomingEvents).toEqual([{ title: walk.title, whenLabel: 'SAT JAN 2', whereAndTime: 'Cooley Preserve · 10 AM' }]);
    expect(copy.leadStory.headline).toBe(walk.title);
    expect(storyPath(copy)).toBe('/whats-on#calendar');
    const empty = currentSign(calendar, [{ ...reading, date: '2027-03-02', source: 'chronicle', time: 'TBA', location: 'Cornwall, CT' }], now);
    expect(empty.upcomingEvents[0].whenLabel).toBe('CALENDAR');
    expect(storyPath(empty)).toBe('/whats-on#calendar');
  });
});
