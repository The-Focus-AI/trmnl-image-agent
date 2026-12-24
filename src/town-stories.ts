import { instagramPostCode, type FrontPhoto } from './front-photo.js';
import { storyAnchor } from './stories.js';
import type { Edition, PublishedStory } from './types.js';

interface TownStory {
  photo: FrontPhoto;
  headline: string;
  anchor: string;
}

// The Pressroom and the reader must show the same three stories in the same
// order, including when a new lead changes which accounts are already visible.
export function selectTownStories({ edition, readings, storyPhotos, frontPhoto }: {
  edition: Edition;
  readings: { generatedAt: string; stories: PublishedStory[] }[];
  storyPhotos: FrontPhoto[];
  frontPhoto?: FrontPhoto;
}): TownStory[] {
  if (!storyPhotos.length) return [];
  const seen = new Set([edition.leadStory, ...edition.dispatches].map(s => s.headline.toLowerCase()));
  const posts = new Map(storyPhotos.map(photo => [instagramPostCode(photo.url), photo]));
  const accounts = new Set([frontPhoto?.handle]);
  const stories: TownStory[] = [];
  const more: TownStory[] = [];
  for (const reading of readings.toSorted((a, b) => b.generatedAt.localeCompare(a.generatedAt))) {
    for (const [i, story] of reading.stories.entries()) {
      const code = instagramPostCode(story.source?.url);
      const photo = code && posts.get(code);
      if (!photo) continue;
      posts.delete(code);
      const title = story.headline.toLowerCase();
      if (reading.generatedAt === edition.generatedAt || seen.has(title)) continue;
      seen.add(title);
      const target = accounts.has(photo.handle) ? more : stories;
      accounts.add(photo.handle);
      target.push({ photo, headline: story.headline, anchor: storyAnchor(reading.generatedAt, i) });
      if (stories.length === 3) return stories;
    }
    if (!posts.size) break;
  }
  return stories.concat(more.slice(0, 3 - stories.length));
}
