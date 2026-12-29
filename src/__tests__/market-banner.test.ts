import { runInNewContext } from 'node:vm';
import { afterEach, expect, it, vi } from 'vitest';
import { marketDefaults } from '../market-content.js';
import { marketHome, marketPages, renderMarketPage } from '../render/market.js';

const notice = { ...marketDefaults, announcement: 'Closing at 3 <today>', announcementThrough: '2027-03-14' };
const midnight = Date.parse('2027-03-15T04:00:00Z'); // Cornwall's first midnight after springing forward.

afterEach(() => vi.useRealTimers());

it('shows a notice on all Market pages only through its last local day', () => {
  vi.useFakeTimers().setSystemTime(midnight - 1);
  const pages = () => [marketHome(undefined, notice), ...marketPages.map(path => renderMarketPage(path, notice))];
  for (const html of pages()) expect(html).toContain('<div class="ribbon">Closing at 3 &lt;today&gt;</div>');
  for (const announcementThrough of ['', 'invalid', '2027-02-30']) {
    expect(marketHome(undefined, { ...notice, announcementThrough })).toEqual(marketHome());
  }
  vi.setSystemTime(midnight);
  for (const html of pages()) {
    expect(html).not.toContain('Closing at 3');
    expect(html).not.toContain('normal-ribbon');
    expect(html).toContain('Open 7 days a week');
  }
});

it.each(['timer', 'long timer', 'pageshow', 'visibilitychange'])('restores the hours link on an open page via %s', trigger => {
  const duration = trigger === 'long timer' ? 31 * 86400000 : 1000;
  vi.useFakeTimers().setSystemTime(midnight - duration);
  const html = marketHome(undefined, { ...notice, hours: 'Saturday 9 am to 4 pm' });
  const content = html.match(/<template id="normal-ribbon">(.*?)<\/template>/)![1];
  expect(content).toContain('<a href="#contact">See hours ↓</a>');
  const handlers: Record<string, () => void> = {};
  const addEventListener = (name: string, listener: () => void) => { handlers[name] = listener; };
  const ribbon = { isConnected: true, replaceWith: vi.fn(() => { ribbon.isConnected = false; }) };
  runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)![1], {
    window: { addEventListener },
    document: { addEventListener, querySelector: () => ribbon, getElementById: () => ({ content }) },
    Date, setTimeout, clearTimeout,
  });
  vi.advanceTimersByTime(duration - 1);
  expect(ribbon.replaceWith).not.toHaveBeenCalled();
  if (trigger.endsWith('timer')) vi.advanceTimersByTime(1);
  else {
    vi.setSystemTime(midnight + 3600000);
    handlers[trigger]();
  }
  expect(ribbon.replaceWith).toHaveBeenCalledWith(content);
  handlers.pageshow();
  expect(ribbon.replaceWith).toHaveBeenCalledOnce();
});
