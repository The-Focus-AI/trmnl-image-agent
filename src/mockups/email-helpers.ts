import { escapeHtml } from '../render/svg.js';
import { PREVIEW_PATH, PUBLIC_ORIGIN } from '../render/navigation.js';
import type { TownEventItem, TownPublicationData } from './types.js';

export interface EmailPalette {
  outerBg: string;
  cardBg: string;
  headerBg: string;
  headerInk: string;
  ink: string;
  muted: string;
  accent: string;
  border: string;
  tintBg: string;
  fontBody: string;
  fontDisplay: string;
  maxWidth?: number;
}

export function renderEmailHeaderAndPreheader(
  preheader: string,
  title: string,
  palette: EmailPalette,
): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:${palette.outerBg};color:${palette.ink};font-family:${palette.fontBody};-webkit-text-size-adjust:100%;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(preheader)}</div>
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:${palette.outerBg};padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:${palette.maxWidth ?? 620}px;background-color:${palette.cardBg};border:1px solid ${palette.border};border-collapse:collapse;">`;
}

export function renderEmailFooter(
  editionName: string,
  data: TownPublicationData,
  palette: EmailPalette,
): string {
  return `
          <tr>
            <td style="padding:18px 28px 24px;border-top:1px solid ${palette.border};background-color:${palette.tintBg};font-family:${palette.fontBody};font-size:13px;line-height:1.5;color:${palette.muted};">
              <div style="font-weight:700;color:${palette.ink};margin-bottom:4px;">${escapeHtml(editionName)}</div>
              <div>Published for ${escapeHtml(data.townLine)} · ${escapeHtml(data.issueDate)}</div>
              <div style="margin-top:6px;">
                <a href="${PUBLIC_ORIGIN}/whats-on#calendar" style="color:${palette.accent};text-decoration:underline;">Full town calendar</a>
                &nbsp;&middot;&nbsp;
                <a href="${PUBLIC_ORIGIN}${PREVIEW_PATH}" style="color:${palette.accent};text-decoration:underline;">Storefront e-ink edition</a>
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderEmailEventsRows(
  events: TownEventItem[],
  palette: EmailPalette,
  limit = 6,
): string {
  return events
    .slice(0, limit)
    .map(
      (ev, idx) => `
      <tr>
        <td style="padding:10px 0;${idx > 0 ? `border-top:1px solid ${palette.border};` : ''}vertical-align:top;width:96px;font-family:${palette.fontBody};font-size:13px;font-weight:700;color:${palette.accent};">
          ${escapeHtml(ev.dayShort)} ${escapeHtml(ev.dateLabel)}<br />
          <span style="font-weight:400;color:${palette.muted};">${escapeHtml(ev.time)}</span>
        </td>
        <td style="padding:10px 0 10px 12px;${idx > 0 ? `border-top:1px solid ${palette.border};` : ''}vertical-align:top;font-family:${palette.fontBody};">
          <div style="font-size:15px;font-weight:700;color:${palette.ink};line-height:1.35;">${escapeHtml(ev.title)}</div>
          <div style="font-size:13px;color:${palette.muted};margin-top:2px;">${escapeHtml(ev.location)}</div>
        </td>
      </tr>`,
    )
    .join('');
}
