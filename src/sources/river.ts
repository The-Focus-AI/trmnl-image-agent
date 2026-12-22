import type { RiverData } from '../types.js';

const station = { siteCode: '01199000', siteName: 'Housatonic River at Falls Village, CT' };
const location = 'USGS-' + station.siteCode;
const USGS_URL = 'https://api.waterdata.usgs.gov/ogcapi/v1/collections/latest-continuous/items' +
  '?monitoring_location_id=' + location + '&f=json';
const MAX_AGE = 3 * 60 * 60_000;

function missing(reason: string): RiverData {
  return {
    ...station, dischargeCfs: null, gageHeightFt: null, waterTempF: null,
    statusLabel: 'NO RECENT FLOW READING', anglerNote: reason, observedAt: null,
  };
}

interface Observation {
  monitoring_location_id: string;
  parameter_code: string;
  unit_of_measure: string;
  time: string;
  value: string | number | null;
  approval_status?: string;
}

function isRecent(time: number): boolean {
  const age = Date.now() - time;
  return age >= 0 && age < MAX_AGE;
}

export async function fetchHousatonicRiver(): Promise<RiverData> {
  try {
    const res = await fetch(USGS_URL, { signal: AbortSignal.timeout(3500) });
    if (!res.ok) return missing(`USGS returned HTTP ${res.status}.`);
    const data = await res.json() as { features?: { properties?: Observation }[] };
    const readings = new Map<string, { value: number; time: number; status?: string }>();
    const units: Record<string, string> = { '00060': 'ft^3/s', '00065': 'ft', '00010': 'deg C' };
    for (const feature of data.features ?? []) {
      const p = feature?.properties;
      if (p?.monitoring_location_id !== location || p.unit_of_measure !== units[p.parameter_code]) continue;
      if (typeof p.value !== 'number' && !(typeof p.value === 'string' && p.value.trim())) continue;
      const value = Number(p.value);
      const time = Date.parse(p.time);
      if (!isRecent(time) || !Number.isFinite(value) || value < -999) continue;
      if (p.parameter_code === '00060' && value < 0) continue;
      if ((readings.get(p.parameter_code)?.time ?? 0) < time) {
        readings.set(p.parameter_code, { value, time, status: p.approval_status });
      }
    }
    const flow = readings.get('00060');
    if (!flow) return missing('USGS returned no recent discharge for Falls Village.');
    // Only pair measurements from the same observation. Height often arrives first.
    const height = readings.get('00065');
    const temperature = readings.get('00010');
    return {
      ...station,
      dischargeCfs: Math.round(flow.value),
      gageHeightFt: height?.time === flow.time ? Number(height.value.toFixed(2)) : null,
      waterTempF: temperature?.time === flow.time ? Math.round(temperature.value * 9 / 5 + 32) : null,
      observedAt: new Date(flow.time).toISOString(),
      statusLabel: flow.status === 'Provisional' ? 'PROVISIONAL' :
        flow.status === 'Approved' ? 'APPROVED' : 'USGS READING',
      anglerNote: 'Measured at the USGS gauge in Falls Village, upstream of West Cornwall.',
    };
  } catch (error) {
    return missing(error instanceof Error && error.name === 'TimeoutError'
      ? 'The USGS request timed out.' : 'Could not read the USGS response.');
  }
}

// Habitat can keep one verified story edition for hours. Refresh the gauge
// independently on demand, sharing one request across concurrent readers.
export function createRiverReader() {
  let last: RiverData | undefined;
  let pending: Promise<RiverData> | undefined;
  let nextCheck = 0;
  return async (saved: RiverData): Promise<RiverData> => {
    if (Date.now() >= nextCheck) {
      pending ??= fetchHousatonicRiver().then(result => {
        nextCheck = Date.now() + (result.dischargeCfs === null ? 60_000 : 15 * 60_000);
        return result;
      }).finally(() => { pending = undefined; });
      const result = await pending;
      if (!last?.observedAt || (result.observedAt && Date.parse(result.observedAt) >= Date.parse(last.observedAt))) {
        last = result;
      }
    }
    if (saved.siteCode === station.siteCode && saved.dischargeCfs !== null && saved.observedAt &&
        isRecent(Date.parse(saved.observedAt)) &&
        (!last?.observedAt || Date.parse(saved.observedAt) > Date.parse(last.observedAt))) {
      return saved;
    }
    if (last && (!last.observedAt || isRecent(Date.parse(last.observedAt)))) return last;
    return missing('No recent discharge reading for Falls Village.');
  };
}
