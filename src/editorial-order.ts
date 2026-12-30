import type { Edition, PublishedStory } from './types.js';
import { storyAnchor } from './stories.js';

type Reading = { generatedAt: string; stories: PublishedStory[] };

function plainLine(value: unknown, limit: number): value is string {
  return typeof value === 'string' && value === value.trim() && /[\p{L}\p{N}]/u.test(value) &&
    !/[<>\p{Cc}\p{Zl}\p{Zp}\p{Cs}\u202a-\u202e\u2066-\u2069]/u.test(value) && [...value].length <= limit;
}

export function validHeadline(value: unknown): value is string {
  return plainLine(value, 100);
}

export type StoryText = Pick<PublishedStory, 'deck' | 'paragraphs'>;

export function validStoryText(value: unknown): value is StoryText {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 2 ||
      !('deck' in value) || !('paragraphs' in value)) return false;
  const { deck, paragraphs } = value;
  return plainLine(deck, 240) && Array.isArray(paragraphs) && paragraphs.length <= 12 &&
    paragraphs.every(p => plainLine(p, 6000)) && [...paragraphs.join('')].length <= 6000;
}

export interface DisplayEdits {
  displayOrder?: string[];
  headlineByAnchor?: Record<string, string>;
  storyByAnchor?: Record<string, StoryText>;
}

// The signed archive keeps the original copy. Apply the same correction to
// the sign, article and every earlier QR placement only at read time.
export function projectEditorial<T extends { edition: Edition; readerStories?: PublishedStory[] }>(
  view: T, archive: Reading[], { displayOrder: order, headlineByAnchor, storyByAnchor }: DisplayEdits,
) {
  if (!headlineByAnchor && !storyByAnchor) return { view: applyDisplayOrder(view, archive, order), readings: archive };
  function corrected(story: PublishedStory, anchor: string) {
    const headline = headlineByAnchor?.[anchor];
    const text = storyByAnchor?.[anchor];
    return headline || text ? { ...story, headline: headline ?? story.headline,
      deck: text?.deck ?? story.deck, paragraphs: text?.paragraphs ?? story.paragraphs } : story;
  }
  const readings = archive.map(({ generatedAt, stories }) => ({
    generatedAt, stories: stories.map((story, i) => corrected(story, storyAnchor(generatedAt, i))),
  }));
  if (order !== undefined) return { view: applyDisplayOrder(view, readings, order), readings };

  // Preserve the printed copy and kickers on untouched items. The sign
  // uses the lead's deck and the briefs' body for their short summaries.
  const { edition } = view;
  const print = <S extends { headline: string }>(story: S, i: number) => {
    const anchor = storyAnchor(edition.generatedAt, i);
    const headline = headlineByAnchor?.[anchor];
    const text = storyByAnchor?.[anchor];
    if (!headline && !text) return story;
    const summary = text && (i === 0 ? { deck: text.deck, body: text.paragraphs[0] ?? '' } : { body: text.deck });
    return { ...story, headline: headline ?? story.headline, ...summary };
  };
  const readerStories = view.readerStories?.map((story, i) => corrected(story, storyAnchor(edition.generatedAt, i)));
  return { readings, view: { ...view, readerStories, edition: {
    ...edition, leadStory: print(edition.leadStory, 0),
    dispatches: edition.dispatches.map((story, i) => print(story, i + 1)),
  } } };
}

// Store only verified QR references in the public display order. Every old
// placement remains immutable and scannable even if its position changes.
export function applyDisplayOrder<T extends { edition: Edition }>(
  view: T, readings: Reading[], order?: string[],
): T {
  if (order === undefined) return view;
  if (!Array.isArray(order) || order.length > 4 || new Set(order).size !== order.length)
    throw new Error('Invalid editorial order');
  const edition = view.edition;
  const printed = [edition.leadStory, ...edition.dispatches];
  const archive = new Map<string, { copy: PublishedStory; kicker: string }>();
  for (const { generatedAt, stories } of readings) {
    stories.forEach((copy, i) => {
      const anchor = storyAnchor(generatedAt, i);
      if (order.includes(anchor)) archive.set(anchor, {
        copy, kicker: generatedAt === edition.generatedAt ? printed[i]?.kicker || 'Town news' : 'Town news',
      });
    });
  }
  const selected = order.map(id => {
    const item = archive.get(id);
    if (!item) throw new Error('Missing editorial QR target');
    return item;
  });
  const [first, ...others] = selected;
  const leadStory = first ? {
    kicker: first.kicker, headline: first.copy.headline, deck: first.copy.deck,
    body: first.copy.paragraphs[0] || '',
  } : {
    kicker: 'Town calendar', headline: 'What’s on in Cornwall',
    deck: 'Explore town meetings, library programs and neighborhood gatherings in the calendar.', body: '',
  };
  const dispatches = others.map(({ copy, kicker }) => ({ kicker, headline: copy.headline, body: copy.deck }));
  return { ...view, edition: { ...edition, storyAnchors: order, leadStory, dispatches },
    readerStories: selected.map(item => item.copy) };
}
