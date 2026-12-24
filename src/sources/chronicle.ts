import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { extractText, getDocumentProxy } from 'unpdf';
import { isRoutineMeeting } from '../calendar/listings.js';
import type {
  ChronicleDigest,
  ChronicleExtractionTrace,
  ChronicleSourcePdfMeta,
  ParallelExtractedPage,
  ParallelExtractFailure,
} from '../types.js';
import {
  parallelChatJson,
  postParallelJson,
  requireParallelApiKey,
} from './parallel.js';

const CHRONICLE_HOME = 'https://cornwallchronicle.org/';

interface CachedChronicleRecord {
  pdfUrl: string;
  insertPdfUrls: string[];
  sourcePdfs: ChronicleSourcePdfMeta[];
  parallelExtractItems: ParallelExtractedPage[];
  parallelExtractErrors: ParallelExtractFailure[];
  pageRoutingSummary: string;
  combinedChars: number;
  chunkCount: number;
  expiresAt: number;
  digest: ChronicleDigest;
}

// Module-level cache across warm serverless invocations / local dev
let cachedDigest: CachedChronicleRecord | null = null;

function getChronicleCachePaths(): string[] {
  if (process.env.CORNWALL_LOCAL_DIR) return [resolve(process.env.CORNWALL_LOCAL_DIR, 'chronicle-cache.json')];
  if (process.env.VERCEL) {
    return ['/tmp/cornwall-chronicle-cache.json'];
  }
  return [
    resolve(process.cwd(), 'logs/chronicle-cache.json'),
    '/tmp/cornwall-chronicle-cache.json',
  ];
}

async function readDiskChronicleCache(): Promise<CachedChronicleRecord | null> {
  for (const p of getChronicleCachePaths()) {
    try {
      const raw = await readFile(p, 'utf8');
      const parsed = JSON.parse(raw) as CachedChronicleRecord;
      if (parsed?.pdfUrl && parsed?.digest && parsed.expiresAt > Date.now()) {
        return parsed;
      }
    } catch {
      // Try next path
    }
  }
  return null;
}

async function writeDiskChronicleCache(record: CachedChronicleRecord): Promise<void> {
  const payload = JSON.stringify(record, null, 2);
  for (const p of getChronicleCachePaths()) {
    try {
      await mkdir(dirname(p), { recursive: true });
      await writeFile(p, payload, 'utf8');
      return;
    } catch {
      // Try next path
    }
  }
}

async function clearDiskChronicleCache(): Promise<void> {
  for (const p of getChronicleCachePaths()) {
    await rm(p, { force: true }).catch(() => {});
  }
}

const CHRONICLE_EVENTS_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  properties: {
    issueLabel: {
      type: 'string',
      description: 'Month and year of the Cornwall Chronicle issue, e.g. NOVEMBER 2026.',
    },
    listingDates: {
      type: 'array',
      description: 'Before summarizing, inventory all dated calendar listings in this batch. One ISO date per listing, repeated for separate listings on the same date. Skip empty days, holidays without activities and undated recurrences.',
      items: { type: 'string' },
    },
    events: {
      type: 'array',
      description:
        'Every public listing from the grid, flyers and save-the-dates, including routine municipal meetings, deadlines, recreation and each separately dated session of the same program.',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          date: {
            type: 'string',
            description:
              'ISO date YYYY-MM-DD when specific, or recurring rule like EVERY THU or EVERY TUE.',
          },
          time: {
            type: 'string',
            description: 'Short time label like 4 PM, 10 AM-3 PM, or 7 PM.',
          },
          title: {
            type: 'string',
            description: 'Concise event title (max 42 chars).',
          },
          location: {
            type: 'string',
            description: 'Short venue name like Town Hall, Cornwall Library, UCC, Wish House.',
          },
          summary: {
            type: 'string',
            description: 'One short storefront-friendly sentence describing the event.',
          },
          isMajor: {
            type: 'boolean',
            description:
              'True for marquee town-wide events and full-page flyer events (fairs, concerts, Cornwall Reads Cornwall, Parade of Lights, Annual Meetings).',
          },
          excludeFromTrmnl: {
            type: 'boolean',
            description: 'True for routine board, agency and committee meetings. These belong in the calendar only. Keep public hearings and Annual Town Meetings eligible for display.',
          },
        },
        required: ['date', 'time', 'title', 'location', 'summary', 'isMajor', 'excludeFromTrmnl'],
      },
    },
  },
  required: ['issueLabel', 'listingDates', 'events'],
};

