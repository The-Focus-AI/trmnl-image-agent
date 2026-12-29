import { bannerExpiresAt, marketDefaults, type MarketContent } from '../market-content.js';
import { defaultMenu, menuPage, orderUrl } from './market-menus.js';
import { musicBowlPage } from './market-shop.js';
import { DISPATCH_NAME } from '../brand.js';
import { storyPath } from '../stories.js';
import type { Edition } from '../types.js';
import { PREVIEW_PATH } from './navigation.js';
import { escapeHtml } from './svg.js';

// Keep pre-migration poster bookmarks working without treating campaign links as previews.
export function hasDisplayParams(params: URLSearchParams): boolean {
  return ['frame', 'preview', 'archetype', 'daypart', 'eink', 'refresh'].some(key => params.has(key));
}

const directions = 'https://www.google.com/maps/search/?api=1&amp;query=25+Kent+Rd+S+Cornwall+Bridge+CT+06754';
const instagram = 'https://www.instagram.com/cornwallmarket/';
const mail = 'mailto:info@cornwallmarket.com';
const mailingList = mail + '?subject=Please%20add%20me%20to%20the%20Cornwall%20Market%20mailing%20list';
const marketLinks = `
  <a class="blue" href="${orderUrl}">Order ahead</a>
  <a href="/catering">Catering</a>
  <a href="/menus">Menus</a>
  <a href="/cornwall-music-bowl">Music Bowl</a>
  <a href="/store">Store</a>
  <a href="/contact">Contact</a>
  <a class="dispatch-link" href="/whats-on">${DISPATCH_NAME}</a>`;

function leadStory(edition?: Edition) {
  if (!edition?.leadStory?.headline || !Number.isFinite(Date.parse(edition.generatedAt))) {
    return '<a class="headline" href="/whats-on">What’s happening in Cornwall?</a>';
  }
  const { leadStory, dateLabel, generatedAt } = edition;
  return `
    <time datetime="${escapeHtml(generatedAt)}">${escapeHtml(dateLabel)}</time>
    <h3><a class="headline" href="${storyPath(edition)}">${escapeHtml(leadStory.headline)}</a></h3>
    <p>${escapeHtml(leadStory.deck)}</p>`;
}

// The front door works from the last verified edition, including while a
// refresh is in progress. Opening the market never starts a collection job.
export function marketHome(edition?: Edition, data = marketDefaults) {
  return marketLayout(data, 'Cornwall Market · Cornwall Bridge, CT', `  <main>
    <figure>
      <a href="${directions}" aria-label="Get directions to Cornwall Market">
        <img src="/market/map-preview.jpg" width="1465" height="473" alt="Illustrated topographic map of Cornwall Bridge and the Housatonic River" fetchpriority="high">
      </a>
      <figcaption><a href="${directions}">Get directions to Cornwall Market ↗</a></figcaption>
    </figure>
    <section aria-labelledby="dispatch">
      <div>
        <h2 id="dispatch"><a href="/whats-on">${DISPATCH_NAME} <span aria-hidden="true">→</span></a></h2>
        ${leadStory(edition)}
      </div>
      <nav aria-label="Dispatch pages">
        <a href="/whats-on">Read the edition</a>
        <a href="/whats-on#calendar">Town calendar</a>
        <a href="/whats-on#weather">Local forecast</a>
        <a href="${PREVIEW_PATH}">Storefront display</a>
      </nav>
    </section>
  </main>
`);
}

const lines = (text: string) => escapeHtml(text).replaceAll('\n', '<br>');

function marketRibbon(data: MarketContent) {
  const hours = data.hours === marketDefaults.hours ? 'Open 7 days a week' : '<a href="#contact">See hours ↓</a>';
  const normal = `<div class="ribbon">Cornwall Market · Cornwall, Connecticut <span>·</span> ${hours}</div>`;
  const expires = data.announcement && bannerExpiresAt(data.announcementThrough);
  if (!expires || expires <= Date.now()) return normal;

  // Recheck the absolute deadline when a tab resumes. Browser timers can
  // be suspended in the background and have a signed 32-bit delay limit.
  return `<div class="ribbon">${lines(data.announcement)}</div>
  <template id="normal-ribbon">${normal}</template>
  <script>
  (() => {
    const ribbon = document.querySelector('.ribbon');
    let timer;
    function check() {
      clearTimeout(timer);
      if (!ribbon.isConnected) return;
      const remaining = ${expires} - Date.now();
      if (remaining <= 0) ribbon.replaceWith(document.getElementById('normal-ribbon').content);
      else timer = setTimeout(check, Math.min(remaining, 2147483647));
    }
    window.addEventListener('pageshow', check);
    document.addEventListener('visibilitychange', check);
    check();
  })();
  </script>`;
}

