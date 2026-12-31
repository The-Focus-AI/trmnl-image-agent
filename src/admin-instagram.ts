import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { FollowedFeedRecord } from './calendar/types.js';

interface AccountCheck {
  sourceId: string;
  status: 'ok' | 'empty' | 'error' | 'skipped';
  count: number;
  detail?: string;
  checkedAt?: string;
}

async function readOptional(dir: string, name: string) {
  try {
    return JSON.parse(await readFile(join(dir, name), 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

// A targeted or failed sync can be newer than the verified edition. Keep the
// last outcome for every other account without assigning it the new timestamp.
export async function instagramReport(
  dir: string,
  feeds: FollowedFeedRecord[],
  previous?: AccountCheck[],
) {
  const profiles = feeds.filter(f => f.type === 'instagram');
  const [full, hourly] = await Promise.all([
    readOptional(dir, 'instagram-check.json'),
    readOptional(join(dir, 'chronicle-instagram'), 'instagram-check.json'),
  ]);
  const checks = new Map<string, AccountCheck>();
  let checkedAt: string | undefined;
  // Receipts are stamped in UTC. A newer full pass supersedes the hourly
  // outcome only for accounts it actually checked.
  for (const receipt of [full, hourly]) {
    if (!receipt) continue;
    if (!checkedAt || receipt.checkedAt > checkedAt) checkedAt = receipt.checkedAt;
    for (const c of receipt.checks ?? []) {
      const prior = checks.get(c.sourceId);
      if (!prior?.checkedAt || receipt.checkedAt > prior.checkedAt) {
        checks.set(c.sourceId, { ...c, checkedAt: receipt.checkedAt });
      }
    }
  }
  if (profiles.some(f => !checks.has(f.id))) {
    const prior: AccountCheck[] = previous ?? (await readOptional(dir, 'active.json'))?.report?.checks ?? [];
    for (const c of prior) {
      if (!checks.has(c.sourceId)) checks.set(c.sourceId, c);
    }
  }
  return {
    checkedAt,
    checks: profiles.flatMap(f => checks.get(f.id) ?? []),
  };
}

export type InstagramReport = Awaited<ReturnType<typeof instagramReport>>;
