import { sourceLink } from '../stories.js';
import { sameSession } from '../calendar/listings.js';
import { escapeHtml as esc } from './svg.js';
import type { WhatsOnEvent } from './whats-on.js';

// Only these fields from the verified graph projection are reader-facing.
export interface FieldNote {
  id: string;
  source: 'inaturalist' | 'ebird' | 'trust' | 'mohawk';
  kind: 'sighting' | 'snow' | 'outing' | 'conservation';
  day: string;
  starts_at: string;
  origin: 'direct' | 'archive';
  title: string;
  place: string;
  subject: string;
  url: string;
  evidence: string;
}

const trust = 'Cornwall Conservation Trust';
const localDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' });
const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });
const label = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
const date = (day: string) => `<time datetime="${esc(day)}">${label.format(new Date(day))}</time>`;
const link = (n: FieldNote, text: string) => `<a href="${esc(n.url)}" rel="noopener noreferrer">${esc(text)} ↗</a>`;

// The reader can include verified outings without writing to the editorial
// calendar. Any matching calendar decision (including a hidden row) wins.
export function fieldPreview(notes: FieldNote[], calendar: WhatsOnEvent[], now: Date) {
  const events = calendar.filter(e => e.status === 'approved');
  const today = localDay.format(now);
  const visible = notes.filter(n => {
    if (!sourceLink('', n.url) || !/^\d{4}-\d\d-\d\d$/.test(n.day) || !Number.isFinite(Date.parse(n.day))) return false;
    if (n.kind === 'sighting' && n.origin !== 'archive') {
      const age = (Date.parse(today) - Date.parse(n.day)) / 86400000;
      return age >= 0 && age < (n.source === 'ebird' ? 14 : 30);
    }
    if (n.kind !== 'outing') return n.day <= today;
    const start = Date.parse(n.starts_at);
    if (n.source !== 'trust' || !(start > now.getTime())) return false;
    const outing: WhatsOnEvent = { id: n.id, source: 'field', sourceLabel: trust, status: 'approved', category: 'outdoors',
      date: n.day, time: clock.format(start), title: n.title, location: n.place, url: n.url, summary: n.evidence };
    const existing = calendar.find(e => e.url === n.url || sameSession(e, outing));
    if (existing) return existing.status === 'approved' && existing.date === n.day;
    events.push(outing);
    return true;
  });
  return { events, fieldNotes: visible.sort((a, b) => b.day.localeCompare(a.day)) };
}

function sightings(notes: FieldNote[], source: FieldNote['source'], archive = false): string {
  const taxa = new Map<string, FieldNote>();
  for (const note of notes) {
    if (note.source !== source || note.kind !== 'sighting' || (note.origin === 'archive') !== archive) continue;
    if (!taxa.has(note.subject)) taxa.set(note.subject, note);
  }
  if (!taxa.size) return '';
  const rows = [...taxa.values()];
  const publisher = source === 'ebird' ? 'eBird' : 'iNaturalist';
  const title = archive ? 'eBird archive · ' + taxa.size + ' species' : 'Cornwall sightings · ' + publisher;
  const species = rows.map(n => `<li>${link(n, n.title)} ${date(n.day)}</li>`).join('');
  const list = `<ul>${species}</ul>`;
  if (archive) return `<details class="field-row"><summary>${title} · ${esc(rows[0].day.slice(0, 4))}</summary>
    <p>Cornell Lab of Ornithology · <a href="https://www.gbif.org/dataset/4fa7b334-ce0d-4e88-aaae-2e0c138d049e">eBird via GBIF ↗</a> · CC BY 4.0</p>${list}</details>`;
  return `<article class="field-row"><h3>${title}</h3>${list}</article>`;
}

export function renderFieldNotes(notes: FieldNote[], today: string) {
  if (!notes.length) return '';
  const reports = notes.filter(n => n.kind !== 'sighting').map(n => {
    const source = n.kind === 'snow' ? 'Mohawk Mountain' : trust;
    const status = n.kind === 'outing' ? 'Coming up' : n.kind === 'snow'
      ? n.day === today ? 'Snow report' : 'Past snow report' : 'Conservation';
    const content = `<h3>${esc(n.title)}</h3><p>${esc(n.evidence)}</p>${link(n, source)}`;
    const stamp = `${status} · ${date(n.day)}`;
    if (n.kind === 'conservation' && Date.parse(today) - Date.parse(n.day) >= 30 * 86400000) {
      return `<details class="field-row"><summary>Trust archive · ${date(n.day)} · ${esc(n.title)}</summary>
        <p>${esc(n.evidence)}</p>${link(n, source)}</details>`;
    }
    return `<article class="field-row"><div class="field-date">${stamp}</div>${content}</article>`;
  });
  return `<section id="field-notes" aria-label="Field notes"><h2 class="ledger-section-title">Field notes</h2>
    ${sightings(notes, 'inaturalist')}${sightings(notes, 'ebird')}
    ${reports.join('')}${sightings(notes, 'ebird', true)}
  </section>`;
}
