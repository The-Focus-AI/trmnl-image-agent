type Hit = { url: string; title?: string; publishedAt?: string; excerpts: string[] };
type Notice = { url: string; title: string; publishedAt?: string; excerpt: string };

const town = 'https://www.cornwallct.gov';

// Only follow the town's own notice and document paths. Never promote an
// outbound shopping link or an arbitrary redirect on the municipal website.
function townUrl(href: string): URL | undefined {
  if (!/^(?:https?:\/\/(?:www\.)?cornwallct\.gov)?\/(?!\/)/i.test(href) ||
      /[\\\s]|(?:^|\/)\.{1,2}(?:\/|$)|%/i.test(href)) return;
  return new URL(href, town);
}

function directLink(href: string, documentOnly = false): string | undefined {
  const url = townUrl(href);
  if (!url) return;
  if (/^\/DocumentCenter\/View\/[1-9]\d*(?:\/[a-z0-9._-]+)?\/?$/i.test(url.pathname)) {
    return town + url.pathname;
  }
  if (documentOnly) return;
  const id = /^\/m\/newsflash\/Home\/Detail\/([1-9]\d*)\/?$/i.exec(url.pathname)?.[1]
    ?? (/^\/CivicAlerts\.aspx$/i.test(url.pathname) && /^\?AID=([1-9]\d*)$/i.exec(url.search)?.[1]);
  if (id) return town + '/m/newsflash/Home/Detail/' + id;
}

// Each excerpt can start and end partway through a notice. Treat every
// heading, including an unrecognized one, as a boundary before looking for
// an attachment. A truncated result must never inherit a neighbor's URL.
export function splitTownNotices(hit: Hit): Notice[] | undefined {
  const page = townUrl(hit.url);
  if (!page || !/^\/(?:m\/newsflash(?:\/Home)?|CivicAlerts\.aspx)\/?$/i.test(page.pathname)
      || /[?&]aid=/i.test(page.search)) return;

  const notices = new Map<string, Notice>();
  for (const excerpt of hit.excerpts) {
    for (const section of excerpt.split(/^[ \t]*(?:[-*+]\s+)?#{1,6}[ \t]+/m).slice(1)) {
      const [heading, ...lines] = section.split(/\r?\n/);
      const link = /^\[([^\]]+)\]\(([^)]+)\)\s*$/.exec(heading);
      const detail = link && directLink(link[2]);
      if (!link || !detail) continue;
      const title = link[1].trim();
      const body: string[] = [];
      let attachment: string | undefined;
      let publishedAt = hit.publishedAt;
      for (const raw of lines) {
        const line = raw.trim();
        if (!line) continue;
        if (/^Posted on /i.test(line)) {
          const date = Date.parse(line.slice(10).split('|')[0].trim() + ' UTC');
          if (Number.isFinite(date)) publishedAt = new Date(date).toISOString().slice(0, 10);
          break;
        }
        if (/^(?:Previous Next|\.\.\.|Related News|\d+ news items)/i.test(line)) break;
        if (/^(?:Cornwall Alerts & Notices|Cornwall Town Hall News|Hello,|JH)$/i.test(line)) continue;
        const doc = /^(?:Attached (?:is|are) [^[]*\[[^\]]+|\[Additional Info\.*)\]\(([^)]+)\)/i.exec(line);
        if (doc) attachment ??= directLink(doc[1], true);
        const standalone = /^\[[^\]]*\]\(([^)]+)\)$/.exec(line);
        if (standalone) {
          if (!doc && directLink(standalone[1])) break;
          continue;
        }
        body.push(line.replace(/\[([^\]]*)\]\([^)]+\)/g, '$1')
          .replace(/\s*<sup>(\w+)<\/sup>/gi, '$1').replace(/\s+,/g, ',').replace(/\*\*/g, ''));
      }
      const text = body.join(' ').replace(/\s+/g, ' ').trim();
      if (!title || !text) continue;
      const notice = { title, url: attachment ?? detail, publishedAt, excerpt: text };
      if ((notices.get(detail)?.excerpt.length ?? 0) < text.length) notices.set(detail, notice);
    }
  }
  return [...notices.values()];
}
