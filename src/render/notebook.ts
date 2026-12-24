// Match the Market homepage. The wordmark itself has no font dependency.
export const NOTEBOOK_FONTS_HEAD_TAGS = `<link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&amp;display=swap">`;

export const DISPLAY_TYPE = `
  :root {
    --font-display: Georgia, 'Times New Roman', serif;
    --font-sans: Inter, Arial, sans-serif;
    --tracking: -.025em;
  }`;

// Keep the simulator and reader on one palette. The raw display only loads
// DISPLAY_TYPE and its independent black and white canvas.
export const PAPER_TYPE = `
  :root {
    --ledger-bg: #eae8dd;
    --ledger-ink: #1e1619;
    --ledger-accent: #203dbb;
    --ledger-muted: #66635d;
    --ledger-rule: #b8b5ab;
    --print: #fcfbf7;
    --mono: 'Courier New', monospace;
    --tape: repeating-linear-gradient(90deg, #b5ac9473 0 1px, #d2cab6b3 1px 3px);
    --text-sm: .875rem;
    --text-body: 1rem;
    --text-deck: clamp(1.125rem, 1.6vw, 1.25rem);
    --text-heading: clamp(1.25rem, 2vw, 1.5rem);
    --text-section: clamp(1.875rem, 3vw, 2.25rem);
    --text-title: clamp(2.125rem, 9vw, 3.25rem);
    --text-caption: .875rem;
  }`;

export const PINE = `<svg class="pine" viewBox="0 0 120 100" aria-hidden="true">
  <defs><g id="notebook-needles" fill="none" stroke="currentColor" stroke-linecap="round">
    <path d="M0 0q-1-18 4-38" stroke-width="1.5"/>
    <path d="M0-4-9-22M0-8-4-26M1-10 10-26M1-15-6-34M2-17 10-33M2-22-2-37M3-27 9-39M4-30 4-42M2-14 6-28M1-4 9-19M-1-8-7-16" stroke-width="1.1"/>
  </g></defs>
  <path d="M128 105Q87 70 40 43M70 60 62 36M84 70 52 70M98 81 85 44" fill="none" stroke="currentColor" stroke-width="2.4"/>
  <use href="#notebook-needles" transform="translate(42 44) rotate(-56) scale(.95)"/>
  <use href="#notebook-needles" transform="translate(63 58) rotate(-76)"/>
  <use href="#notebook-needles" transform="translate(65 51) rotate(-16)"/>
  <use href="#notebook-needles" transform="translate(80 69) rotate(-99)"/>
  <use href="#notebook-needles" transform="translate(90 61) rotate(-8) scale(1.16)"/>
  <use href="#notebook-needles" transform="translate(111 89) rotate(-81)"/>
  <use href="#notebook-needles" transform="translate(111 87) rotate(-12)"/>
</svg>`;

export const UNDERLINE = `<svg class="underline" viewBox="0 0 170 12" aria-hidden="true"><path d="M2 8Q48-1 167 4Q87 3 43 11" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/></svg>`;

export const RIVER = `<svg viewBox="0 0 64 48" class="river" fill="none" stroke="currentColor" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round">
  <path d="M3 24 14 14l5 3L32 4l11 11 6-5 12 12M19 17l-4 5m28-7 4 5M3 27c12-3 27 0 37-2 18-4 22 2 10 4-9 2-21 2-28 5-7 4 17 0 29 9M3 43c14-5 18-5 7-6-5 0 0-5 16-6" stroke-width="2.3"/>
  <path d="m24 12 3 3 6-5 3 3 1-3M6 31h5m29 4h11m-7 3 13 3" stroke-width="1.5"/>
</svg>`;
