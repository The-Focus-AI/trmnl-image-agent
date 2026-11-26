# Adopt The Cornwall Ledger as the Canonical Web and Newsletter Design System

After exploring 10 distinct web newspaper and email newsletter formats in `/mockups`, we selected **The Cornwall Ledger** (classic American broadsheet: `#fafaf8` gallery paper, `#f0efe9` stone surface, `#111214` carbon ink, `#1d4d3c` deep hemlock accent, `Newsreader` + `Inter` with `tabular-nums`) as the house design system documented in [DESIGN.md](../../DESIGN.md) and centralized in [`src/design/ledger-tokens.ts`](../../src/design/ledger-tokens.ts).

This system unifies `/whats-on`, the weekly email newsletter (`src/calendar/newsletter.ts`), `/admin` (Pressroom and login), and the desktop `/?frame=1` interactive preview bezel, while keeping the raw `800×480` 1-bit `#000000`/`#ffffff` TRMNL `.screen` canvas strictly monochrome per [ADR 0002](./0002-composable-print-archetypes-over-generative-media.md).
