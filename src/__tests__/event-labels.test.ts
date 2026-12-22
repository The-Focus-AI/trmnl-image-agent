import { describe, expect, it } from 'vitest';
import { normalizeEventLabel } from '../event-labels.js';

describe('normalizeEventLabel', () => {
  it.each(['THU DEC 18', 'Thu, Dec 18', 'Thursday, December 18'])(
    'corrects %s using the calendar date, even with multiple events on that date',
    (label) => {
      const dates = ['2026-12-17', '2026-12-18', '2026-12-18', '2026-12-19'];
      expect(normalizeEventLabel(label, dates)).toBe('FRI DEC 18');
    },
  );

  it('uses the actual year across New Year and handles leap days', () => {
    expect(normalizeEventLabel('SUN JAN 01', ['2026-12-31', '2027-01-01'])).toBe('FRI JAN 1');
    expect(normalizeEventLabel('Mon Feb 29', ['2024-02-29', '2025-02-29'])).toBe('THU FEB 29');
  });

  it('leaves an ambiguous or missing date alone', () => {
    const label = 'Thu, Dec 18';
    expect(normalizeEventLabel(label, ['2026-12-18', '2027-12-18'])).toBe(label);
    expect(normalizeEventLabel(label, ['2026-12-19', 'EVERY FRI'])).toBe(label);
    expect(normalizeEventLabel('SAT APR 31', ['2026-04-31'])).toBe('SAT APR 31');
  });

  it.each(['TODAY', 'TOMORROW', 'EVERY THU', 'DEC 18', 'BY DEC 18', 'THU DEC 18 AT 7 PM'])(
    'preserves other labels such as %s',
    (label) => {
      expect(normalizeEventLabel(label, ['2026-12-18'])).toBe(label);
    },
  );
});