function marketLayout(data: MarketContent, title: string, content: string, style?: 'menus' | 'shop' | 'contact') {
  const logo = style ? 'div' : 'h1';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <meta name="description" content="Breakfast, lunch, pastries and bread in Cornwall Bridge, Connecticut. Read local news and events in ${DISPATCH_NAME}.">
  <link rel="stylesheet" href="/market/market.css">
  ${style ? `<link rel="stylesheet" href="/market/${style}.css">` : ''}
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;700;800;900&amp;display=swap">
</head>
<body>
  ${marketRibbon(data)}
  <header>
    <${logo} class="brand"><a href="/" aria-label="Cornwall Market home"><img src="/market/logo.png" alt="Cornwall Market" width="682" height="257"></a></${logo}>
    <address>
      <a href="${directions}">25 Kent Rd S, Cornwall Bridge, CT 06754</a>
      <a href="tel:+18602483053">Call: 860-248-3053</a>
      <a href="${mail}">info@cornwallmarket.com</a>
    </address>
    <div class="offerings">
      <p>${lines(data.offerings)}</p>
      <a class="mail" href="${mailingList}" aria-label="Request to join the mailing list by email">Join mailing list <span aria-hidden="true">›</span></a>
    </div>
    <nav aria-label="Main navigation">
      ${marketLinks}
      <a class="social" href="${instagram}" aria-label="Cornwall Market on Instagram">
        <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="12" cy="12" r="4"/>
          <circle cx="17.5" cy="6.5" r=".8" fill="currentColor"/>
        </svg>
      </a>
    </nav>
  </header>
  ${content}
  <footer id="contact">
    <div>
      Cornwall Market<br>Cafe + Market<br><br>
      <a href="${directions}">25 Kent Rd S<br>Cornwall Bridge, CT 06754</a>
      <a href="tel:+18602483053">860-248-3053</a>
      <a href="${mail}">info@cornwallmarket.com</a>
    </div>
    <div>
      Hours<br>${lines(data.hours)}
    </div>
    <nav aria-label="Footer">
      ${marketLinks}
      <a href="/pastries">Pastries &amp; bread</a>
      <a href="/lunch">Breakfast &amp; lunch</a>
      <a href="/cart">Cart</a>
      <a href="${instagram}">Instagram</a>
      <a href="${mailingList}">Join mailing list by email</a>
    </nav>
    <div class="fine">© Cornwall Market</div>
  </footer>
</body>
</html>`;
}

function contactPage(data: MarketContent) {
  return `<div class="contact-page">
    <div>
      <h1>Contact the Market</h1>
      ${data.contactNote ? `<p>${lines(data.contactNote)}</p>` : ''}
      <p><a href="${directions}">25 Kent Road South<br>Cornwall Bridge, CT 06754 ↗</a></p>
      <p>${lines(data.hours)}</p>
      <p><a href="tel:+18602483053">(860) 248-3053</a><br><a href="${mail}">info@cornwallmarket.com</a></p>
      <p><a href="/catering">Family-style catering →</a></p>
    </div>
    <form id="note" method="dialog" hidden>
      <h2>Send a note</h2>
      <label>Your name<input type="text" required autocomplete="name" maxlength="80"></label>
      <label>Your email<input type="email" required autocomplete="email" maxlength="180"></label>
      <label>Message<textarea rows="5" required maxlength="1000"></textarea></label>
      <button>Prepare email →</button>
      <p>Review and send in your email app. If it doesn’t open, email your note to <a href="${mail}">info@cornwallmarket.com</a>.</p>
    </form>
    <script src="/market/contact.js" defer></script>
  </div>`;
}

export const marketPages = [
  '/menus', '/menus-1', '/breakfast', '/lunch', '/pastries', '/pastries-1', '/contact', '/cornwall-music-bowl',
];
export const isMarketPage = (path: string) => marketPages.includes(path.replace(/\/$/, ''));

export function renderMarketPage(path: string, data = marketDefaults) {
  const page = path.replace(/\/$/, '');
  const menu = Object.fromEntries((Object.keys(defaultMenu) as (keyof typeof defaultMenu)[])
    .map(key => [key, data[key].split('\n').filter(Boolean)])) as typeof defaultMenu;
  const food = menuPage(page, menu);
  const result = food ?? (page === '/contact'
    ? { title: 'Contact', body: contactPage(data) }
    : page === '/cornwall-music-bowl' ? musicBowlPage(data.musicBowlNotice) : null);
  if (!result) throw new Error('Unknown Market page');
  return marketLayout(data, escapeHtml(result.title) + ' · Cornwall Market',
    `<main class="market-page">${result.body}</main>`, food ? 'menus' : page === '/contact' ? 'contact' : 'shop');
}

export function marketSitemap() {
  const links = ['/', '/catering', '/whats-on', ...marketPages]
    .map(path => `<url><loc>https://cornwallmarket.com${path}</loc></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${links}</urlset>`;
}
