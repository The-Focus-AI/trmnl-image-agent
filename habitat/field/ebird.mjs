import { cornwallBounds, isCornwallPoint } from './cornwall.mjs';

// Cornell Lab of Ornithology, EOD – eBird Observation Dataset (CC BY 4.0).
// https://www.gbif.org/dataset/4fa7b334-ce0d-4e88-aaae-2e0c138d049e
const eod = '4fa7b334-ce0d-4e88-aaae-2e0c138d049e';
const localDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' });
const displayDay = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });

function dayOffset(day, offset) {
  const date = new Date(day);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

async function readSource(get, url, options) {
  try {
    const response = await get(url, options);
    return await response.json();
  } catch (error) {
    const status = Number.isInteger(error?.status) ? error.status : undefined;
    const source = options ? 'observations' : 'archive';
    const detail = status ? ` (HTTP ${status})` : '';
    throw Object.assign(new Error(`Unable to read eBird ${source}${detail}`), { status });
  }
}

// Only publish the town. The upstream response may include observers, addresses
// and precise coordinates, which are never copied into the public notes.
function notesFor(rows, from, to, archival) {
  const latest = new Map();
  for (const row of rows) {
    const date = archival ? row?.eventDate : row?.obsDt?.slice(0, 10);
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || date < from || date > to ||
        !Number.isFinite(Date.parse(date)) || dayOffset(date, 0) !== date) continue;
    if (archival) {
      if (row.datasetKey !== eod || !/^OBS\d+$/.test(row.catalogNumber) || !/^\d+$/.test(row.gbifID)
          || !['DETECTED', 'PRESENT'].includes(row.occurrenceStatus) || row.iucnRedListCategory !== 'LC'
          || row.informationWithheld || row.dataGeneralizations
          || !isCornwallPoint(row.decimalLongitude, row.decimalLatitude)) continue;
    } else if (row.obsValid !== true || row.locationPrivate !== false || row.sensitive
        || !/^S\d+$/.test(row.subId) || !/^[a-z0-9]+$/.test(row.speciesCode ?? '')
        || !isCornwallPoint(row.lng, row.lat)) continue;

    const id = archival ? row.catalogNumber : `${row.subId}-${row.speciesCode}`;
    const species = archival ? row.species : row.sciName;
    const title = archival ? row.vernacularName : row.comName;
    if (!species || !title) continue;
    const prior = latest.get(species);
    if (prior && (prior.date > date || (prior.date === date && prior.id <= id))) continue;
    const count = archival ? row.individualCount : row.howMany;
    const report = Number.isSafeInteger(count) && count > 0
      ? `${count} ${count === 1 ? 'individual' : 'individuals'}` : 'this species';
    const credit = archival ? 'eBird via GBIF' : 'eBird.org';
    latest.set(species, {
      id, date, title, species, place: 'Cornwall',
      text: `A Cornwall checklist recorded ${report} on ${displayDay.format(new Date(date))} (${credit}).`,
      url: archival ? `https://www.gbif.org/occurrence/${row.gbifID}` : `https://ebird.org/checklist/${row.subId}`,
      ...(archival && { archival: true }),
    });
  }
  return [...latest.values()].sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}

export async function ebird({ get, now, apiKey = process.env.EBIRD_API_KEY }) {
  const today = localDay.format(now);
  if (apiKey) {
    const query = new URLSearchParams({
      lat: '41.85', lng: '-73.33', dist: '11', back: '14',
      hotspot: 'true', includeProvisional: 'false', cat: 'species',
    });
    const records = await readSource(get, `https://api.ebird.org/v2/data/obs/geo/recent?${query}`,
      { headers: { 'X-eBirdApiToken': apiKey }, redirect: 'error' });
    if (!Array.isArray(records)) throw new Error('Unexpected eBird observations format');
    return notesFor(records, dayOffset(today, -13), today, false);
  }

  // GBIF publishes an annual snapshot. Look at this week in an earlier year,
  // falling back one more year if the latest snapshot has not arrived yet.
  const { swlat, swlng, nelat, nelng } = cornwallBounds;
  for (const yearsAgo of [1, 2]) {
    const end = new Date(today);
    end.setUTCFullYear(end.getUTCFullYear() - yearsAgo);
    const to = end.toISOString().slice(0, 10);
    const from = dayOffset(to, -6);
    const query = new URLSearchParams({
      dataset_key: eod, decimalLatitude: `${swlat},${nelat}`, decimalLongitude: `${swlng},${nelng}`,
      eventDate: `${from},${to}`, limit: '200',
    });
    const data = await readSource(get, `https://api.gbif.org/v1/occurrence/search?${query}`);
    if (!Array.isArray(data?.results)) throw new Error('Unexpected eBird archive format');
    const notes = notesFor(data.results, from, to, true);
    if (notes.length) return notes;
  }
  return [];
}
