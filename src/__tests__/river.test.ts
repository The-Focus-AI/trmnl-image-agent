import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRiverReader, fetchHousatonicRiver } from '../sources/river.js';

const now = Date.parse('2026-12-20T17:16:00Z');
const time = '2026-12-20T16:15:00+00:00';
const flow = {
  monitoring_location_id: 'USGS-01199000', parameter_code: '00060', unit_of_measure: 'ft^3/s',
  time, value: '1180', approval_status: 'Provisional',
};
const height = { ...flow, parameter_code: '00065', unit_of_measure: 'ft', value: '3.46' };
const response = (...rows: unknown[]) => Response.json({
  features: rows.map(properties => ({ properties })),
});

describe('Falls Village observations', () => {
  const request = vi.fn<typeof fetch>();
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    vi.stubGlobal('fetch', request.mockReset());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('reads the USGS v1 station, matching flow and height at the same instant', async () => {
    request.mockResolvedValueOnce(response(height, flow, { ...flow, time: '2026-12-20T15:45:00Z', value: '1120' }));
    const result = await fetchHousatonicRiver();
    expect(request.mock.calls[0][0]).toBe(
      'https://api.waterdata.usgs.gov/ogcapi/v1/collections/latest-continuous/items?monitoring_location_id=USGS-01199000&f=json',
    );
    expect(result).toMatchObject({
      siteCode: '01199000', dischargeCfs: 1180, gageHeightFt: 3.46, waterTempF: null,
      observedAt: '2026-12-20T16:15:00.000Z', statusLabel: 'PROVISIONAL',
    });
  });

  it('preserves an actual zero and never dates flow from a newer height', async () => {
    request.mockResolvedValueOnce(response(
      { ...height, time: '2026-12-20T17:00:00Z' }, { ...flow, value: '0' },
    ));
    expect(await fetchHousatonicRiver()).toMatchObject({
      dischargeCfs: 0, observedAt: '2026-12-20T16:15:00.000Z', gageHeightFt: null,
    });
  });

  it('rejects missing, invalid, stale, future, wrong-unit and wrong-site observations', async () => {
    request.mockResolvedValueOnce(response(height, { ...flow, value: '' }, { ...flow, value: null },
      { ...flow, value: '-999999' }, { ...flow, value: 'Ice' }, { ...flow, time: 'bad' },
      { ...flow, time: '2026-12-20T14:00:00Z' }, { ...flow, time: '2026-12-21T15:00:00Z' },
      { ...flow, monitoring_location_id: 'USGS-99999999' }, { ...flow, unit_of_measure: 'ft' },
    ));
    expect(await fetchHousatonicRiver()).toMatchObject({ dischargeCfs: null, observedAt: null });
  });

  it('recovers from a missing saved reading without rebuilding the edition and expires old data', async () => {
    request.mockRejectedValueOnce(new DOMException('Timed out', 'TimeoutError'));
    const saved = await fetchHousatonicRiver();
    expect(saved.anglerNote).toContain('timed out');
    const read = createRiverReader();
    request.mockResolvedValueOnce(response(flow)).mockResolvedValueOnce(new Response(null, { status: 503 }));
    const [one, two] = await Promise.all([read(saved), read(saved)]);
    expect(one.dischargeCfs).toBe(1180);
    expect(two).toEqual(one);
    expect(saved.dischargeCfs).toBeNull();
    vi.setSystemTime(now + 14 * 60_000);
    expect(await read(saved)).toEqual(one);
    expect(request).toHaveBeenCalledTimes(2);
    vi.setSystemTime(now + 15 * 60_000);
    expect(await read(saved)).toEqual(one);
    expect(request).toHaveBeenCalledTimes(3);
    vi.setSystemTime(now + 16 * 60_000);
    request.mockResolvedValueOnce(response({ ...flow, value: '1190', time: '2026-12-20T17:15:00Z' }));
    expect((await read(saved)).dischargeCfs).toBe(1190);
    vi.setSystemTime(now + 3 * 60 * 60_000);
    request.mockRejectedValueOnce(new Error('network'));
    expect((await read(saved)).dischargeCfs).toBeNull();
  });
});
