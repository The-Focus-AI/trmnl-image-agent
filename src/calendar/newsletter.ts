import { getCornwallClock } from '../seasonal.js';
import { parallelChatJson } from '../sources/parallel.js';
import {
  getNewsletterDraft,
  listCalendarEvents,
  saveNewsletterDraft,
} from './store.js';
import type {
  CalendarEventRecord,
  WeeklyNewsletterDraft,
} from './types.js';

export interface WeekWindow {
  weekId: string;
  weekStartIso: string;
  weekEndIso: string;
}

function formatUtcYmd(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getWeekWindow(now: Date = new Date()): WeekWindow {
  const clock = getCornwallClock(now);
  const utcMidday = new Date(Date.UTC(clock.year, clock.month - 1, clock.day, 12, 0, 0));
  const dayOfWeek = utcMidday.getUTCDay(); // 0=Sun..6=Sat
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

  const monday = new Date(utcMidday);
  monday.setUTCDate(utcMidday.getUTCDate() + diffToMonday);

  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);

  // ISO week number calculation
  const thursday = new Date(monday);
  thursday.setUTCDate(monday.getUTCDate() + 3);
  const isoYear = thursday.getUTCFullYear();
  const jan4 = new Date(Date.UTC(isoYear, 0, 4, 12, 0, 0));
  const jan4Day = jan4.getUTCDay() || 7;
  const firstMonday = new Date(jan4);
  firstMonday.setUTCDate(jan4.getUTCDate() - (jan4Day - 1));
  const weekNum =
    Math.round((monday.getTime() - firstMonday.getTime()) / (7 * 86_400_000)) + 1;

  return {
    weekId: `${isoYear}-W${String(weekNum).padStart(2, '0')}`,
    weekStartIso: formatUtcYmd(monday),
    weekEndIso: formatUtcYmd(sunday),
  };
}

export function parseWeekIdToWindow(weekId: string): WeekWindow | null {
  const match = /^(\d{4})-W(\d{2})$/.exec(weekId.trim());
  if (!match) return null;
  const isoYear = Number(match[1]);
  const weekNum = Number(match[2]);
  if (weekNum < 1 || weekNum > 53) return null;

  const jan4 = new Date(Date.UTC(isoYear, 0, 4, 12, 0, 0));
  const jan4Day = jan4.getUTCDay() || 7;
  const firstMonday = new Date(jan4);
  firstMonday.setUTCDate(jan4.getUTCDate() - (jan4Day - 1));

  const monday = new Date(firstMonday);
  monday.setUTCDate(firstMonday.getUTCDate() + (weekNum - 1) * 7);

  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);

  return {
    weekId: `${isoYear}-W${String(weekNum).padStart(2, '0')}`,
    weekStartIso: formatUtcYmd(monday),
    weekEndIso: formatUtcYmd(sunday),
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatReadableDay(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  }).format(dt);
}

function groupEventsByDate(
  events: CalendarEventRecord[],
): Array<{ date: string; label: string; items: CalendarEventRecord[] }> {
  const map = new Map<string, CalendarEventRecord[]>();
  const sorted = [...events].sort((a, b) => {
    const dc = a.date.localeCompare(b.date);
    if (dc !== 0) return dc;
    return a.time.localeCompare(b.time);
  });

  for (const ev of sorted) {
    const list = map.get(ev.date) ?? [];
    list.push(ev);
    map.set(ev.date, list);
  }

  return Array.from(map.entries()).map(([date, items]) => ({
    date,
    label: formatReadableDay(date),
    items,
  }));
}