const CHRONICLE_EDITORIAL_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  properties: {
    issueLabel: {
      type: 'string',
      description: 'Month and year of the Cornwall Chronicle issue, e.g. NOVEMBER 2026.',
    },
    briefs: {
      type: 'array',
      description:
        '5 to 9 notable local Cornwall civic briefs, town news items, and feature story takeaways from this issue. Preserve exact years/dates in BOTH headline and detail so prior-year retrospectives (e.g. 2024 turnout) are never mistaken for current-year breaking news.',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          headline: {
            type: 'string',
            description:
              'Crisp newspaper headline (max 52 chars). If the item cites a prior-year award/statistic (e.g. 2024), include that year in the headline.',
          },
          detail: {
            type: 'string',
            description:
              'Keep up to 3 concrete sentences (max 420 chars) for the article, including names, what changed, exact dates/years and any reported times, locations, cost or eligibility. Omit commentary.',
          },
          eventDate: {
            type: 'string',
            description:
              'If this brief strictly announces a specific one-time hearing/meeting/deadline date, return YYYY-MM-DD; otherwise empty string "".',
          },
          isRetrospective: {
            type: 'boolean',
            description:
              'True if the item primarily looks back at a prior year (e.g. 2024 election turnout or historical anecdote) rather than a new current-month development.',
          },
        },
        required: ['headline', 'detail', 'eventDate', 'isRetrospective'],
      },
    },
    natureAndLore: {
      type: 'array',
      description:
        '3 to 6 charming Cornwall nature observations, cultural notes, or local history nuggets from essays, Nature Notes, or insert notices.',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          title: { type: 'string', description: 'Short title (max 40 chars).' },
          snippet: {
            type: 'string',
            description: 'Vivid 1-2 sentence takeaway (max 165 chars).',
          },
          byline: {
            type: 'string',
            description: 'Author name if credited, or empty string "".',
          },
        },
        required: ['title', 'snippet', 'byline'],
      },
    },
  },
  required: ['issueLabel', 'briefs', 'natureAndLore'],
};

/**
 * Collapses spaced display kerning common on Chronicle flyer pages
 * (e.g. "C o r n w a l l L i b r a r y . o r g" -> "CornwallLibrary.org").
 */
