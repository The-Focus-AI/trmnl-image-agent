import { readFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { CORNWALL_INSTAGRAM } from '../src/calendar/default-sources.ts';

// The stopped-worker migration can explicitly request one paid pass. Claim it
// before starting the job. Neither a crash nor a restart may resubmit it.
export async function claimOnboarding(dir, now = Date.now()) {
  const file = join(dir, 'instagram-onboarding.json');
  const claimed = file + '.claimed';
  try {
    await rename(file, claimed);
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  const { urls, requestedAt, maxTotalChargeUsd } = JSON.parse(await readFile(claimed, 'utf8'));
  if (maxTotalChargeUsd !== 0.15 || !Number.isSafeInteger(requestedAt) ||
      requestedAt > now || now - requestedAt > 15 * 60_000 ||
      !Array.isArray(urls) || urls.length !== 21 || CORNWALL_INSTAGRAM.length !== 21 ||
      !CORNWALL_INSTAGRAM.every(f => urls.includes(f.url))) throw new Error('Invalid or expired Instagram request');
  return urls;
}
