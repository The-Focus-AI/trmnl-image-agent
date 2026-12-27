import { describe, expect, it, vi } from 'vitest';
import { ebird } from './ebird.mjs';

const now = new Date('2026-12-28T01:00:00Z'); // Dec 27 in Cornwall
const sighting = {
  obsDt: '2026-12-27 13:02', obsValid: true, locationPrivate: false,
  lat: 41.8456, lng: -73.3284, locName: 'Omitted locality',
  subId: 'S102', speciesCode: 'blujay', comName: 'Blue Jay', sciName: 'Cyanocitta cristata', howMany: 3,
};
const archive = {
  datasetKey: '4fa7b334-ce0d-4e88-aaae-2e0c138d049e', eventDate: '2025-12-27',
  decimalLatitude: 41.8456, decimalLongitude: -73.3284, recordedBy: 'Omitted observer',
  vernacularName: 'Blue Jay', species: 'Cyanocitta cristata', catalogNumber: 'OBS12', gbifID: '110',
  occurrenceStatus: 'DETECTED', iucnRedListCategory: 'LC', individualCount: 1,
};

describe('Cornwall eBird field notes', () => {
  it('requests public hotspots with a header, keeps the latest valid local sighting and omits location details', async () => {
    const get = vi.fn(async () => Response.json([
      sighting, { ...sighting, obsDt: '2026-12-20', subId: 'S101' },
      ...[{ lng: -73.4 }, { locationPrivate: true }, { obsValid: false }, { sensitive: true },
        { obsDt: '2026-12-28' }, { obsDt: '2026-12-12' }, { subId: 'untrusted' }]
        .map((extra, n) => ({ ...sighting, sciName: `excluded ${n}`, ...extra })),
    ]));
    const result = await ebird({ get, now, apiKey: 'test-value' });
    expect(get).toHaveBeenCalledTimes(1);
    const [[url, options]] = get.mock.calls;
    expect(url).toMatch(/^https:\/\/api\.ebird\.org\/v2\/data\/obs\/geo\/recent\?/);
    expect(new URL(url).searchParams.get('hotspot')).toBe('true');
    expect(url).not.toContain('test-value');
    expect(options.headers['X-eBirdApiToken']).toBe('test-value');
    expect(result).toEqual([{
      id: 'S102-blujay', date: '2026-12-27', title: 'Blue Jay', species: sighting.sciName, place: 'Cornwall',
      url: 'https://ebird.org/checklist/S102', text: expect.stringContaining('3 individuals'),
    }]);
  });

  it('uses dated, attributed archive entries when a key is absent and filters by source, town and sensitivity', async () => {
    const get = vi.fn(async () => Response.json({ results: [
      archive, { ...archive, catalogNumber: 'OBS11', eventDate: '2025-12-23' },
      ...[{ decimalLongitude: -73.4 }, { datasetKey: 'other' }, { informationWithheld: 'sensitive' },
        { occurrenceStatus: 'ABSENT' }, { iucnRedListCategory: 'EN' }, { eventDate: '2025-12-01' }]
        .map((extra, n) => ({ ...archive, species: `excluded ${n}`, ...extra })),
    ] }));
    const result = await ebird({ get, now, apiKey: '' });
    expect(get).toHaveBeenCalledTimes(1);
    const url = new URL(get.mock.calls[0][0]);
    expect(url.hostname).toBe('api.gbif.org');
    expect(url.searchParams.get('dataset_key')).toBe(archive.datasetKey);
    expect(url.searchParams.get('eventDate')).toBe('2025-12-21,2025-12-27');
    expect(result).toEqual([{
      id: 'OBS12', date: '2025-12-27', archival: true, title: 'Blue Jay', species: archive.species,
      place: 'Cornwall', url: 'https://www.gbif.org/occurrence/110',
      text: expect.stringContaining('1 individual on December 27, 2025 (eBird via GBIF)'),
    }]);
  });

  it('looks back at most two years if the annual archive is incomplete', async () => {
    const get = vi.fn(async () => Response.json({ results: [] }));
    expect(await ebird({ get, now, apiKey: '' })).toEqual([]);
    expect(get).toHaveBeenCalledTimes(2);
    expect(new URL(get.mock.calls[1][0]).searchParams.get('eventDate')).toBe('2024-12-21,2024-12-27');
  });

  it('keeps failed API requests distinct from empty sightings and exposes no upstream details', async () => {
    const get = vi.fn().mockRejectedValueOnce(Object.assign(new Error('sensitive'), { status: 403 }))
      .mockResolvedValueOnce(Response.json([]));
    await expect(ebird({ get, now, apiKey: 'test-value' })).rejects.toThrow(/^Unable to read eBird observations \(HTTP 403\)$/);
    expect(await ebird({ get, now, apiKey: 'test-value' })).toEqual([]);
    expect(get).toHaveBeenCalledTimes(2);
  });
});
