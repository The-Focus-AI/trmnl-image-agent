# Motion review for The Cornwall Dispatch

Reviewed the local Market, Dispatch front page and QR destinations in Chromium at 390 and 1260 pixels wide. The reader uses server-rendered HTML, native fragment links, CSS and a small calendar script. All three interactions below use CSS transitions.

## 1. Implemented interactions

| # | Location | Before | Purpose | Frequency | Motion |
| --- | --- | --- | --- | --- | --- |
| 1 | [Calendar filters](../src/render/reader-styles.ts#L162) | The plus sign switches to a minus as the controls open. | State indication | Occasional | On a pointer tap, leave the horizontal stroke fixed and shrink the centered vertical stroke from `scaleY(1)` to `scaleY(0)` over `160ms cubic-bezier(0.22, 1, 0.36, 1)`. Reverse on close. Show controls immediately so the schedule is usable throughout. |
| 2 | [Read original](../src/render/whats-on.ts#L211) | A tap opens the source with no visible press feedback. | Feedback | Occasional | On pointer press, move only the external-link arrow from `translate(0, 0)` to `translate(2px, -2px)` over `160ms cubic-bezier(0.22, 1, 0.36, 1)`. Reverse on release. Keep the label, source name and tap target fixed. Never wait for motion before opening the link. |
| 3 | [Read the full story](../src/render/whats-on.ts#L393) and [Market links to Dispatch](../public/market/market.css#L125) | The right arrows are static on pointer hover. | Feedback | Frequent | Only within `@media (hover: hover) and (pointer: fine)`, move the arrow from `translateX(0)` to `translateX(2px)` on hover. Reverse on leave. Use `160ms cubic-bezier(0.22, 1, 0.36, 1)` on the Ledger and `160ms cubic-bezier(0.23, 1, 0.32, 1)` on Market. The text stays aligned. |

Keep keyboard actions, focus, page entry and fragment changes immediate. For reduced motion, switch the marks between opacity 0.85 and 1 without moving them. Preserve the plus and minus states and the [Ledger duration override](../src/design/ledger-tokens.ts#L57). Use 100ms with the same easing on Market.

## 2. Rejected candidates

- [Article navigation](../src/render/reader-styles.ts#L52) fails the frequency and function checks. A scan, direct link or Back action should put the headline in place immediately.
- [Front photo](../src/render/whats-on.ts#L312) fails the purpose check. A pan, zoom or automatic slideshow would distract from the reporting and obscure the selected crop.
- [Calendar results](../src/render/whats-on.ts#L1184) fail the frequency check. A stagger on each keystroke would slow repeated comparisons.
- [Weather](../src/render/whats-on.ts#L400) and [almanac](../src/render/whats-on.ts#L428) fail the function check. Readers compare numbers and times, so keep them still.

The public pages have no draggable controls, transient panels or destructive confirmation flows that warrant motion.

## 3. Verification

In Chromium, check the calendar with a tap, click, Enter and Space. Only a tap or click should animate the mark. Follow a headline, press and release the source link, then return to the edition. Verify that the labels stay put. Check each Market link to Dispatch with a mouse and repeat with reduced motion enabled. On a touch screen, the right arrows stay still.
