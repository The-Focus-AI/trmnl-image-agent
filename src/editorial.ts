import type { CalendarEventRecord, FeedPolicy } from './calendar/types.js';
import { validFrontPhoto, type FrontPhoto } from './front-photo.js';

export interface EditorialStory {
  id: string;
  anchor?: string;
  title: string;
  originalTitle?: string;
  summary: string;
  paragraphs?: string[];
  originalSummary?: string;
  originalParagraphs?: string[];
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

type PhotoChoice = Pick<FrontPhoto, 'id' | 'alt' | 'handle' | 'url'> & { publishedAt?: string };
export interface NewsletterChoices {
  stories: EditorialStory[];
  photos: (PhotoChoice & { imageUrl: string })[];
  photoWarning?: string;
}

// The private Habitat provides the queue. The standalone reader never opens
// its data directory or gets access to unverified observations or decisions.
let readQueue: (() => Promise<EditorialQueue>) | undefined;
let retainPhotos: ((ids: string[]) => Promise<void>) | undefined;
let listArchive: (() => Promise<PhotoChoice[]>) | undefined;
let archivePhoto: ((id: string) => Promise<FrontPhoto | undefined>) | undefined;

export function configureEditorialQueue(provider?: () => Promise<EditorialQueue>, retain?: typeof retainPhotos,
    list?: typeof listArchive, photo?: typeof archivePhoto) {
  readQueue = provider;
  retainPhotos = retain;
  listArchive = list;
  archivePhoto = photo;
}

export async function retainNewsletterPhotos(ids: string[]) {
  if (!ids.length) return;
  if (!retainPhotos) throw new Error('Photo archive is not connected');
  await retainPhotos(ids);
}

export async function getEditorialQueue(): Promise<EditorialQueue> {
  return readQueue ? readQueue() : { stories: [], photos: [] };
}

export async function getNewsletterChoices(savedPhotos: string[] = []): Promise<NewsletterChoices> {
  const queue = await getEditorialQueue();
  const stories = queue.stories.filter(s => s.enabled && s.kind === 'story' &&
    (s.status === 'promoted' || s.status === 'eligible'))
    .map(({ reviewPhoto, originalTitle, originalSummary, paragraphs, originalParagraphs, ...story }) => story)
    .sort((a, b) => Number(b.status === 'promoted') - Number(a.status === 'promoted'));
  const photos = new Map(queue.photos.map(p => [p.id, p]));
  const archive = await listArchive?.().catch(() => null);
  const available = new Set(archive?.map(p => p.url));
  // Preserve drafts using the earlier content hashes, and keep the verified
  // edition available if the archive cannot be queried.
  const printed = stories.flatMap(s => s.photoIds.flatMap(id => {
    const photo = photos.get(id);
    if (!photo || photo.storyId !== s.id || (available.has(photo.sourceUrl) && !savedPhotos.includes(id))) return [];
    return [{ id, alt: photo.alt, handle: photo.credit.replace(/^@/, ''),
      url: photo.sourceUrl, imageUrl: '/whats-on?photo=' + id }];
  }));
  return { stories, photos: [...printed, ...(archive ?? []).map(photo => ({ ...photo, imageUrl: '' }))],
    ...(archive === null && { photoWarning: 'The Instagram archive could not be loaded. Please reload before editing this email.' }) };
}

// The editor retains a private, stable selection ID. Only the checksum of a
// sanitized WebP can be used in copied HTML or a published newsletter.
export async function resolveNewsletterPhotos(choices: NewsletterChoices['photos']) {
  for (const choice of choices) {
    if (choice.imageUrl) continue;
    const image = await archivePhoto?.(choice.id);
    if (!image || !validFrontPhoto(image) || image.url !== choice.url || image.handle !== choice.handle)
      throw new Error('Missing Instagram rendition');
    choice.imageUrl = '/whats-on?photo=' + image.id;
  }
}
