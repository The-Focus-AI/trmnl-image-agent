import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
// Check the full registry first, and finish collecting before writing the edition.
const intervals = { instagram: 6 * HOUR, 'chronicle-instagram': HOUR, refresh: HOUR };

// Keep the previous Vercel Monday noon UTC cadence. A persisted marker
// allows catch-up after downtime without triggering a second weekly job.
export function calendarDue(now, attemptedAt) {
  const monday = new Date(now);
  monday.setUTCDate(now.getUTCDate() - (now.getUTCDay() + 6) % 7);
  monday.setUTCHours(12, 0, 0, 0);
  if (now < monday) return false;
  if (!attemptedAt) return now.getUTCDay() === 1;
  return Date.parse(attemptedAt) < monday.getTime();
}

async function load(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

// The caller owns the Dispatch job lock. A resolved false means the job was
// busy and never started. A rejected promise may already have cost money.
export function createSchedule({ dir, run, now = Date.now }) {
  const path = join(dir, 'schedule.json');
  let timer, pending, stopped = false;
  let writes = Promise.resolve();

  // Serialize short state changes only. Manual attempts can still be recorded
  // while a scheduled job is running. A damaged clock must not restart billing.
  function update(change) {
    const task = writes.then(async () => {
      let state = await load(path);
      if (state === undefined) {
        // First startup after an operator has already run the collector.
        const check = await load(join(dir, 'instagram-check.json'));
        state = check?.checkedAt ? { instagram: Date.parse(check.checkedAt) } : {};
      }
      if (!state || typeof state !== 'object' || Array.isArray(state) ||
          Object.values(state).some(stamp => !Number.isSafeInteger(stamp) || stamp < 0)) {
        throw new Error('Invalid Dispatch schedule');
      }
      const time = Number(now());
      if (!Number.isSafeInteger(time) || time < 0) throw new Error('Invalid Dispatch clock');
      if (!change(state, time)) return false;
      await mkdir(dir, { recursive: true, mode: 0o700 });
      const temp = path + '.' + randomUUID();
      await writeFile(temp, JSON.stringify(state), { mode: 0o600, flag: 'wx', flush: true });
      await rename(temp, path);
      return true;
    });
    writes = task.catch(() => {});
    return task;
  }

  async function record(mode) {
    if (!Object.hasOwn(intervals, mode)) return false;
    return update((state, time) => {
      state[mode] = time;
      return true;
    });
  }

  async function check() {
    for (const [mode, interval] of Object.entries(intervals)) {
      if (stopped) return;
      let previous, attempted;
      const due = await update((state, time) => {
        previous = state[mode];
        if (state.busyUntil > time || (previous !== undefined && time - previous < interval)) return false;
        if (mode === 'chronicle-instagram') {
          // A full attempt already checks the Chronicle, even when it fails.
          // Don't start a second actor just before a full run on a late tick.
          const sinceFull = time - state.instagram;
          if (sinceFull < interval || sinceFull >= intervals.instagram - 5 * MINUTE) return false;
        }
        // Commit before calling the actor, including on the first ever tick.
        state[mode] = attempted = time;
        delete state.busyUntil;
        return true;
      });
      if (!due) continue;
      try {
        if (await run(mode) !== false) continue;
      } catch {
        // Keep the attempt time. A failed social pass must not block the web edition.
        console.warn('Scheduled Dispatch job failed:', mode);
        continue;
      }
      await update((state, time) => {
        if (state[mode] === attempted) state[mode] = previous;
        state.busyUntil = time + 5 * MINUTE;
        return true;
      });
      return;
    }
  }

  function tick() {
    return pending ??= check().finally(() => { pending = undefined; });
  }

  function start() {
    if (timer) return;
    stopped = false;
    const poll = () => tick().catch(() => console.warn('Could not update the Dispatch schedule.'));
    timer = setInterval(poll, MINUTE);
    timer.unref();
    return poll();
  }

  async function stop() {
    stopped = true;
    clearInterval(timer);
    timer = undefined;
    await pending;
    await writes;
  }

  return { tick, start, stop, record };
}
