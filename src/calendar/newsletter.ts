import {
  LEDGER_EMAIL_PALETTE,
  sanitizeLedgerText,
} from '../design/ledger-tokens.js';
import { getLatestFullDataView } from '../history.js';
import { getCornwallClock } from '../seasonal.js';
import { parallelChatJson, requireParallelApiKey } from '../sources/parallel.js';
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

async function loadOptionalLiveTelemetry(): Promise<{
  weatherLine?: string;
  riverLine?: string;
}> {
  try {
    const view = await getLatestFullDataView();
    if (!view) return {};
    const { weather, river } = view.edition;
    const weatherLine = sanitizeLedgerText(
      `${weather.currentTempF}°F · ${weather.conditions} (H ${weather.highF}° / L ${weather.lowF}°)`,
    );
    const riverLine =
      river.dischargeCfs !== null
        ? sanitizeLedgerText(`${river.dischargeCfs} cfs · ${river.statusLabel}`)
        : sanitizeLedgerText(river.statusLabel || 'Monitoring');
    return { weatherLine, riverLine };
  } catch {
    return {};
  }
}

export function renderNewsletterFormats(params: {
  weekId: string;
  weekStartIso: string;
  weekEndIso: string;
  subject: string;
  introNote: string;
  events: CalendarEventRecord[];
  weatherLine?: string;
  riverLine?: string;
}): { html: string; markdown: string; plainText: string } {
  const palette = LEDGER_EMAIL_PALETTE;
  const groups = groupEventsByDate(params.events);
  const cleanSubject = sanitizeLedgerText(params.subject);
  const cleanIntro = sanitizeLedgerText(params.introNote);
  const rangeLabel = `${formatReadableDay(params.weekStartIso)} to ${formatReadableDay(params.weekEndIso)}`;

  const mdLines: string[] = [
    `# ${cleanSubject}`,
    `_${rangeLabel} (${params.weekId})_`,
    '',
    cleanIntro,
    '',
  ];

  const txtLines: string[] = [
    cleanSubject.toUpperCase(),
    `${rangeLabel} (${params.weekId})`,
    '='.repeat(48),
    '',
    cleanIntro,
    '',
  ];

  const htmlGroups: string[] = [];

  if (groups.length === 0) {
    mdLines.push('_No approved community events are scheduled for this week yet._');
    txtLines.push('No approved community events are scheduled for this week yet.');
    htmlGroups.push(
      `<tr><td style="padding:18px 28px;font-family:${palette.fontBody};font-size:15px;color:${palette.muted};font-style:italic;">No approved community events are scheduled for this week yet.</td></tr>`,
    );
  } else {
    for (const group of groups) {
      mdLines.push(`## ${group.label}`);
      txtLines.push(group.label.toUpperCase());
      txtLines.push('-'.repeat(group.label.length));

      const eventRows: string[] = [];
      group.items.forEach((ev, idx) => {
        const cleanTitle = sanitizeLedgerText(ev.title);
        const cleanTime = sanitizeLedgerText(ev.time);
        const cleanLocation = sanitizeLedgerText(ev.location);
        const cleanSummary = sanitizeLedgerText(ev.summary);
        const whereTime = [cleanTime, cleanLocation].filter(Boolean).join(' · ');

        const titleMd = ev.url ? `[${cleanTitle}](${ev.url})` : `**${cleanTitle}**`;
        mdLines.push(`- ${titleMd}: ${whereTime}`);
        if (cleanSummary) mdLines.push(`  ${cleanSummary}`);

        txtLines.push(`* ${cleanTitle} (${whereTime})`);
        if (cleanSummary) txtLines.push(`  ${cleanSummary}`);
        if (ev.url) txtLines.push(`  ${ev.url}`);

        const titleHtml = ev.url
          ? `<a href="${escapeHtml(ev.url)}" style="color:${palette.ink};text-decoration:underline;">${escapeHtml(cleanTitle)}</a>`
          : escapeHtml(cleanTitle);
        const summaryHtml = cleanSummary
          ? `<div style="margin-top:4px;color:${palette.muted};font-size:14px;line-height:1.45;">${escapeHtml(cleanSummary)}</div>`
          : '';

        eventRows.push(`
          <tr>
            <td style="padding:10px 0;${idx > 0 ? `border-top:1px solid ${palette.border};` : ''}vertical-align:top;width:118px;font-family:${palette.fontBody};font-size:13px;font-weight:700;color:${palette.accent};">
              ${escapeHtml(cleanTime || 'See details')}
            </td>
            <td style="padding:10px 0 10px 12px;${idx > 0 ? `border-top:1px solid ${palette.border};` : ''}vertical-align:top;font-family:${palette.fontBody};">
              <div style="font-size:15px;font-weight:700;color:${palette.ink};line-height:1.35;">${titleHtml}</div>
              <div style="font-size:13px;color:${palette.muted};margin-top:2px;">${escapeHtml(cleanLocation || 'Cornwall, CT')}</div>
              ${summaryHtml}
            </td>
          </tr>`);
      });

      mdLines.push('');
      txtLines.push('');

      htmlGroups.push(`
        <tr>
          <td style="padding:16px 28px 6px;">
            <h2 style="font-family:${palette.fontDisplay};font-size:19px;font-weight:700;color:${palette.ink};margin:0 0 8px;padding-bottom:6px;border-bottom:1.5px solid ${palette.ink};">${escapeHtml(group.label)}</h2>
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
              ${eventRows.join('')}
            </table>
          </td>
        </tr>`);
    }
  }

  mdLines.push('---', 'Published by **The Cornwall Dispatch** · Cornwall, Connecticut');
  txtLines.push(
    '------------------------------------------------',
    'Published by The Cornwall Dispatch · Cornwall, Connecticut',
  );

  const telemetryStripHtml =
    params.weatherLine || params.riverLine
      ? `
        <tr>
          <td style="padding:14px 28px;background-color:${palette.tintBg};border-top:1px solid ${palette.border};border-bottom:1px solid ${palette.border};">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
              <tr>
                <td style="width:50%;vertical-align:top;padding-right:10px;font-family:${palette.fontBody};">
                  <div style="font-size:13px;font-weight:700;color:${palette.accent};">Cornwall weather</div>
                  <div style="font-size:14px;font-weight:700;color:${palette.ink};margin-top:2px;">${escapeHtml(params.weatherLine || 'Updating forecast')}</div>
                </td>
                <td style="width:50%;vertical-align:top;padding-left:10px;border-left:1px solid ${palette.border};font-family:${palette.fontBody};">
                  <div style="font-size:13px;font-weight:700;color:${palette.accent};">Housatonic River</div>
                  <div style="font-size:14px;font-weight:700;color:${palette.ink};margin-top:2px;">${escapeHtml(params.riverLine || 'USGS 01199000')}</div>
                </td>
              </tr>
            </table>
          </td>
        </tr>`
      : '';

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(cleanSubject)}</title>
</head>
<body style="margin:0;padding:0;background-color:${palette.outerBg};color:${palette.ink};font-family:${palette.fontBody};-webkit-text-size-adjust:100%;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:${palette.outerBg};padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:${palette.maxWidth ?? 620}px;background-color:${palette.cardBg};border:1px solid ${palette.border};border-collapse:collapse;">
          <tr>
            <td style="padding:26px 28px 18px;border-bottom:4px double ${palette.ink};text-align:center;">
              <div style="font-size:13px;color:${palette.muted};margin-bottom:6px;">Cornwall and West Cornwall, Connecticut &middot; ${escapeHtml(rangeLabel)} (${escapeHtml(params.weekId)})</div>
              <div style="font-family:${palette.fontDisplay};font-size:32px;font-weight:700;line-height:1.05;color:${palette.ink};">The Cornwall Dispatch</div>
            </td>
          </tr>
          <tr>
            <td style="padding:22px 28px 18px;">
              <h1 style="font-family:${palette.fontDisplay};font-size:25px;line-height:1.16;margin:0 0 12px;color:${palette.ink};">${escapeHtml(cleanSubject)}</h1>
              <p style="font-size:15px;line-height:1.6;margin:0;color:${palette.ink};">${escapeHtml(cleanIntro)}</p>
            </td>
          </tr>
          ${telemetryStripHtml}
          ${htmlGroups.join('\n')}
          <tr>
            <td style="padding:18px 28px 24px;border-top:1px solid ${palette.border};background-color:${palette.tintBg};font-family:${palette.fontBody};font-size:13px;line-height:1.5;color:${palette.muted};">
              <div style="font-weight:700;color:${palette.ink};margin-bottom:4px;">The Cornwall Dispatch</div>
              <div>Published for Cornwall, Connecticut &middot; Weekly Broadsheet Edition</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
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
  requireParallelApiKey();
  const rangeLabel = `${formatReadableDay(window.weekStartIso)} to ${formatReadableDay(window.weekEndIso)}`;

  const eventLines = events
    .slice(0, 15)
    .map((ev) => `- ${ev.date} (${ev.time}) ${ev.title} @ ${ev.location}`)
    .join('\n');

  const ai = await parallelChatJson<{ subject: string; introNote: string }>({
    systemPrompt:
      'You are the editor of The Cornwall Dispatch, a warm, neighborly small-town broadsheet in Cornwall, Connecticut. Write a concise email subject line and a 2-3 sentence warm intro note. Do not use em-dashes.',
    userPrompt: `Week: ${window.weekId} (${rangeLabel})\nApproved events (${events.length}):\n${eventLines || '(none yet)'}`,
    schemaName: 'cornwall_weekly_newsletter_intro',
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
    throw new Error('Parallel newsletter intro synthesis returned empty subject or introNote');
  }

  return {
    subject: sanitizeLedgerText(ai.subject.trim()),
    introNote: sanitizeLedgerText(ai.introNote.trim()),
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

  const [allApproved, telemetry] = await Promise.all([
    listCalendarEvents({ status: 'approved' }),
    loadOptionalLiveTelemetry(),
  ]);
  const selectedEvents = options?.includedEventIds
    ? allApproved.filter((ev) => options.includedEventIds!.includes(ev.id))
    : allApproved.filter(
        (ev) => ev.date >= window.weekStartIso && ev.date <= window.weekEndIso,
      );

  const existing = await getNewsletterDraft(window.weekId);
  const intro =
    options?.subject && options?.introNote
      ? {
          subject: sanitizeLedgerText(options.subject.trim()),
          introNote: sanitizeLedgerText(options.introNote.trim()),
        }
      : await draftIntroWithParallel(window, selectedEvents);

  const subject = options?.subject?.trim()
    ? sanitizeLedgerText(options.subject.trim())
    : intro.subject;
  const introNote = options?.introNote?.trim()
    ? sanitizeLedgerText(options.introNote.trim())
    : intro.introNote;

  const rendered = renderNewsletterFormats({
    weekId: window.weekId,
    weekStartIso: window.weekStartIso,
    weekEndIso: window.weekEndIso,
    subject,
    introNote,
    events: selectedEvents,
    ...telemetry,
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

  const [allApproved, telemetry] = await Promise.all([
    listCalendarEvents({ status: 'approved' }),
    loadOptionalLiveTelemetry(),
  ]);
  const includedIds = patch.includedEventIds ?? existing.includedEventIds;
  const events = allApproved.filter((ev) => includedIds.includes(ev.id));

  const subject = sanitizeLedgerText(patch.subject?.trim() || existing.subject);
  const introNote = sanitizeLedgerText(patch.introNote?.trim() || existing.introNote);
  const rendered = renderNewsletterFormats({
    weekId: existing.weekId,
    weekStartIso: existing.weekStartIso,
    weekEndIso: existing.weekEndIso,
    subject,
    introNote,
    events,
    ...telemetry,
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
