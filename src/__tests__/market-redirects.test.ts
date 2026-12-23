import { expect, it } from 'vitest';
import config from '../../vercel.json' with { type: 'json' };

it('only forwards remaining Vercel traffic to the public Gaia reader', () => {
  expect(config.git.deploymentEnabled).toBe(false);
  expect(config).not.toHaveProperty('functions');
  expect(config).not.toHaveProperty('crons');
  expect(config.rewrites).toEqual([
    { source: '/', destination: 'https://cornwall-market.gaia.thefocus.ai/' },
    { source: '/:path*', destination: 'https://cornwall-market.gaia.thefocus.ai/:path*' },
  ]);
});
