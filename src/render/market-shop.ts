import { escapeHtml } from './svg.js';

const fan = '/store/p/cornwall-music-bowl-fan-club';
const booster = '/store/p/cornwall-music-bowl-booster-club-1';

const shows = [
  ['June 20', 'Wavy McGrady & Kate from Baltimore'],
  ['July 18', 'Eric Gabriel & Tessa Brown'],
  ['August 1', 'Rip Dunes & Le Keep'],
  ['August 15', 'Ruby Leftstep & Mickey Cake'],
  ['September 12', 'One Time Weekend & On&On Radio'],
  ['September 26', 'Similar Kind & Solgyres'],
];

function program() {
  return `<p>Free concerts on the lawn behind Cornwall Market, 25 Kent Road South in Cornwall Bridge. The 2026 season has wrapped up.</p>
    <p>See the <a href="/whats-on#calendar">town calendar</a> for upcoming events and <a href="https://www.instagram.com/cornwallmarket/">@cornwallmarket</a> for show times and weather updates.</p>
    <h2>Summer 2026 lineup</h2>
    <dl class="shop-shows">${shows.map(([date, artists]) =>
      `<div><dt>${date}</dt><dd>${escapeHtml(artists)}</dd></div>`).join('')}</dl>
    <h2>Community support</h2>
    <p>The Market partnered with Chris Sampson of Already There Presents. The <a href="${fan}">Fan Club</a> and <a href="${booster}">Booster Club</a> helped fund the stage, the lawn and the artists.</p>`;
}

export function musicBowlPage(notice?: string) {
  const title = 'Cornwall Music Bowl';
  const body = `<div class="market-shop">
    <div class="shop-detail">
      <a href="/market/shop-bowl.webp" aria-label="Open full-size concert poster">
        <img src="/market/shop-bowl.webp" alt="Cornwall Music Bowl">
      </a>
      <div>
        <h1>${title}</h1>
        ${notice?.trim() ? `<p class="shop-notice">${escapeHtml(notice.trim())}</p>` : ''}
        <p class="shop-label">Summer 2026 concerts · Free admission</p>
        ${program()}
        <p class="shop-note">Questions? <a href="mailto:info@cornwallmarket.com?subject=Cornwall%20Music%20Bowl">Email the Market</a> or call <a href="tel:+18602483053">(860) 248-3053</a>.</p>
      </div>
    </div>
  </div>`;
  return { title, body };
}
