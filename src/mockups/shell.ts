import { DISPATCH_NAME } from '../brand.js';
import { escapeHtml } from '../render/svg.js';
import type {
  MockupDefinition,
  MockupMode,
  TownPublicationData,
} from './types.js';

export function renderEditionDocument(
  def: MockupDefinition,
  data: TownPublicationData,
  allDefs: MockupDefinition[],
  options: { mode: MockupMode; showChrome: boolean },
): string {
  const email = def.renderEmail(data);

  if (options.mode === 'email' && !options.showChrome) {
    return email.html;
  }

  const web = options.mode === 'web' ? def.renderWeb(data) : null;
  const optionsHtml = allDefs
    .map(
      (item) =>
        `<option value="${escapeHtml(item.slug)}"${item.slug === def.slug ? ' selected' : ''}>${escapeHtml(item.name)} (${escapeHtml(item.formatLabel)})</option>`,
    )
    .join('');

  const showcaseStyles = `
    .dispatch-showcase-bar {
      position: sticky;
      top: 0;
      z-index: 200;
      background: #141416;
      color: #f4f4f5;
      border-bottom: 1px solid #2c2c30;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 13.5px;
      line-height: 1.3;
    }
    .dispatch-showcase-inner {
      max-width: 1280px;
      margin: 0 auto;
      padding: 10px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      flex-wrap: nowrap;
    }
    .dispatch-showcase-left {
      display: flex;
      align-items: center;
      gap: 14px;
      min-width: 0;
    }
    .dispatch-back-link {
      color: #f4f4f5;
      text-decoration: none;
      font-weight: 600;
      white-space: nowrap;
      transition: opacity 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .dispatch-back-link:hover {
      opacity: 0.78;
    }
    .dispatch-edition-select {
      background: #232328;
      color: #f4f4f5;
      border: 1px solid #3c3c44;
      border-radius: 6px;
      padding: 0 10px;
      height: 34px;
      line-height: 1.2;
      font-size: 13.5px;
      font-family: inherit;
      max-width: 360px;
      white-space: nowrap;
      cursor: pointer;
    }
    .dispatch-segmented {
      display: inline-flex;
      background: #232328;
      border: 1px solid #3c3c44;
      border-radius: 7px;
      padding: 2px;
      flex-shrink: 0;
    }
    .dispatch-seg-link {
      color: #d4d4d8;
      text-decoration: none;
      padding: 5px 12px;
      border-radius: 5px;
      font-size: 13.5px;
      font-weight: 500;
      white-space: nowrap;
      transition: background-color 160ms cubic-bezier(0.22, 1, 0.36, 1), color 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .dispatch-seg-link:hover {
      color: #ffffff;
    }
    .dispatch-seg-link.is-active {
      background: #ffffff;
      color: #111113;
      font-weight: 600;
    }
    @media (max-width: 720px) {
      .dispatch-showcase-inner {
        flex-wrap: wrap;
        padding: 10px 14px;
        gap: 10px;
      }
      .dispatch-showcase-left {
        width: 100%;
        justify-content: space-between;
      }
      .dispatch-edition-select {
        max-width: 210px;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.01ms !important;
        scroll-behavior: auto !important;
      }
    }
  `;

  const showcaseBarHtml = options.showChrome
    ? `
    <nav class="dispatch-showcase-bar" aria-label="Edition switcher">
      <div class="dispatch-showcase-inner">
        <div class="dispatch-showcase-left">
          <a class="dispatch-back-link" href="/mockups">&larr; All 10 editions</a>
          <select class="dispatch-edition-select" aria-label="Switch newspaper edition" onchange="window.location.href='/mockups/' + this.value + '${options.mode === 'email' ? '?mode=email' : ''}'">
            ${optionsHtml}
          </select>
        </div>
        <div class="dispatch-segmented" role="group" aria-label="View format">
          <a class="dispatch-seg-link${options.mode === 'web' ? ' is-active' : ''}" href="/mockups/${escapeHtml(def.slug)}">Web edition</a>
          <a class="dispatch-seg-link${options.mode === 'email' ? ' is-active' : ''}" href="/mockups/${escapeHtml(def.slug)}?mode=email">Email newsletter</a>
        </div>
      </div>
    </nav>`
    : '';

  if (options.mode === 'email') {
    const emailPreviewStyles = `
      body {
        margin: 0;
        background: #eef1f5;
        color: #14161a;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 15px;
        line-height: 1.5;
      }
      .email-stage {
        max-width: 1060px;
        margin: 0 auto;
        padding: 28px 20px 64px;
      }
      .email-envelope {
        background: #ffffff;
        border: 1px solid #d5dbe3;
        border-radius: 10px;
        padding: 20px 24px;
        margin-bottom: 22px;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
      }
      .email-meta h1 {
        margin: 0 0 8px;
        font-size: 22px;
        line-height: 1.2;
        letter-spacing: -0.02em;
        color: #111317;
      }
      .email-meta-grid {
        display: grid;
        grid-template-columns: auto 1fr;
        gap: 4px 12px;
        font-size: 13.5px;
        color: #4b5563;
      }
      .email-meta-label {
        font-weight: 600;
        color: #111317;
      }
      .email-controls {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 10px;
      }
      .email-width-switch {
        display: inline-flex;
        background: #f1f4f8;
        border: 1px solid #d5dbe3;
        border-radius: 7px;
        padding: 2px;
      }
      .email-width-opt {
        border: 0;
        background: transparent;
        color: #374151;
        padding: 6px 12px;
        border-radius: 5px;
        font-size: 13.5px;
        font-weight: 500;
        cursor: pointer;
        font-family: inherit;
        transition: background-color 150ms cubic-bezier(0.22, 1, 0.36, 1), color 150ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      .email-width-opt.is-active {
        background: #111317;
        color: #ffffff;
        font-weight: 600;
      }
      .email-copy-btn {
        background: #1d4d3c;
        color: #ffffff;
        border: 0;
        border-radius: 7px;
        padding: 8px 14px;
        font-size: 13.5px;
        font-weight: 600;
        cursor: pointer;
        font-family: inherit;
        transition: background-color 150ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      .email-copy-btn:hover {
        background: #163b2e;
      }
      .email-raw-link {
        color: #1f2937;
        font-size: 13.5px;
        font-weight: 500;
        text-decoration: underline;
        text-underline-offset: 3px;
        padding: 6px 4px;
      }
      .email-frame-wrap {
        display: flex;
        justify-content: center;
      }
      .email-iframe {
        width: 100%;
        max-width: 660px;
        min-height: 920px;
        border: 1px solid #cfd6df;
        border-radius: 10px;
        background: #ffffff;
        box-shadow: 0 12px 32px rgba(15, 23, 42, 0.08);
        transition: max-width 200ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      .email-iframe.is-mobile {
        max-width: 375px;
      }
    `;

    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(def.name)} Email Newsletter Preview</title>
  <style>${showcaseStyles}\n${emailPreviewStyles}</style>
</head>
<body>
  ${showcaseBarHtml}
  <main class="email-stage">
    <section class="email-envelope" aria-label="Newsletter envelope details">
      <div class="email-meta">
        <h1>${escapeHtml(def.name)} email newsletter</h1>
        <div class="email-meta-grid">
          <span class="email-meta-label">From</span>
          <span>${DISPATCH_NAME} &lt;dispatch@cornwallct.org&gt;</span>
          <span class="email-meta-label">Subject</span>
          <span>${escapeHtml(email.subject)}</span>
          <span class="email-meta-label">Preheader</span>
          <span>${escapeHtml(email.preheader)}</span>
        </div>
      </div>
      <div class="email-controls">
        <div class="email-width-switch" role="radiogroup" aria-label="Email viewport width">
          <button type="button" class="email-width-opt is-active" data-width="desktop" aria-pressed="true">Desktop 660px</button>
          <button type="button" class="email-width-opt" data-width="mobile" aria-pressed="false">Mobile 375px</button>
        </div>
        <button type="button" class="email-copy-btn" id="copy-email-html">Copy email HTML</button>
        <a class="email-raw-link" href="/mockups/${escapeHtml(def.slug)}?mode=email&amp;raw=1" target="_blank" rel="noopener noreferrer">Open raw HTML</a>
      </div>
    </section>
    <div class="email-frame-wrap">
      <iframe id="email-preview-frame" class="email-iframe" title="${escapeHtml(def.name)} email preview" sandbox="allow-same-origin" srcdoc="${escapeHtml(email.html)}"></iframe>
    </div>
  </main>
  <script>
    (function () {
      var frame = document.getElementById('email-preview-frame');
      var buttons = document.querySelectorAll('.email-width-opt');
      buttons.forEach(function (btn) {
        btn.addEventListener('click', function () {
          buttons.forEach(function (b) {
            b.classList.remove('is-active');
            b.setAttribute('aria-pressed', 'false');
          });
          btn.classList.add('is-active');
          btn.setAttribute('aria-pressed', 'true');
          if (btn.getAttribute('data-width') === 'mobile') {
            frame.classList.add('is-mobile');
          } else {
            frame.classList.remove('is-mobile');
          }
          setTimeout(resizeFrame, 220);
        });
      });

      function resizeFrame() {
        try {
          var doc = frame.contentDocument;
          if (doc && doc.body) {
            var h = Math.max(doc.body.scrollHeight, doc.documentElement.scrollHeight);
            if (h > 300) frame.style.height = (h + 24) + 'px';
          }
        } catch (e) {}
      }
      frame.addEventListener('load', resizeFrame);

      var copyBtn = document.getElementById('copy-email-html');
      if (copyBtn) {
        copyBtn.addEventListener('click', function () {
          var raw = frame.getAttribute('srcdoc') || '';
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(raw).then(function () {
              copyBtn.textContent = 'Copied HTML';
              setTimeout(function () {
                copyBtn.textContent = 'Copy email HTML';
              }, 2000);
            });
          }
        });
      }
    })();
  </script>
</body>
</html>`;
  }

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(web!.title)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link rel="stylesheet" href="${escapeHtml(web!.fontsHref)}" />
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    img { max-width: 100%; height: auto; display: block; }
    ${showcaseStyles}
    ${web!.styles}
  </style>
</head>
<body>
  ${showcaseBarHtml}
  ${web!.bodyHtml}
  <script>
    (function () {
      var forms = document.querySelectorAll('[data-newsletter-form]');
      forms.forEach(function (form) {
        form.addEventListener('submit', function (event) {
          event.preventDefault();
          var input = form.querySelector('input[type="email"]');
          var note = form.querySelector('[data-subscribe-status]');
          var addr = input && input.value ? input.value.trim() : '';
          if (!addr) return;
          if (note) {
            note.textContent = 'Subscribed ' + addr + ' to the weekly Cornwall edition.';
            note.hidden = false;
          }
          if (input) input.value = '';
        });
      });
    })();
  </script>
</body>
</html>`;
}
