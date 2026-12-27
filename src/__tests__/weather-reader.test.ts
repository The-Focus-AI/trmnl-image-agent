import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createWeatherReader, fetchCornwallWeather, isWeatherCurrent } from '../sources/weather.js';

const now = Date.parse('2026-12-27T14:15:00Z');
const minute = 60_000;
const iso = (time: number) => new Date(time).toISOString();
function period(time: number, temperature = 30) {
  return { startTime: iso(time), endTime: iso(time + 60 * minute), temperature, shortForecast: 'Cloudy' };
}

describe('Cornwall weather between editions', () => {
  const request = vi.fn<typeof fetch>();
  function forecast(...periods: ReturnType<typeof period>[]) {
    request.mockImplementation(async url => Response.json(
      String(url).includes('/alerts/') ? { features: [] } : { properties: { periods } },
    ));
  }
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    vi.stubGlobal('fetch', request.mockReset());
    forecast(period(now));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('refreshes once per quarter hour, coalesces simultaneous requests and honors a newer edition', async () => {
    const read = createWeatherReader();
    const saved = await fetchCornwallWeather();
    vi.setSystemTime(now + 14 * minute);
    expect(await read(saved)).toBe(saved);
    expect(request).toHaveBeenCalledTimes(3);
    vi.setSystemTime(now + 15 * minute);
    forecast(period(now - 60 * minute, 12), period(now, 32));
    const [one, two] = await Promise.all([read(saved), read(saved)]);
    expect(one).toMatchObject({ currentTempF: 32, fetchedAt: iso(now + 15 * minute) });
    expect(two).toBe(one);
    expect(saved.currentTempF).toBe(30);
    vi.setSystemTime(now + 16 * minute);
    expect(await read(saved)).toBe(one);
    const newer = { ...saved, fetchedAt: iso(Date.now()) };
    expect(await read(newer)).toBe(newer);
    expect(request).toHaveBeenCalledTimes(6);
  });

  it('rejects expired NWS data, preserves the saved timestamp and retries after one minute', async () => {
    const read = createWeatherReader();
    const saved = await fetchCornwallWeather();
    vi.setSystemTime(now + 60 * minute);
    expect(await read(saved)).toBe(saved);
    expect(saved.fetchedAt).toBe(iso(now));
    expect(isWeatherCurrent(saved, new Date())).toBe(true);
    vi.setSystemTime(now + 61 * minute - 1);
    expect(await read(saved)).toBe(saved);
    expect(request).toHaveBeenCalledTimes(6);
    vi.setSystemTime(now + 61 * minute);
    forecast(period(Date.now(), 35));
    expect((await read(saved)).currentTempF).toBe(35);
    expect(request).toHaveBeenCalledTimes(9);
  });

  it('does not use yesterday’s forecast after local midnight even within the refresh interval', async () => {
    const read = createWeatherReader();
    const midnight = Date.parse('2026-12-28T05:00:00Z');
    vi.setSystemTime(midnight - minute);
    forecast(period(Date.now()));
    const saved = await fetchCornwallWeather();
    vi.setSystemTime(midnight);
    expect(isWeatherCurrent(saved, new Date())).toBe(false);
    forecast(period(midnight, 29));
    expect((await read(saved)).currentTempF).toBe(29);
  });

  it('never presents invalid, future, expired or re-stamped hourly conditions as current', async () => {
    const saved = await fetchCornwallWeather();
    expect(isWeatherCurrent({ ...saved, fetchedAt: 'bad' }, new Date(now))).toBe(false);
    expect(isWeatherCurrent(saved, new Date(now - 1))).toBe(false);
    expect(isWeatherCurrent(saved, new Date(now + 180 * minute))).toBe(false);
    const later = new Date(now + 60 * minute);
    expect(isWeatherCurrent({ ...saved, fetchedAt: later.toISOString() }, later)).toBe(false);
  });

  it('bounds refresh latency even when the local collector uses a longer deadline', async () => {
    const saved = await fetchCornwallWeather();
    vi.setSystemTime(now + 181 * minute);
    request.mockImplementation((_url, options) => new Promise((_resolve, reject) => {
      options?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    const refresh = createWeatherReader()(saved);
    await vi.advanceTimersByTimeAsync(3500);
    expect(await refresh).toBe(saved);
    expect(isWeatherCurrent(saved, new Date())).toBe(false);
  });
});
