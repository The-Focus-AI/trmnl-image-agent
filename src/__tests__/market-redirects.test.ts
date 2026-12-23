import { expect, it } from 'vitest';
import config from '../../vercel.json' with { type: 'json' };

const squarespace = 'https://cuboid-algae-fadn.squarespace.com';

it.each([
  '/contact', '/pastries-1', '/lunch', '/cornwall-music-bowl', '/store', '/store/p/:slug', '/cart',
])('keeps the original Market path %s on the Squarespace site during migration', source => {
  expect(config.redirects).toContainEqual({ source, destination: squarespace + source, permanent: false });
});

it('routes old homepage and menu links directly to their landing pages', () => {
  expect(config.redirects).toContainEqual({ source: '/cornwall', destination: '/', permanent: false });
  expect(config.redirects).toContainEqual({
    source: '/menus-1', destination: squarespace + '/pastries-1', permanent: false,
  });
});
