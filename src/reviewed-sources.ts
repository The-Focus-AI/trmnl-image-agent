import { storyAnchor } from './stories.js';
import type { PublishedStory } from './types.js';

// Corrections for the reader archive before source IDs became mandatory.
// The rows follow the original QR order (lead, then briefs). Never infer the
// source of a later edition from a similar headline or today's calendar.
const bulletin = 'https://www.cornwallct.gov/DocumentCenter/View/359/December-17-2026---Cornwall-Town-Hall-News';
const zoning = { label: 'Town Hall News · Dec 17, 2026 · p. 2', url: bulletin + '#page=2' };
const holiday = { label: 'Town Hall News · Dec 17, 2026 · p. 1', url: bulletin + '#page=1' };
const parking = {
  label: 'Town of Cornwall · Winter parking notice',
  url: 'https://www.cornwallct.gov/DocumentCenter/View/354/2026-2027-No-Parking-Notice-during-Snow-Season#page=1',
};
const sale = {
  label: 'Town of Cornwall · CCS School Store',
  url: 'https://www.cornwallct.gov/m/newsflash/Home/Detail/31',
};
const chronicle = {
  label: 'Cornwall Chronicle · December 2026 · p. 3',
  url: 'https://cornwallchronicle.org/wp-content/uploads/December_2026.pdf#page=3',
};
const zumba = {
  label: 'Cornwall Community Calendar · Zumba',
  url: 'https://cornwallct.org/event/zumba-library-2/2026-12-21/',
};
const swim = {
  label: 'Cornwall Community Calendar · Lap swim',
  url: 'https://cornwallct.org/event/lap-swim-canaan-ymca/2026-12-23/',
};

const reviewed: Record<string, NonNullable<PublishedStory['source']>[]> = {
  smxxg61pq: [zoning, holiday, parking, chronicle],
  smxxfosld: [holiday, chronicle, zoning, chronicle],
  smxxeocay: [zoning, holiday, chronicle, sale],
  smxxdnufx: [zoning, holiday, parking, sale],
  smxxcothy: [zumba, holiday, sale, parking],
  smxxbb2tp: [zoning, holiday, zumba, swim],
  smxxbb35v: [zumba, chronicle, zoning, chronicle],
  smxxaad8a: [zoning, holiday, parking, zumba],
  smxxaad5g: [zoning, holiday, chronicle, parking],
  smxx9gkbr: [zoning, holiday, zumba, chronicle],
  smxx858v2: [zumba, holiday, parking, sale],
  smxx6npcz: [zoning, holiday, sale, parking],
  smxx6nam2: [zoning, chronicle, holiday, zumba],
  smxx6mmk5: [zoning, holiday, parking, sale],
  smxx6mmoi: [zoning, holiday, parking, chronicle],
};

export function reviewedStories(timestamp: string, stories: PublishedStory[]): PublishedStory[] {
  const sources = reviewed[storyAnchor(timestamp)];
  if (!sources) return stories;
  return stories.map((story, index) =>
    sources[index] ? { ...story, source: sources[index] } : story);
}
