import { cornwallBounds, isCornwallPoint } from './cornwall.mjs';

const localDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' });
const dayLabel = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'long' });

// Request only public evidence needed for filtering and attribution. No user
// profiles, free-text descriptions, addresses or image downloads in Bronze.
const fields = [
  'id', 'observed_on', 'quality_grade', 'captive', 'geoprivacy', 'taxon_geoprivacy',
  'obscured', 'geojson', 'public_positional_accuracy', 'taxon.threatened', 'taxon.name',
  'taxon.preferred_common_name', 'photos.id', 'sounds.id',
].join(',');

function publicObservation(row) {
  if (row?.quality_grade !== 'research' || row.captive !== false
    || row.obscured !== false || row.taxon?.threatened !== false) return false;
  // iNaturalist represents open geoprivacy as null in the API.
  if (![null, 'open'].includes(row.geoprivacy) || ![null, 'open'].includes(row.taxon_geoprivacy)) return false;
  const point = row.geojson?.coordinates;
  const accuracy = row.public_positional_accuracy;
  return row.geojson?.type === 'Point' && Array.isArray(point) && isCornwallPoint(point[0], point[1])
    && Number.isFinite(accuracy) && accuracy >= 0 && accuracy <= 1000;
}

export async function inaturalist({ get, now, warn }) {
  const d2 = localDay.format(now);
  const d1 = new Date(Date.parse(d2) - 29 * 86_400_000).toISOString().slice(0, 10);
  const query = new URLSearchParams({
    ...cornwallBounds, d1, d2, quality_grade: 'research', captive: 'false',
    geoprivacy: 'open', taxon_geoprivacy: 'open', order_by: 'observed_on', order: 'desc',
    per_page: '200', fields,
  });
  const response = await get(`https://api.inaturalist.org/v2/observations?${query}`);
  const data = await response.json().catch(() => null);
  if (!Array.isArray(data?.results)) throw new Error('Invalid iNaturalist observations response');
  if (data.total_results > data.results.length) warn?.('Only the latest page of iNaturalist observations was checked');
  const notes = new Map();
  for (const row of data.results) {
    if (!publicObservation(row) || !Number.isSafeInteger(row.id) || row.id < 1) continue;
    const date = row.observed_on;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < d1 || date > d2
      || !Number.isFinite(Date.parse(date)) || !new Date(date).toISOString().startsWith(date)) continue;
    if (typeof row.taxon.name !== 'string' || !row.taxon.name.trim()) continue;
    const species = row.taxon.name.trim();
    const common = row.taxon.preferred_common_name;
    const name = typeof common === 'string' && common.trim() || species;
    const evidence = row.photos?.length ? ' with a photo' : row.sounds?.length ? ' with an audio recording' : '';
    notes.set(row.id, {
      id: String(row.id), date, title: name[0].toUpperCase() + name.slice(1), species,
      text: `On ${dayLabel.format(Date.parse(date))}, an observer documented ${species} in Cornwall${evidence}.`,
      url: `https://www.inaturalist.org/observations/${row.id}`, place: 'Cornwall',
    });
  }
  return [...notes.values()];
}
