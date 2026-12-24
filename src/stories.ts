import type { Edition, PublishedStory } from './types.js';

export interface StoryDetail {
  more?: string;
  sourceId?: string;
}

// An unrelated date or clock time is not evidence for a duration, price
// or percentage. Require the unit as well as the number in the reporting.
export function supportsFigures(text: string, evidence: string): boolean {
  const quantities = /\$\d+(?:,\d{3})*(?:\.\d+)?|\b\d+(?:\.\d+)?(?:%|[- ](?:years?|months?|weeks?|percent)\b)/gi;
  const normalize = (value: string) => value.toLowerCase().replace(/(\d)-/g, '$1 ');
  const cited = new Set((evidence.match(quantities) ?? []).map(normalize));
  return (text.match(quantities) ?? []).every((value) => cited.has(normalize(value)));
}

// A rotation changes the poster but preserves the edition timestamp.
export function storyAnchor(generatedAt: string, index = 0): string {
  const edition = Date.parse(generatedAt).toString(36);
  return `s${edition}${index ? '-' + index : ''}`;
}

export function editionStoryAnchor(ed: Edition, index = 0): string {
  if (!ed.storyAnchors) return storyAnchor(ed.generatedAt, index);
  const anchor = ed.storyAnchors[index];
  return anchor && /^s[a-z0-9]+(?:-\d+)?$/.test(anchor) ? anchor : 'calendar';
}

export function storyPath(ed: Edition, index = 0): string {
  return '/whats-on#' + editionStoryAnchor(ed, index);
}

export function sourceLink(label: string, href?: string): PublishedStory['source'] {
  if (!href || !URL.canParse(href)) return;
  const url = new URL(href);
  if (url.username || url.password) return;
  // Parallel still indexes the town's public documents under HTTP.
  const town = ['cornwallct.gov', 'www.cornwallct.gov'].includes(url.hostname);
  if (town && url.protocol === 'http:' && !url.port) {
    url.protocol = 'https:';
    url.hostname = 'www.cornwallct.gov';
  }
  if (url.protocol !== 'https:') return;
  const publisher = town ? 'Town of Cornwall'
    : url.hostname === 'cornwallct.org' ? 'Cornwall Community Calendar'
    : url.hostname === 'cornwalllibrary.org' ? 'The Cornwall Library'
    : url.hostname === 'cornwallchronicle.org' ? 'Cornwall Chronicle'
    : url.hostname;
  return { label: label?.trim() || publisher, url: url.href };
}

// Index pages help discover stories but cannot identify which one to open.
export function storySource(label: string, href?: string): PublishedStory['source'] {
  const link = sourceLink(label, href);
  if (!link) return;
  const url = new URL(link.url);
  const path = url.pathname.replace(/\/+$/, '');
  if (!path || /^\/(?:organizer|venue|category|search)(?:\/|$)/i.test(path)) return;
  if (/^\/events(?:\/(?:list|month|day|week|today|category|community|cornwall)(?:\/.*)?)?$/i.test(path)) return;
  if (/^\/(?:m\/)?(?:newsflash(?:\/home)?|calendar|civicalerts)(?:\.aspx)?$/i.test(path) &&
      !/^\d+$/.test(url.searchParams.get('EID') ?? url.searchParams.get('AID') ?? '')) return;
  if (/^(?:www\.)?instagram\.com$/.test(url.hostname) && !/^\/(?:[\w.]{1,30}\/)?(?:p|reel|tv)\/[\w-]+$/.test(path)) return;
  return link;
}

export function publishStories(
  ed: Edition,
  details: StoryDetail[] = [],
  sources: Map<string, PublishedStory['source']> = new Map(),
): PublishedStory[] {
  return [ed.leadStory, ...ed.dispatches].map((item, i) => {
    const detail = details[i];
    const deck = i === 0 ? ed.leadStory.deck : item.body;
    const more = typeof detail?.more === 'string' ? detail.more.split(/\n+/) : [];
    const paragraphs = [...new Set([item.body, ...more].map((s) => s.trim()))]
      .filter((s) => s && s !== deck && s !== item.headline);
    return {
      headline: item.headline,
      deck,
      paragraphs,
      // Parallel can select a source ID but cannot supply a destination.
      source: sources.get(detail?.sourceId ?? ''),
    };
  });
}
