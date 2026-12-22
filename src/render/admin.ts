import {
  LEDGER_CSS_VARS,
  LEDGER_FONTS_HEAD_TAGS,
} from '../design/ledger-tokens.js';
import type { AdminDataPayload, DispatchHistoryEntry } from '../types.js';
import { DISPLAY_PATH, PREVIEW_PATH } from './navigation.js';
import { escapeHtml, renderCoveredBridgeEmblemSvg } from './svg.js';

function formatCornwallTimestamp(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(ms));
}

function pctLabel(val: number | undefined): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—';
  return `${Math.round(val * 100)}%`;
}

function renderStorageBadge(storage: AdminDataPayload['storage']): string {
  if (storage.backend === 'upstash-redis') {
    return `<span class="badge badge-ok">UPSTASH REDIS (PERSISTENT)</span>`;
  }
  if (storage.backend === 'vercel-blob') {
    return `<span class="badge badge-ok">VERCEL BLOB (PERSISTENT)</span>`;
  }
  return `<span class="badge badge-warn">LOCAL FILE FALLBACK</span>`;
}

function renderTriggerBadge(trigger: DispatchHistoryEntry['trigger']): string {
  switch (trigger) {
    case 'cron':
      return `<span class="badge badge-ink">CRON</span>`;
    case 'admin-refresh':
      return `<span class="badge badge-accent">ADMIN REFRESH</span>`;
    default:
      return `<span class="badge badge-muted">LIVE MISS</span>`;
  }
}

