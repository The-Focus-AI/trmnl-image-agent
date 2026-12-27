import { CORNWALL_TZ, getCornwallClock } from '../seasonal.js';
import type { ForecastDay, HourlyPoint, WeatherAlert, WeatherData } from '../types.js';

const NWS_HEADERS = {
  'User-Agent': '(TheFocus.AI Cornwall Dispatch, dispatch@thefocus.ai)',
  Accept: 'application/geo+json',
};

// Pre-resolved NWS gridpoint for Cornwall, CT (41.8456, -73.3284) -> ALY/92,29
const FORECAST_URL = 'https://api.weather.gov/gridpoints/ALY/92,29/forecast';
const HOURLY_URL = 'https://api.weather.gov/gridpoints/ALY/92,29/forecast/hourly';
const ALERTS_URL = 'https://api.weather.gov/alerts/active?point=41.8456,-73.3284';

async function fetchJsonWithTimeout<T>(url: string, timeoutMs: number): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: NWS_HEADERS,
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function formatHourShort(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: CORNWALL_TZ,
      hour: 'numeric',
      hour12: true,
    })
      .format(new Date(iso))
      .replace(/\s+/g, '');
  } catch {
    return '';
  }
}

export async function fetchCornwallWeather(timeoutMs = process.env.CORNWALL_LOCAL_DIR ? 14_000 : 4500): Promise<WeatherData> {
  const [forecastRaw, hourlyRaw, alertsRaw] = await Promise.all([
    fetchJsonWithTimeout<any>(FORECAST_URL, timeoutMs),
    fetchJsonWithTimeout<any>(HOURLY_URL, timeoutMs),
    fetchJsonWithTimeout<any>(ALERTS_URL, timeoutMs),
  ]);

  // NWS can serve an older response at a period boundary. The moment we
  // downloaded it does not extend the validity of any of its forecasts.
  const fetched = new Date();
  const valid = (period: { endTime?: string }) => !period.endTime || Date.parse(period.endTime) > fetched.getTime();
  const rawPeriods: any[] = (forecastRaw?.properties?.periods ?? []).filter(valid);
  const rawHourly: any[] = (hourlyRaw?.properties?.periods ?? []).filter(valid);

  if (rawPeriods.length === 0 && rawHourly.length === 0) {
    throw new Error('NWS weather API returned no forecast or hourly periods for Cornwall, CT');
  }

  const periods: ForecastDay[] = rawPeriods.slice(0, 6).map((p) => ({
    name: String(p.name ?? ''),
    tempF: Number(p.temperature ?? 0),
    isDaytime: Boolean(p.isDaytime),
    precipPct: Number(p.probabilityOfPrecipitation?.value ?? 0),
    shortForecast: String(p.shortForecast ?? ''),
    detailedForecast: String(p.detailedForecast ?? ''),
  }));

  const hourly: HourlyPoint[] = rawHourly.slice(0, 12).map((h) => ({
    hourLabel: formatHourShort(String(h.startTime ?? '')),
    isoTime: String(h.startTime ?? ''),
    tempF: Number(h.temperature ?? 0),
    precipPct: Number(h.probabilityOfPrecipitation?.value ?? 0),
    shortForecast: String(h.shortForecast ?? ''),
    isDaytime: Boolean(h.isDaytime),
  }));

  const firstHourly = rawHourly[0];
  const firstPeriod = periods[0];

  const currentTempF = Number(firstHourly?.temperature ?? firstPeriod?.tempF);
  const conditions =
    String(firstHourly?.shortForecast || firstPeriod?.shortForecast || '').trim() || 'Fair';
  const windSpeed = String(firstHourly?.windSpeed ?? rawPeriods[0]?.windSpeed ?? 'Calm');
  const windDir = String(firstHourly?.windDirection ?? rawPeriods[0]?.windDirection ?? '');
  const wind =
    windSpeed.toLowerCase().includes('calm') || windSpeed === '0 mph'
      ? 'Calm'
      : `${windDir} ${windSpeed}`.trim();

  const daytimePeriod = periods.find((p) => p.isDaytime) ?? periods[0];
  const nightPeriod = periods.find((p) => !p.isDaytime) ?? periods[1] ?? periods[0];
  const tomorrowDay =
    periods.find((p, idx) => idx > 0 && p.isDaytime) ?? periods[2] ?? daytimePeriod;

  const hourlyTemps = hourly.map((h) => h.tempF);
  const highF = daytimePeriod
    ? Math.max(daytimePeriod.tempF, ...(hourlyTemps.length ? hourlyTemps : [currentTempF]))
    : currentTempF;
  const lowF = nightPeriod
    ? Math.min(nightPeriod.tempF, ...(hourlyTemps.length ? hourlyTemps : [currentTempF]))
    : currentTempF - 10;

  const alerts: WeatherAlert[] = (alertsRaw?.features ?? [])
    .slice(0, 3)
    .map((f: any) => ({
      event: String(f?.properties?.event ?? 'Weather Advisory'),
      headline: String(f?.properties?.headline ?? f?.properties?.event ?? ''),
      severity: String(f?.properties?.severity ?? 'Moderate'),
      description: String(f?.properties?.description ?? '').slice(0, 400),
    }));

  return {
    fetchedAt: fetched.toISOString(),
    currentTempF,
    conditions,
    wind,
    highF,
    lowF,
    todayPrecipPct: daytimePeriod?.precipPct ?? 0,
    tonightPrecipPct: nightPeriod?.precipPct ?? 0,
    todaySummary: daytimePeriod
      ? `${daytimePeriod.name}: ${daytimePeriod.shortForecast}, near ${daytimePeriod.tempF}°F.`
      : `${conditions}, ${currentTempF}°F.`,
    tonightSummary: nightPeriod
      ? `${nightPeriod.name}: ${nightPeriod.shortForecast}, low around ${nightPeriod.tempF}°F.`
      : `Low near ${lowF}°F.`,
    tomorrowSummary: tomorrowDay
      ? `${tomorrowDay.name}: ${tomorrowDay.shortForecast}, high ${tomorrowDay.tempF}°F.`
      : '',
    hourly,
    periods,
    alerts,
  };
}

