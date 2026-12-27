// Keep the public calendar inclusive while reserving the storefront for
// gatherings and public hearings. This also handles older Chronicle digests.
export function isRoutineMeeting(title: string) {
  return !/\b(public hearing|annual town meeting)\b/i.test(title) &&
    /\b(zba|p\s*&\s*z|selectmen|planning (?:and|&) zoning|zoning board of appeals|inlands? wetlands?|board of (?:finance|education)|(?:board|committee|commission|agency) meeting)\b/i.test(title);
}

// A range may use a single suffix ("4–5 pm") or repeat it at both ends.
export function eventTime(text: string) {
  const clock = /^([01]?\d|2[0-3]):([0-5]\d)(?:\s*[-–]\s*(?:[01]?\d|2[0-3]):[0-5]\d)?$/.exec(text.trim());
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  const time = /\b(noon|midnight)|(\b1[0-2]|\b0?[1-9])(?::([0-5]\d))?(?:\s*[-–]\s*\d{1,2}(?::\d{2})?)?\s*([ap])\.?m\b/i.exec(text);
  if (!time) return;
  if (time[1]) return time[1].toLowerCase() === 'noon' ? 720 : 0;
  return (Number(time[2]) % 12 + (time[4].toLowerCase() === 'p' ? 12 : 0)) * 60 + Number(time[3] || 0);
}

// Town listings often append the venue to the title. A display abbreviation
// should not make the same event look like a second session.
export function eventTitle(event: { title: string; location: string }) {
  const [title, venue] = event.title.split(/\s+[-–—]\s+/, 2);
  if (venue && (event.location.toLowerCase().includes(venue.toLowerCase()) ||
      (/^CCS\b/.test(venue) && event.location.startsWith('Cornwall Consolidated School')))) return title;
  return event.title.replace(/\s+[–—]\s+/g, ', ');
}

interface Listing {
  date: string;
  time: string;
  title: string;
  location: string;
  source: string;
  sourceLabel: string;
  url?: string;
  editedByHuman?: boolean;
  pinToTrmnl?: boolean;
}

// The town and the organizer may put the venue in different parts of a title.
// Keep repeat sessions separate, even on the same day.
export function sameSession(a: Listing, b: Listing): boolean {
  if (a.date !== b.date) return false;
  const start = eventTime(a.time);
  if (start === undefined || start !== eventTime(b.time)) return false;
  const key = (s: string) => s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const venue = key(a.location.split(',')[0]);
  if (!venue || venue !== key(b.location.split(',')[0])) return false;
  const name = (row: Listing) => {
    const title = key(eventTitle(row));
    const suffix = ' at ' + venue;
    return title.endsWith(suffix) ? title.slice(0, -suffix.length) : title;
  };
  return name(a) === name(b);
}

// A dated brief and the printed grid can both describe one gathering.
// Match only inside one issue. Preserve editor changes and distinct sessions.
export function distinctListings<T extends Listing>(rows: T[]): T[] {
  const byIssue = new Map<string, T[]>();
  const keep = new Set<T>();
  const key = (ev: T) => eventTitle(ev).toLowerCase()
    .replace(/\s+on\s+[a-z]{3,9}\.?\s+\d{1,2}(?: and \d{1,2})?$/, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
  const order = (ev: T) => Number(eventTime(ev.time) !== undefined) * 1000 + key(ev).length;
  for (const ev of rows) {
    if (ev.source !== 'chronicle' || ev.editedByHuman || ev.pinToTrmnl) {
      keep.add(ev);
      continue;
    }
    const issue = ev.date + '|' + (ev.url || ev.sourceLabel);
    if (!byIssue.has(issue)) byIssue.set(issue, []);
    byIssue.get(issue)!.push(ev);
  }
  for (const group of byIssue.values()) {
    const chosen: T[] = [];
    for (const ev of group.sort((a,b) => order(b) - order(a))) {
      const name = key(ev);
      const repeat = chosen.some(other => {
        const a = eventTime(ev.time), b = eventTime(other.time);
        if (a !== undefined && b !== undefined && a !== b) return false;
        if (ev.location !== other.location && ev.location !== 'Cornwall, CT') return false;
        const full = key(other);
        if (name === full) return true;
        if (a === undefined && b !== undefined) {
          return name === full + ' at ' + other.location.toLowerCase();
        }
        return name.includes(' ') && (' ' + full + ' ').includes(' ' + name + ' ');
      });
      if (!repeat) {
        keep.add(ev);
        chosen.push(ev);
      }
    }
  }
  return rows.filter(ev => keep.has(ev));
}
