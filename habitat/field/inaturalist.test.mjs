import { describe, expect, it } from 'vitest';
import { cornwallBounds, isCornwallPoint } from './cornwall.mjs';
import { inaturalist } from './inaturalist.mjs';

const now = new Date('2026-12-28T02:30:00Z'); // Dec 27 in Cornwall
const fox = {
  id: 101, observed_on: '2026-12-02', quality_grade: 'research', captive: false,
  geoprivacy: null, taxon_geoprivacy: null, obscured: false,
  geojson: { type: 'Point', coordinates: [-73.33, 41.84] }, public_positional_accuracy: 8,
  taxon: { name: 'Urocyon cinereoargenteus', preferred_common_name: 'Gray Fox', threatened: false },
  photos: [{ id: 45 }], place_guess: 'Private residence', user: { login: 'observer' },
};
const load = (results) => inaturalist({ get: async () => Response.json({ results }), now });

describe('Cornwall observation boundaries', () => {
  it('checks the municipal polygon, including the river bends, after fetching the enclosing rectangle', () => {
    expect(cornwallBounds).toEqual({ swlat: 41.77903, swlng: -73.41486, nelat: 41.91879, nelng: -73.26274 });
    expect(isCornwallPoint(-73.33, 41.84)).toBe(true);
    expect(isCornwallPoint(-73.37, 41.83)).toBe(true);
    expect(isCornwallPoint(-73.37, 41.9)).toBe(false);
    expect(isCornwallPoint(-73.28, 41.81)).toBe(false);
    expect(isCornwallPoint(41.84, -73.33)).toBe(false);
    expect(isCornwallPoint(null, null)).toBe(false);
  });
});

describe('iNaturalist field notes', () => {
  it('uses 30 local calendar days and links to the original without sending coordinates or observer information downstream', async () => {
    const get = async url => {
      const { hostname, pathname, searchParams } = new URL(url);
      expect(hostname).toBe('api.inaturalist.org');
      expect(pathname).toBe('/v2/observations');
      expect(Object.fromEntries(searchParams)).toMatchObject({
        d1: '2026-11-28', d2: '2026-12-27', quality_grade: 'research',
        geoprivacy: 'open', taxon_geoprivacy: 'open', captive: 'false', order_by: 'observed_on',
      });
      expect(searchParams.get('fields')).not.toMatch(/user|place_guess|description/);
      return Response.json({ results: [fox, fox] });
    };
    expect(await inaturalist({ get, now })).toEqual([{
      id: '101', date: '2026-12-02', title: 'Gray Fox', species: 'Urocyon cinereoargenteus',
      text: 'On December 2, 2026, an observer documented Urocyon cinereoargenteus in Cornwall with a photo.',
      place: 'Cornwall', url: 'https://www.inaturalist.org/observations/101',
    }]);
  });

  it('keeps distinct observation IDs even for the same species on the same day', async () => {
    const notes = await load([fox, { ...fox, id: 102, photos: [], sounds: [{ id: 34 }] }]);
    expect(notes.map(note => note.id)).toEqual(['101', '102']);
    expect(notes[1].text).toContain('audio');
  });

  it('rejects out-of-town, sensitive, unverified, stale and malformed records even if returned by the API', async () => {
    const excluded = [
      { geojson: { type: 'Point', coordinates: [-73.37, 41.9] } }, { geojson: null },
      { public_positional_accuracy: 2000 }, { captive: true }, { quality_grade: 'needs_id' },
      { taxon: { ...fox.taxon, threatened: true } }, { taxon: null }, { geoprivacy: 'obscured' },
      { taxon_geoprivacy: 'private' }, { obscured: true }, { observed_on: '2026-12-28' },
      { observed_on: '2026-11-27' }, { observed_on: '2026-11-31' }, { id: '../redirect' },
    ];
    expect(await load(excluded.map(overrides => ({ ...fox, ...overrides })))).toEqual([]);
  });

  it('distinguishes a valid empty result from a broken response', async () => {
    expect(await load([])).toEqual([]);
    await expect(load(null)).rejects.toThrow('Invalid iNaturalist');
    await expect(inaturalist({ get: async () => new Response('not JSON'), now })).rejects.toThrow('Invalid iNaturalist');
  });
});