const HOUR = 60 * 60_000;

export function isWeatherCurrent(weather: WeatherData, now: Date): boolean {
  const fetched = Date.parse(weather.fetchedAt);
  const age = now.getTime() - fetched;
  const firstHour = weather.hourly?.[0];
  return age >= 0 && age < 3 * HOUR &&
    getCornwallClock(new Date(fetched)).dateIso === getCornwallClock(now).dateIso &&
    (!firstHour || Math.abs(Date.parse(firstHour.isoTime) - fetched) < HOUR);
}

// Weather ages independently of the story edition. Share one NWS request
// across simultaneous readers, keeping the previous timestamp on failure.
export function createWeatherReader() {
  let latest: WeatherData | undefined;
  let pending: Promise<void> | undefined;
  let retryAt = 0;
  return async (saved: WeatherData): Promise<WeatherData> => {
    const now = new Date();
    if (isWeatherCurrent(saved, now) && (!latest || Date.parse(saved.fetchedAt) > Date.parse(latest.fetchedAt))) {
      latest = saved;
    }
    if (latest && isWeatherCurrent(latest, now) && now.getTime() - Date.parse(latest.fetchedAt) < 15 * 60_000) {
      return latest;
    }
    if (now.getTime() >= retryAt) {
      pending ??= fetchCornwallWeather(3500).then(result => {
        if (!isWeatherCurrent(result, new Date())) throw new Error('Expired NWS forecast');
        latest = result;
      }).catch(() => { retryAt = Date.now() + 60_000; })
        .finally(() => { pending = undefined; });
      await pending;
    }
    return latest ?? saved;
  };
}
