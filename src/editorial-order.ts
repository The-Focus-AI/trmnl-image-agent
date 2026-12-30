import type { Edition, PublishedStory } from './types.js';
import { storyAnchor } from './stories.js';

type Reading = { generatedAt: string; stories: PublishedStory[] };

export function validHeadline(value: unknown): value is string {
  return typeof value === 'string' && value === value.trim() && /[\p{L}\p{N}]/u.test(value) &&
    !/[<>\p{Cc}\p{Zl}\p{Zp}\p{Cs}\u202a-\u202e\u2066-\u2069]/u.test(value) && [...value].length <= 100;
}

// The signed archive keeps the original copy. Apply the same correction to
// the sign, article and every earlier QR placement only at read time.
export function projectEditorial<T extends { edition: Edition; readerStories?: PublishedStory[] }>(
  view: T, archive: Reading[], order?: string[], headlines?: Record<string, string>,
) {
  if (!headlines) return { view: applyDisplayOrder(view, archive, order), readings: archive };
  const readings = archive.map(({ generatedAt, stories }) => ({
    generatedAt, stories: stories.map((story, i) => {
      const headline = headlines[storyAnchor(generatedAt, i)];
      return headline ? { ...story, headline } : story;
    }),
  }));
  if (order !== undefined) return { view: applyDisplayOrder(view, readings, order), readings };

  // No explicit order means no promotions. Preserve the printed body and
  // kickers, which can differ from the longer article associated with a QR.
  const { edition } = view;
  const correct = <S extends { headline: string }>(story: S, i: number) => {
    const headline = headlines[storyAnchor(edition.generatedAt, i)];
    return headline ? { ...story, headline } : story;
  };
  return { readings, view: { ...view, readerStories: view.readerStories?.map(correct), edition: {
    ...edition, leadStory: correct(edition.leadStory, 0),
    dispatches: edition.dispatches.map((story, i) => correct(story, i + 1)),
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
