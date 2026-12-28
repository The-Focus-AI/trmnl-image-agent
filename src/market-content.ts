import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { defaultMenu } from './render/market-menus.js';

// Only these plain-text fields cross from the authenticated editor to the
// read-only public site. Keep approvals, prompts and draft text private.
export const marketDefaults = {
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
export type MarketContent = typeof marketDefaults;
export type MarketField = keyof MarketContent;
export const marketFields = Object.keys(marketDefaults) as MarketField[];

export function validMarketValue(key: string, value: unknown): value is string {
  if (!Object.hasOwn(marketDefaults, key) || typeof value !== 'string') return false;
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
  return result;
}
