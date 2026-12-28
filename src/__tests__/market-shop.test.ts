import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { musicBowlPage } from '../render/market-shop.js';

it('keeps Music Bowl on the Market site and points membership links at the existing store', () => {
  const { body } = musicBowlPage('Show <details> & timing');
  expect(body).toContain('Show &lt;details&gt; &amp; timing');
  expect(body).toContain('Summer 2026 lineup');
  expect(body).toContain('September 26');
  expect(body).toContain('href="/store/p/cornwall-music-bowl-fan-club"');
  expect(body).toContain('href="/store/p/cornwall-music-bowl-booster-club-1"');
  expect(body).not.toMatch(/<details>|<form|inquiry/);
  expect(readFileSync('public/market/shop-bowl.webp').toString('ascii', 8, 12)).toBe('WEBP');
});
