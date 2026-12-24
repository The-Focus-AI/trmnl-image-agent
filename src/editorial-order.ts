import type { Edition, PublishedStory } from './types.js';
import { storyAnchor } from './stories.js';

type Reading = { generatedAt: string; stories: PublishedStory[] };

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
