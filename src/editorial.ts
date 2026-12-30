import type { CalendarEventRecord, FeedPolicy } from './calendar/types.js';

export interface EditorialStory {
  id: string;
  anchor?: string;
  title: string;
  originalTitle?: string;
  summary: string;
  url: string;
  source: string;
  sourceId: string;
  policy: FeedPolicy;
  status: 'eligible' | 'promoted' | 'held' | 'dismissed' | 'pending';
  publishedAt: string;
  photoIds: string[];
  reviewPhoto?: Pick<EditorialPhoto, 'url' | 'credit' | 'alt'>;
  cornwallRelevant: boolean;
  kind: 'story' | 'observation';
  inEdition: boolean;
  enabled: boolean;
}

export interface EditorialPhoto {
  id: string;
  url: string;
  credit: string;
  sourceUrl: string;
  storyId: string;
  alt: string;
}

export interface EditorialQueue {
  stories: EditorialStory[];
  photos: EditorialPhoto[];
}

export interface EditorialOverview extends EditorialQueue {
  editionIds: string[];
  townIds: string[];
  upcoming: Pick<CalendarEventRecord, 'id' | 'date' | 'title' | 'time' | 'location' | 'url'>[];
}

export interface NewsletterChoices {
  stories: EditorialStory[];
  photos: { id: string; alt: string; handle: string; url: string; imageUrl: string }[];
}

// The private Habitat provides the queue. The standalone reader never opens
// its data directory or gets access to unverified observations or decisions.
let readQueue: (() => Promise<EditorialQueue>) | undefined;
let retainPhotos: ((ids: string[]) => Promise<void>) | undefined;

export function configureEditorialQueue(provider?: () => Promise<EditorialQueue>, retain?: typeof retainPhotos) {
  readQueue = provider;
  retainPhotos = retain;
}

export async function retainNewsletterPhotos(ids: string[]) {
  if (!ids.length) return;
  if (!retainPhotos) throw new Error('Photo archive is not connected');
  await retainPhotos(ids);
}

export async function getEditorialQueue(): Promise<EditorialQueue> {
  return readQueue ? readQueue() : { stories: [], photos: [] };
}

export async function getNewsletterChoices(): Promise<NewsletterChoices> {
  const queue = await getEditorialQueue();
  const stories = queue.stories.filter(s => s.enabled && s.kind === 'story' &&
    (s.status === 'promoted' || s.status === 'eligible'))
    .map(({ reviewPhoto, ...story }) => story)
    .sort((a, b) => Number(b.status === 'promoted') - Number(a.status === 'promoted'));
  const photos = new Map(queue.photos.map(p => [p.id, p]));
  return {
    stories,
    photos: stories.flatMap(s => s.photoIds.flatMap(id => {
      const photo = photos.get(id);
      if (!photo || photo.storyId !== s.id) return [];
      return [{ id, alt: photo.alt, handle: photo.credit.replace(/^@/, ''),
        url: photo.sourceUrl, imageUrl: '/whats-on?photo=' + id }];
    })),
  };
}