function dekernDisplayType(raw: string): string {
  return raw
    .replace(/\b([A-Za-z0-9])(?: ([A-Za-z0-9.,:-])){3,}/g, (match) =>
      match.replace(/ /g, '').replace(/,/g, ', '),
    )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function discoverLatestChroniclePdfUrls(): Promise<{
  mainPdfUrl: string | null;
  insertPdfUrls: string[];
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(CHRONICLE_HOME, { signal: controller.signal });
    if (!res.ok) return { mainPdfUrl: null, insertPdfUrls: [] };
    const html = await res.text();
    const matches =
      html.match(/https?:\/\/cornwallchronicle\.org\/wp-content\/uploads\/[^"' >]+\.pdf/gi) ??
      [];

    const normalized = Array.from(
      new Set(matches.map((u) => u.replace(/^http:\/\//i, 'https://'))),
    );

    const monthIssue = normalized.find((u) =>
      /(January|February|March|April|May|June|July|August|September|October|November|December)[_-]\d{4}\.pdf$/i.test(
        u,
      ),
    );
    const mainPdfUrl = monthIssue ?? normalized[0] ?? null;
    const insertPdfUrls = normalized.filter((u) => u !== mainPdfUrl).slice(0, 2);
    return { mainPdfUrl, insertPdfUrls };
  } catch {
    return { mainPdfUrl: null, insertPdfUrls: [] };
  } finally {
    clearTimeout(timer);
  }
}

// The Chronicle's PDF interleaves day numbers, articles and listings in its
// text stream. Rebuild the front-page calendar only if the entire printed
// month agrees with the seven columns. Otherwise leave the page untouched.
type GridText = { str: string; height: number; transform: number[] };

export function chronicleGrid(items: GridText[]) {
  const words = items.map(({ str, height, transform }) => ({
    text: str.trim(), height, x: transform[4], y: transform[5],
  })).filter(w => w.text);
  const sunday = words.find(w => /^sunday$/i.test(w.text));
  if (!sunday) return;
  const month = words.find(w => w.y > sunday.y &&
    /^(January|February|March|April|May|June|July|August|September|October|November|December) \d{4}$/i.test(w.text));
  if (!month) return;
  const first = new Date('1 ' + month.text + ' 00:00 UTC');
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const below = words.filter(w => w.y < sunday.y);
  const labels = below.filter(w => /^\d{1,2}$/.test(w.text) && w.height >= sunday.height * 0.9)
    .sort((a, b) => Number(a.text) - Number(b.text));
  if (labels.length !== days || !days) return;
  const offset = first.getUTCDay();
  const sundayLabel = labels[(7 - offset) % 7];
  const width = (labels[(7 - offset) % 7 + 6].x - sundayLabel.x) / 6;
  const height = labels[0].y - labels[7].y;
  if (width <= 0 || height <= 0) return;
  const column = (x: number) => Math.floor((x - sundayLabel.x) / width + 0.1);
  const row = (y: number) => Math.floor((labels[0].y - y) / height + 0.1);
  if (labels.some((w, i) => Number(w.text) !== i + 1 ||
    column(w.x) !== (offset + i) % 7 || row(w.y) !== Math.floor((offset + i) / 7))) return;

  const cells = new Map<number, typeof words>();
  for (const w of below) {
    if (w.height >= sunday.height * 0.9 || column(w.x) < 0 || column(w.x) > 6) continue;
    const day = row(w.y) * 7 + column(w.x) - offset + 1;
    const key = day >= 1 && day <= days ? day : 0;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key)!.push(w);
  }
  const listingDates: string[] = [];
  const lines = [month.text, 'SUNDAY MONDAY TUESDAY WEDNESDAY THURSDAY FRIDAY SATURDAY'];
  const prefix = first.toISOString().slice(0, 8);
  for (const [day, cell] of [...cells].sort(([a], [b]) => a - b)) {
    const date = day ? prefix + String(day).padStart(2, '0') : 'Undated notes';
    const text = cell.sort((a, b) => Math.abs(a.y - b.y) < 2 ? a.x - b.x : b.y - a.y)
      .map(w => w.text).join(' ').replace(/[\uf075•◆]/g, '•');
    if (day) listingDates.push(...(text.match(/•/g) ?? []).map(() => date));
    lines.push(date + ' ' + text);
  }
  if (!listingDates.length) return;
  // Keep the lead article for editorial synthesis even when the grid below
  // it is a cleaner input for the separate calendar extraction.
  const article = words.filter(w => w.y > month.y + month.height).map(w => w.text).join(' ');
  return { text: lines.join('\n'), listingDates, article };
}

type PrintedGrid = NonNullable<ReturnType<typeof chronicleGrid>>;

// Recover a missing date only when one unambiguous, timed listing occupies
// the entire cell. Partial cells, cancellations and multiple sessions go to
// the calendar editor for review. Never project a weekly rule onto a date.
export function recoverPrintedDates(grid: PrintedGrid, known: Array<{ date: string }>) {
  const occupied = new Set(known.map(item => item.date));
  const recovered: ChronicleDigest['events'] = [];
  const clock = String.raw`(?:1[0-2]|0?[1-9])(?::[0-5]\d)?`;
  const time = String.raw`(?:${clock}\s*[ap]m|noon)`;
  const listing = new RegExp(String.raw`^(\d{4}-\d{2}-\d{2}) • ([^•]{2,72}?) ((?:(?:${time}|${clock})\s*[-–]\s*)?${time}) ([^•]{2,64})$`, 'i');
  for (const line of grid.text.split('\n')) {
    const match = listing.exec(line);
    if (!match) continue;
    const [, date, title, time, location] = match;
    if (occupied.has(date) || /\b(cancel\w*|postpon\w*|reschedul\w*|tentative)\b/i.test(line) ||
        /\b(?:noon|\d+\s*[ap]m)\b/i.test(title + ' ' + location)) continue;
    const footnote = title.endsWith('*') && grid.text.match(/\* (Check with [^•\n]+?)(?= For additions|\n|$)/i);
    if (title.includes('*') && !footnote) continue;
    recovered.push({ date, title: title.replace(/\*$/, ''), time: time.replace(/\s*[-–]\s*/, '–'),
      location, summary: footnote ? footnote[1].trim() : '', isMajor: false, excludeFromTrmnl: isRoutineMeeting(title) });
    occupied.add(date);
  }
  return recovered;
}

export function calendarGaps(expected: string[], actual: Array<{ date: string }>) {
  const missing = new Map<string, number>();
  for (const date of expected) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) missing.set(date, (missing.get(date) ?? 0) + 1);
  }
  for (const { date } of actual) missing.set(date, (missing.get(date) ?? 0) - 1);
  return [...missing].filter(([, n]) => n > 0)
    .map(([date, n]) => `Chronicle calendar may be missing ${n} ${n === 1 ? 'listing' : 'listings'} on ${date}`);
}

async function extractPdfPages(url: string, grids: PrintedGrid[], gridOnly: boolean): Promise<string[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return [];
    const raw = await res.arrayBuffer();
    if (raw.byteLength > 20 * 1024 * 1024) return [];
    const pdf = await getDocumentProxy(new Uint8Array(raw), { verbosity: 0 });
    const page = await pdf.getPage(1);
    const { items } = await page.getTextContent();
    const grid = chronicleGrid(items.filter(item => 'str' in item));
    if (grid) grids.push(grid);
    if (gridOnly) return [];
    const { text } = await extractText(pdf, { mergePages: false });
    if (grid) {
      text[0] = grid.text;
    }
    return text.map((p) => dekernDisplayType(p)).filter((p) => p.length > 0);
  } catch (err) {
    console.warn(`[chronicle] fallback page parse failed on ${url}:`, err);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function splitIntoBatches(blocks: string[], maxChars = 16_500): string[] {
  const batches: string[] = [];
  let current = '';
  for (const block of blocks) {
    const trimmed = block.slice(0, maxChars);
    if (!current) {
      current = trimmed;
    } else if (current.length + 2 + trimmed.length <= maxChars) {
      current += `\n\n${trimmed}`;
    } else {
      batches.push(current);
      current = trimmed;
    }
  }
  if (current) batches.push(current);
  return batches;
}

function toTraceFromCache(
  cache: CachedChronicleRecord,
  startedAt: number,
  fromCache: boolean,
): ChronicleExtractionTrace {
  return {
    fromCache,
    elapsedMs: Date.now() - startedAt,
    discoveredMainPdfUrl: cache.pdfUrl,
    discoveredInsertPdfUrls: cache.insertPdfUrls,
    sourcePdfs: cache.sourcePdfs,
    parallelExtractItems: cache.parallelExtractItems,
    parallelExtractErrors: cache.parallelExtractErrors,
    pageRoutingSummary: cache.pageRoutingSummary,
    combinedChars: cache.combinedChars,
    chunkCount: cache.chunkCount,
    digest: cache.digest,
  };
}

export async function fetchAndParseChronicleWithMeta(): Promise<ChronicleExtractionTrace> {
  const startedAt = Date.now();
  if (!cachedDigest) {
    cachedDigest = await readDiskChronicleCache();
  }

  const { mainPdfUrl, insertPdfUrls } = await discoverLatestChroniclePdfUrls();
  if (!mainPdfUrl) {
    if (cachedDigest) return toTraceFromCache(cachedDigest, startedAt, true);
    return {
      fromCache: false,
      elapsedMs: Date.now() - startedAt,
      discoveredMainPdfUrl: null,
      discoveredInsertPdfUrls: [],
      sourcePdfs: [],
      parallelExtractItems: [],
      parallelExtractErrors: [],
      combinedChars: 0,
      chunkCount: 0,
      digest: null,
    };
  }

  if (
    cachedDigest &&
    cachedDigest.pdfUrl === mainPdfUrl &&
    cachedDigest.expiresAt > Date.now()
  ) {
    return toTraceFromCache(cachedDigest, startedAt, true);
  }

  const parallelKey = requireParallelApiKey();

  const allUrls = [mainPdfUrl, ...insertPdfUrls];

    // Step 1: Primary extraction via Parallel /v1/extract (same engine as platform.parallel.ai/play/extract).
    // Omit custom fetch_policy so immutable monthly PDFs use Parallel's dynamic index + native 15s-60s PDF fetch window
    // rather than forcing a 12s live re-crawl against cornwallchronicle.org's WAF every 24h.
    const extractRes = await postParallelJson<{
      results?: Array<{
        url?: string;
        title?: string;
        publish_date?: string;
        full_content?: string;
        excerpts?: string[];
      }>;
      errors?: Array<{
        url?: string;
        error_type?: string;
        http_status_code?: number;
        error?: string;
      }>;
    }>(
      '/v1/extract',
      {
        urls: allUrls,
        objective:
          'Extract the Cornwall Chronicle issue month/year, all community calendar dates and event flyers, Cornwall Briefs civic news, and Nature Notes / local lore.',
        search_queries: [
          'community calendar events schedule AM PM',
          'Cornwall Briefs Town Hall Library',
          'Nature Notes observations local history',
        ],
        advanced_settings: {
          excerpt_settings: {
            max_chars_per_result: 20_000,
          },
          full_content: {
            max_chars_per_result: 60_000,
          },
        },
      },
      parallelKey,
      28_000,
    );

    const parallelExtractItems: ParallelExtractedPage[] = [];
    const parallelExtractErrors: ParallelExtractFailure[] = [];
    const extractedByUrl = new Map<
      string,
      { fullMarkdown: string; excerpts: string[] }
    >();

    for (const r of extractRes?.results ?? []) {
      const url = String(r.url ?? '');
      const excerpts = Array.isArray(r.excerpts)
        ? r.excerpts.map((e) => dekernDisplayType(String(e ?? ''))).filter(Boolean)
        : [];
      const fullMarkdown = r.full_content ? dekernDisplayType(r.full_content) : '';
      if (url && (fullMarkdown || excerpts.length > 0)) {
        extractedByUrl.set(url, { fullMarkdown, excerpts });
        parallelExtractItems.push({
          url,
          title: String(r.title ?? url.split('/').pop() ?? 'Chronicle PDF'),
          publishedAt: r.publish_date ? String(r.publish_date) : undefined,
          excerpts,
          ...(fullMarkdown ? { fullContentPreview: fullMarkdown.slice(0, 2500) } : {}),
        });
      }
    }

    for (const err of extractRes?.errors ?? []) {
      const statusSuffix = err.http_status_code ? ` (HTTP ${err.http_status_code})` : '';
      parallelExtractErrors.push({
        url: String(err.url ?? ''),
        error: `${String(err.error ?? err.error_type ?? 'extract_error')}${statusSuffix}`,
      });
    }

    // Step 2: Classify extracted content into Calendar/Flyer Track vs Editorial/Briefs Track
    const sourcePdfs: ChronicleSourcePdfMeta[] = [];
    const calendarBlocks: string[] = [];
    const grids: PrintedGrid[] = [];
    const editorialBlocks: string[] = [];
    const calendarRouteLabels: string[] = [];
    const editorialRouteLabels: string[] = [];
    let combinedChars = 0;

    for (const url of allUrls) {
      const shortName = url.split('/').pop() ?? url;
      const isInsert = url !== mainPdfUrl;
      const fromParallel = extractedByUrl.get(url);

      if (fromParallel) {
        // A Markdown transcription has no coordinates. Check its coverage
        // against the main issue's original cells once per uncached issue.
        if (!isInsert) await extractPdfPages(url, grids, true);
        const text =
          fromParallel.fullMarkdown || fromParallel.excerpts.join('\n\n');
        sourcePdfs.push({
          url,
          method: 'parallel-extract',
          charCount: text.length,
        });
        combinedChars += text.length;

        if (isInsert || text.length < 3500) {
          calendarBlocks.push(`### INSERT / FLYER (${shortName}):\n${text}`);
          editorialBlocks.push(`### INSERT NOTE (${shortName}):\n${text}`);
          calendarRouteLabels.push(`${shortName} [parallel]`);
        } else {
          // Parallel /v1/extract returned the multi-page PDF in Markdown!
          // Split across paragraph boundaries so pages 4-7 (Cornwall Briefs & back-page flyers) are never truncated at 16k chars.
          const markdownSections = splitIntoBatches(text.split(/\n{2,}/), 14_500);
          markdownSections.forEach((sec, sIdx) => {
            const label = `${shortName}#${sIdx + 1}`;
            const timeHits = (
              sec.match(/\b\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?|AM|PM|noon)\b/gi) ??
              []
            ).length;
            const hasCalCue =
              /\b(SUNDAY|MONDAY|COMING EVENTS|Annual|Fair|Exhibition|Library)\b/i.test(sec) ||
              timeHits >= 4;
            if (hasCalCue) {
              calendarBlocks.push(`### CHRONICLE EXTRACT (${label}):\n${sec}`);
              calendarRouteLabels.push(`${label}[parallel]`);
            }
            editorialBlocks.push(`### CHRONICLE EDITORIAL (${label}):\n${sec}`);
            editorialRouteLabels.push(`${label}[parallel]`);
          });
        }
        continue;
      }

      const pages = await extractPdfPages(url, grids, false);
      const article = !isInsert && grids[0]?.article;
      if (article) {
        editorialBlocks.push(article);
        editorialRouteLabels.push('p1');
      }
      const totalPdfChars = pages.reduce((acc, p) => acc + p.length, 0);
      sourcePdfs.push({
        url,
        method: totalPdfChars > 0 ? 'unpdf' : 'empty',
        charCount: totalPdfChars,
      });
      combinedChars += totalPdfChars;

      pages.forEach((pageText, idx) => {
        const pageNum = idx + 1;
        const timeHits = (
          pageText.match(/\b\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?|AM|PM|noon)\b/gi) ??
          []
        ).length;
        const hasCalendarGridHeader =
          /\bSUNDAY\s+MONDAY\s+TUESDAY\b/i.test(pageText) ||
          /\bCOMING EVENTS\b/i.test(pageText);
        const isFlyerPage = pageText.length < 2800 || isInsert;
        const isCalendarPage = hasCalendarGridHeader || timeHits >= 8 || isFlyerPage;
        const isEditorialPage = !hasCalendarGridHeader && pageText.length >= 2000;

        if (isCalendarPage) {
          calendarBlocks.push(
            `### ${shortName} PAGE ${pageNum}${isFlyerPage ? ' (FLYER)' : ' (CALENDAR)'}:\n${pageText}`,
          );
          calendarRouteLabels.push(`p${pageNum}${isFlyerPage ? '(flyer)' : '(cal)'}`);
        }
        if (isEditorialPage) {
          editorialBlocks.push(`### ${shortName} PAGE ${pageNum}:\n${pageText}`);
          editorialRouteLabels.push(`p${pageNum}`);
        }
      });
    }

    if (calendarBlocks.length === 0 && editorialBlocks.length === 0) {
      throw new Error(`No text extracted from Chronicle PDFs (${allUrls.join(', ')})`);
    }

    // Step 3: Focused two-track structured synthesis (Calendar/Flyers vs Editorial/Briefs)
    const calendarBatches = splitIntoBatches(calendarBlocks, 16_000);
    const calBatches = calendarBatches.slice(0, 2);
    const edBatches = splitIntoBatches(editorialBlocks, 16_000).slice(0, 2);
    const totalCalls = calBatches.length + edBatches.length;

    const pageRoutingSummary = `Calendar/Flyer track: ${calendarRouteLabels.join(', ') || 'none'} (${calBatches.length} pass) • Editorial track: ${editorialRouteLabels.join(', ') || 'none'} (${edBatches.length} pass)`;

    const [calResults, edResults] = await Promise.all([
      Promise.all(
        calBatches.map((batch, idx) =>
          parallelChatJson<{
            issueLabel?: string;
            listingDates?: string[];
            events?: ChronicleDigest['events'];
          }>({
            systemPrompt:
              'You extract structured public community events strictly from the supplied Cornwall Chronicle calendar & flyer pages without inventing facts.',
            userPrompt: `Inventory every listing in every occupied grid cell and flyer for batch ${idx + 1}/${calBatches.length}, then extract one event per dated occurrence. Include routine board and committee meetings, even abbreviated ones such as ZBA. Preserve separately printed dates or times of the same program. Use YYYY-MM-DD only for explicit dates. Leave recurring-only entries as EVERY MON, etc. Never project sessions onto unlisted dates. Use TBA when the time is unclear. Do not add empty dates or holiday labels without an event.\n\n${batch}`,
            schemaName: 'chronicle_events',
            schema: CHRONICLE_EVENTS_SCHEMA,
            model: 'speed',
            timeoutMs: 34_000,
          }),
        ),
      ),
      Promise.all(
        edBatches.map((batch, idx) =>
          parallelChatJson<{
            issueLabel?: string;
            briefs?: ChronicleDigest['briefs'];
            natureAndLore?: ChronicleDigest['natureAndLore'];
          }>({
            systemPrompt:
              'You extract structured hyperlocal newspaper briefs and nature/history notes strictly from the supplied Cornwall Chronicle editorial pages without inventing facts.',
            userPrompt: `Extract the issue month/year, notable Cornwall civic/community news briefs, and charming Cornwall nature observations or local lore from editorial batch ${idx + 1}/${edBatches.length}. CRITICAL TEMPORAL RULE: Remember this monthly newsletter was printed at the start of the month. Never rewrite a retrospective essay about a prior year (e.g. 2024 voter turnout when another town won in 2025) as a present-tense current win — always put the exact year in the headline and mark isRetrospective=true. If a brief announces a specific dated hearing/meeting, populate eventDate as YYYY-MM-DD.\n\n${batch}`,
            schemaName: 'chronicle_editorial',
            schema: CHRONICLE_EDITORIAL_SCHEMA,
            model: 'speed',
            timeoutMs: 32_000,
          }),
        ),
      ),
    ]);

    const validCal = calResults.filter(
      (r): r is NonNullable<(typeof calResults)[number]> => Boolean(r),
    );
    const validEd = edResults.filter(
      (r): r is NonNullable<(typeof edResults)[number]> => Boolean(r),
    );

    if (validCal.length === 0 && validEd.length === 0) {
      throw new Error('Parallel Chronicle PDF synthesis returned no structured sections');
    }

    const issueLabel =
      [...validCal, ...validEd]
        .map((c) => c.issueLabel?.trim())
        .find((lbl) => lbl && !/unknown|not specified/i.test(lbl)) ?? 'CURRENT ISSUE';

    const seenEvents = new Set<string>();
    const mergedEvents: ChronicleDigest['events'] = [];
    for (const c of validCal) {
      for (const ev of c.events ?? []) {
        const key = `${ev.date}:${ev.title.toLowerCase()}:${ev.time}`;
        if (!seenEvents.has(key)) {
          seenEvents.add(key);
          mergedEvents.push(ev.excludeFromTrmnl ? { ...ev, isMajor: false } : ev);
        }
      }
    }

    const seenBriefs = new Set<string>();
    const mergedBriefs: ChronicleDigest['briefs'] = [];
    for (const c of validEd) {
      for (const b of c.briefs ?? []) {
        const key = b.headline.toLowerCase().trim();
        if (key && !seenBriefs.has(key)) {
          seenBriefs.add(key);
          mergedBriefs.push(b);
        }
      }
    }

    const seenLore = new Set<string>();
    const mergedLore: ChronicleDigest['natureAndLore'] = [];
    for (const c of validEd) {
      for (const n of c.natureAndLore ?? []) {
        const key = n.title.toLowerCase().trim();
        if (key && !seenLore.has(key)) {
          seenLore.add(key);
          mergedLore.push({
            title: n.title,
            snippet: n.snippet,
            ...(n.byline ? { byline: n.byline } : {}),
          });
        }
      }
    }

    const calendarWarnings = new Set<string>();
    for (const grid of grids) {
      mergedEvents.push(...recoverPrintedDates(grid, mergedEvents));
      for (const gap of calendarGaps(grid.listingDates, mergedEvents)) calendarWarnings.add(gap);
    }
    for (const result of validCal) {
      for (const gap of calendarGaps(result.listingDates ?? [], mergedEvents)) calendarWarnings.add(gap);
    }
    if (!validCal.length || validCal.length < calBatches.length ||
        calendarBatches.length > calBatches.length || calendarBlocks.some(b => b.length > 16_000)) {
      calendarWarnings.add('Chronicle calendar extraction was incomplete. Check the issue and inserts.');
    }
    const digest: ChronicleDigest = {
      issueLabel,
      pdfUrl: mainPdfUrl,
      fetchedAt: new Date().toISOString(),
      events: mergedEvents,
      ...(calendarWarnings.size ? { calendarWarnings: [...calendarWarnings] } : {}),
      briefs: mergedBriefs.slice(0, 16),
      natureAndLore: mergedLore.slice(0, 12),
    };

    cachedDigest = {
      pdfUrl: mainPdfUrl,
      insertPdfUrls,
      sourcePdfs,
      parallelExtractItems,
      parallelExtractErrors,
      pageRoutingSummary,
      combinedChars,
      chunkCount: totalCalls,
      expiresAt: Date.now() + 24 * 60 * 60 * 1000,
      digest,
    };
    await writeDiskChronicleCache(cachedDigest);

    return toTraceFromCache(cachedDigest, startedAt, false);
}

export async function fetchAndParseChronicle(): Promise<ChronicleDigest | null> {
  const res = await fetchAndParseChronicleWithMeta();
  return res.digest;
}

/**
 * Fetch Chronicle digest via the Vercel 24h CDN-cached /api/chronicle endpoint when deployed,
 * falling back to direct in-process parsing in local dev or on cache warm.
 */
export async function getChronicleDigestWithMeta(
  requestOrigin?: string,
  forceRefresh = false,
): Promise<ChronicleExtractionTrace> {
  const startedAt = Date.now();
  if (!forceRefresh && !cachedDigest) {
    cachedDigest = await readDiskChronicleCache();
  }
  if (!forceRefresh && cachedDigest && cachedDigest.expiresAt > Date.now()) {
    return toTraceFromCache(cachedDigest, startedAt, true);
  }

  if (
    !forceRefresh &&
    requestOrigin &&
    !requestOrigin.includes('localhost') &&
    !requestOrigin.includes('127.0.0.1')
  ) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 32_000);
    try {
      const res = await fetch(`${requestOrigin}/api/chronicle`, {
        signal: controller.signal,
      });
      if (res.ok) {
        const digest = (await res.json()) as ChronicleDigest;
        if (digest?.pdfUrl) {
          cachedDigest = {
            pdfUrl: digest.pdfUrl,
            insertPdfUrls: [],
            sourcePdfs: [{ url: digest.pdfUrl, method: 'parallel-extract', charCount: 0 }],
            parallelExtractItems: [],
            parallelExtractErrors: [],
            pageRoutingSummary: 'Served via 24h Edge CDN /api/chronicle',
            combinedChars: 0,
            chunkCount: 0,
            expiresAt: Date.now() + 6 * 60 * 60 * 1000,
            digest,
          };
          return toTraceFromCache(cachedDigest, startedAt, true);
        }
      }
    } catch {
      // Fall through to direct parse
    } finally {
      clearTimeout(timer);
    }
  }

  if (forceRefresh) {
    cachedDigest = null;
    await clearDiskChronicleCache();
  }
  return fetchAndParseChronicleWithMeta();
}

export async function getChronicleDigest(requestOrigin?: string): Promise<ChronicleDigest | null> {
  const res = await getChronicleDigestWithMeta(requestOrigin);
  return res.digest;
}
