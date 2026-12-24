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
const order = 'https://cornwallmarket.toast.site/order/the-cornwall-market-25-kent-road-south';
const instagram = 'https://www.instagram.com/cornwallmarket/';
const mail = 'mailto:info@cornwallmarket.com';
const mailingList = mail + '?subject=Please%20add%20me%20to%20the%20Cornwall%20Market%20mailing%20list';
const marketLinks = `
  <a class="blue" href="${order}">Order ahead</a>
  <a href="${mail}?subject=Catering%20inquiry">Catering</a>
  <a href="${order}">Menus</a>
  <a href="#contact">Contact</a>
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
export function marketHome(edition?: Edition) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Cornwall Market · Cornwall Bridge, CT</title>
  <meta name="description" content="Breakfast, lunch, pastries and bread in Cornwall Bridge, Connecticut. Open seven days a week. Read local news and events in ${DISPATCH_NAME}.">
  <link rel="stylesheet" href="/market/market.css">
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;700;800;900&amp;display=swap">
</head>
<body>
  <div class="ribbon">Cornwall Market · Cornwall, Connecticut <span>·</span> Open 7 days a week</div>
  <header>
    <h1><a href="/" aria-label="Cornwall Market home"><img src="/market/logo.png" alt="Cornwall Market" width="682" height="257"></a></h1>
    <address>
      <a href="${directions}">25 Kent Rd S, Cornwall Bridge, CT 06754</a>
      <a href="tel:+18602483053">Call: 860-248-3053</a>
      <a href="${mail}">info@cornwallmarket.com</a>
    </address>
    <div class="offerings">
      <p>Breakfast<br>Lunch<br>Pastries &amp; Bread</p>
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
  <main>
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
  <footer id="contact">
    <div>
      Cornwall Market<br>Cafe + Market<br><br>
      <a href="${directions}">25 Kent Rd S<br>Cornwall Bridge, CT 06754</a>
      <a href="tel:+18602483053">860-248-3053</a>
      <a href="${mail}">info@cornwallmarket.com</a>
    </div>
    <div>
      Hours<br>Open 7 days a week<br>
      Mon – Fri 7 am – 5 pm<br>Sat 8 am – 6 pm<br>Sun 8 am – 4 pm
    </div>
    <nav aria-label="Footer">
      ${marketLinks}
      <a href="${instagram}">Instagram</a>
      <a href="${mailingList}">Join mailing list by email</a>
    </nav>
    <div class="fine">© Cornwall Market</div>
  </footer>
</body>
</html>`;
}
