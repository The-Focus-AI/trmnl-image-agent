import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createSchedule, calendarDue } from './schedule.mjs';

const hour = 3_600_000;
const start = Date.parse('2026-12-22T12:00:00Z');

it('moves the Monday calendar cron onto the managed hourly job without duplicate runs', () => {
  const monday = '2026-12-21T12:00:00Z';
  expect(calendarDue(new Date('2026-12-21T11:59:00Z'))).toBe(false);
  expect(calendarDue(new Date(monday))).toBe(true);
  expect(calendarDue(new Date(start), monday)).toBe(false);
  expect(calendarDue(new Date(start))).toBe(false);
  expect(calendarDue(new Date(start), '2026-12-14T12:03:00Z')).toBe(true);
});

async function setup({ onTestFinished }) {
  const dir = await mkdtemp(join(tmpdir(), 'dispatch-schedule-'));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const clock = { time: start };
  const run = vi.fn(async () => true);
  const open = () => createSchedule({ dir, run, now: () => clock.time });
  const modes = () => run.mock.calls.map(([mode]) => mode);
  const path = join(dir, 'schedule.json');
  const read = async () => JSON.parse(await readFile(path, 'utf8'));
  return { dir, path, clock, run, open, modes, read };
}

describe('Habitat scheduled sync', () => {
  it('persists before invoking each job and honors intervals across restarts', async context => {
    const { clock, run, open, modes, read } = await setup(context);
    const records = [];
    run.mockImplementation(async () => { records.push(await read()); });
    await open().tick();
    expect(records).toEqual([{ instagram: start }, { instagram: start, refresh: start }]);
    clock.time += hour - 1;
    await open().tick();
    expect(modes()).toEqual(['instagram', 'refresh']);
    clock.time += 1;
    await open().tick();
    expect(records[2]).toEqual({ instagram: start, refresh: start, 'chronicle-instagram': start + hour });
    clock.time = start + 6 * hour - 1;
    await open().tick();
    expect(modes()).toEqual(['instagram', 'refresh', 'chronicle-instagram', 'refresh', 'refresh']);
    clock.time += 1;
    await open().tick();
    expect(modes().slice(-1)).toEqual(['instagram']);
  });

  it('performs one social check per hour, using the full registry every sixth hour', async context => {
    const { clock, open, modes } = await setup(context);
    for (let h = 0; h < 24; h++) {
      clock.time = start + hour * h;
      await open().tick();
      await open().tick();
    }
    expect(modes()).toEqual(Array.from({ length: 24 }, (_, h) =>
      [h % 6 === 0 ? 'instagram' : 'chronicle-instagram', 'refresh']).flat());
  });

  it('adds a Chronicle check to an existing schedule without moving the full or web clocks', async context => {
    const { clock, path, open, modes, run, read } = await setup(context);
    const saved = { instagram: start - 4 * hour, refresh: start - 30 * 60_000 };
    await writeFile(path, JSON.stringify(saved));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    context.onTestFinished(() => warn.mockRestore());
    run.mockRejectedValueOnce(new Error('actor failed'));
    await open().tick();
    expect(await read()).toEqual({ ...saved, 'chronicle-instagram': start });
    clock.time += 30 * 60_000;
    await open().tick();
    expect(modes()).toEqual(['chronicle-instagram', 'refresh']);
    clock.time += 30 * 60_000;
    await open().tick();
    expect(modes()).toEqual(['chronicle-instagram', 'refresh', 'chronicle-instagram']);
  });

  it('charges a failed attempt against the interval but still updates web reporting', async context => {
    const { clock, run, open, modes } = await setup(context);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    context.onTestFinished(() => warn.mockRestore());
    run.mockRejectedValueOnce(new Error('vendor detail')).mockRejectedValueOnce(new Error('upstream detail'));
    const schedule = open();
    await schedule.tick();
    await schedule.tick();
    clock.time += hour;
    await open().tick();
    expect(modes()).toEqual(['instagram', 'refresh', 'chronicle-instagram', 'refresh']);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('detail');
  });

  it('defers a busy tick for five minutes instead of treating it as a paid attempt', async context => {
    const { clock, run, open, modes } = await setup(context);
    run.mockResolvedValueOnce(false);
    await open().tick();
    clock.time += 5 * 60_000 - 1;
    await open().tick();
    expect(modes()).toEqual(['instagram']);
    clock.time++;
    await open().tick();
    expect(modes()).toEqual(['instagram', 'instagram', 'refresh']);
  });

  it('honors manual attempts and ignores dataset replays', async context => {
    const { clock, open, modes, read } = await setup(context);
    const schedule = open();
    await Promise.all([schedule.record('instagram'), schedule.record('refresh')]);
    clock.time += hour;
    await schedule.record('resume');
    await open().tick();
    expect(modes()).toEqual(['chronicle-instagram', 'refresh']);
    expect(await read()).toEqual({ instagram: start, 'chronicle-instagram': start + hour, refresh: start + hour });
  });

  it('reuses the last Instagram check when starting for the first time', async context => {
    const { dir, open, modes } = await setup(context);
    await writeFile(join(dir, 'instagram-check.json'), JSON.stringify({ checkedAt: new Date(start - hour) }));
    await open().tick();
    expect(modes()).toEqual(['chronicle-instagram', 'refresh']);
  });

  it('never starts a paid run when the saved attempt clock is invalid', async context => {
    const { path, open, modes } = await setup(context);
    await writeFile(path, JSON.stringify({ instagram: 'not a timestamp' }));
    await expect(open().tick()).rejects.toThrow('Invalid Dispatch schedule');
    expect(modes()).toEqual([]);
  });

  it('coalesces overlapping checks and waits for active work on shutdown', async context => {
    const { run, open, modes } = await setup(context);
    const entered = Promise.withResolvers();
    const release = Promise.withResolvers();
    run.mockImplementationOnce(async () => {
      entered.resolve();
      await release.promise;
    });
    const schedule = open();
    const first = schedule.tick();
    await entered.promise;
    const next = schedule.tick();
    expect(next).toBe(first);
    const closing = schedule.stop();
    release.resolve();
    await closing;
    expect(modes()).toEqual(['instagram']);
    await schedule.tick();
    expect(modes()).toEqual(['instagram']);
  });

  it('starts immediately once and clears its polling timer when stopped', async context => {
    const { open, modes } = await setup(context);
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const schedule = open();
    try {
      await schedule.start();
      schedule.start();
      expect(vi.getTimerCount()).toBe(1);
      expect(modes()).toEqual(['instagram', 'refresh']);
      await schedule.stop();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      await schedule.stop();
      vi.useRealTimers();
    }
  });
});
