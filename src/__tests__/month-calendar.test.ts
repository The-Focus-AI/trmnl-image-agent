import { describe, expect, it } from 'vitest';
import { CALENDAR_SCRIPT } from '../render/month-calendar.js';

// Run the browser script against a small DOM stand-in. Check the month,
// agenda and visible cards together, including the hash transition.
function calendar(dates: string[], hash = '#calendar') {
  const listeners = new Map<string, (event?: unknown) => void>();
  const element = () => ({
    hidden: false, textContent: '', value: '', dataset: {},
    classList: { add() {}, toggle() {} },
    addEventListener: (name: string, fn: () => void) => listeners.set(name, fn),
    append() {}, replaceChildren() {}, setAttribute() {}, hasAttribute: () => false,
    querySelector: () => element(),
    querySelectorAll: (selector: string) => selector === '.event-card' ? cards : [],
  });
  const cards = dates.map(entry => {
    const [date, endDate] = entry.split('/');
    return { ...element(), dataset: { date, endDate }, textContent: entry };
  });
  const nodes = new Map<string, ReturnType<typeof element>>();
  function getElementById(id: string) {
    if (!nodes.has(id)) nodes.set(id, element());
    return nodes.get(id)!;
  }
  const location = { hash };
  const document = { getElementById, createElement: element, createDocumentFragment: element };
  const run = new Function('document', 'location', 'window', 'TODAY_ISO',
    'WEEKEND_START', 'WEEKEND_END', 'NEXT_WEEK_START', 'NEXT_WEEK_END', CALENDAR_SCRIPT);
  run(document, location, element(), '2026-12-27');
  return {
    month: () => getElementById('month-title').textContent,
    agenda: () => getElementById('agenda-heading').textContent,
    visible: () => cards.filter(c => !c.hidden).map(c => c.textContent),
    click: (dataset: Record<string, string>, id = '') =>
      listeners.get('click')!({ target: { closest: () => ({ dataset, id }) } }),
    open: (hash: string) => { location.hash = hash; listeners.get('hashchange')!(); },
    search: (text: string) => { getElementById('whats-on-search').value = text; listeners.get('input')!(); },
  };
}

describe('Calendar month on entry', () => {
  it('finds the first remaining month across New Year regardless of pinned order', () => {
    const view = calendar(['2027-03-02', '2026-12-26', '2027-01-02']);
    expect(view.month()).toBe('January 2027');
    expect(view.agenda()).toBe('January events');
    expect(view.visible()).toEqual(['2027-01-02']);
    view.click({ move: '-1' });
    expect(view.month()).toBe('December 2026');
    expect(view.visible()).toEqual([]);
    view.click({ move: '1' });
    view.click({}, 'month-today');
    expect(view.month()).toBe('December 2026');
    expect(view.agenda()).toBe('Sun, Dec 27');
  });

  it('respects filters on month entry and preserves an explicit month when filtering', () => {
    const view = calendar(['2027-01-02', '2027-03-02'], '');
    expect(view.visible()).toHaveLength(2);
    view.open('#calendar');
    expect(view.month()).toBe('January 2027');
    view.search('2027-03');
    expect(view.month()).toBe('January 2027');
    expect(view.visible()).toEqual([]);
    view.click({ mode: 'list' });
    expect(view.visible()).toEqual(['2027-03-02']);
    view.click({ mode: 'month' });
    expect(view.month()).toBe('March 2027');
    view.open('#weather');
    view.search('');
    view.open('#calendar');
    expect(view.month()).toBe('January 2027');
  });

  it('keeps the current month for ongoing or remaining events, and for an empty calendar', () => {
    for (const day of ['2026-12-27', '2026-12-28', '2026-12-24/2026-12-29']) {
      const view = calendar(['2027-01-03', day]);
      expect(view.month()).toBe('December 2026');
      expect(view.visible()).toEqual([day]);
    }
    expect(calendar(['EVERY MON', '2026-12-26']).month()).toBe('December 2026');
    expect(calendar([]).month()).toBe('December 2026');
  });
});
