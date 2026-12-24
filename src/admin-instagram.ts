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
  const last = await readOptional(dir, 'instagram-check.json');
  const checks = new Map<string, AccountCheck>();
  for (const c of last?.checks ?? []) {
    checks.set(c.sourceId, { ...c, checkedAt: last.checkedAt });
  }
  if (profiles.some(f => !checks.has(f.id))) {
    const prior: AccountCheck[] = previous ?? (await readOptional(dir, 'active.json'))?.report?.checks ?? [];
    for (const c of prior) {
      if (!checks.has(c.sourceId)) checks.set(c.sourceId, c);
    }
  }
  return {
    checkedAt: last?.checkedAt as string | undefined,
    checks: profiles.flatMap(f => checks.get(f.id) ?? []),
  };
}

export type InstagramReport = Awaited<ReturnType<typeof instagramReport>>;
