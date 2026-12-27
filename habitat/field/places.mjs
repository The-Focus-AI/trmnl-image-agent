const mountain = 'https://www.mohawkmtn.com/snow-report/';
const trustSite = 'https://cornwallconservationtrust.org';
const localDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' });
const sentences = new Intl.Segmenter('en', { granularity: 'sentence' });

function validDay(date) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date))
    && new Date(date).toISOString().startsWith(date);
}

// The page computes the totals in JavaScript. Use the Open column of each
// row, ignoring adjacent snowmaking, night skiing and grooming markers.
function openCounts(html, type) {
  const rows = html.split(new RegExp(`<div class="${type} clearfix">`, 'i')).slice(1);
  let open = 0;
  for (const row of rows) {
    const cell = row.split('<div class="cell">')[3]?.split('</div>')[0].trim();
    if (cell === 'Yes' || cell?.includes(`img-${type}-open`)) open++;
    else if (cell !== 'No') throw new Error(`Unrecognized Mohawk ${type} status`);
  }
  if (!rows.length) throw new Error(`Missing Mohawk ${type} table`);
  return [open, rows.length];
}

export async function mohawk({ get, now }) {
  const response = await get(mountain);
  const html = (await response.text()).split('id="snow-report-updated-wrapper"')[1] ?? '';
  const label = html.match(/<h5>\s*Date\s*<span>([A-Za-z]+ \d{1,2}, \d{4})<\/span>/)?.[1];
  const stamp = Date.parse(`${label} 00:00 UTC`);
  if (!Number.isFinite(stamp)) throw new Error('Missing Mohawk snow report date');
  const date = new Date(stamp).toISOString().slice(0, 10);
  if (date > localDay.format(now)) throw new Error('Future Mohawk snow report date');
  const [trailsOpen, trailsTotal] = openCounts(html, 'trail');
  const [liftsOpen, liftsTotal] = openCounts(html, 'lift');
  return [{
    id: date, date, title: 'Mohawk Mountain snow report', place: 'Mohawk Mountain', url: mountain,
    text: `On ${label}, the mountain listed ${trailsOpen} of ${trailsTotal} trails and ${liftsOpen} of ${liftsTotal} lifts as open.`,
    trailsOpen, trailsTotal, liftsOpen, liftsTotal,
  }];
}

function plain(value = '') {
  const entities = { amp: '&', apos: "'", quot: '"', nbsp: ' ' };
  return value.replace(/<[^>]*>/g, ' ')
    .replace(/&(amp|apos|quot|nbsp|#\d{1,6});/g, (_, name) => entities[name] ?? String.fromCodePoint(Number(name.slice(1))))
    .replace(/\s+/g, ' ').replace(/ +([.,])/g, '$1').trim();
}

async function trustNews(get, now) {
  const response = await get(`${trustSite}/wp-json/wp/v2/posts?per_page=10&_fields=id,date,link,title,content`);
  const posts = await response.json();
  const notes = [];
  for (const post of posts) {
    const date = post.date?.slice(0, 10);
    if (!validDay(date) || date > localDay.format(now) || !post.link?.startsWith(`${trustSite}/`)) continue;
    const title = plain(post.title?.rendered);
    if (!/\b(trails?|preserves?|conserved|habitat|wildlife|birds?|species|invasive|forest|ridgeline|wetlands?)\b/i.test(title)
      || /\b(presentation|watch|grants?|fundraiser|register|contest)\b/i.test(title)) continue;
    const text = Array.from(sentences.segment(plain(post.content?.rendered)), ({ segment }) => segment.trim())
      .find(sentence => sentence.length <= 270 && sentence.endsWith('.'));
    if (text) notes.push({ id: `post-${post.id}`, date, title, text, url: post.link, feed: response.url, place: 'Cornwall' });
  }
  return notes;
}

async function trustOutings(get, now) {
  const response = await get(`${trustSite}/wp-json/tribe/events/v1/events`);
  const { events } = await response.json();
  const notes = [];
  for (const event of events) {
    const title = plain(event.title);
    if (event.status !== 'publish' || event.hide_from_listings || !event.url?.startsWith(`${trustSite}/event/`)) continue;
    if (!/\b(walks?|hikes?|trails?|preserve|birding|paddle|snowshoe|wildlife)\b/i.test(title)
      || /\b(cancelled|canceled|postponed|fundraiser)\b/i.test(title)) continue;
    const start = Date.parse(`${event.utc_start_date?.replace(' ', 'T')}Z`);
    if (!Number.isFinite(start) || start <= now.getTime()) continue;
    const date = localDay.format(start);
    const time = new Date(start).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' });
    const meeting = plain(event.description).match(/\bMeet (?:at|by|in|near|on) [^.?!]{1,130}\./i)?.[0];
    const text = [event.all_day ? 'Scheduled for the full day.' : `Scheduled for ${time}.`, meeting].filter(Boolean).join(' ');
    notes.push({ id: `event-${event.id}`, date, title, text, url: event.url, feed: response.url,
      place: plain(event.venue?.venue) || 'Cornwall', scheduled: true, startsAt: new Date(start).toISOString() });
  }
  return notes;
}

export async function trust({ get, now, warn }) {
  const results = await Promise.allSettled([trustNews(get, now), trustOutings(get, now)]);
  if (results.every(result => result.status === 'rejected')) throw new Error('Trust news and outings could not be read');
  if (results[0].status === 'rejected') warn?.('Trust news could not be read');
  if (results[1].status === 'rejected') warn?.('Trust outings could not be read');
  return results.flatMap(result => result.value ?? []);
}