export function renderAdminLoginHtml(options?: {
  error?: string;
  secretMissingInProd?: boolean;
}): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Sign In | The Cornwall Dispatch Admin</title>
  ${LEDGER_FONTS_HEAD_TAGS}
  <style>
    ${LEDGER_CSS_VARS}
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background: var(--ledger-bg);
      color: var(--ledger-ink);
      font-family: var(--ledger-sans);
      font-size: var(--text-body);
      line-height: 1.55;
      font-variant-numeric: tabular-nums;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .login-card {
      width: 100%;
      max-width: 440px;
      background: var(--ledger-card);
      border: 1px solid var(--ledger-rule);
      border-top: 4px solid var(--ledger-ink);
      padding: 30px 28px;
    }
    .login-brand {
      display: flex;
      align-items: center;
      gap: 14px;
      margin-bottom: 18px;
      padding-bottom: 16px;
      border-bottom: 4px double var(--ledger-ink);
    }
    h1 {
      margin: 0;
      font-family: var(--ledger-serif);
      font-size: var(--text-heading);
      font-weight: 700;
      line-height: 1.15;
    }
    .sub {
      font-size: var(--text-sm);
      color: var(--ledger-muted);
      margin-top: 2px;
    }
    .err-box {
      background: var(--ledger-alert-bg);
      color: var(--ledger-alert);
      border-left: 4px solid var(--ledger-alert);
      padding: 10px 12px;
      font-size: var(--text-sm);
      margin-bottom: 16px;
    }
    label {
      display: block;
      font-size: var(--text-sm);
      font-weight: 600;
      color: var(--ledger-ink);
      margin-bottom: 6px;
    }
    input[type="password"] {
      width: 100%;
      padding: 10px 12px;
      font-family: var(--ledger-sans);
      font-size: var(--text-body);
      border: 1px solid var(--ledger-rule);
      background: var(--ledger-card);
      color: var(--ledger-ink);
      margin-bottom: 16px;
    }
    button {
      width: 100%;
      padding: 11px 16px;
      background: var(--ledger-accent);
      color: #ffffff;
      border: 0;
      border-radius: 5px;
      font-family: var(--ledger-sans);
      font-size: var(--text-body);
      font-weight: 600;
      cursor: pointer;
      transition: background-color 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    button:hover { background: var(--ledger-accent-hover); }
    .back-link {
      display: block;
      text-align: center;
      margin-top: 16px;
      font-size: var(--text-sm);
      color: var(--ledger-accent);
      text-decoration: underline;
      text-underline-offset: 3px;
    }
  </style>
</head>
<body>
  <div class="login-card">
    <div class="login-brand">
      ${renderCoveredBridgeEmblemSvg(56, 24)}
      <div>
        <h1>The Cornwall Dispatch</h1>
        <div class="sub">Pressroom and Calendar Admin</div>
      </div>
    </div>
    ${
      options?.secretMissingInProd
        ? `<div class="err-box">ADMIN_SECRET is not configured in this production environment. Set ADMIN_SECRET in Vercel or your local environment to enable sign-in.</div>`
        : ''
    }
    ${options?.error ? `<div class="err-box">${escapeHtml(options.error)}</div>` : ''}
    <form method="POST" action="/api/admin">
      <input type="hidden" name="action" value="login" />
      <label for="admin-secret-input">Admin secret</label>
      <input
        id="admin-secret-input"
        name="secret"
        type="password"
        autocomplete="current-password"
        placeholder="Enter ADMIN_SECRET"
        required
      />
      <button type="submit">Sign in to Pressroom</button>
    </form>
    <a class="back-link" href="/whats-on">&larr; Back to What's Happening</a>
  </div>
</body>
</html>`;
}

export function renderAdminHtml(
  payload: AdminDataPayload,
  options?: { activeDaypartOverride?: string | null; authEnabled?: boolean },
): string {
  const { storage, currentView, history } = payload;
  const local = Boolean(process.env.CORNWALL_LOCAL_DIR);
  const { edition, parallel, eligibleWindows, upcomingChronicleEvents } = currentView;
  const chronicleDigest = parallel.chronicle.digest;
  const upcomingKeySet = new Set(
    upcomingChronicleEvents.map((e) => `${e.date}:${e.title}`),
  );

  const extractedUrlsSet = new Set(parallel.extract.results.map((r) => r.url));
  const failedUrlMap = new Map(
    parallel.extract.failedResults.map((f) => [f.url, f.error]),
  );

  const dayparts = ['morning', 'midday', 'evening', 'weekend'] as const;
  const activeDayOverride = options?.activeDaypartOverride ?? '';

  const probRows = [
    {
      key: 'hasUrgentBanner',
      label: 'Urgent Advisory / NWS Warning / Closure',
      prob: parallel.decisions.probabilities.urgent,
      threshold: 0.75,
      active: parallel.decisions.hasUrgentBanner,
    },
    {
      key: 'isMohawkSkiOpen',
      label: 'Mohawk Mountain Lift-Served Trails Open',
      prob: parallel.decisions.probabilities.skiOpen,
      threshold: 0.65,
      active: parallel.decisions.isMohawkSkiOpen,
    },
    {
      key: 'hasSchoolDisruption',
      label: 'Region 1 School Closure / Delay',
      prob: parallel.decisions.probabilities.schoolDisruption,
      threshold: 0.7,
      active: parallel.decisions.hasSchoolDisruption,
    },
  ];

  const archetypes = ['dispatch', 'broadsheet', 'handbill', 'almanac', 'poster'] as const;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Pressroom Admin | The Cornwall Dispatch</title>
  ${LEDGER_FONTS_HEAD_TAGS}
  <style>
    ${LEDGER_CSS_VARS}
    :root {
      --paper: var(--ledger-bg);
      --card: var(--ledger-card);
      --ink: var(--ledger-ink);
      --muted: var(--ledger-muted);
      --border: var(--ledger-rule);
      --border-soft: var(--ledger-rule);
      --accent: var(--ledger-accent);
      --accent-bg: var(--ledger-accent-soft);
      --warn: var(--ledger-warn);
      --warn-bg: var(--ledger-warn-bg);
      --alert: var(--ledger-alert);
      --alert-bg: var(--ledger-alert-bg);
      --mono: var(--ledger-mono);
      --sans: var(--ledger-sans);
      --serif: var(--ledger-serif);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--paper);
      color: var(--ink);
      font-family: var(--sans);
      font-size: 14.5px;
      line-height: 1.52;
      font-variant-numeric: tabular-nums;
    }
    a { color: var(--ink); }
    a:hover { color: var(--accent); }
    .topbar {
      background: var(--card);
      color: var(--ink);
      padding: 14px 24px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      position: sticky;
      top: 0;
      z-index: 30;
      border-bottom: 5px double var(--ink);
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .brand svg {
      flex-shrink: 0;
    }
    .brand-title {
      font-family: var(--serif);
      font-size: 24px;
      font-weight: 700;
      line-height: 1.05;
      letter-spacing: -0.02em;
    }
    .brand-sub {
      font-size: 13px;
      color: var(--muted);
      margin-top: 2px;
    }
    .nav-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .nav-link, .btn {
      font-family: var(--sans);
      font-size: 13px;
      font-weight: 500;
      text-decoration: none;
      padding: 6px 11px;
      border: 1px solid var(--border);
      color: var(--ink);
      background: var(--card);
      border-radius: 5px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      transition: border-color 160ms cubic-bezier(0.22, 1, 0.36, 1), background-color 160ms cubic-bezier(0.22, 1, 0.36, 1), color 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .nav-link:hover, .btn:hover {
      background: var(--ledger-surface);
      color: var(--ink);
      border-color: var(--ink);
    }
    .btn-primary {
      background: var(--accent);
      color: #ffffff;
      border-color: var(--accent);
      font-weight: 600;
    }
    .btn-primary:hover {
      background: var(--ledger-accent-hover);
      border-color: var(--ledger-accent-hover);
      color: #ffffff;
    }
    .container {
      max-width: 1320px;
      margin: 0 auto;
      padding: 22px 24px 64px;
    }
    .subnav {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      padding: 12px 16px;
      background: var(--card);
      border: 1px solid var(--border);
      margin-bottom: 18px;
    }
    .jump-links {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      font-size: 13px;
    }
    .jump-links a {
      text-decoration: none;
      padding: 4px 10px;
      background: var(--ledger-surface);
      border: 1px solid var(--border);
      border-radius: 4px;
      font-weight: 500;
      transition: border-color 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .jump-links a:hover {
      border-color: var(--ink);
    }
    .filter-box {
      display: flex;
      align-items: center;
      gap: 8px;
      flex: 1 1 240px;
      min-width: 240px;
      max-width: 420px;
    }
    .filter-input {
      width: 100%;
      padding: 7px 11px;
      font-family: var(--sans);
      font-size: 13.5px;
      border: 1px solid var(--border);
      background: var(--card);
      color: var(--ink);
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 14px;
      margin-bottom: 22px;
    }
    .kpi-card {
      background: var(--card);
      border: 1px solid var(--border);
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .kpi-label {
      font-size: 13px;
      font-weight: 600;
      color: var(--muted);
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 6px;
    }
    .kpi-value {
      font-family: var(--serif);
      font-size: 22px;
      font-weight: 700;
      line-height: 1.15;
    }
    .kpi-meta {
      font-size: 13px;
      color: var(--muted);
    }
    .badge {
      display: inline-block;
      font-family: var(--sans);
      font-size: 11px;
      font-weight: 700;
      padding: 2px 7px;
      letter-spacing: 0.03em;
      border-radius: 3px;
      border: 1px solid transparent;
      white-space: nowrap;
    }
    .badge-ok { background: var(--accent-bg); color: var(--accent); border-color: #b7d2c6; }
    .badge-warn { background: var(--warn-bg); color: var(--warn); border-color: var(--ledger-warn-border); }
    .badge-alert { background: var(--alert-bg); color: var(--alert); border-color: var(--ledger-alert-border); }
    .badge-ink { background: var(--ink); color: #ffffff; }
    .badge-accent { background: var(--accent); color: #ffffff; }
    .badge-muted { background: var(--ledger-surface); color: var(--muted); border-color: var(--border); }

    .section {
      background: var(--card);
      border: 1px solid var(--border);
      margin-bottom: 22px;
    }
    .section-header {
      padding: 13px 18px;
      border-bottom: 1.5px solid var(--ink);
      background: var(--ledger-surface);
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
    }
    .section-title {
      margin: 0;
      font-family: var(--serif);
      font-size: 20px;
      font-weight: 700;
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .section-body {
      padding: 18px;
    }
    .notice-bar {
      padding: 11px 16px;
      background: var(--warn-bg);
      border-left: 4px solid var(--warn);
      color: #5c3702;
      font-size: 13.5px;
      margin-bottom: 18px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13.5px;
    }
    th, td {
      text-align: left;
      vertical-align: top;
      padding: 10px;
      border-bottom: 1px solid var(--border);
    }
    th {
      font-family: var(--sans);
      font-size: 12.5px;
      font-weight: 600;
      color: var(--muted);
      background: var(--paper);
      border-bottom: 1.5px solid var(--ink);
    }
    tr:last-child td { border-bottom: none; }
    .table-scroll { overflow-x: auto; }
    .two-col {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(440px, 1fr));
      gap: 18px;
    }
    .three-col {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(310px, 1fr));
      gap: 14px;
    }
    .item-card {
      border: 1px solid var(--border);
      padding: 13px 15px;
      background: var(--paper);
    }
    .item-card + .item-card { margin-top: 10px; }
    .item-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 10px;
      margin-bottom: 6px;
    }
    .item-title {
      font-family: var(--serif);
      font-weight: 700;
      font-size: 16px;
      line-height: 1.25;
    }
    .item-url {
      font-family: var(--mono);
      font-size: 12px;
      color: var(--muted);
      word-break: break-all;
      display: block;
      margin-bottom: 8px;
    }
    .excerpt-list {
      margin: 0;
      padding-left: 18px;
    }
    .excerpt-list li {
      margin-bottom: 6px;
      font-size: 13.5px;
      color: var(--ink);
    }
    .excerpt-list li:last-child { margin-bottom: 0; }
    .meta-kv {
      font-size: 13px;
      background: var(--ledger-surface);
      border: 1px solid var(--border);
      padding: 10px 12px;
      margin-bottom: 12px;
    }
    .prob-row { margin-bottom: 10px; }
    .prob-top {
      display: flex;
      justify-content: space-between;
      font-size: 13px;
      margin-bottom: 4px;
    }
    .prob-track {
      height: 10px;
      background: var(--ledger-surface);
      border: 1px solid var(--border);
      position: relative;
    }
    .prob-fill {
      height: 100%;
      background: var(--accent);
    }
    .prob-thresh {
      position: absolute;
      top: -3px;
      bottom: -3px;
      width: 2px;
      background: var(--alert);
    }
    details {
      margin-top: 10px;
      border: 1px solid var(--border);
      background: var(--paper);
    }
    summary {
      cursor: pointer;
      padding: 9px 12px;
      font-size: 13px;
      font-weight: 600;
    }
    pre {
      margin: 0;
      padding: 12px;
      overflow-x: auto;
      font-family: var(--mono);
      font-size: 12px;
      line-height: 1.45;
      background: var(--ink);
      color: #f4f4f1;
      max-height: 460px;
    }
    .pill-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 6px;
    }
    .pill-link {
      font-size: 12.5px;
      padding: 4px 9px;
      border: 1px solid var(--border);
      border-radius: 4px;
      text-decoration: none;
      background: var(--card);
    }
    .pill-link.active {
      background: var(--accent);
      border-color: var(--accent);
      color: #ffffff;
    }
    .hidden-by-filter { display: none !important; }
    /* Ledger Underline Tabs */
    .admin-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      border-bottom: 1.5px solid var(--border);
      margin-bottom: 20px;
    }
    .admin-tab-btn {
      font-family: var(--sans);
      font-size: 14px;
      font-weight: 600;
      padding: 10px 16px;
      background: transparent;
      color: var(--muted);
      border: 0;
      border-bottom: 2px solid transparent;
      margin-bottom: -1.5px;
      cursor: pointer;
      transition: color 160ms cubic-bezier(0.22, 1, 0.36, 1), border-color 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .admin-tab-btn:hover { color: var(--ink); }
    .admin-tab-btn.active {
      color: var(--accent);
      border-bottom-color: var(--accent);
    }
    .tab-panel { display: none; }
    .tab-panel.active { display: block; }
    .health-strip {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 12px;
      margin-bottom: 18px;
    }
    .health-item {
      background: var(--card);
      border: 1px solid var(--border);
      padding: 11px 14px;
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 13px;
    }
    .health-check {
      width: 24px;
      height: 24px;
      border-radius: 50%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
      flex-shrink: 0;
    }
    .health-ok { background: var(--accent-bg); color: var(--accent); border: 1px solid #b7d2c6; }
    .health-warn { background: var(--warn-bg); color: var(--warn); border: 1px solid var(--ledger-warn-border); }
    .health-err { background: var(--alert-bg); color: var(--alert); border: 1px solid var(--ledger-alert-border); }
    .toolbar-row {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      margin-bottom: 14px;
    }
    .btn-dark {
      background: var(--ink);
      color: #ffffff;
      border-color: var(--ink);
    }
    .btn-dark:hover { background: #2b2d30; color: #ffffff; }
    .btn-sm {
      font-family: var(--sans);
      font-size: 12.5px;
      font-weight: 600;
      padding: 5px 10px;
      border: 1px solid var(--border);
      border-radius: 4px;
      background: var(--card);
      color: var(--ink);
      cursor: pointer;
      transition: background-color 150ms cubic-bezier(0.22, 1, 0.36, 1), border-color 150ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .btn-sm:hover { background: var(--ledger-surface); border-color: var(--ink); }
    .btn-sm.btn-approve { border-color: #b7d2c6; background: var(--accent-bg); color: var(--accent); }
    .btn-sm.btn-hide { border-color: var(--ledger-alert-border); background: var(--alert-bg); color: var(--alert); }
    .btn-sm.btn-pin { border-color: var(--ink); background: var(--ink); color: #ffffff; }
    .pill-btn {
      font-family: var(--sans);
      font-size: 13px;
      font-weight: 600;
      padding: 6px 12px;
      border: 1px solid var(--border);
      border-radius: 4px;
      background: var(--card);
      color: var(--ink);
      cursor: pointer;
    }
    .pill-btn.active {
      background: var(--accent);
      border-color: var(--accent);
      color: #ffffff;
    }
    .status-toast {
      font-size: 13.5px;
      padding: 10px 14px;
      border-left: 4px solid var(--accent);
      background: var(--ledger-surface);
      margin-bottom: 14px;
      display: none;
    }
    .status-toast.visible { display: block; }
    .form-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    .form-field { display: flex; flex-direction: column; gap: 4px; }
    .form-field.full { grid-column: 1 / -1; }
    .form-field label {
      font-size: 13px;
      font-weight: 600;
      color: var(--muted);
      display: flex;
      justify-content: space-between;
    }
    .form-field input, .form-field select, .form-field textarea {
      font-family: var(--sans);
      font-size: 14px;
      padding: 8px 10px;
      border: 1px solid var(--border);
      background: var(--card);
      color: var(--ink);
    }
    .form-field label:has(input[type="checkbox"]) { justify-content: flex-start; }
    .form-field input[type="checkbox"] {
      width: auto;
      padding: 0;
      flex-shrink: 0;
    }
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(17, 18, 20, 0.58);
      display: none;
      align-items: center;
      justify-content: center;
      padding: 18px;
      z-index: 60;
    }
    .modal-backdrop.open { display: flex; }
    .modal-card {
      width: 100%;
      max-width: 620px;
      max-height: 90vh;
      overflow-y: auto;
      background: var(--card);
      border: 1px solid var(--border);
      border-top: 4px solid var(--ink);
      padding: 20px 22px;
    }
    .modal-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-bottom: 10px;
      border-bottom: 1px solid var(--border);
      margin-bottom: 14px;
    }
    .modal-head h3 { margin: 0; font-family: var(--serif); font-size: 20px; }
    .nl-preview-frame {
      width: 100%;
      min-height: 460px;
      border: 1px solid var(--border);
      background: #ffffff;
    }
    @media (max-width: 760px) {
      .two-col, .three-col, .form-grid { grid-template-columns: 1fr; }
      .topbar, .container { padding-left: 14px; padding-right: 14px; }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="brand">
      ${renderCoveredBridgeEmblemSvg(56, 24)}
      <div>
        <div class="brand-title">The Cornwall Dispatch · Pressroom Admin</div>
        <div class="brand-sub">Parallel Extraction Inspector, Calendar Curation, and Weekly Newsletter</div>
      </div>
    </div>
    <div class="nav-actions">
      <a class="nav-link" href="/">Cornwall Market</a>
      <a class="nav-link" href="/whats-on">What's happening</a>
      <a class="nav-link" href="${PREVIEW_PATH}">E-ink simulator</a>
      <a class="nav-link" href="/mockups">Design system</a>
      <a class="nav-link" href="${DISPLAY_PATH}">Raw 800×480</a>
      <a class="nav-link" href="/admin?format=json">Admin JSON</a>
      <a class="nav-link" href="${local ? '/api/dispatch/edition' : '/api/state'}">Edition JSON</a>
      <a class="nav-link" href="/api/chronicle">Chronicle JSON</a>
      <form method="POST" action="/api/admin" style="margin:0;display:inline-flex;gap:8px;align-items:center;" onsubmit="const b=this.querySelector('button');if(b){b.disabled=true;b.textContent='Extracting...';}">
        <input type="hidden" name="refresh" value="1" />
        ${activeDayOverride ? `<input type="hidden" name="daypart" value="${escapeHtml(activeDayOverride)}" />` : ''}
        <label style="font-size:13px;display:inline-flex;align-items:center;gap:4px;color:var(--muted);cursor:pointer;" title="Also clear cached Cornwall Chronicle PDF digest and re-parse">
          <input type="checkbox" name="refreshChronicle" value="1" /> +PDF
        </label>
        <button type="submit" class="btn btn-primary">&#x21bb; Re-extract and synthesize</button>
      </form>
      ${
        options?.authEnabled
          ? `<form method="POST" action="/api/admin" style="margin:0;">
              <input type="hidden" name="action" value="logout" />
              <button type="submit" class="nav-link">Sign out</button>
            </form>`
          : ''
      }
    </div>
  </header>

  <main class="container">
    <nav class="admin-tabs" role="tablist" aria-label="Admin sections">
      <button type="button" class="admin-tab-btn active" data-tab="pressroom" role="tab" aria-selected="true">Pressroom</button>
      <button type="button" class="admin-tab-btn" data-tab="calendar" role="tab" aria-selected="false">Community Calendar</button>
      <button type="button" class="admin-tab-btn" data-tab="sources" role="tab" aria-selected="false">Followed Feeds</button>
      <button type="button" class="admin-tab-btn" data-tab="newsletter" role="tab" aria-selected="false">Weekly Newsletter</button>
    </nav>

    <div id="tab-pressroom" class="tab-panel active">
    ${
      !storage.persistentInCloud
        ? `<div class="notice-bar">
            <strong>History Store Notice:</strong> Running on local file fallback (<code>logs/dispatch-history.json</code> / <code>/tmp</code>). To persist history across serverless cold starts on Vercel, provision Upstash Redis (<code>UPSTASH_REDIS_REST_URL</code> + <code>UPSTASH_REDIS_REST_TOKEN</code>) or Vercel Blob (<code>BLOB_READ_WRITE_TOKEN</code>).
          </div>`
        : ''
    }

    <!-- Source Health Checkmarks -->
    <section class="health-strip" aria-label="Upstream Source Health">
      <div class="health-item">
        <span class="health-check ${edition.weather.hourly.length > 0 ? 'health-ok' : 'health-warn'}">${edition.weather.hourly.length > 0 ? '&#x2713;' : '!'}</span>
        <div>
          <div><strong>NWS Weather</strong></div>
          <div style="color:var(--muted);font-size:11px;">${edition.weather.currentTempF}°F · ${edition.weather.alerts.length} alerts</div>
        </div>
      </div>
      <div class="health-item">
        <span class="health-check ${edition.river.dischargeCfs !== null ? 'health-ok' : 'health-warn'}">${edition.river.dischargeCfs !== null ? '&#x2713;' : '!'}</span>
        <div>
          <div><strong>USGS River (01199000)</strong></div>
          <div style="color:var(--muted);font-size:11px;">${edition.river.dischargeCfs !== null ? `${edition.river.dischargeCfs} CFS` : escapeHtml(edition.river.statusLabel)}</div>
        </div>
      </div>
      <div class="health-item">
        <span class="health-check ${chronicleDigest ? 'health-ok' : 'health-warn'}">${chronicleDigest ? '&#x2713;' : '!'}</span>
        <div>
          <div><strong>Chronicle PDF</strong></div>
          <div style="color:var(--muted);font-size:11px;">${escapeHtml(edition.routingMeta.chronicleIssue)} · ${chronicleDigest?.events.length ?? 0} events</div>
        </div>
      </div>
      <div class="health-item">
        <span class="health-check ${currentView.parallelConfigured && parallel.extract.ok ? 'health-ok' : currentView.parallelConfigured ? 'health-warn' : 'health-err'}">${currentView.parallelConfigured && parallel.extract.ok ? '&#x2713;' : '!'}</span>
        <div>
          <div><strong>Parallel Web Systems</strong></div>
          <div style="color:var(--muted);font-size:11px;">${parallel.extract.results.length} ext · ${parallel.search.results.length} search · ${escapeHtml(parallel.copySynthesis.provider)}</div>
        </div>
      </div>
    </section>

    <div class="subnav">
      <div class="jump-links">
        <strong>Jump:</strong>
        <a href="#history">History (${history.length})</a>
        <a href="#decisions">Decisions Router</a>
        <a href="#extract">Web Extract (${parallel.extract.results.length})</a>
        <a href="#search">Web Search (${parallel.search.results.length})</a>
        <a href="#chronicle">Chronicle PDF (${chronicleDigest?.events.length ?? 0} events)</a>
        <a href="#copy">Synthesized Copy</a>
        <a href="#upstream">Weather / River / Almanac</a>
        <a href="#raw-json">Raw JSON</a>
      </div>
      <div class="filter-box">
        <input
          id="admin-filter"
          class="filter-input"
          type="search"
          placeholder="Filter extracted pages, search hits, Chronicle events &amp; briefs…"
          aria-label="Filter extracted items"
        />
      </div>
    </div>

    <!-- KPI Summary Strip -->
    <section class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">
          <span>Parallel Pipeline</span>
          ${
            currentView.parallelConfigured
              ? `<span class="badge badge-ok">PARALLEL ACTIVE</span>`
              : `<span class="badge badge-alert">PARALLEL REQUIRED</span>`
          }
        </div>
        <div class="kpi-value">${currentView.totalElapsedMs.toLocaleString()} ms</div>
        <div class="kpi-meta">
          Captured ${escapeHtml(formatCornwallTimestamp(currentView.capturedAt))} ET &bull;
          Decisions: <strong>${escapeHtml(parallel.decisions.provider)}</strong> (${parallel.decisions.elapsedMs ?? 0}ms) &bull;
          Copy: <strong>${escapeHtml(parallel.copySynthesis.provider)}</strong> (${parallel.copySynthesis.elapsedMs}ms)
        </div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">
          <span>Parallel Extracted Volume</span>
          <span class="badge badge-muted">${escapeHtml(edition.routingMeta.chronicleIssue)}</span>
        </div>
        <div class="kpi-value">
          ${parallel.extract.results.length} Pages &bull; ${parallel.search.results.length} Hits
        </div>
        <div class="kpi-meta">
          Chronicle: <strong>${chronicleDigest?.events.length ?? 0}</strong> events (${upcomingChronicleEvents.length} upcoming),
          <strong>${chronicleDigest?.briefs.length ?? 0}</strong> briefs,
          <strong>${chronicleDigest?.natureAndLore.length ?? 0}</strong> lore notes
        </div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">
          <span>Active Storefront Edition</span>
          <span class="badge badge-ink">${escapeHtml(edition.daypart.toUpperCase())}</span>
        </div>
        <div class="kpi-value">Lead: ${escapeHtml(currentView.leadArchetype)}</div>
        <div class="kpi-meta">
          Spotlight: <strong>${escapeHtml(edition.seasonalSpotlight.windowId)}</strong>
          ${edition.alertBanner ? ` &bull; <span class="badge badge-alert">ALERT ACTIVE</span>` : ''}
        </div>
        <div class="pill-row">
          ${archetypes
            .map(
              (a) =>
                `<a class="pill-link ${a === edition.archetype ? 'active' : ''}" href="${PREVIEW_PATH}&amp;archetype=${a}">${a}</a>`,
            )
            .join('')}
        </div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">
          <span>History &amp; Daypart Inspect</span>
          ${renderStorageBadge(storage)}
        </div>
        <div class="kpi-value">${history.length} Recorded Runs</div>
        <div class="kpi-meta">Inspect Daypart:</div>
        <div class="pill-row">
          <a class="pill-link ${!activeDayOverride ? 'active' : ''}" href="/admin">Auto</a>
          ${dayparts
            .map(
              (d) =>
                `<a class="pill-link ${activeDayOverride === d ? 'active' : ''}" href="/admin?daypart=${d}">${d}</a>`,
            )
            .join('')}
        </div>
      </div>
    </section>

    <!-- 1. HIGH-LEVEL RUN HISTORY -->
    <section id="history" class="section">
      <div class="section-header">
        <h2 class="section-title">
          High-Level Run History
          <span class="badge badge-muted">LAST ${history.length} RUNS</span>
        </h2>
        <div style="font-family:var(--mono);font-size:12px;color:var(--muted);">
          Backend: <strong>${escapeHtml(storage.backend)}</strong>
          (Redis: ${storage.configured.upstashRedis ? 'yes' : 'no'}, Blob: ${storage.configured.vercelBlob ? 'yes' : 'no'})
        </div>
      </div>
      <div class="section-body" style="padding:0;">
        ${
          history.length === 0
            ? `<div style="padding:18px;color:var(--muted);font-family:var(--mono);">No synthesis runs recorded yet. Click "Re-Extract &amp; Synthesize" above to record one.</div>`
            : `<div class="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Time (ET)</th>
                      <th>Trigger</th>
                      <th>Edition</th>
                      <th>Lead / Spotlight</th>
                      <th>Published Lead Headline</th>
                      <th>Parallel Extraction</th>
                      <th>Sky &amp; River</th>
                      <th>Latency</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${history
                      .map(
                        (h) => `<tr class="filterable-item">
                          <td style="font-family:var(--mono);font-size:12px;white-space:nowrap;">${escapeHtml(formatCornwallTimestamp(h.timestamp))}</td>
                          <td>${renderTriggerBadge(h.trigger)}</td>
                          <td style="font-family:var(--mono);font-size:12px;white-space:nowrap;">
                            <strong>${escapeHtml(h.daypart.toUpperCase())}</strong><br/>
                            <span style="color:var(--muted);">${escapeHtml(h.dateLabel)}</span>
                          </td>
                          <td style="font-family:var(--mono);font-size:12px;">
                            <span class="badge badge-ink">${escapeHtml(h.leadArchetype)}</span>
                            <div style="margin-top:3px;color:var(--muted);">${escapeHtml(h.spotlightId)}</div>
                          </td>
                          <td>
                            <div style="font-weight:700;">${escapeHtml(h.headline)}</div>
                            ${
                              h.alertBanner
                                ? `<div style="margin-top:3px;"><span class="badge badge-alert">${escapeHtml(h.alertBanner)}</span></div>`
                                : ''
                            }
                          </td>
                          <td style="font-family:var(--mono);font-size:11.5px;">
                            <div>
                              <span class="badge ${h.decisionProvider === 'parallel' ? 'badge-ok' : 'badge-warn'}">DEC:${escapeHtml(h.decisionProvider)}</span>
                              <span class="badge ${h.copyProvider === 'parallel' ? 'badge-ok' : 'badge-warn'}">COPY:${escapeHtml(h.copyProvider)}</span>
                            </div>
                            <div style="margin-top:4px;color:var(--muted);">
                              ${h.counts.extractedPages} pg &bull; ${h.counts.searchHits} srch &bull; ${h.counts.chronicleEvents} ev / ${h.counts.chronicleBriefs} brf
                            </div>
                          </td>
                          <td style="font-family:var(--mono);font-size:11.5px;">
                            <div>${escapeHtml(h.weatherSummary)}</div>
                            <div style="color:var(--muted);">${escapeHtml(h.riverSummary)}</div>
                          </td>
                          <td style="font-family:var(--mono);font-size:12px;white-space:nowrap;">${h.elapsedMs.toLocaleString()} ms</td>
                        </tr>`,
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>`
        }
      </div>
    </section>

    <!-- 2. PARALLEL /v1/decisions ROUTING & CALIBRATED CHECKS -->
    <section id="decisions" class="section">
      <div class="section-header">
        <h2 class="section-title">
          Parallel <code>/v1/decisions</code> — Editorial Router &amp; Live Checks
          <span class="badge ${parallel.decisions.provider === 'parallel' ? 'badge-ok' : 'badge-warn'}">${escapeHtml(parallel.decisions.provider)}</span>
        </h2>
        <span style="font-family:var(--mono);font-size:12px;color:var(--muted);">${parallel.decisions.elapsedMs ?? 0} ms</span>
      </div>
      <div class="section-body">
        <div class="two-col">
          <div>
            <div class="meta-kv">
              <div><strong>Chosen Lead Archetype:</strong> <code>${escapeHtml(parallel.decisions.archetype)}</code> (Currently rotating slot: <code>${escapeHtml(edition.archetype)}</code>)</div>
              <div><strong>Chosen Seasonal Spotlight:</strong> <code>${escapeHtml(parallel.decisions.spotlightId)}</code></div>
              <div><strong>Eligible Calendar Windows Passed In:</strong> ${eligibleWindows.map((w) => `<code>${escapeHtml(w.id)}</code>`).join(', ')}</div>
            </div>

            ${probRows
              .map((row) => {
                const pct =
                  typeof row.prob === 'number' && Number.isFinite(row.prob)
                    ? Math.max(0, Math.min(100, Math.round(row.prob * 100)))
                    : 0;
                const threshPct = Math.round(row.threshold * 100);
                return `<div class="prob-row">
                  <div class="prob-top">
                    <span><strong>${escapeHtml(row.label)}</strong> (<code>${escapeHtml(row.key)}</code>)</span>
                    <span>
                      <strong>${pctLabel(row.prob)}</strong> (threshold ${threshPct}%)
                      ${row.active ? `<span class="badge badge-alert">TRUE</span>` : `<span class="badge badge-muted">FALSE</span>`}
                    </span>
                  </div>
                  <div class="prob-track">
                    <div class="prob-fill" style="width:${pct}%;"></div>
                    <div class="prob-thresh" style="left:${threshPct}%;" title="Threshold ${threshPct}%"></div>
                  </div>
                </div>`;
              })
              .join('')}
          </div>

          <div>
            <div style="font-family:var(--mono);font-size:12px;font-weight:700;margin-bottom:8px;">
              DECISIONS CITATIONS (${parallel.decisions.citations.length})
            </div>
            ${
              parallel.decisions.citations.length === 0
                ? `<div style="color:var(--muted);font-family:var(--mono);font-size:12px;">No separate citations returned by <code>/v1/decisions</code> on this run.</div>`
                : parallel.decisions.citations
                    .map(
                      (c) => `<div class="item-card filterable-item">
                        <div class="item-title">${escapeHtml(c.title)}</div>
                        ${c.url ? `<a class="item-url" href="${escapeHtml(c.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(c.url)}</a>` : ''}
                        ${c.excerpt ? `<div style="font-size:13px;">${escapeHtml(c.excerpt)}</div>` : ''}
                      </div>`,
                    )
                    .join('')
            }

            ${
              parallel.decisions.rawAnswers
                ? `<details>
                    <summary>Inspect Raw /v1/decisions Answers Payload</summary>
                    <pre>${escapeHtml(JSON.stringify(parallel.decisions.rawAnswers, null, 2))}</pre>
                  </details>`
                : ''
            }
          </div>
        </div>
      </div>
    </section>

    <!-- 3. PARALLEL /v1/extract & /v1/search -->
    <div class="two-col" style="margin-bottom:22px;">
      <section id="extract" class="section" style="margin-bottom:0;">
        <div class="section-header">
          <h2 class="section-title">
            Parallel <code>/v1/extract</code> — Cornwall Web Pages
            <span class="badge ${parallel.extract.ok ? 'badge-ok' : 'badge-warn'}">${parallel.extract.results.length} / ${parallel.extract.urls.length} URLS</span>
          </h2>
          <span style="font-family:var(--mono);font-size:12px;color:var(--muted);">${parallel.extract.elapsedMs} ms</span>
        </div>
        <div class="section-body">
          <div class="meta-kv">
            <div><strong>Objective:</strong> ${escapeHtml(parallel.extract.objective)}</div>
            <div style="margin-top:6px;">
              <strong>Target URLs:</strong>
              <div class="pill-row">
                ${parallel.extract.urls
                  .map((u) => {
                    const ok = extractedUrlsSet.has(u);
                    const err = failedUrlMap.get(u);
                    const cls = ok ? 'badge-ok' : err ? 'badge-alert' : 'badge-muted';
                    let host = u;
                    try {
                      host = new URL(u).hostname.replace(/^www\./, '');
                    } catch {
                      // keep raw
                    }
                    return `<span class="badge ${cls}" title="${escapeHtml(err ? `${u} — ${err}` : u)}">${escapeHtml(host)}</span>`;
                  })
                  .join(' ')}
              </div>
            </div>
          </div>

          ${
            parallel.extract.failedResults.length > 0
              ? `<div style="margin-bottom:12px;">
                  ${parallel.extract.failedResults
                    .map(
                      (f) =>
                        `<div style="font-family:var(--mono);font-size:11.5px;color:var(--alert);margin-bottom:4px;">&#x26a0; ${escapeHtml(f.url)} — ${escapeHtml(f.error)}</div>`,
                    )
                    .join('')}
                </div>`
              : ''
          }

          ${
            parallel.extract.results.length === 0
              ? `<div style="color:var(--muted);font-family:var(--mono);font-size:12px;">No live page excerpts returned (check PARALLEL_API_KEY or click Re-Extract).</div>`
              : parallel.extract.results
                  .map(
                    (page) => `<article class="item-card filterable-item">
                      <div class="item-header">
                        <div class="item-title">${escapeHtml(page.title)}</div>
                        ${page.publishedAt ? `<span class="badge badge-muted">${escapeHtml(page.publishedAt)}</span>` : ''}
                      </div>
                      <a class="item-url" href="${escapeHtml(page.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(page.url)}</a>
                      ${
                        page.excerpts.length > 0
                          ? `<ul class="excerpt-list">
                              ${page.excerpts.map((ex) => `<li>${escapeHtml(ex)}</li>`).join('')}
                            </ul>`
                          : page.fullContentPreview
                            ? `<div style="font-size:13px;white-space:pre-wrap;">${escapeHtml(page.fullContentPreview)}</div>`
                            : `<div style="color:var(--muted);font-size:12px;">(Empty excerpt array)</div>`
                      }
                    </article>`,
                  )
                  .join('')
          }
        </div>
      </section>

      <section id="search" class="section" style="margin-bottom:0;">
        <div class="section-header">
          <h2 class="section-title">
            Parallel <code>/v1/search</code> — Local Web Search
            <span class="badge ${parallel.search.ok ? 'badge-ok' : 'badge-warn'}">${parallel.search.results.length} HITS</span>
          </h2>
          <span style="font-family:var(--mono);font-size:12px;color:var(--muted);">${parallel.search.elapsedMs} ms</span>
        </div>
        <div class="section-body">
          <div class="meta-kv">
            <div><strong>Objective:</strong> ${escapeHtml(parallel.search.objective)}</div>
            <div style="margin-top:6px;">
              <strong>Queries:</strong>
              ${parallel.search.searchQueries.map((q) => `<div>&bull; <code>${escapeHtml(q)}</code></div>`).join('')}
            </div>
          </div>

          ${
            parallel.search.results.length === 0
              ? `<div style="color:var(--muted);font-family:var(--mono);font-size:12px;">No search results returned on this run.</div>`
              : parallel.search.results
                  .map(
                    (hit) => `<article class="item-card filterable-item">
                      <div class="item-header">
                        <div class="item-title">${escapeHtml(hit.title)}</div>
                        ${hit.publishedAt ? `<span class="badge badge-muted">${escapeHtml(hit.publishedAt)}</span>` : ''}
                      </div>
                      <a class="item-url" href="${escapeHtml(hit.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(hit.url)}</a>
                      ${
                        hit.excerpts.length > 0
                          ? `<ul class="excerpt-list">
                              ${hit.excerpts.map((ex) => `<li>${escapeHtml(ex)}</li>`).join('')}
                            </ul>`
                          : `<div style="color:var(--muted);font-size:12px;">(No excerpts)</div>`
                      }
                    </article>`,
                  )
                  .join('')
          }
        </div>
      </section>
    </div>

    <!-- 4. CORNWALL CHRONICLE MONTHLY PDF EXTRACTION -->
    <section id="chronicle" class="section">
      <div class="section-header">
        <h2 class="section-title">
          Monthly <em>Cornwall Chronicle</em> PDF Extraction
          <span class="badge badge-ink">${escapeHtml(chronicleDigest?.issueLabel ?? 'UNAVAILABLE')}</span>
          ${parallel.chronicle.fromCache ? `<span class="badge badge-muted">CACHED</span>` : `<span class="badge badge-ok">FRESH PARSE</span>`}
        </h2>
        <span style="font-family:var(--mono);font-size:12px;color:var(--muted);">
          ${parallel.chronicle.combinedChars > 0 ? `${parallel.chronicle.combinedChars.toLocaleString()} chars / ${parallel.chronicle.chunkCount} chunks &bull; ` : ''}
          ${parallel.chronicle.elapsedMs} ms
        </span>
      </div>
      <div class="section-body">
        <div class="meta-kv">
          <div>
            <strong>Main Issue PDF:</strong>
            ${
              parallel.chronicle.discoveredMainPdfUrl || chronicleDigest?.pdfUrl
                ? `<a href="${escapeHtml(parallel.chronicle.discoveredMainPdfUrl ?? chronicleDigest?.pdfUrl ?? '')}" target="_blank" rel="noopener noreferrer">${escapeHtml(parallel.chronicle.discoveredMainPdfUrl ?? chronicleDigest?.pdfUrl ?? '')}</a>`
                : 'None discovered'
            }
          </div>
          ${
            parallel.chronicle.discoveredInsertPdfUrls.length > 0
              ? `<div style="margin-top:4px;"><strong>Insert PDFs:</strong> ${parallel.chronicle.discoveredInsertPdfUrls
                  .map(
                    (u) =>
                      `<a href="${escapeHtml(u)}" target="_blank" rel="noopener noreferrer">${escapeHtml(u)}</a>`,
                  )
                  .join(' , ')}</div>`
              : ''
          }
          ${
            parallel.chronicle.sourcePdfs.length > 0
              ? `<div style="margin-top:4px;"><strong>Extraction Method per PDF:</strong> ${parallel.chronicle.sourcePdfs
                  .map(
                    (s) =>
                      `<code>${escapeHtml(s.url.split('/').pop() ?? s.url)}: ${escapeHtml(s.method)}</code> (${s.charCount.toLocaleString()} chars)`,
                  )
                  .join(' &bull; ')}</div>`
              : ''
          }
          ${
            parallel.chronicle.pageRoutingSummary
              ? `<div style="margin-top:4px;"><strong>Smart Page Routing:</strong> ${escapeHtml(parallel.chronicle.pageRoutingSummary)}</div>`
              : ''
          }
          ${
            (parallel.chronicle.parallelExtractErrors?.length ?? 0) > 0
              ? `<div style="margin-top:4px;color:var(--warn);"><strong>Origin WAF Note:</strong> ${(parallel.chronicle.parallelExtractErrors ?? [])
                  .map(
                    (e) =>
                      `${escapeHtml(e.url.split('/').pop() ?? e.url)} returned <code>${escapeHtml(e.error)}</code> to Parallel crawler &rarr; handled via page-aware local fallback`,
                  )
                  .join('; ')}</div>`
              : ''
          }
        </div>

        ${
          (parallel.chronicle.parallelExtractItems?.length ?? 0) > 0
            ? `<details style="margin-bottom:14px;">
                <summary>Direct Parallel /v1/extract PDF Markdown &amp; Excerpts (${parallel.chronicle.parallelExtractItems?.length ?? 0} PDF)</summary>
                <div style="padding:12px;">
                  ${(parallel.chronicle.parallelExtractItems ?? [])
                    .map(
                      (item) => `<div class="item-card filterable-item">
                        <div class="item-title">${escapeHtml(item.title)}</div>
                        <a class="item-url" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.url)}</a>
                        ${
                          item.excerpts.length > 0
                            ? `<ul class="excerpt-list">${item.excerpts
                                .map((ex) => `<li style="white-space:pre-wrap;">${escapeHtml(ex)}</li>`)
                                .join('')}</ul>`
                            : item.fullContentPreview
                              ? `<div style="white-space:pre-wrap;font-size:12.5px;">${escapeHtml(item.fullContentPreview)}</div>`
                              : ''
                        }
                      </div>`,
                    )
                    .join('')}
                </div>
              </details>`
            : ''
        }

        ${
          !chronicleDigest
            ? `<div style="color:var(--muted);font-family:var(--mono);">No Chronicle digest available. Ensure <code>PARALLEL_API_KEY</code> is set and click Re-Extract (+PDF).</div>`
            : `
              <h3 style="font-family:var(--serif);margin:14px 0 8px;">Extracted Community Calendar Events (${chronicleDigest.events.length} total, ${upcomingChronicleEvents.length} upcoming)</h3>
              <div class="table-scroll" style="border:1px solid var(--border-soft);margin-bottom:18px;">
                <table>
                  <thead>
                    <tr>
                      <th>Status</th>
                      <th>Date</th>
                      <th>Time</th>
                      <th>Event Title</th>
                      <th>Location</th>
                      <th>Extracted Summary</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${chronicleDigest.events
                      .map((ev) => {
                        const isUpcoming = upcomingKeySet.has(`${ev.date}:${ev.title}`);
                        return `<tr class="filterable-item">
                          <td style="white-space:nowrap;">
                            ${isUpcoming ? `<span class="badge badge-ok">UPCOMING</span>` : `<span class="badge badge-muted">PAST</span>`}
                            ${ev.isMajor ? `<span class="badge badge-ink">MAJOR</span>` : ''}
                          </td>
                          <td style="font-family:var(--mono);font-size:12px;white-space:nowrap;">${escapeHtml(ev.date)}</td>
                          <td style="font-family:var(--mono);font-size:12px;white-space:nowrap;">${escapeHtml(ev.time)}</td>
                          <td style="font-weight:700;">${escapeHtml(ev.title)}</td>
                          <td>${escapeHtml(ev.location)}</td>
                          <td>${escapeHtml(ev.summary)}</td>
                        </tr>`;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>

              <div class="two-col">
                <div>
                  <h3 style="font-family:var(--serif);margin:0 0 8px;">Extracted Civic &amp; Town Briefs (${chronicleDigest.briefs.length})</h3>
                  ${chronicleDigest.briefs
                    .map((b) => {
                      const d = (b.eventDate ?? '').trim();
                      const isExpiredNotice =
                        !b.isRetrospective &&
                        /^\d{4}-\d{2}-\d{2}$/.test(d) &&
                        d < edition.almanac.dateIso;
                      return `<div class="item-card filterable-item">
                        <div class="item-header">
                          <div class="item-title">${escapeHtml(b.headline)}</div>
                          <div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end;">
                            ${d ? `<span class="badge badge-muted">${escapeHtml(d)}</span>` : ''}
                            ${
                              isExpiredNotice
                                ? `<span class="badge badge-muted" title="Dated notice prior to ${escapeHtml(edition.almanac.dateIso)} — filtered out of synthesis">PAST DATE</span>`
                                : b.isRetrospective
                                  ? `<span class="badge badge-warn" title="Prior-year lookback — ranked below current-month briefs &amp; requires explicit year attribution">RETROSPECTIVE</span>`
                                  : `<span class="badge badge-ok">CURRENT</span>`
                            }
                          </div>
                        </div>
                        <div style="margin-top:4px;font-size:13px;">${escapeHtml(b.detail)}</div>
                      </div>`;
                    })
                    .join('')}
                </div>
                <div>
                  <h3 style="font-family:var(--serif);margin:0 0 8px;">Extracted Nature Notes &amp; Local Lore (${chronicleDigest.natureAndLore.length})</h3>
                  ${chronicleDigest.natureAndLore
                    .map(
                      (n) => `<div class="item-card filterable-item">
                        <div class="item-header">
                          <div class="item-title">${escapeHtml(n.title)}</div>
                          ${n.byline ? `<span class="badge badge-muted">${escapeHtml(n.byline)}</span>` : ''}
                        </div>
                        <div style="font-size:13px;">${escapeHtml(n.snippet)}</div>
                      </div>`,
                    )
                    .join('')}
                </div>
              </div>
            `
        }
      </div>
    </section>

    <!-- 5. PARALLEL /v1beta/chat/completions SYNTHESIZED EDITION COPY -->
    <section id="copy" class="section">
      <div class="section-header">
        <h2 class="section-title">
          Parallel <code>/v1beta/chat/completions</code> — Synthesized Storefront Copy
          <span class="badge ${parallel.copySynthesis.provider === 'parallel' ? 'badge-ok' : 'badge-warn'}">${escapeHtml(parallel.copySynthesis.provider)} (${escapeHtml(parallel.copySynthesis.model)})</span>
        </h2>
        <span style="font-family:var(--mono);font-size:12px;color:var(--muted);">
          ${parallel.copySynthesis.contextChars.toLocaleString()} context chars &bull; ${parallel.copySynthesis.elapsedMs} ms
        </span>
      </div>
      <div class="section-body">
        ${
          edition.alertBanner
            ? `<div style="padding:10px 14px;background:var(--alert-bg);border:2px solid var(--alert);color:var(--alert);font-family:var(--mono);font-weight:700;margin-bottom:14px;">
                URGENT BANNER: ${escapeHtml(edition.alertBanner)}
              </div>`
            : ''
        }

        <div class="three-col">
          <div class="item-card filterable-item">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
              <span style="font-family:var(--mono);font-size:11px;color:var(--muted);">LEAD STORY (${escapeHtml(edition.leadStory.kicker)})</span>
              <span class="badge badge-ok" title="kicker, headline, and deck render on both Broadsheet and Poster cards">Broadsheet &amp; Poster</span>
            </div>
            <div style="font-family:var(--serif);font-size:19px;font-weight:700;margin:4px 0;">${escapeHtml(edition.leadStory.headline)}</div>
            <div style="font-weight:600;margin-bottom:8px;">${escapeHtml(edition.leadStory.deck)}</div>
            <div style="border-top:1px dashed var(--border-soft);padding-top:6px;">
              <div style="font-family:var(--mono);font-size:10.5px;color:var(--muted);margin-bottom:2px;">POSTER BODY ONLY (hidden on Broadsheet card):</div>
              <div style="font-size:13px;color:var(--muted);">${escapeHtml(edition.leadStory.body)}</div>
            </div>
          </div>

          <div class="item-card filterable-item">
            <div style="font-family:var(--mono);font-size:11px;color:var(--muted);">SEASONAL SPOTLIGHT (${escapeHtml(edition.seasonalSpotlight.windowId)})</div>
            <div style="display:flex;justify-content:space-between;align-items:baseline;margin:4px 0;">
              <strong style="font-size:16px;">${escapeHtml(edition.seasonalSpotlight.headline)}</strong>
              <span class="badge badge-ink">${escapeHtml(edition.seasonalSpotlight.metric)}</span>
            </div>
            <div style="font-size:13px;">${escapeHtml(edition.seasonalSpotlight.body)}</div>
            <hr style="border:none;border-top:1px solid var(--border-soft);margin:10px 0;" />
            <div style="font-family:var(--mono);font-size:11px;color:var(--muted);">FEATURED GATHERING (${escapeHtml(edition.almanacFeature.whenLabel ?? '')})</div>
            <div style="font-weight:700;margin-top:2px;">${escapeHtml(edition.almanacFeature.title)}</div>
            <div style="font-size:13px;">${escapeHtml(edition.almanacFeature.note)}</div>
          </div>

          <div class="item-card filterable-item">
            <div style="font-family:var(--mono);font-size:11px;color:var(--muted);">WEATHER CALLOUT</div>
            <div style="font-weight:700;margin:4px 0;">${escapeHtml(edition.weatherCallout.summaryLine)}</div>
            <div style="font-size:13px;color:var(--muted);">${escapeHtml(edition.weatherCallout.lookaheadLine)}</div>
          </div>
        </div>

        <div class="two-col" style="margin-top:16px;">
          <div>
            <h3 style="font-family:var(--serif);margin:0 0 8px;">All 3 Synthesized Town Bulletins</h3>
            ${edition.dispatches
              .map(
                (d, i) => `<div class="item-card filterable-item">
                  <div style="display:flex;justify-content:space-between;">
                    <span class="badge badge-ink">${escapeHtml(d.kicker)}</span>
                    <span style="font-family:var(--mono);font-size:11px;color:var(--muted);">#${i + 1}${i < 2 ? ' (on Broadsheet card)' : ' (reserve slot)'}</span>
                  </div>
                  <div class="item-title" style="margin-top:5px;">${escapeHtml(d.headline)}</div>
                  <div style="font-size:13px;margin-top:3px;">${escapeHtml(d.body)}</div>
                </div>`,
              )
              .join('')}
          </div>

          <div>
            <h3 style="font-family:var(--serif);margin:0 0 8px;">All 4 Synthesized Upcoming Events</h3>
            ${edition.upcomingEvents
              .map(
                (e, i) => `<div class="item-card filterable-item">
                  <div style="display:flex;justify-content:space-between;">
                    <span class="badge badge-accent">${escapeHtml(e.whenLabel)}</span>
                    <span style="font-family:var(--mono);font-size:11px;color:var(--muted);">#${i + 1}${i < 3 ? ' (on Handbill card)' : ' (reserve slot)'}</span>
                  </div>
                  <div class="item-title" style="margin-top:5px;">${escapeHtml(e.title)}</div>
                  <div style="font-family:var(--mono);font-size:12px;color:var(--muted);margin-top:2px;">${escapeHtml(e.whereAndTime)}</div>
                </div>`,
              )
              .join('')}
          </div>
        </div>

        <details>
          <summary>Merged Web Evidence Snippets Sent to Copy Synthesis (${parallel.snippetsSentToSynthesis.length})</summary>
          <div style="padding:12px;">
            ${
              parallel.snippetsSentToSynthesis.length === 0
                ? `<div style="color:var(--muted);font-family:var(--mono);font-size:12px;">None</div>`
                : parallel.snippetsSentToSynthesis
                    .map(
                      (s) => `<div class="item-card">
                        <div class="item-header">
                          <div class="item-title">${escapeHtml(s.title)}</div>
                          <span class="badge badge-muted">${escapeHtml(s.source)}</span>
                        </div>
                        <a class="item-url" href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.url)}</a>
                        <div style="font-size:13px;">${escapeHtml(s.excerpt)}</div>
                      </div>`,
                    )
                    .join('')
            }
          </div>
        </details>
      </div>
    </section>

    <!-- 6. UPSTREAM SENSOR & CALENDAR FEEDS -->
    <section id="upstream" class="section">
      <div class="section-header">
        <h2 class="section-title">Upstream Public Feeds &amp; Hard Calendar Gates</h2>
        <span style="font-family:var(--mono);font-size:12px;color:var(--muted);">NWS BOX/12,35 &bull; USGS 01199000 &bull; Astronomical Almanac</span>
      </div>
      <div class="section-body">
        <div class="three-col">
          <div class="item-card">
            <div style="font-family:var(--mono);font-size:11px;font-weight:700;color:var(--muted);">NOAA / NWS CORNWALL WEATHER</div>
            <div style="font-family:var(--serif);font-size:24px;font-weight:700;margin:4px 0;">
              ${edition.weather.currentTempF}°F — ${escapeHtml(edition.weather.conditions)}
            </div>
            <div style="font-family:var(--mono);font-size:12px;margin-bottom:8px;">
              High ${edition.weather.highF}° &bull; Low ${edition.weather.lowF}° &bull; Wind ${escapeHtml(edition.weather.wind)} &bull; Precip ${edition.weather.todayPrecipPct}%
            </div>
            <div style="font-size:13px;margin-bottom:6px;"><strong>Today:</strong> ${escapeHtml(edition.weather.todaySummary)}</div>
            <div style="font-size:13px;margin-bottom:6px;"><strong>Tonight:</strong> ${escapeHtml(edition.weather.tonightSummary)}</div>
            <div style="font-size:13px;"><strong>Tomorrow:</strong> ${escapeHtml(edition.weather.tomorrowSummary)}</div>
            ${
              edition.weather.alerts.length > 0
                ? `<div style="margin-top:8px;">
                    ${edition.weather.alerts
                      .map(
                        (a) =>
                          `<div style="padding:6px 8px;background:var(--alert-bg);color:var(--alert);font-family:var(--mono);font-size:11.5px;margin-top:4px;"><strong>${escapeHtml(a.event)}:</strong> ${escapeHtml(a.headline)}</div>`,
                      )
                      .join('')}
                  </div>`
                : ''
            }
          </div>

          <div class="item-card">
            <div style="font-family:var(--mono);font-size:11px;font-weight:700;color:var(--muted);">USGS HOUSATONIC RIVER (${escapeHtml(edition.river.siteCode)})</div>
            <div style="font-family:var(--serif);font-size:24px;font-weight:700;margin:4px 0;">
              ${edition.river.dischargeCfs !== null ? `${edition.river.dischargeCfs} CFS` : 'Unavailable'}
            </div>
            <div style="font-family:var(--mono);font-size:12px;margin-bottom:8px;">
              Status: <strong>${escapeHtml(edition.river.statusLabel)}</strong>
              ${edition.river.gageHeightFt !== null ? ` &bull; Gage ${edition.river.gageHeightFt} ft` : ''}
              ${edition.river.waterTempF !== null ? ` &bull; Water ${edition.river.waterTempF}°F` : ''}
            </div>
            <div style="font-size:13px;margin-bottom:8px;">${escapeHtml(edition.river.anglerNote)}</div>
            <hr style="border:none;border-top:1px solid var(--border-soft);margin:10px 0;" />
            <div style="font-family:var(--mono);font-size:11px;font-weight:700;color:var(--muted);">CORNWALL ALMANAC</div>
            <div style="font-family:var(--mono);font-size:12px;margin-top:4px;">
              Sunrise ${escapeHtml(edition.almanac.sunrise)} &bull; Sunset ${escapeHtml(edition.almanac.sunset)}<br/>
              Daylight ${escapeHtml(edition.almanac.dayLengthLabel)} (${escapeHtml(edition.almanac.daylightDeltaLabel)})<br/>
              Moon: ${escapeHtml(edition.almanac.moonPhaseName)} (${edition.almanac.moonIlluminationPct}% lit)
            </div>
            <div style="font-size:12.5px;color:var(--muted);margin-top:6px;">${escapeHtml(edition.almanac.phenologyNote)}</div>
          </div>

          <div class="item-card">
            <div style="font-family:var(--mono);font-size:11px;font-weight:700;color:var(--muted);margin-bottom:6px;">
              ELIGIBLE SEASONAL WINDOWS TODAY (${eligibleWindows.length})
            </div>
            ${eligibleWindows
              .map(
                (w) => `<div style="padding:8px 0;border-bottom:1px solid var(--border-soft);">
                  <div style="display:flex;justify-content:space-between;align-items:center;">
                    <strong>${escapeHtml(w.label)}</strong>
                    <span class="badge ${w.id === edition.seasonalSpotlight.windowId ? 'badge-ink' : 'badge-muted'}">${escapeHtml(w.id)}</span>
                  </div>
                  <div style="font-family:var(--mono);font-size:11px;color:var(--muted);">Rule: ${escapeHtml(w.windowRule)}</div>
                  <div style="font-size:12.5px;margin-top:2px;">${escapeHtml(w.factualContext)}</div>
                </div>`,
              )
              .join('')}
          </div>
        </div>
      </div>
    </section>

    <!-- 7. RAW FULL JSON INSPECTOR -->
    <section id="raw-json" class="section">
      <div class="section-header">
        <h2 class="section-title">Raw Full Data Payload</h2>
        <button type="button" id="copy-json-btn" class="btn" style="background:var(--ink);">Copy Full JSON</button>
      </div>
      <div class="section-body" style="padding:0;">
        <details>
          <summary style="padding:12px 18px;">Expand Complete AdminDataPayload JSON</summary>
          <pre id="raw-json-pre">${escapeHtml(JSON.stringify(payload, null, 2))}</pre>
        </details>
      </div>
    </section>
    </div><!-- /#tab-pressroom -->

    <!-- TAB 2: COMMUNITY CALENDAR -->
    <div id="tab-calendar" class="tab-panel">
      <div id="cal-toast" class="status-toast"></div>
      <section class="section">
        <div class="section-header">
          <h2 class="section-title">
            Community Calendar Curation
            <span id="cal-total-badge" class="badge badge-muted">0 EVENTS</span>
          </h2>
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
            <button type="button" id="btn-run-ingest" class="btn btn-dark">&#x21bb; Run Weekly Ingestion</button>
            <button type="button" id="btn-open-add-event" class="btn btn-primary">+ Add Event</button>
          </div>
        </div>
        <div class="section-body">
          <div id="cal-sources-summary" class="notice-bar" style="background:#f7f4ec;border-color:var(--border);display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:14px;">
            <span id="cal-sources-summary-text">Loading followed feeds summary…</span>
            <button type="button" id="btn-jump-sources" class="btn-sm">Manage Followed Feeds &rarr;</button>
          </div>
          <div class="toolbar-row">
            <div style="display:flex;flex-wrap:wrap;gap:6px;" id="cal-filter-pills">
              <button type="button" class="pill-btn active" data-cal-filter="all">All</button>
              <button type="button" class="pill-btn" data-cal-filter="pending">Pending</button>
              <button type="button" class="pill-btn" data-cal-filter="approved">Approved</button>
              <button type="button" class="pill-btn" data-cal-filter="hidden">Suppressed</button>
              <button type="button" class="pill-btn" data-cal-filter="pinned">Pinned to TRMNL</button>
            </div>
            <input id="cal-search" class="filter-input" style="max-width:300px;" type="search" placeholder="Filter events by title, venue, source…" />
          </div>
          <div class="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Date &amp; Time</th>
                  <th>Event</th>
                  <th>Category &amp; Source</th>
                  <th>Status</th>
                  <th>TRMNL</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody id="cal-table-body">
                <tr><td colspan="6" style="color:var(--muted);font-family:var(--mono);font-size:12px;">Click "Community Calendar" to load events…</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div><!-- /#tab-calendar -->

    <!-- TAB 3: FOLLOWED FEEDS -->
    <div id="tab-sources" class="tab-panel">
      <div id="src-toast" class="status-toast"></div>
      <section class="section">
        <div class="section-header">
          <h2 class="section-title">
            Followed Feeds &amp; Social Accounts
            <span id="src-total-badge" class="badge badge-muted">0 FEEDS</span>
          </h2>
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
            <button type="button" id="btn-src-run-ingest" class="btn btn-dark">&#x21bb; Ingest Enabled Feeds</button>
            <button type="button" id="btn-open-add-feed" class="btn btn-primary">+ Add Feed</button>
          </div>
        </div>
        <div class="section-body">
          <div class="toolbar-row">
            <div style="display:flex;flex-wrap:wrap;gap:6px;" id="src-filter-pills">
              <button type="button" class="pill-btn active" data-src-filter="all">All</button>
              <button type="button" class="pill-btn" data-src-filter="website">Websites</button>
              <button type="button" class="pill-btn" data-src-filter="instagram">Instagram</button>
              <button type="button" class="pill-btn" data-src-filter="facebook">Facebook</button>
              <button type="button" class="pill-btn" data-src-filter="chronicle">Chronicle</button>
              <button type="button" class="pill-btn" data-src-filter="suppressed">Suppressed</button>
            </div>
            <input id="src-search" class="filter-input" style="max-width:300px;" type="search" placeholder="Filter feeds by name, @handle, town…" />
          </div>
          <div class="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Feed / Town</th>
                  <th>Type</th>
                  <th>Handle / URL</th>
                  <th>Curation</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody id="src-table-body">
                <tr><td colspan="6" style="color:var(--muted);font-family:var(--mono);font-size:12px;">Click "Followed Feeds" to load sources…</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div><!-- /#tab-sources -->

    <!-- TAB 4: WEEKLY NEWSLETTER -->
    <div id="tab-newsletter" class="tab-panel">
      <div id="nl-toast" class="status-toast"></div>
      <section class="section">
        <div class="section-header">
          <h2 class="section-title">
            Weekly Community Newsletter
            <span id="nl-status-badge" class="badge badge-muted">DRAFT</span>
          </h2>
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
            <label style="font-family:var(--mono);font-size:12px;font-weight:700;">
              Week:
              <input id="nl-week-input" type="week" style="font-family:var(--mono);font-size:12px;padding:4px 8px;border:1.5px solid var(--border);margin-left:4px;" />
            </label>
            <button type="button" id="btn-nl-generate" class="btn btn-dark">&#x2728; Generate Draft</button>
            <button type="button" id="btn-nl-save" class="btn btn-primary">Save Edits</button>
            <button type="button" id="btn-nl-publish" class="btn btn-primary">Mark Published</button>
          </div>
        </div>
        <div class="section-body">
          <div class="two-col">
            <div>
              <div class="form-field" style="margin-bottom:12px;">
                <label for="nl-subject">Email Subject</label>
                <input id="nl-subject" type="text" placeholder="The Cornwall Dispatch — This Week in Cornwall" />
              </div>
              <div class="form-field" style="margin-bottom:12px;">
                <label for="nl-intro">Editorial Intro Note</label>
                <textarea id="nl-intro" rows="5" placeholder="Warm village opening note…"></textarea>
              </div>
              <div class="form-field">
                <label>Included Events <span id="nl-included-count">0 selected</span></label>
                <div id="nl-events-checklist" style="max-height:320px;overflow-y:auto;border:1.5px solid var(--border);padding:8px 10px;background:#faf8f3;">
                  <div style="color:var(--muted);font-family:var(--mono);font-size:12px;">Generate or load a draft to select events.</div>
                </div>
              </div>
            </div>

            <div>
              <div class="toolbar-row" style="margin-bottom:8px;">
                <div style="display:flex;gap:6px;flex-wrap:wrap;" id="nl-preview-tabs">
                  <button type="button" class="pill-btn active" data-nl-view="preview">HTML Preview</button>
                  <button type="button" class="pill-btn" data-nl-view="html">HTML Source</button>
                  <button type="button" class="pill-btn" data-nl-view="md">Markdown</button>
                  <button type="button" class="pill-btn" data-nl-view="txt">Plain Text</button>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <button type="button" class="btn-sm" id="copy-nl-html">Copy Email HTML</button>
                  <button type="button" class="btn-sm" id="copy-nl-md">Copy Markdown</button>
                  <button type="button" class="btn-sm" id="copy-nl-txt">Copy Plain Text</button>
                </div>
              </div>
              <iframe id="nl-preview-iframe" class="nl-preview-frame" sandbox="allow-same-origin" title="Newsletter HTML preview"></iframe>
              <pre id="nl-source-pre" style="display:none;min-height:460px;"></pre>
            </div>
          </div>
        </div>
      </section>
    </div><!-- /#tab-newsletter -->
  </main>

  <!-- ADD EVENT MODAL -->
  <div id="modal-add-event" class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="add-modal-title">
    <div class="modal-card">
      <div class="modal-head">
        <h3 id="add-modal-title">+ Add Community Event</h3>
        <button type="button" class="btn-sm" data-close-modal="modal-add-event">Close</button>
      </div>
      <form id="form-add-event" class="form-grid">
        <div class="form-field full">
          <label for="add-title">Title</label>
          <input id="add-title" name="title" type="text" required placeholder="e.g. Cornwall Library Author Talk" />
        </div>
        <div class="form-field">
          <label for="add-date">Date (YYYY-MM-DD or recurring)</label>
          <input id="add-date" name="date" type="text" required placeholder="2026-11-28" />
        </div>
        <div class="form-field">
          <label for="add-time">Time</label>
          <input id="add-time" name="time" type="text" required placeholder="5:00 PM" />
        </div>
        <div class="form-field">
          <label for="add-location">Location</label>
          <input id="add-location" name="location" type="text" required placeholder="Cornwall Library, Pine St" />
        </div>
        <div class="form-field">
          <label for="add-category">Category</label>
          <select id="add-category" name="category">
            <option value="community">Community</option>
            <option value="town">Town</option>
            <option value="library">Library</option>
            <option value="arts">Arts</option>
            <option value="outdoors">Outdoors</option>
            <option value="business">Business</option>
            <option value="school">School</option>
          </select>
        </div>
        <div class="form-field full">
          <label for="add-url">External URL (optional)</label>
          <input id="add-url" name="url" type="url" placeholder="https://cornwalllibrary.org/..." />
        </div>
        <div class="form-field full">
          <label for="add-summary">Summary</label>
          <textarea id="add-summary" name="summary" rows="3" placeholder="Brief 1-2 sentence description…"></textarea>
        </div>
        <div class="form-field">
          <label for="add-status">Initial Status</label>
          <select id="add-status" name="status">
            <option value="approved">Approved (Public)</option>
            <option value="pending">Pending Review</option>
          </select>
        </div>
        <div class="form-field" style="justify-content:center;">
          <label style="display:flex;gap:8px;align-items:center;cursor:pointer;text-transform:none;color:var(--ink);">
            <input id="add-pin" name="pinToTrmnl" type="checkbox" /> Pin to TRMNL E-Ink Display
          </label>
          <label style="display:flex;gap:8px;align-items:center;cursor:pointer;text-transform:none;color:var(--ink);margin-top:6px;">
            <input id="add-major" name="isMajor" type="checkbox" /> Major Town Event
          </label>
        </div>
        <div class="form-field full" style="flex-direction:row;justify-content:flex-end;gap:8px;margin-top:6px;">
          <button type="button" class="btn-sm" data-close-modal="modal-add-event">Cancel</button>
          <button type="submit" class="btn btn-dark">Create Event</button>
        </div>
      </form>
    </div>
  </div>

  <!-- EDIT EVENT MODAL -->
  <div id="modal-edit-event" class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="edit-modal-title">
    <div class="modal-card">
      <div class="modal-head">
        <h3 id="edit-modal-title">Edit Event &amp; TRMNL Overrides</h3>
        <button type="button" class="btn-sm" data-close-modal="modal-edit-event">Close</button>
      </div>
      <form id="form-edit-event" class="form-grid">
        <input id="edit-id" type="hidden" />
        <div class="form-field full">
          <label for="edit-title">Title</label>
          <input id="edit-title" type="text" required />
        </div>
        <div class="form-field">
          <label for="edit-date">Date</label>
          <input id="edit-date" type="text" required />
        </div>
        <div class="form-field">
          <label for="edit-time">Time</label>
          <input id="edit-time" type="text" required />
        </div>
        <div class="form-field">
          <label for="edit-location">Location</label>
          <input id="edit-location" type="text" required />
        </div>
        <div class="form-field">
          <label for="edit-category">Category</label>
          <select id="edit-category" name="category">
            <option value="community">Community</option>
            <option value="town">Town</option>
            <option value="library">Library</option>
            <option value="arts">Arts</option>
            <option value="outdoors">Outdoors</option>
            <option value="business">Business</option>
            <option value="school">School</option>
          </select>
        </div>
        <div class="form-field full">
          <label for="edit-summary">Summary</label>
          <textarea id="edit-summary" rows="2"></textarea>
        </div>
        <div class="form-field">
          <label for="edit-trmnl-title">
            <span>TRMNL Title Override</span>
            <span id="edit-trmnl-title-count">0/32</span>
          </label>
          <input id="edit-trmnl-title" type="text" maxlength="32" placeholder="Max 32 chars for e-ink" />
        </div>
        <div class="form-field">
          <label for="edit-trmnl-where">
            <span>TRMNL Where/Time Override</span>
            <span id="edit-trmnl-where-count">0/30</span>
          </label>
          <input id="edit-trmnl-where" type="text" maxlength="30" placeholder="Max 30 chars (e.g. Library • 4 PM)" />
        </div>
        <div class="form-field full" style="flex-direction:row;gap:16px;align-items:center;">
          <label style="display:flex;gap:6px;align-items:center;cursor:pointer;text-transform:none;color:var(--ink);">
            <input id="edit-pin" type="checkbox" /> Pin to TRMNL
          </label>
          <label style="display:flex;gap:6px;align-items:center;cursor:pointer;text-transform:none;color:var(--ink);">
            <input id="edit-exclude" type="checkbox" /> Exclude from TRMNL
          </label>
          <label style="display:flex;gap:6px;align-items:center;cursor:pointer;text-transform:none;color:var(--ink);">
            <input id="edit-major" type="checkbox" /> Major Event
          </label>
        </div>
        <div class="form-field full" style="flex-direction:row;justify-content:space-between;align-items:center;margin-top:6px;">
          <button type="button" id="btn-delete-event" class="btn-sm btn-hide">Delete Event</button>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn-sm" data-close-modal="modal-edit-event">Cancel</button>
            <button type="submit" class="btn btn-dark">Save Changes</button>
          </div>
        </div>
      </form>
    </div>
  </div>

  <!-- ADD FOLLOWED FEED MODAL -->
  <div id="modal-add-feed" class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="add-feed-title">
    <div class="modal-card">
      <div class="modal-head">
        <h3 id="add-feed-title">+ Add Followed Feed</h3>
        <button type="button" class="btn-sm" data-close-modal="modal-add-feed">Close</button>
      </div>
      <form id="form-add-feed" class="form-grid">
        <div class="form-field">
          <label for="feed-name">Organization / Business Name</label>
          <input id="feed-name" name="name" type="text" required placeholder="e.g. The Local" />
        </div>
        <div class="form-field">
          <label for="feed-type">Feed Type</label>
          <select id="feed-type" name="type">
            <option value="instagram">Instagram</option>
            <option value="facebook">Facebook Page</option>
            <option value="website">Website</option>
            <option value="chronicle">Chronicle PDF</option>
          </select>
        </div>
        <div class="form-field full">
          <label for="feed-handle">Instagram @handle or Page/Website URL</label>
          <input id="feed-handle" name="handleOrUrl" type="text" required placeholder="@thelocaltheunion or https://..." />
        </div>
        <div class="form-field">
          <label for="feed-town">Town / Village</label>
          <input id="feed-town" name="town" type="text" value="Cornwall" placeholder="West Cornwall" />
        </div>
        <div class="form-field">
          <label for="feed-category">Category</label>
          <select id="feed-category" name="category">
            <option value="community">Community</option>
            <option value="business">Business</option>
            <option value="town">Town</option>
            <option value="library">Library</option>
            <option value="arts">Arts</option>
            <option value="outdoors">Outdoors</option>
            <option value="school">School</option>
          </select>
        </div>
        <div class="form-field full">
          <label for="feed-notes">Notes (what they post)</label>
          <input id="feed-notes" name="notes" type="text" placeholder="Seasonal hours, pop-ups, live music…" />
        </div>
        <div class="form-field full">
          <label style="display:flex;gap:8px;align-items:center;cursor:pointer;text-transform:none;color:var(--ink);">
            <input id="feed-auto-approve" name="autoApprove" type="checkbox" /> Auto-Approve events from this feed directly to What's Happening
          </label>
        </div>
        <div class="form-field full" style="flex-direction:row;justify-content:flex-end;gap:8px;margin-top:6px;">
          <button type="button" class="btn-sm" data-close-modal="modal-add-feed">Cancel</button>
          <button type="submit" class="btn btn-dark">Save Feed</button>
        </div>
      </form>
    </div>
  </div>

  <script>
    (function () {
      function esc(s) {
        return String(s == null ? '' : s)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      }

      // 1. Tab Switching
      var tabBtns = Array.prototype.slice.call(document.querySelectorAll('.admin-tab-btn'));
      var tabPanels = {
        pressroom: document.getElementById('tab-pressroom'),
        calendar: document.getElementById('tab-calendar'),
        sources: document.getElementById('tab-sources'),
        newsletter: document.getElementById('tab-newsletter')
      };
      var calLoaded = false;
      var srcLoaded = false;
      var nlLoaded = false;
      var followedFeeds = [];
      var calEvents = [];
      var calMeta = null;

      function switchTab(tabId) {
        if (!tabPanels[tabId]) tabId = 'pressroom';
        tabBtns.forEach(function (b) {
          var active = b.getAttribute('data-tab') === tabId;
          b.classList.toggle('active', active);
          b.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        Object.keys(tabPanels).forEach(function (k) {
          if (tabPanels[k]) tabPanels[k].classList.toggle('active', k === tabId);
        });
        if (window.location.hash !== '#' + tabId) {
          try { history.replaceState(null, '', '#' + tabId); } catch (e) {}
        }
        if (tabId === 'calendar') {
          if (!calLoaded) loadCalendarEvents();
          if (!srcLoaded) loadFollowedFeeds();
        }
        if (tabId === 'sources' && !srcLoaded) loadFollowedFeeds();
        if (tabId === 'newsletter' && !nlLoaded) {
          if (!calLoaded) loadCalendarEvents();
          loadNewsletterDraft();
        }
      }

      tabBtns.forEach(function (b) {
        b.addEventListener('click', function () {
          switchTab(b.getAttribute('data-tab') || 'pressroom');
        });
      });

      var initialTab = (new URLSearchParams(window.location.search)).get('tab')
        || (window.location.hash || '').replace('#', '');
      if (initialTab && tabPanels[initialTab]) {
        switchTab(initialTab);
      }

      // 2. Pressroom Filter & JSON Copy
      var input = document.getElementById('admin-filter');
      if (input) {
        input.addEventListener('input', function () {
          var q = input.value.trim().toLowerCase();
          document.querySelectorAll('.filterable-item').forEach(function (el) {
            if (!q) { el.classList.remove('hidden-by-filter'); return; }
            var text = (el.textContent || '').toLowerCase();
            el.classList.toggle('hidden-by-filter', text.indexOf(q) === -1);
          });
        });
      }

      var copyBtn = document.getElementById('copy-json-btn');
      var pre = document.getElementById('raw-json-pre');
      if (copyBtn && pre) {
        copyBtn.addEventListener('click', function () {
          navigator.clipboard.writeText(pre.textContent || '').then(function () {
            var orig = copyBtn.textContent;
            copyBtn.textContent = 'Copied!';
            setTimeout(function () { copyBtn.textContent = orig; }, 1600);
          });
        });
      }

      // 3. Modals
      document.querySelectorAll('[data-close-modal]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var id = btn.getAttribute('data-close-modal');
          var m = id ? document.getElementById(id) : null;
          if (m) m.classList.remove('open');
        });
      });

      // 4. Community Calendar State & Actions
      var calFilter = 'all';
      var calQuery = '';
      var calToast = document.getElementById('cal-toast');
      var calBody = document.getElementById('cal-table-body');
      var calTotalBadge = document.getElementById('cal-total-badge');
      var jumpSourcesBtn = document.getElementById('btn-jump-sources');
      if (jumpSourcesBtn) {
        jumpSourcesBtn.addEventListener('click', function () { switchTab('sources'); });
      }

      function sourceBadgeHtml(ev) {
        var src = ev.source || 'manual';
        var labelMap = {
          chronicle: 'CHRONICLE',
          'parallel-extract': 'WEBSITE',
          'parallel-search': 'SEARCH',
          instagram: 'INSTAGRAM',
          facebook: 'FACEBOOK',
          manual: 'MANUAL'
        };
        var clsMap = {
          chronicle: 'badge-ink',
          'parallel-extract': 'badge-ok',
          'parallel-search': 'badge-muted',
          instagram: 'badge-accent',
          facebook: 'badge-accent',
          manual: 'badge-muted'
        };
        var badge = '<span class="badge ' + (clsMap[src] || 'badge-muted') + '">' + (labelMap[src] || esc(src).toUpperCase()) + '</span>';
        var label = esc(ev.sourceLabel || src);
        var link = ev.url
          ? '<a href="' + esc(ev.url) + '" target="_blank" rel="noopener noreferrer" style="color:var(--accent);text-decoration:underline;">' + label + '</a>'
          : label;
        return badge + '<div style="font-family:var(--mono);font-size:11px;color:var(--muted);margin-top:3px;">' + link + '</div>';
      }

      function renderSourcesSummaryBar() {
        var el = document.getElementById('cal-sources-summary-text');
        if (!el) return;
        var active = followedFeeds.filter(function (f) { return f.enabled; });
        var webC = active.filter(function (f) { return f.type === 'website'; }).length;
        var igC = active.filter(function (f) { return f.type === 'instagram'; }).length;
        var fbC = active.filter(function (f) { return f.type === 'facebook'; }).length;
        var lastAt = calMeta && calMeta.lastIngestedAt
          ? new Date(calMeta.lastIngestedAt).toLocaleString()
          : 'Not ingested yet';
        el.innerHTML = '<strong>Following:</strong> ' + webC + ' Websites &middot; ' + igC + ' Instagram &middot; ' + fbC + ' Facebook &nbsp;|&nbsp; <strong>Last Ingest:</strong> ' + esc(lastAt);
      }

      function showCalToast(msg) {
        if (!calToast) return;
        calToast.textContent = msg;
        calToast.classList.add('visible');
        setTimeout(function () { calToast.classList.remove('visible'); }, 4500);
      }

      function renderCalendarTable() {
        if (!calBody) return;
        var filtered = calEvents.filter(function (ev) {
          if (calFilter === 'pending' && ev.status !== 'pending') return false;
          if (calFilter === 'approved' && ev.status !== 'approved') return false;
          if (calFilter === 'hidden' && ev.status !== 'hidden') return false;
          if (calFilter === 'pinned' && !ev.pinToTrmnl) return false;
          if (calQuery) {
            var hay = (ev.title + ' ' + ev.location + ' ' + ev.sourceLabel + ' ' + ev.category).toLowerCase();
            if (hay.indexOf(calQuery) === -1) return false;
          }
          return true;
        });

        if (calTotalBadge) {
          calTotalBadge.textContent = calEvents.length + ' EVENTS';
        }

        if (filtered.length === 0) {
          calBody.innerHTML = '<tr><td colspan="6" style="color:var(--muted);font-family:var(--mono);font-size:12px;">No events match this filter.</td></tr>';
          return;
        }

        calBody.innerHTML = filtered.map(function (ev) {
          var statusCls = ev.status === 'approved' ? 'badge-ok' : ev.status === 'hidden' ? 'badge-alert' : 'badge-warn';
          var statusText = ev.status === 'hidden' ? 'suppressed' : ev.status;
          var trmnlTag = ev.pinToTrmnl
            ? '<span class="badge badge-ink">PINNED</span>'
            : ev.excludeFromTrmnl
              ? '<span class="badge badge-muted">EXCLUDED</span>'
              : '<span class="badge badge-muted">AUTO</span>';
          var overrideNote = (ev.trmnlTitleOverride || ev.trmnlWhereTimeOverride)
            ? '<div style="font-family:var(--mono);font-size:11px;color:var(--accent);margin-top:2px;">TRMNL: ' + esc(ev.trmnlTitleOverride || ev.title) + '</div>'
            : '';

          return '<tr data-ev-id="' + esc(ev.id) + '">' +
            '<td style="font-family:var(--mono);font-size:12px;white-space:nowrap;"><strong>' + esc(ev.date) + '</strong><br/><span style="color:var(--muted);">' + esc(ev.time) + '</span></td>' +
            '<td><strong>' + esc(ev.title) + '</strong><div style="font-size:12px;color:var(--muted);">' + esc(ev.location) + '</div>' + overrideNote + '</td>' +
            '<td><span class="badge badge-muted">' + esc(ev.category) + '</span> ' + sourceBadgeHtml(ev) + '</td>' +
            '<td><span class="badge ' + statusCls + '">' + esc(statusText) + '</span></td>' +
            '<td>' + trmnlTag + '</td>' +
            '<td style="white-space:nowrap;">' +
              '<div style="display:flex;flex-wrap:wrap;gap:4px;">' +
                (ev.status !== 'approved' ? '<button type="button" class="btn-sm btn-approve" data-cal-act="approve" data-id="' + esc(ev.id) + '">Approve</button>' : '') +
                (ev.status !== 'hidden' ? '<button type="button" class="btn-sm btn-hide" data-cal-act="hide" data-id="' + esc(ev.id) + '">Suppress</button>' : '') +
                '<button type="button" class="btn-sm ' + (ev.pinToTrmnl ? 'btn-pin' : '') + '" data-cal-act="toggle-pin" data-id="' + esc(ev.id) + '">' + (ev.pinToTrmnl ? 'Unpin' : 'Pin TRMNL') + '</button>' +
                '<button type="button" class="btn-sm" data-cal-act="toggle-exclude" data-id="' + esc(ev.id) + '">' + (ev.excludeFromTrmnl ? 'Include TRMNL' : 'Exclude TRMNL') + '</button>' +
                '<button type="button" class="btn-sm" data-cal-act="edit" data-id="' + esc(ev.id) + '">Edit</button>' +
              '</div>' +
            '</td>' +
          '</tr>';
        }).join('');
      }

      function loadCalendarEvents() {
        calLoaded = true;
        fetch('/api/calendar?all=1', { headers: { Accept: 'application/json' } })
          .then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
          })
          .then(function (data) {
            calEvents = Array.isArray(data) ? data : (data.events || []);
            calMeta = data && data.meta ? data.meta : null;
            renderSourcesSummaryBar();
            renderCalendarTable();
            renderNewsletterChecklist();
          })
          .catch(function (err) {
            if (calBody) {
              calBody.innerHTML = '<tr><td colspan="6" style="color:var(--alert);font-family:var(--mono);font-size:12px;">Could not load /api/calendar (' + esc(err.message) + ').</td></tr>';
            }
          });
      }

      function patchCalendarEvent(id, patch) {
        return fetch('/api/calendar?id=' + encodeURIComponent(id), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch)
        })
          .then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
          })
          .then(function (updated) {
            var item = updated.event || updated;
            calEvents = calEvents.map(function (e) { return e.id === id ? Object.assign({}, e, item) : e; });
            renderCalendarTable();
            renderNewsletterChecklist();
          })
          .catch(function (err) {
            showCalToast('Update failed: ' + err.message);
          });
      }

      if (calBody) {
        calBody.addEventListener('click', function (e) {
          var btn = e.target && e.target.closest ? e.target.closest('[data-cal-act]') : null;
          if (!btn) return;
          var id = btn.getAttribute('data-id');
          var act = btn.getAttribute('data-cal-act');
          var ev = calEvents.find(function (x) { return x.id === id; });
          if (!ev) return;

          if (act === 'approve') patchCalendarEvent(id, { status: 'approved' });
          else if (act === 'hide') patchCalendarEvent(id, { status: 'hidden' });
          else if (act === 'toggle-pin') patchCalendarEvent(id, { pinToTrmnl: !ev.pinToTrmnl, excludeFromTrmnl: false });
          else if (act === 'toggle-exclude') patchCalendarEvent(id, { excludeFromTrmnl: !ev.excludeFromTrmnl, pinToTrmnl: false });
          else if (act === 'edit') openEditModal(ev);
        });
      }

      document.querySelectorAll('[data-cal-filter]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          calFilter = btn.getAttribute('data-cal-filter') || 'all';
          document.querySelectorAll('[data-cal-filter]').forEach(function (b) {
            b.classList.toggle('active', b === btn);
          });
          renderCalendarTable();
        });
      });

      var calSearch = document.getElementById('cal-search');
      if (calSearch) {
        calSearch.addEventListener('input', function () {
          calQuery = calSearch.value.trim().toLowerCase();
          renderCalendarTable();
        });
      }

      function runCalendarIngestion(triggerBtn, originalLabel, toastFn) {
        if (triggerBtn) {
          triggerBtn.disabled = true;
          triggerBtn.textContent = 'Ingesting…';
        }
        fetch('/api/calendar-ingest', { method: 'POST' })
          .then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
          })
          .then(function (res) {
            var m = res.meta || {};
            var added = m.addedCount != null ? m.addedCount : (res.added != null ? res.added : 0);
            var updated = m.updatedCount != null ? m.updatedCount : (res.updated != null ? res.updated : 0);
            var warn = m.errors && m.errors.length ? ' (Notes: ' + m.errors.join('; ') + ')' : '';
            toastFn('Ingestion complete: ' + added + ' added, ' + updated + ' updated.' + warn);
            loadCalendarEvents();
            loadFollowedFeeds();
          })
          .catch(function (err) {
            toastFn('Ingestion failed: ' + err.message);
          })
          .finally(function () {
            if (triggerBtn) {
              triggerBtn.disabled = false;
              triggerBtn.textContent = originalLabel;
            }
          });
      }

      var ingestBtn = document.getElementById('btn-run-ingest');
      if (ingestBtn) {
        ingestBtn.addEventListener('click', function () {
          runCalendarIngestion(ingestBtn, '↻ Run Weekly Ingestion', showCalToast);
        });
      }

      // 4b. Followed Feeds State & Actions
      var srcFilter = 'all';
      var srcQuery = '';
      var srcToast = document.getElementById('src-toast');
      var srcBody = document.getElementById('src-table-body');
      var srcTotalBadge = document.getElementById('src-total-badge');

      function showSrcToast(msg) {
        if (!srcToast) return;
        srcToast.textContent = msg;
        srcToast.classList.add('visible');
        setTimeout(function () { srcToast.classList.remove('visible'); }, 4500);
      }

      function renderFollowedFeedsTable() {
        renderSourcesSummaryBar();
        if (!srcBody) return;
        var filtered = followedFeeds.filter(function (f) {
          if (srcFilter === 'suppressed' && f.enabled) return false;
          if (srcFilter !== 'all' && srcFilter !== 'suppressed' && f.type !== srcFilter) return false;
          if (srcQuery) {
            var hay = (f.name + ' ' + f.handleOrUrl + ' ' + f.town + ' ' + (f.notes || '') + ' ' + f.type).toLowerCase();
            if (hay.indexOf(srcQuery) === -1) return false;
          }
          return true;
        });

        if (srcTotalBadge) {
          var enabledCount = followedFeeds.filter(function (f) { return f.enabled; }).length;
          srcTotalBadge.textContent = enabledCount + ' / ' + followedFeeds.length + ' ACTIVE';
        }

        if (filtered.length === 0) {
          srcBody.innerHTML = '<tr><td colspan="6" style="color:var(--muted);font-family:var(--mono);font-size:12px;">No followed feeds match this filter.</td></tr>';
          return;
        }

        srcBody.innerHTML = filtered.map(function (f) {
          var typeCls = f.type === 'chronicle' ? 'badge-ink' : f.type === 'website' ? 'badge-ok' : 'badge-accent';
          var statusBadge = f.enabled
            ? '<span class="badge badge-ok">ACTIVE</span>'
            : '<span class="badge badge-alert">SUPPRESSED</span>';
          var curationBadge = f.autoApprove
            ? '<span class="badge badge-ink">AUTO-APPROVE</span>'
            : '<span class="badge badge-muted">REVIEW QUEUE</span>';
          var lastInfo = f.lastCheckedAt
            ? '<div style="font-family:var(--mono);font-size:10px;color:var(--muted);margin-top:3px;">Checked · ' + (f.lastFoundCount || 0) + ' hits</div>'
            : '';

          return '<tr data-feed-id="' + esc(f.id) + '">' +
            '<td><strong>' + esc(f.name) + '</strong><div style="font-size:12px;color:var(--muted);">' + esc(f.town) + (f.notes ? ' · ' + esc(f.notes) : '') + '</div></td>' +
            '<td><span class="badge ' + typeCls + '">' + esc(f.type).toUpperCase() + '</span>' + lastInfo + '</td>' +
            '<td style="font-family:var(--mono);font-size:12px;"><a href="' + esc(f.url) + '" target="_blank" rel="noopener noreferrer" style="color:var(--accent);text-decoration:underline;">' + esc(f.handleOrUrl) + '</a></td>' +
            '<td>' + curationBadge + '</td>' +
            '<td>' + statusBadge + '</td>' +
            '<td style="white-space:nowrap;">' +
              '<div style="display:flex;flex-wrap:wrap;gap:4px;">' +
                '<button type="button" class="btn-sm ' + (f.enabled ? 'btn-hide' : 'btn-approve') + '" data-src-act="toggle-enabled" data-id="' + esc(f.id) + '">' + (f.enabled ? 'Suppress' : 'Enable') + '</button>' +
                '<button type="button" class="btn-sm" data-src-act="toggle-auto" data-id="' + esc(f.id) + '">' + (f.autoApprove ? 'Require Review' : 'Auto-Approve') + '</button>' +
                '<button type="button" class="btn-sm btn-hide" data-src-act="delete" data-id="' + esc(f.id) + '">Delete</button>' +
              '</div>' +
            '</td>' +
          '</tr>';
        }).join('');
      }

      function loadFollowedFeeds() {
        srcLoaded = true;
        fetch('/api/sources', { headers: { Accept: 'application/json' } })
          .then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
          })
          .then(function (data) {
            followedFeeds = Array.isArray(data) ? data : (data.feeds || []);
            renderFollowedFeedsTable();
          })
          .catch(function (err) {
            if (srcBody) {
              srcBody.innerHTML = '<tr><td colspan="6" style="color:var(--alert);font-family:var(--mono);font-size:12px;">Could not load /api/sources (' + esc(err.message) + ').</td></tr>';
            }
          });
      }

      if (srcBody) {
        srcBody.addEventListener('click', function (e) {
          var btn = e.target && e.target.closest ? e.target.closest('[data-src-act]') : null;
          if (!btn) return;
          var id = btn.getAttribute('data-id');
          var act = btn.getAttribute('data-src-act');
          var feed = followedFeeds.find(function (x) { return x.id === id; });
          if (!feed) return;

          if (act === 'delete') {
            fetch('/api/sources?id=' + encodeURIComponent(id), { method: 'DELETE' })
              .then(function (r) {
                if (!r.ok) throw new Error('HTTP ' + r.status);
                followedFeeds = followedFeeds.filter(function (x) { return x.id !== id; });
                renderFollowedFeedsTable();
                showSrcToast('Removed feed.');
              })
              .catch(function (err) { showSrcToast('Delete failed: ' + err.message); });
            return;
          }

          var patch = act === 'toggle-enabled'
            ? { enabled: !feed.enabled }
            : { autoApprove: !feed.autoApprove };

          fetch('/api/sources?id=' + encodeURIComponent(id), {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(patch)
          })
            .then(function (r) {
              if (!r.ok) throw new Error('HTTP ' + r.status);
              return r.json();
            })
            .then(function (res) {
              var updated = res.feed || res;
              followedFeeds = followedFeeds.map(function (x) { return x.id === id ? Object.assign({}, x, updated) : x; });
              renderFollowedFeedsTable();
            })
            .catch(function (err) { showSrcToast('Update failed: ' + err.message); });
        });
      }

      document.querySelectorAll('[data-src-filter]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          srcFilter = btn.getAttribute('data-src-filter') || 'all';
          document.querySelectorAll('[data-src-filter]').forEach(function (b) {
            b.classList.toggle('active', b === btn);
          });
          renderFollowedFeedsTable();
        });
      });

      var srcSearch = document.getElementById('src-search');
      if (srcSearch) {
        srcSearch.addEventListener('input', function () {
          srcQuery = srcSearch.value.trim().toLowerCase();
          renderFollowedFeedsTable();
        });
      }

      var srcIngestBtn = document.getElementById('btn-src-run-ingest');
      if (srcIngestBtn) {
        srcIngestBtn.addEventListener('click', function () {
          runCalendarIngestion(srcIngestBtn, '↻ Ingest Enabled Feeds', showSrcToast);
        });
      }

      var openAddFeedBtn = document.getElementById('btn-open-add-feed');
      var addFeedModal = document.getElementById('modal-add-feed');
      var addFeedForm = document.getElementById('form-add-feed');
      if (openAddFeedBtn && addFeedModal) {
        openAddFeedBtn.addEventListener('click', function () { addFeedModal.classList.add('open'); });
      }
      if (addFeedForm) {
        addFeedForm.addEventListener('submit', function (e) {
          e.preventDefault();
          var body = {
            name: document.getElementById('feed-name').value.trim(),
            type: document.getElementById('feed-type').value,
            handleOrUrl: document.getElementById('feed-handle').value.trim(),
            town: document.getElementById('feed-town').value.trim() || 'Cornwall',
            category: document.getElementById('feed-category').value,
            notes: document.getElementById('feed-notes').value.trim(),
            autoApprove: document.getElementById('feed-auto-approve').checked
          };
          fetch('/api/sources', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
          })
            .then(function (r) {
              if (!r.ok) throw new Error('HTTP ' + r.status);
              return r.json();
            })
            .then(function () {
              addFeedForm.reset();
              if (addFeedModal) addFeedModal.classList.remove('open');
              showSrcToast('Feed saved.');
              loadFollowedFeeds();
            })
            .catch(function (err) {
              showSrcToast('Save failed: ' + err.message);
            });
        });
      }

      var openAddBtn = document.getElementById('btn-open-add-event');
      var addModal = document.getElementById('modal-add-event');
      var addForm = document.getElementById('form-add-event');
      if (openAddBtn && addModal) {
        openAddBtn.addEventListener('click', function () { addModal.classList.add('open'); });
      }
      if (addForm) {
        addForm.addEventListener('submit', function (e) {
          e.preventDefault();
          var body = {
            title: document.getElementById('add-title').value.trim(),
            date: document.getElementById('add-date').value.trim(),
            time: document.getElementById('add-time').value.trim(),
            location: document.getElementById('add-location').value.trim(),
            category: document.getElementById('add-category').value,
            url: document.getElementById('add-url').value.trim() || undefined,
            summary: document.getElementById('add-summary').value.trim(),
            status: document.getElementById('add-status').value,
            pinToTrmnl: document.getElementById('add-pin').checked,
            isMajor: document.getElementById('add-major').checked
          };
          fetch('/api/calendar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
          })
            .then(function (r) {
              if (!r.ok) throw new Error('HTTP ' + r.status);
              return r.json();
            })
            .then(function () {
              addForm.reset();
              if (addModal) addModal.classList.remove('open');
              showCalToast('Event created.');
              loadCalendarEvents();
            })
            .catch(function (err) {
              showCalToast('Create failed: ' + err.message);
            });
        });
      }

      var editModal = document.getElementById('modal-edit-event');
      var editForm = document.getElementById('form-edit-event');
      var editTrmnlTitle = document.getElementById('edit-trmnl-title');
      var editTrmnlWhere = document.getElementById('edit-trmnl-where');

      function updateCharCounters() {
        var tc = document.getElementById('edit-trmnl-title-count');
        var wc = document.getElementById('edit-trmnl-where-count');
        if (tc && editTrmnlTitle) tc.textContent = editTrmnlTitle.value.length + '/32';
        if (wc && editTrmnlWhere) wc.textContent = editTrmnlWhere.value.length + '/30';
      }
      if (editTrmnlTitle) editTrmnlTitle.addEventListener('input', updateCharCounters);
      if (editTrmnlWhere) editTrmnlWhere.addEventListener('input', updateCharCounters);

      function openEditModal(ev) {
        document.getElementById('edit-id').value = ev.id;
        document.getElementById('edit-title').value = ev.title || '';
        document.getElementById('edit-date').value = ev.date || '';
        document.getElementById('edit-time').value = ev.time || '';
        document.getElementById('edit-location').value = ev.location || '';
        document.getElementById('edit-category').value = ev.category || 'community';
        document.getElementById('edit-summary').value = ev.summary || '';
        if (editTrmnlTitle) editTrmnlTitle.value = ev.trmnlTitleOverride || '';
        if (editTrmnlWhere) editTrmnlWhere.value = ev.trmnlWhereTimeOverride || '';
        document.getElementById('edit-pin').checked = Boolean(ev.pinToTrmnl);
        document.getElementById('edit-exclude').checked = Boolean(ev.excludeFromTrmnl);
        document.getElementById('edit-major').checked = Boolean(ev.isMajor);
        updateCharCounters();
        if (editModal) editModal.classList.add('open');
      }

      if (editForm) {
        editForm.addEventListener('submit', function (e) {
          e.preventDefault();
          var id = document.getElementById('edit-id').value;
          patchCalendarEvent(id, {
            title: document.getElementById('edit-title').value.trim(),
            date: document.getElementById('edit-date').value.trim(),
            time: document.getElementById('edit-time').value.trim(),
            location: document.getElementById('edit-location').value.trim(),
            category: document.getElementById('edit-category').value,
            summary: document.getElementById('edit-summary').value.trim(),
            trmnlTitleOverride: editTrmnlTitle ? editTrmnlTitle.value.trim().slice(0, 32) : '',
            trmnlWhereTimeOverride: editTrmnlWhere ? editTrmnlWhere.value.trim().slice(0, 30) : '',
            pinToTrmnl: document.getElementById('edit-pin').checked,
            excludeFromTrmnl: document.getElementById('edit-exclude').checked,
            isMajor: document.getElementById('edit-major').checked
          }).then(function () {
            if (editModal) editModal.classList.remove('open');
            showCalToast('Saved event overrides.');
          });
        });
      }

      var deleteBtn = document.getElementById('btn-delete-event');
      if (deleteBtn) {
        deleteBtn.addEventListener('click', function () {
          var id = document.getElementById('edit-id').value;
          if (!id) return;
          fetch('/api/calendar?id=' + encodeURIComponent(id), { method: 'DELETE' })
            .then(function (r) {
              if (!r.ok) throw new Error('HTTP ' + r.status);
              calEvents = calEvents.filter(function (e) { return e.id !== id; });
              renderCalendarTable();
              if (editModal) editModal.classList.remove('open');
              showCalToast('Event deleted.');
            })
            .catch(function (err) {
              showCalToast('Delete failed: ' + err.message);
            });
        });
      }

      // 5. Weekly Newsletter Tab
      var nlDraft = null;
      var nlViewMode = 'preview';
      var nlWeekInput = document.getElementById('nl-week-input');
      var nlSubject = document.getElementById('nl-subject');
      var nlIntro = document.getElementById('nl-intro');
      var nlChecklist = document.getElementById('nl-events-checklist');
      var nlIframe = document.getElementById('nl-preview-iframe');
      var nlSourcePre = document.getElementById('nl-source-pre');
      var nlStatusBadge = document.getElementById('nl-status-badge');
      var nlToast = document.getElementById('nl-toast');

      function getCurrentIsoWeek() {
        var now = new Date();
        var d = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
        var dayNum = d.getUTCDay() || 7;
        d.setUTCDate(d.getUTCDate() + 4 - dayNum);
        var yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
        var weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
        return d.getUTCFullYear() + '-W' + (weekNo < 10 ? '0' + weekNo : weekNo);
      }

      if (nlWeekInput && !nlWeekInput.value) {
        nlWeekInput.value = getCurrentIsoWeek();
      }

      function showNlToast(msg) {
        if (!nlToast) return;
        nlToast.textContent = msg;
        nlToast.classList.add('visible');
        setTimeout(function () { nlToast.classList.remove('visible'); }, 4000);
      }

      function renderNewsletterChecklist() {
        if (!nlChecklist) return;
        var approved = calEvents.filter(function (e) { return e.status === 'approved'; });
        if (approved.length === 0) {
          nlChecklist.innerHTML = '<div style="color:var(--muted);font-family:var(--mono);font-size:12px;">No approved calendar events loaded yet.</div>';
          return;
        }
        var includedSet = new Set((nlDraft && nlDraft.includedEventIds) || []);
        nlChecklist.innerHTML = approved.map(function (ev) {
          var checked = includedSet.size === 0 || includedSet.has(ev.id) ? 'checked' : '';
          return '<label style="display:flex;gap:8px;align-items:flex-start;padding:5px 0;border-bottom:1px solid #e5e0d4;cursor:pointer;font-size:13px;">' +
            '<input type="checkbox" class="nl-ev-cb" value="' + esc(ev.id) + '" ' + checked + ' style="margin-top:3px;" />' +
            '<span><strong>' + esc(ev.title) + '</strong> <span style="font-family:var(--mono);font-size:11px;color:var(--muted);">(' + esc(ev.date) + ' · ' + esc(ev.location) + ')</span></span>' +
          '</label>';
        }).join('');
        updateIncludedCount();
      }

      function updateIncludedCount() {
        var countEl = document.getElementById('nl-included-count');
        var checked = document.querySelectorAll('.nl-ev-cb:checked').length;
        if (countEl) countEl.textContent = checked + ' selected';
      }
      if (nlChecklist) {
        nlChecklist.addEventListener('change', updateIncludedCount);
      }

      function renderNewsletterPreview() {
        if (!nlDraft) return;
        if (nlStatusBadge) {
          nlStatusBadge.textContent = (nlDraft.status || 'draft').toUpperCase();
          nlStatusBadge.className = 'badge ' + (nlDraft.status === 'published' ? 'badge-ok' : 'badge-warn');
        }
        if (nlViewMode === 'preview') {
          if (nlIframe) {
            nlIframe.style.display = 'block';
            nlIframe.srcdoc = nlDraft.html || '<p style="font-family:sans-serif;padding:16px;">No HTML generated yet.</p>';
          }
          if (nlSourcePre) nlSourcePre.style.display = 'none';
        } else {
          if (nlIframe) nlIframe.style.display = 'none';
          if (nlSourcePre) {
            nlSourcePre.style.display = 'block';
            nlSourcePre.textContent = nlViewMode === 'html'
              ? (nlDraft.html || '')
              : nlViewMode === 'md'
                ? (nlDraft.markdown || '')
                : (nlDraft.plainText || '');
          }
        }
      }

      function applyNewsletterDraft(draft) {
        nlDraft = draft;
        if (nlSubject && draft.subject) nlSubject.value = draft.subject;
        if (nlIntro && draft.introNote != null) nlIntro.value = draft.introNote;
        renderNewsletterChecklist();
        renderNewsletterPreview();
      }

      function loadNewsletterDraft() {
        nlLoaded = true;
        var week = (nlWeekInput && nlWeekInput.value) || getCurrentIsoWeek();
        fetch('/api/newsletter?week=' + encodeURIComponent(week), { headers: { Accept: 'application/json' } })
          .then(function (r) {
            if (r.status === 404) return null;
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
          })
          .then(function (data) {
            if (data) applyNewsletterDraft(data.draft || data);
          })
          .catch(function (err) {
            showNlToast('Could not load draft: ' + err.message);
          });
      }

      function postNewsletter(action) {
        var weekId = (nlWeekInput && nlWeekInput.value) || getCurrentIsoWeek();
        var includedIds = Array.prototype.slice.call(document.querySelectorAll('.nl-ev-cb:checked')).map(function (cb) { return cb.value; });
        return fetch('/api/newsletter', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            weekId: weekId,
            action: action,
            subject: nlSubject ? nlSubject.value : undefined,
            introNote: nlIntro ? nlIntro.value : undefined,
            includedEventIds: includedIds
          })
        })
          .then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
          })
          .then(function (data) {
            applyNewsletterDraft(data.draft || data);
            showNlToast(action === 'generate' ? 'Draft generated.' : action === 'publish' ? 'Newsletter marked published.' : 'Draft saved.');
          })
          .catch(function (err) {
            showNlToast('Newsletter action failed: ' + err.message);
          });
      }

      var btnGen = document.getElementById('btn-nl-generate');
      var btnSave = document.getElementById('btn-nl-save');
      var btnPub = document.getElementById('btn-nl-publish');
      if (btnGen) btnGen.addEventListener('click', function () { postNewsletter('generate'); });
      if (btnSave) btnSave.addEventListener('click', function () { postNewsletter('save'); });
      if (btnPub) btnPub.addEventListener('click', function () { postNewsletter('publish'); });
      if (nlWeekInput) nlWeekInput.addEventListener('change', loadNewsletterDraft);

      document.querySelectorAll('[data-nl-view]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          nlViewMode = btn.getAttribute('data-nl-view') || 'preview';
          document.querySelectorAll('[data-nl-view]').forEach(function (b) {
            b.classList.toggle('active', b === btn);
          });
          renderNewsletterPreview();
        });
      });

      function bindCopy(btnId, field) {
        var b = document.getElementById(btnId);
        if (!b) return;
        b.addEventListener('click', function () {
          var text = (nlDraft && nlDraft[field]) || '';
          if (!text) { showNlToast('Generate a draft first.'); return; }
          navigator.clipboard.writeText(text).then(function () {
            var orig = b.textContent;
            b.textContent = 'Copied!';
            setTimeout(function () { b.textContent = orig; }, 1600);
          });
        });
      }
      bindCopy('copy-nl-html', 'html');
      bindCopy('copy-nl-md', 'markdown');
      bindCopy('copy-nl-txt', 'plainText');
    })();
  </script>
</body>
</html>`;
}
