import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { defaultMenu } from './render/market-menus.js';
import { getCornwallClock } from './seasonal.js';

// Only these plain-text fields cross from the authenticated editor to the
// read-only public site. Keep approvals, prompts and draft text private.
const copyDefaults = {
  announcement: '',
  hours: 'Open 7 days a week\nMon – Fri 7 am – 5 pm\nSat 8 am – 6 pm\nSun 8 am – 4 pm',
  offerings: 'Breakfast\nLunch\nPastries & Bread',
  pastries: defaultMenu.pastries.join('\n'),
  breads: defaultMenu.breads.join('\n'),
  breakfast: defaultMenu.breakfast.join('\n'),
  lunch: defaultMenu.lunch.join('\n'),
  salads: defaultMenu.salads.join('\n'),
  cateringNotice: '',
  musicBowlNotice: '',
  contactNote: '',
};
// The model can revise copy, but only the editor can choose the last day.
export const marketDefaults = { ...copyDefaults, announcementThrough: '' };
export type MarketContent = typeof marketDefaults;
export type MarketField = keyof typeof copyDefaults;
export const marketFields = Object.keys(copyDefaults) as MarketField[];

// Midnight after the last visible day in Connecticut. At noon UTC that day's
// daylight-saving transition, if any, is over. Never add 24h to local midnight.
export function bannerExpiresAt(through: string): number {
  if (typeof through !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(through)) return 0;
  const noon = new Date(through + 'T12:00:00Z');
  if (!Number.isFinite(noon.getTime()) || noon.toISOString().slice(0, 10) !== through) return 0;
  const { hour, minute } = getCornwallClock(noon);
  return noon.getTime() + ((24 - hour) * 60 - minute) * 60_000;
}

export type MarketBanner = Pick<MarketContent, 'announcement' | 'announcementThrough'>;

export function activeBanner(data?: MarketBanner) {
  if (!data?.announcement.trim()) return;
  const expires = bannerExpiresAt(data.announcementThrough);
  if (expires > Date.now()) return { text: data.announcement, expires };
}

export function validMarketValue(key: string, value: unknown): value is string {
  if (!Object.hasOwn(copyDefaults, key) || typeof value !== 'string') return false;
  if (/[^\S\n]{12}|[\u0000-\u0009\u000b-\u001f\u007f]/.test(value)) return false;
  if (key === 'hours' || key === 'offerings') return !!value.trim() && value.length <= 360;
  if (Object.hasOwn(defaultMenu, key)) return value.length <= 4000 && value.split('\n').every(line => line.length <= 360);
  return value.length <= 400;
}

export function marketFile() {
  const file = process.env.CORNWALL_PUBLICATION_FILE;
  if (file) return join(dirname(file), 'market.json');
  if (process.env.CORNWALL_LOCAL_DIR) return join(process.env.CORNWALL_LOCAL_DIR, 'public', 'market.json');
}

export async function readMarket(file = marketFile()): Promise<MarketContent> {
  if (!file) return marketDefaults;
  let overrides;
  try { overrides = JSON.parse(await readFile(file, 'utf8')); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return marketDefaults;
    throw error;
  }
  const result = { ...marketDefaults };
  for (const key of marketFields) {
    if (Object.hasOwn(overrides, key)) {
      if (!validMarketValue(key, overrides[key])) throw new Error('Invalid Market content');
      result[key] = overrides[key];
    }
  }
  // Old, malformed or expired notices must never be revived by another edit.
  result.announcementThrough = overrides.announcementThrough;
  if (!activeBanner(result)) {
    result.announcement = '';
    result.announcementThrough = '';
  }
  return result;
}
