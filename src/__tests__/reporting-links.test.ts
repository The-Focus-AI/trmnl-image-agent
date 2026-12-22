import { describe, expect, it } from 'vitest';
import { splitTownNotices } from '../reporting-links.js';

const site = 'https://www.cornwallct.gov';
const url = 'http://cornwallct.gov/m/newsflash';
const school = '* ### [CCS School Store](http://cornwallct.gov/m/newsflash/Home/Detail/31)';
const sale = 'Flash sale for the class trip!';
const snow = '* ### [Snow parking](/m/newsflash/Home/Detail/30)';
const pdf = '[Additional Info...](/DocumentCenter/View/354/Snow-Parking)';

describe('splitTownNotices', () => {
  it('keeps the original notices and dates separate, ignoring shopping links and navigation', () => {
    const excerpts = [[
      '# News Flash', 'Subscribe for news',
      '## [Town Hall News](/m/newsflash/Home/Detail/33)',
      'Hello,', 'Attached is the [December edition](http://cornwallct.gov/DocumentCenter/View/359).',
      'JH', 'Posted on December 17, 2026', 'Previous Next',
      '## Cornwall Alerts & Notices', '2 news items',
      school, '  ' + sale, '  [Visit store](https://example.com/shop)', 'Cornwall Alerts & Notices',
      'Posted on December 07, 2026 | Last Updated on December 08, 2026',
      snow, '  From **December 6 <sup>th</sup> through March 30**.', '  ' + pdf,
      'Posted on December 02, 2026',
    ].join('\n\n')];
    expect(splitTownNotices({ url, excerpts })).toEqual([
      { title: 'Town Hall News', url: site + '/DocumentCenter/View/359', excerpt: 'Attached is the December edition.', publishedAt: '2026-12-17' },
      { title: 'CCS School Store', url: site + '/m/newsflash/Home/Detail/31', excerpt: sale, publishedAt: '2026-12-07' },
      { title: 'Snow parking', url: site + '/DocumentCenter/View/354/Snow-Parking', excerpt: 'From December 6th through March 30.', publishedAt: '2026-12-02' },
    ]);
  });

  it('keeps the longest excerpt for each notice and accepts linked document headings', () => {
    const excerpts = [
      [school, 'Flash sale'].join('\n'),
      [school, sale, '## [Report](/DocumentCenter/View/340)', 'Report text'].join('\n'),
    ];
    expect(splitTownNotices({ url, excerpts })).toMatchObject([
      { excerpt: sale }, { url: site + '/DocumentCenter/View/340', excerpt: 'Report text' },
    ]);
  });

  it.each(['## Missing link', 'Posted on December 7, 2026', '...', '[Snow](/m/newsflash/Home/Detail/30)'])(
    'does not borrow a trailing document across a boundary (%s)', boundary => {
      const excerpts = [[school, sale, boundary, 'Other text', pdf].join('\n'), pdf, snow];
      expect(splitTownNotices({ url, excerpts })).toMatchObject([
        { url: site + '/m/newsflash/Home/Detail/31', excerpt: sale },
      ]);
    },
  );

  it('rejects off-site and non-notice URLs and ignores unrelated attachments', () => {
    const bad = ['https://cornwallct.gov.evil.org', 'http://cornwallct.gov@evil.org', '//evil.org', 'javascript:bad', '/x/..', '/%2E%2E'];
    const excerpts = bad.map(prefix => '## [Bad](' + prefix + '/DocumentCenter/View/359)\nOther text');
    excerpts.push('## [Redirect](/Redirect?doc=359)\nOther text', school + '\n' + sale +
      '\n[Additional Info...](https://evil.org/DocumentCenter/View/1)\n[Other issue](/DocumentCenter/View/359)');
    expect(splitTownNotices({ url, excerpts })).toMatchObject([{ url: site + '/m/newsflash/Home/Detail/31', excerpt: sale }]);
  });

  it('leaves individual articles and unrelated sites to the regular extractor', () => {
    for (const href of [site + '/m/newsflash/Home/Detail/31', site + '/CivicAlerts.aspx?AID=31', 'https://example.org/m/newsflash']) {
      expect(splitTownNotices({ url: href, excerpts: [school, sale] })).toBeUndefined();
    }
    expect(splitTownNotices({ url, excerpts: ['# News Flash\nSubscribe for updates'] })).toEqual([]);
  });
});