export function renderNewsletterFormats(params: {
  weekId: string;
  weekStartIso: string;
  weekEndIso: string;
  subject: string;
  introNote: string;
  events: CalendarEventRecord[];
}): { html: string; markdown: string; plainText: string } {
  const groups = groupEventsByDate(params.events);
  const rangeLabel = `${formatReadableDay(params.weekStartIso)} – ${formatReadableDay(params.weekEndIso)}`;

  // Markdown
  const mdLines: string[] = [
    `# ${params.subject}`,
    `_${rangeLabel} (${params.weekId})_`,
    '',
    params.introNote.trim(),
    '',
  ];

  // Plain text
  const txtLines: string[] = [
    params.subject.toUpperCase(),
    `${rangeLabel} (${params.weekId})`,
    '='.repeat(48),
    '',
    params.introNote.trim(),
    '',
  ];

  // HTML
  const htmlGroups: string[] = [];

  if (groups.length === 0) {
    mdLines.push('_No approved community events are scheduled for this week yet._');
    txtLines.push('No approved community events are scheduled for this week yet.');
    htmlGroups.push(
      '<p style="color:#444;font-style:italic;">No approved community events are scheduled for this week yet.</p>',
    );
  } else {
    for (const group of groups) {
      mdLines.push(`## ${group.label}`);
      txtLines.push(group.label.toUpperCase());
      txtLines.push('-'.repeat(group.label.length));

      const htmlItems: string[] = [];
      for (const ev of group.items) {
        const whereTime = [ev.time, ev.location].filter(Boolean).join(' · ');
        const titleMd = ev.url ? `[${ev.title}](${ev.url})` : `**${ev.title}**`;
        mdLines.push(`- ${titleMd} — ${whereTime}`);
        if (ev.summary) mdLines.push(`  ${ev.summary}`);

        txtLines.push(`* ${ev.title} (${whereTime})`);
        if (ev.summary) txtLines.push(`  ${ev.summary}`);
        if (ev.url) txtLines.push(`  ${ev.url}`);

        const titleHtml = ev.url
          ? `<a href="${escapeHtml(ev.url)}" style="color:#111;text-decoration:underline;">${escapeHtml(ev.title)}</a>`
          : escapeHtml(ev.title);
        const summaryHtml = ev.summary
          ? `<div style="margin-top:4px;color:#333;font-size:14px;line-height:1.45;">${escapeHtml(ev.summary)}</div>`
          : '';
        htmlItems.push(
          `<li style="margin-bottom:12px;"><strong>${titleHtml}</strong> <span style="color:#555;font-size:14px;">(${escapeHtml(whereTime)})</span>${summaryHtml}</li>`,
        );
      }
      mdLines.push('');
      txtLines.push('');

      htmlGroups.push(
        `<section style="margin-bottom:20px;">
  <h2 style="font-size:16px;border-bottom:1px solid #ddd;padding-bottom:4px;margin:0 0 10px 0;">${escapeHtml(group.label)}</h2>
  <ul style="padding-left:18px;margin:0;">${htmlItems.join('\n    ')}</ul>
</section>`,
      );
    }
  }

  mdLines.push('---', 'Published by **The Cornwall Dispatch** · Cornwall, Connecticut');
  txtLines.push('------------------------------------------------', 'Published by The Cornwall Dispatch · Cornwall, Connecticut');

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${escapeHtml(params.subject)}</title></head>
<body style="font-family:Georgia,serif;max-width:640px;margin:0 auto;padding:24px;color:#111;background:#fff;line-height:1.5;">
  <header style="border-bottom:2px solid #111;padding-bottom:12px;margin-bottom:18px;">
    <div style="font-size:12px;letter-spacing:1.2px;text-transform:uppercase;color:#555;">The Cornwall Dispatch · ${escapeHtml(rangeLabel)}</div>
    <h1 style="font-size:24px;margin:6px 0 0 0;">${escapeHtml(params.subject)}</h1>
  </header>
  <p style="font-size:16px;margin:0 0 22px 0;">${escapeHtml(params.introNote.trim())}</p>
  ${htmlGroups.join('\n  ')}
  <footer style="border-top:1px solid #ddd;padding-top:12px;margin-top:24px;font-size:12px;color:#666;">
    Published by The Cornwall Dispatch · Cornwall, Connecticut
  </footer>
</body>
</html>`;

  return {
    html,
    markdown: mdLines.join('\n'),
    plainText: txtLines.join('\n'),
  };
}

async function draftIntroWithParallel(
  window: WeekWindow,
  events: CalendarEventRecord[],
): Promise<{ subject: string; introNote: string }> {
  const rangeLabel = `${formatReadableDay(window.weekStartIso)} to ${formatReadableDay(window.weekEndIso)}`;
  const fallbackSubject = `The Cornwall Dispatch: Week of ${formatReadableDay(window.weekStartIso)}`;
  const fallbackIntro =
    events.length > 0
      ? `Here is what is on the calendar around Cornwall from ${rangeLabel}. Stop by a neighborly gathering, catch up at the library, or mark your week ahead.`
      : `A quiet week ahead in Cornwall from ${rangeLabel}. Check back as new town, library, and community gatherings are posted.`;

  const eventLines = events
    .slice(0, 15)
    .map((ev) => `- ${ev.date} (${ev.time}) ${ev.title} @ ${ev.location}`)
    .join('\n');

  const ai = await parallelChatJson<{ subject: string; introNote: string }>({
    systemPrompt:
      'You are the editor of The Cornwall Dispatch, a warm, neighborly small-town bulletin in Cornwall, Connecticut. Write a concise email subject line and a 2-3 sentence warm intro note.',
    userPrompt: `Week: ${window.weekId} (${rangeLabel})\nApproved events (${events.length}):\n${eventLines || '(none yet)'}`,
    schemaName: 'cornwall_weekly_newsletter_intro',
    // parallelChatJson types model as 'lite' | 'base' | 'core', while Parallel accepts 'speed'
    model: 'speed' as unknown as 'lite',
    timeoutMs: 12_000,
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['subject', 'introNote'],
      properties: {
        subject: { type: 'string' },
        introNote: { type: 'string' },
      },
    },
  });

  if (!ai?.subject?.trim() || !ai?.introNote?.trim()) {
    return { subject: fallbackSubject, introNote: fallbackIntro };
  }

  return {
    subject: ai.subject.trim(),
    introNote: ai.introNote.trim(),
  };
}

export async function generateWeeklyNewsletterDraft(options?: {
  weekId?: string;
  now?: Date;
  includedEventIds?: string[];
  subject?: string;
  introNote?: string;
  status?: 'draft' | 'published';
}): Promise<WeeklyNewsletterDraft> {
  const now = options?.now ?? new Date();
  const window = options?.weekId
    ? (parseWeekIdToWindow(options.weekId) ?? getWeekWindow(now))
    : getWeekWindow(now);

  const allApproved = await listCalendarEvents({ status: 'approved' });
  const selectedEvents = options?.includedEventIds
    ? allApproved.filter((ev) => options.includedEventIds!.includes(ev.id))
    : allApproved.filter(
        (ev) => ev.date >= window.weekStartIso && ev.date <= window.weekEndIso,
      );

  const existing = await getNewsletterDraft(window.weekId);
  const intro =
    options?.subject && options?.introNote
      ? { subject: options.subject.trim(), introNote: options.introNote.trim() }
      : await draftIntroWithParallel(window, selectedEvents);

  const subject = options?.subject?.trim() || intro.subject;
  const introNote = options?.introNote?.trim() || intro.introNote;

  const rendered = renderNewsletterFormats({
    weekId: window.weekId,
    weekStartIso: window.weekStartIso,
    weekEndIso: window.weekEndIso,
    subject,
    introNote,
    events: selectedEvents,
  });

  const nowIso = now.toISOString();
  const draft: WeeklyNewsletterDraft = {
    weekId: window.weekId,
    weekStartIso: window.weekStartIso,
    weekEndIso: window.weekEndIso,
    status: options?.status ?? existing?.status ?? 'draft',
    subject,
    introNote,
    includedEventIds: selectedEvents.map((ev) => ev.id),
    html: rendered.html,
    markdown: rendered.markdown,
    plainText: rendered.plainText,
    generatedAt: existing?.generatedAt ?? nowIso,
    updatedAt: nowIso,
  };

  await saveNewsletterDraft(draft);
  return draft;
}

export async function updateWeeklyNewsletterDraft(
  weekId: string,
  patch: {
    subject?: string;
    introNote?: string;
    status?: 'draft' | 'published';
    includedEventIds?: string[];
  },
): Promise<WeeklyNewsletterDraft | null> {
  const existing = await getNewsletterDraft(weekId);
  if (!existing) return null;

  const allApproved = await listCalendarEvents({ status: 'approved' });
  const includedIds = patch.includedEventIds ?? existing.includedEventIds;
  const events = allApproved.filter((ev) => includedIds.includes(ev.id));

  const subject = patch.subject?.trim() || existing.subject;
  const introNote = patch.introNote?.trim() || existing.introNote;
  const rendered = renderNewsletterFormats({
    weekId: existing.weekId,
    weekStartIso: existing.weekStartIso,
    weekEndIso: existing.weekEndIso,
    subject,
    introNote,
    events,
  });

  const updated: WeeklyNewsletterDraft = {
    ...existing,
    status: patch.status ?? existing.status,
    subject,
    introNote,
    includedEventIds: events.map((ev) => ev.id),
    html: rendered.html,
    markdown: rendered.markdown,
    plainText: rendered.plainText,
    updatedAt: new Date().toISOString(),
  };

  await saveNewsletterDraft(updated);
  return updated;
}
