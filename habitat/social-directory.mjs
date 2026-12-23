import directory from '../src/calendar/social-directory.json' with { type: 'json' };
import { instagramHandle } from '../src/calendar/default-sources.ts';
import { escapeHtml as escape } from '../src/render/svg.ts';

// Only offer to save accounts that aren't already in the registry.
// Historical catches keep their original account IDs even if a venue moves.
export function socialDirectory(feeds, edit) {
  const known = new Set(feeds.filter(f => f.type === 'instagram')
    .flatMap(f => [f.handleOrUrl, f.url]).map(instagramHandle));
  const rows = directory.map(({ name, town, instagram, facebook, proof, notes, manual }) => {
    const instagramLink = instagram && `<a href="https://www.instagram.com/${instagram}/" target="_blank" rel="noreferrer">@${instagram}</a>`;
    const facebookLink = facebook && `<a href="${escape(facebook)}" target="_blank" rel="noreferrer">Facebook ↗</a>`;
    const save = manual || !instagram || !edit ? '' : known.has(instagram) ? '<span class="meta">In Pressroom</span>' :
      `<button type="button" data-account="${instagram}" data-name="${escape(name)}" data-town="${escape(town)}">Save Instagram feed</button>`;
    return `<li><div><strong>${escape(name)}</strong> · ${escape(town)}
      <small>${escape(notes)}</small>
      <div class="source-links">${instagramLink}${facebookLink}<a href="${escape(proof)}" target="_blank" rel="noreferrer">Source ↗</a></div>
      </div>${save}</li>`;
  }).join('');
  return `<details id="directory"><summary>Local feed directory · ${directory.filter(r => r.instagram).length} Instagram · ${directory.filter(r => r.facebook).length} Facebook</summary>
    <p>These links come from organizations and local directories. See Account checks for results from scheduled feeds.
    ${edit ? 'Saved Instagram feeds start disabled. Enable them in the Pressroom to include them in the next scheduled check.' : ''}
    Facebook links are for manual review.</p>
    <label>Filter by town, name or subject <input type="search" id="find-feed" autocomplete="off"></label>
    <ul>${rows}</ul><p id="no-feeds" hidden>No matching feeds.</p></details>`;
}
