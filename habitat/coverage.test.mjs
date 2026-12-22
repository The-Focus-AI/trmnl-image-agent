import { describe, it, expect } from 'vitest';
import { groupCoverage, placementsFrom, evaluate, selectStories, briefId, originalSources, linkedReadings } from './coverage.mjs';

const pdf = 'https://example.org/issue.pdf';
const town = 'https://www.cornwallct.gov/Calendar.aspx?EID=';
const story = (headline, deck = '', url = pdf) => ({ headline, deck, paragraphs: [], source: { label: 'Source', url } });
const entry = (...stories) => ({ timestamp: '2026-12-20T14:00:00Z', stories });
const print = (...stories) => ({ leadStory: stories[0], dispatches: stories.slice(1) });
const parade = story('Annual winter parade returns Sunday', 'December 20 at 6 PM', town + '482');
const second = story('Parade returns to Main Street', 'Dec 20 at 6:00 p.m.', town + '482');
const fair = story('Local vendor fair opens at Town Hall', 'December 20 at 5 PM');
const prior = placementsFrom([{ ...entry(parade), timestamp: '2026-12-19T15:00:00Z' }]);

describe('Habitat original sources', () => {
  const listing = 'https://library.example/events/';
  const event = { id: '123', status: 'approved', title: 'Boxing Day Reading', url: 'https://library.example/event/dec26/' };
  const item = story('Meeting House schedules Boxing Day Reading', 'Saturday afternoon', listing);
  const excerpt = `[${event.title}](${event.url})`;
  const observation = { id: 'events-1', url: listing, excerpt };

  it('resolves the exact approved link on its own QR placement without touching historical copy', () => {
    const [first, second] = placementsFrom([entry(item, item)]);
    const snapshot = {
      links: { [second.anchor]: observation.id },
      readings: [{ generatedAt: first.timestamp, stories: [item, item] }],
    };
    const result = linkedReadings(snapshot, originalSources([observation], [event]));
    expect(result[0].stories.map(s => s.source.url)).toEqual([listing, event.url]);
    expect(item.source.url).toBe(listing);
    const staged = { ...observation, text: excerpt, excerpt: undefined };
    expect(originalSources([staged], [event])(item, staged.id).url).toBe(event.url);
  });

  it('does not invent, cross-link, or override original citations', () => {
    const resolve = originalSources([observation], [event]);
    const unlinked = { ...item, source: undefined };
    expect(resolve(unlinked, 'unknown')).toBeUndefined();
    expect(resolve(unlinked, 'calendar:123').url).toBe(event.url);
    expect(resolve(parade, observation.id)).toEqual(parade.source);
    expect(originalSources([{ ...observation, excerpt: 'No link' }], [event])(item, observation.id)).toEqual(item.source);
    expect(originalSources([observation], [{ ...event, status: 'pending' }])(item, observation.id)).toEqual(item.source);
    const later = { ...event, id: '124', url: event.url + 'later/' };
    const ambiguous = { ...observation, excerpt: excerpt + ` [${later.title}](${later.url})` };
    expect(originalSources([ambiguous], [event, later])(item, observation.id)).toEqual(item.source);
  });
});

describe('newsroom coverage', () => {
  it('links revised headlines with a matching town ID and preserves both fragments', () => {
    const r = groupCoverage([...prior, ...placementsFrom([entry(second)])]);
    expect(r.groups).toHaveLength(1);
    expect(new Set(r.placements.map(p => p.anchor)).size).toBe(2);
    expect(r.placements.map(p => p.copy)).toEqual([parade, second]);
  });

  it('keeps unrelated briefs from one PDF separate and keys each observation by content', () => {
    const first = story('Library offers weekly tech help', 'Free computer lessons');
    expect(groupCoverage(placementsFrom([entry(first, fair)])).groups).toHaveLength(2);
    const brief = { headline: first.headline, detail: first.deck };
    expect(briefId(pdf, brief)).not.toBe(briefId(pdf, { ...brief, detail: 'Session moved' }));
  });

  it.each([
    story(parade.headline, 'December 20 at 7 PM', town + '482'),
    story(parade.headline, 'December 21 at 6 PM', town + '482'),
    story(parade.headline, parade.deck, town + '483'),
    story('Annual winter parade canceled', parade.deck, town + '482'),
  ])('flags a conflict for review without suppressing it', item => {
    const r = groupCoverage([...prior, ...placementsFrom([entry(item)])]);
    expect(r.groups).toHaveLength(2);
    expect(r.review).toHaveLength(1);
  });

  it('allows a recurring story after the matching window', () => {
    const later = { ...entry(parade), timestamp: '2027-01-20T14:00:00Z' };
    expect(groupCoverage([...prior, ...placementsFrom([later])]).groups).toHaveLength(2);
  });

  it('promotes a fresh brief, realigns its provenance, and holds other repeats', () => {
    const e = entry(second, fair, fair);
    const screen = print(...e.stories);
    const { held, kept } = selectStories(screen, e, ['one','two','three'], prior);
    expect(held).toHaveLength(2);
    expect(kept[0].record).toBe('two');
    expect(kept[0].anchor).toBe(placementsFrom([e])[0].anchor);
    expect(e.stories).toEqual([fair]);
    expect(screen.leadStory.headline).toBe(fair.headline);
  });

  it('preserves the lead under an urgent alert', () => {
    const screen = { ...print(second), alertBanner: 'School closure' };
    expect(selectStories(screen, entry(second), ['record'], prior).held).toHaveLength(0);
  });

  it('measures missed and false matches separately, excluding unlabelled live data', () => {
    const groups = [{id:'A', items:[{anchor:'a'},{anchor:'b'},{anchor:'c'},{anchor:'new'}]},
      {id:'B', items:[{anchor:'d'}]}];
    expect(evaluate(groups,[{anchors:['a','b','d']},{anchors:['c']}])).toMatchObject({
      placements: 4, pairs: 3, correct: 1, falseMatches: 2, missed: 2,
    });
  });
});
