import { describe, expect, it } from 'vitest';
import { fieldPreview, renderFieldNotes, type FieldNote } from '../render/field-notes.js';
import { renderWhatsOnHtml, type WhatsOnEvent } from '../render/whats-on.js';
import { storyAnchor } from '../stories.js';

const now = new Date('2026-12-28T01:00:00Z'); // Sunday evening in Cornwall
const bird: FieldNote = {
  source: 'ebird', origin: 'direct', id: 'bird', day: '2026-12-27', title: 'Goldfinch',
  kind: 'sighting', url: 'https://ebird.org/checklist/S123', starts_at: '', place: 'Cornwall',
  subject: 'Spinus tristis', evidence: 'Two individuals.',
};
const walk: FieldNote = {
  ...bird, source: 'trust', id: 'walk', kind: 'outing', starts_at: '2027-01-02T15:00:00Z',
  day: '2027-01-02', title: 'Winter walk', place: 'Cooley Preserve', evidence: 'Meet at the trailhead.',
  url: 'https://cornwallconservationtrust.org/event/walk/',
};
const preview = (notes: FieldNote[], calendar: WhatsOnEvent[] = []) => fieldPreview(notes, calendar, now);

describe('Local Field Notes', () => {
  it('keeps one current observation per species and distinguishes the historical sample', () => {
    const records = [
      { ...bird, day: '2026-12-18', url: 'https://ebird.org/checklist/S122' },
      { ...bird, day: '2025-12-26', origin: 'archive' as const, url: 'https://www.gbif.org/occurrence/123' },
      bird,
    ];
    const page = renderFieldNotes(preview(records).fieldNotes, '2026-12-27');
    expect(page).toContain('Cornwall sightings · eBird');
    expect(page).toContain('eBird archive · 1 species · 2025');
    expect(page).toContain(bird.url);
    expect(page).not.toContain('S122');
    expect(page).toContain(records[1].url);
  });

  it('expires sightings on the local day even before another sync and labels past reports', () => {
    const results = preview([
      { ...bird, day: '2026-12-13' }, { ...bird, day: '2026-12-28' },
      { ...bird, source: 'inaturalist', day: '2026-11-27' }, { ...bird, url: 'javascript:alert(1)' },
      { ...bird, kind: 'snow', source: 'mohawk', day: '2026-12-18', title: 'Snow & <wind>' },
    ]);
    expect(results.fieldNotes).toHaveLength(1);
    const page = renderFieldNotes(results.fieldNotes, '2026-12-27');
    expect(page).toContain('Past snow report');
    expect(page).toContain('Snow &amp; &lt;wind&gt;');
    expect(renderFieldNotes([], '2026-12-27')).toBe('');
  });

  it('shows future Trust outings once and respects hidden calendar entries and start times', () => {
    const { events } = preview([walk]);
    expect(events).toMatchObject([{ source: 'field', date: walk.day, time: '10:00 AM', url: walk.url }]);
    expect(preview([walk], events).events).toHaveLength(1);
    expect(preview([walk], [{ ...events[0], status: 'hidden' }])).toEqual({ fieldNotes: [], events: [] });
    expect(fieldPreview([walk], [], new Date(walk.starts_at))).toEqual({ fieldNotes: [], events: [] });
  });

  it('keeps an old QR source accessible with a past-event notice', () => {
    const generatedAt = '2026-12-20T15:04:28.478Z';
    const url = 'https://cornwalllibrary.org/event/boxing-day-reading-2026/';
    const events = [{ ...preview([walk]).events[0], title: 'Boxing Day Reading', date: '2026-12-26', url }];
    const stories = [{ headline: 'Boxing Day Reading', deck: 'Dec 26', paragraphs: [], source: { label: 'Library', url } }];
    const page = renderWhatsOnHtml({ fullView: null, generatedAt, events, readings: [{ generatedAt, stories }], nowIso: now.toISOString() });
    const story = page.split('id="' + storyAnchor(generatedAt) + '"')[1].split('</article>')[0];
    expect(story).toContain('This event has passed.');
    expect(story).toContain('href="#calendar"');
    expect(story).toContain(url);
  });
});
