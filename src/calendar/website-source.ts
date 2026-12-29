import type { FollowedFeedRecord } from './types.js';

export function domain(url?: URL | null): string | undefined {
  return url?.hostname.replace(/^www\./, '');
}

// A town and its departments can share a domain but have different review
// policies. Include disabled feeds so a parent cannot reclaim their pages.
export function websiteMatcher(feeds: FollowedFeedRecord[]) {
  const hosts = new Map<string, { feed: FollowedFeedRecord; url: URL; path: string }[]>();
  for (const feed of feeds) {
    if (feed.type !== 'website') continue;
    const url = URL.parse(feed.url);
    const host = domain(url);
    if (!url || !host) continue;
    const group = hosts.get(host) ?? [];
    group.push({ feed, url, path: url.pathname.replace(/\/+$/, '') });
    hosts.set(host, group);
  }
  for (const group of hosts.values()) {
    group.sort((a, b) => b.path.length - a.path.length || b.url.search.length - a.url.search.length);
  }
  return (link?: URL | null) => {
    if (!link) return;
    const group = hosts.get(domain(link) ?? '');
    // Keep ordinary domain-wide discovery when there is only one source.
    if (group?.length === 1) return group[0].feed;
    return group?.find(({ url, path }) =>
      (link.pathname === path || link.pathname.startsWith(path + '/')) &&
      [...url.searchParams].every(([key, value]) => link.searchParams.has(key, value)))?.feed;
  };
}
