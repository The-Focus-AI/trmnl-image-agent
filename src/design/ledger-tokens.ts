import type { EmailPalette } from '../mockups/email-helpers.js';

export const LEDGER_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Newsreader:ital,opsz,wght@0,6..72,500;0,6..72,700;1,6..72,400&display=swap';

export const LEDGER_FONTS_HEAD_TAGS = `<link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link rel="stylesheet" href="${LEDGER_FONTS_HREF}" />`;

export const LEDGER_TOKENS = {
  bg: '#fafaf8',
  surface: '#f0efe9',
  card: '#ffffff',
  ink: '#111214',
  muted: '#50545a',
  accent: '#1d4d3c',
  accentHover: '#14382b',
  accentSoft: '#e7f0ec',
  rule: '#c8c6be',
  ruleStrong: '#111214',
  warn: '#7c4a03',
  warnBg: '#fef3d6',
  warnBorder: '#e6c677',
  alert: '#8c1d18',
  alertBg: '#fde8e7',
  alertBorder: '#e29d9a',
  fontSerif: "'Newsreader', Georgia, 'Times New Roman', serif",
  fontSans: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  fontMono: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
} as const;

export const LEDGER_CSS_VARS = `
    :root {
      --ledger-bg: ${LEDGER_TOKENS.bg};
      --ledger-surface: ${LEDGER_TOKENS.surface};
      --ledger-card: ${LEDGER_TOKENS.card};
      --ledger-ink: ${LEDGER_TOKENS.ink};
      --ledger-muted: ${LEDGER_TOKENS.muted};
      --ledger-accent: ${LEDGER_TOKENS.accent};
      --ledger-accent-hover: ${LEDGER_TOKENS.accentHover};
      --ledger-accent-soft: ${LEDGER_TOKENS.accentSoft};
      --ledger-rule: ${LEDGER_TOKENS.rule};
      --ledger-rule-strong: ${LEDGER_TOKENS.ruleStrong};
      --ledger-warn: ${LEDGER_TOKENS.warn};
      --ledger-warn-bg: ${LEDGER_TOKENS.warnBg};
      --ledger-warn-border: ${LEDGER_TOKENS.warnBorder};
      --ledger-alert: ${LEDGER_TOKENS.alert};
      --ledger-alert-bg: ${LEDGER_TOKENS.alertBg};
      --ledger-alert-border: ${LEDGER_TOKENS.alertBorder};
      --ledger-serif: ${LEDGER_TOKENS.fontSerif};
      --ledger-sans: ${LEDGER_TOKENS.fontSans};
      --ledger-mono: ${LEDGER_TOKENS.fontMono};
      --text-heading: 1.375rem;
      --text-body: 1rem;
      --text-sm: 0.875rem;
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.01ms !important;
        scroll-behavior: auto !important;
      }
    }`;

export const LEDGER_EMAIL_PALETTE: EmailPalette = {
  outerBg: '#ecebe4',
  cardBg: '#fafaf8',
  headerBg: '#fafaf8',
  headerInk: '#111214',
  ink: '#111214',
  muted: '#50545a',
  accent: '#1d4d3c',
  border: '#c8c6be',
  tintBg: '#f0efe9',
  fontBody: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  fontDisplay: 'Georgia, "Times New Roman", serif',
  maxWidth: 620,
};

export function sanitizeLedgerText(input: string): string {
  return String(input ?? '')
    .replace(/\s*—\s*/g, ', ')
    .replace(/\s+–\s+/g, ' to ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
