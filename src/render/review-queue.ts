// Kept separate from the historical analysis report in admin.ts. All actions
// operate on the queue's immutable story ID, never a list position or headline.
export const REVIEW_QUEUE = `
  <section id="tab-review" class="tab-panel active">
    <div id="review-feedback" role="status" class="desk-feedback"></div>
    <form id="headline-editor" class="form-field" hidden>
      <label for="headline-input">Headline <span id="headline-count"></span></label>
      <textarea id="headline-input" rows="3" required aria-describedby="headline-count headline-hint headline-error"></textarea>
      <span id="headline-hint" class="review-hint">Saving updates the headline wherever this story appears, including QR pages and signs.</span>
      <div id="headline-error" role="alert"></div>
      <div class="desk-tools">
        <button class="btn btn-primary" type="submit">Save headline</button>
        <button class="btn" type="button" id="headline-cancel">Cancel</button>
        <button class="text-btn" type="button" id="headline-restore">Restore original</button>
      </div>
    </form>
    <dialog id="story-dialog" class="modal-card" aria-labelledby="story-heading">
      <form id="story-editor">
        <div class="review-line"><strong>Edit story</strong><span id="story-source"></span></div>
        <h2 id="story-heading"></h2>
        <div class="form-field">
          <label for="story-summary">Summary <span id="summary-count"></span></label>
          <textarea id="story-summary" rows="3" required autofocus aria-describedby="summary-count story-error"></textarea>
        </div>
        <div class="form-field">
          <label for="story-body">Story text <span id="body-count"></span></label>
          <textarea id="story-body" rows="8" aria-describedby="body-count story-help story-error"></textarea>
          <span id="story-help">Leave a blank line between paragraphs.</span>
        </div>
        <div id="story-error" role="alert"></div>
        <div class="review-hint">Saving updates the public story and its QR page. The summary can also appear on signs.</div>
        <div class="desk-tools">
          <button class="btn btn-primary" type="submit">Save story</button>
          <button class="btn" type="button" id="story-cancel">Cancel</button>
          <button class="text-btn" type="button" id="story-restore">Restore original</button>
        </div>
      </form>
    </dialog>
    <div id="today-view">
      <div class="desk-head">
        <h1>Today’s Dispatch</h1>
        <div class="desk-tools">
          <button class="text-btn" id="today-archive">All stories</button>
          <button class="btn" hidden id="today-review"></button>
        </div>
      </div>
      <div class="today-paper">
        <div id="today-stories">Loading the edition…</div>
        <aside class="today-events">
          <div class="review-line"><h2>Coming up</h2><a href="#calendar">Calendar →</a></div>
          <div id="today-events"></div>
        </aside>
      </div>
    </div>
    <div id="story-desk" hidden>
      <button id="back-today" class="text-btn">← Back to today</button>
      <div class="desk-head">
        <h1 id="desk-title">All stories</h1>
        <div class="desk-tools" id="review-search-tools">
          <input class="filter-input" id="review-search" type="search" placeholder="Search stories or sources" aria-label="Search stories or sources">
          <select id="review-policy" class="filter-input" aria-label="Feed policy">
            <option value="">All feeds</option><option value="local">Local</option>
            <option value="regional">Regional</option><option value="monitor">Monitor only</option>
          </select>
        </div>
      </div>
      <div class="review-filters" id="review-filters" role="group" aria-label="Story status"></div>
      <div id="review-layout" class="review-layout">
        <div id="review-list" aria-label="Stories" tabindex="0">Loading stories…</div>
        <article id="review-article" tabindex="-1" aria-label="Selected story"></article>
      </div>
    </div>
  </section>`;

export const REVIEW_QUEUE_SCRIPT = String.raw`
function reviewQueue() {
  const list = byId('review-list');
  if (!list) return;
  const layout = byId('review-layout'), feedback = byId('review-feedback');
  const details = byId('review-article'), filters = byId('review-filters');
  const search = byId('review-search'), policy = byId('review-policy');
  const labels = { all:'All', current:'In edition', pending:'Needs review', promoted:'Featured', held:'Held', dismissed:'Dismissed' };
  const home = byId('today-view'), desk = byId('story-desk'), needs = byId('today-review');
  const todayStories = byId('today-stories'), todayEvents = byId('today-events');
  const needsReview = s => s.status === 'pending' && s.policy === 'regional';
  const policies = { local:'Local', regional:'Regional', monitor:'Monitor only' };
  const initialPolicy = new URLSearchParams(location.search).get('review');
  if (Object.hasOwn(policies, initialPolicy)) policy.value = initialPolicy;
  let stories = [], photos = new Map(), selected, filter = 'all', busy = false, version = 0, limit = 40;
  let view = policy.value ? 'archive' : 'today';
  // Move one form to the selected story, whether opened on Today or in All stories.
  const tab = byId('tab-review'), editor = byId('headline-editor'), headline = byId('headline-input');
  const restore = byId('headline-restore'), save = editor.querySelector('[type=submit]');
  const headlineError = byId('headline-error');
  const dialog = byId('story-dialog'), storyForm = byId('story-editor');
  const summary = byId('story-summary'), body = byId('story-body'), storyError = byId('story-error');
  const restoreStory = byId('story-restore'), saveStory = storyForm.querySelector('[type=submit]');
  let editing;
  const editButtons = s => s.kind === 'story' ?
    '<button class="text-btn" data-edit-headline="' + esc(s.id) + '" aria-label="Edit headline for ' + esc(s.title) + '">Edit headline</button>' +
    '<button class="text-btn" data-edit-story="' + esc(s.id) + '" aria-label="Edit story for ' + esc(s.title) + '">Edit story</button>' : '';
  const headlineText = () => headline.value.trim().replace(/[\r\n]+/g,' ');
  const dirty = () => editing && (dialog.open ? storyChanges().changed : headlineText() !== editing.story.title);
  function validateHeadline() {
    const text = headlineText();
    const length = Array.from(text).length;
    byId('headline-count').textContent = length + ' / 100';
    const error = !length ? 'Enter a headline.' : length > 100 && text !== editing.story.originalTitle ?
      'Shorten the headline to 100 characters or fewer.' : '';
    headlineError.textContent = error;
    headline.setAttribute('aria-invalid', String(Boolean(error)));
    restore.disabled = text === editing.story.originalTitle;
    save.disabled = !dirty() || Boolean(error);
  }
  function openHeadline(button) {
    const story = stories.find(s => s.id === button.dataset.editHeadline && s.kind === 'story');
    if (!story || busy) return;
    ++version; // A pending tab refresh must not replace the open editor.
    feedback.textContent = '';
    const title = button.closest('article').querySelector('h2');
    editing = {story, button, title};
    title.after(editor);
    title.hidden = button.hidden = true;
    search.disabled = policy.disabled = true;
    editor.hidden = false;
    restore.hidden = !story.originalTitle;
    headline.value = story.title;
    validateHeadline();
    headline.focus();
  }
  function closeHeadline(focus) {
    editor.hidden = true;
    tab.append(editor);
    editing.title.hidden = editing.button.hidden = false;
    search.disabled = policy.disabled = false;
    if (focus) editing.button.focus();
    editing = null;
  }
  headline.oninput = validateHeadline;
  byId('headline-cancel').onclick = () => closeHeadline(true);
  restore.onclick = () => {
    headline.value = editing.story.originalTitle;
    validateHeadline();
    headline.focus();
  };
  editor.onsubmit = event => {
    event.preventDefault();
    validateHeadline();
    if (save.disabled) return;
    const story = editing.story, text = headlineText();
    refresh({id:story.id, action:'headline', headline:text === story.originalTitle ? null : text, expectedHeadline:story.title});
  };
  function storyChanges() {
    const {story} = editing;
    const deck = summary.value.trim().replace(/[\r\n]+/g,' ');
    const paragraphs = body.value.trim().split(/\n\s*\n/).map(p => p.trim().replace(/\n/g,' ')).filter(Boolean);
    const matches = (text, parts) => Array.isArray(parts) && (
      (summary.value === text && body.value === parts.join('\n\n')) ||
      (deck === text && JSON.stringify(paragraphs) === JSON.stringify(parts)));
    return {deck, paragraphs, changed: !matches(story.summary, story.paragraphs),
      original: matches(story.originalSummary, story.originalParagraphs)};
  }
  function validateStory() {
    const {deck, paragraphs, changed, original} = storyChanges();
    const length = Array.from(deck).length;
    const total = paragraphs.reduce((sum,p) => sum + Array.from(p).length, 0);
    byId('summary-count').textContent = length + ' / 240';
    byId('body-count').textContent = total + ' / 6000';
    const plain = text => /[\p{L}\p{N}]/u.test(text) && !/[<>\p{Cc}\p{Zl}\p{Zp}\p{Cs}\u202a-\u202e\u2066-\u2069]/u.test(text);
    const deckError = !length ? 'Enter a summary.' : length > 240 ? 'Shorten the summary to 240 characters or fewer.' :
      !plain(deck) ? 'Use plain text in the summary.' : '';
    const bodyError = paragraphs.length > 12 ? 'Keep the story to 12 paragraphs or fewer.' :
      total > 6000 ? 'Shorten the story to 6000 characters or fewer.' :
      !paragraphs.every(plain) ? 'Use plain text in each paragraph.' : '';
    storyError.textContent = original ? '' : deckError || bodyError;
    summary.required = !original;
    summary.setAttribute('aria-invalid', String(!original && !!deckError));
    body.setAttribute('aria-invalid', String(!original && !!bodyError));
    restoreStory.disabled = original;
    saveStory.disabled = !changed || !!storyError.textContent;
  }
  function openStory(button) {
    const story = stories.find(s => s.id === button.dataset.editStory && s.kind === 'story');
    if (!story || busy) return;
    ++version;
    feedback.textContent = '';
    editing = {story, button};
    byId('story-heading').textContent = story.title;
    byId('story-source').innerHTML = originalLink(story.url);
    summary.value = story.summary;
    body.value = story.paragraphs.join('\n\n');
    restoreStory.hidden = story.originalSummary === undefined;
    validateStory();
    dialog.showModal();
    dialog.scrollTop = 0;
  }
  function closeStory() {
    dialog.close();
    editing = null;
  }
  storyForm.oninput = validateStory;
  byId('story-cancel').onclick = () => { if (!busy) closeStory(); };
  dialog.oncancel = event => {
    event.preventDefault();
    if (!busy && (!dirty() || confirm('Discard your story changes?'))) closeStory();
  };
  restoreStory.onclick = () => {
    summary.value = editing.story.originalSummary;
    body.value = editing.story.originalParagraphs.join('\n\n');
    validateStory();
    summary.focus();
  };
  storyForm.onsubmit = event => {
    event.preventDefault();
    validateStory();
    if (saveStory.disabled) return;
    const {story} = editing;
    const {deck, paragraphs, original} = storyChanges();
    refresh({id:story.id, action:'story', summary:original ? null : deck, paragraphs:original ? null : paragraphs,
      expectedSummary:story.summary, expectedParagraphs:story.paragraphs});
  };
  tab.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || editor.contains(button) || dialog.open) return;
    if (editing) {
      if (dirty() && !confirm('Discard your headline changes?')) {
        event.stopPropagation();
        headline.focus();
        return;
      }
      closeHeadline(false);
    }
    if (button.dataset.editHeadline) openHeadline(button);
    if (button.dataset.editStory) openStory(button);
  }, true);
  window.addEventListener('beforeunload', event => {
    if (dirty()) { event.preventDefault(); event.returnValue = ''; }
  });
  const matches = (s, key) => key === 'all' ? s.status !== 'dismissed' :
    key === 'current' ? s.inEdition : key === 'pending' ? needsReview(s) : s.status === key;
  const date = new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric', timeZone:'America/New_York'});
  const photoFor = story => story.photoIds.map(id => photos.get(id)).find(Boolean) || story.reviewPhoto;
  function stamp(story) {
    return esc(story.source) + (Number.isFinite(Date.parse(story.publishedAt)) ? ' · ' + date.format(new Date(story.publishedAt)) : '');
  }
  function badge(story) {
    const monitored = story.status === 'pending' && !needsReview(story);
    const status = monitored ? 'monitor' : story.status;
    const label = monitored ? 'Monitor only' : labels[status] || 'Automatic';
    return '<span class="desk-label" data-status="' + esc(status) + '">' + esc(label) + '</span>';
  }
  function renderToday(result) {
    const count = stories.filter(needsReview).length;
    needs.hidden = !count;
    needs.textContent = 'Needs review · ' + count;
    const byStory = new Map(stories.map(s => [s.id,s]));
    const edition = result.editionIds.map(id => byStory.get(id)).filter(Boolean);
    const town = result.townIds.map(id => byStory.get(id)).filter(Boolean);
    const storyCard = (s, lead = false) => {
      const photo = photoFor(s);
      const href = /^s[a-z0-9]+(-[0-9]+)?$/.test(s.anchor) ? '/whats-on#' + s.anchor : '/whats-on';
      const picture = photo ? '<a class="today-photo" href="' + href + '" aria-label="Read ' + esc(s.title) +
        '"><img src="' + deskImage(photo.url) + '" alt="' + esc(photo.alt) + '"></a>' : '';
      return '<article class="' + (lead ? 'today-lead' : 'today-brief') + '">' + picture +
        '<div class="today-copy"><span>' + stamp(s) + '</span><h2><a href="' + href + '">' + esc(s.title) + '</a></h2>' +
        (lead && s.summary ? '<p>' + esc(s.summary) + '</p>' : '') +
        '<div class="desk-tools">' + editButtons(s) +
        '<button class="text-btn" data-manage="' + esc(s.id) + '" aria-label="Manage ' + esc(s.title) + '">Manage</button></div></div></article>';
    };
    const others = edition.slice(1).concat(town);
    todayStories.innerHTML = (edition.length ? storyCard(edition[0],true) :
      '<div class="today-empty"><h2>What’s on in Cornwall</h2><p>The calendar leads while there are no featured stories.</p>' +
      '<a href="/whats-on#calendar">See the public calendar →</a></div>') +
      (others.length ? '<section class="town-stories"><h2>Around town</h2><div>' + others.map(s=>storyCard(s)).join('') + '</div></section>' : '');
    todayEvents.innerHTML = result.upcoming.map(ev => {
      const day = new Date(ev.date + 'T12:00:00Z');
      const month = day.toLocaleDateString('en-US',{month:'short',timeZone:'UTC'});
      const weekday = day.toLocaleDateString('en-US',{weekday:'short',timeZone:'UTC'});
      const url = /^https:\/\//i.test(ev.url) ? esc(ev.url) : '/whats-on#calendar';
      return '<a class="today-event" href="' + url + '" target="_blank" rel="noreferrer"><time datetime="' + esc(ev.date) +
        '">' + month + '<b>' + day.getUTCDate() + '</b></time><span><strong>' + esc(ev.title) +
        '</strong><span>' + esc([weekday,ev.time,ev.location?.split(',')[0]].filter(Boolean).join(' · ')) + '</span></span></a>';
    }).join('') || '<p class="review-hint">No upcoming public events on the calendar.</p>';
  }
  function render() {
    home.hidden = view !== 'today';
    desk.hidden = !home.hidden;
    if (!home.hidden) return;
    const exceptions = view === 'exceptions';
    filters.hidden = byId('review-search-tools').hidden = exceptions;
    byId('desk-title').textContent = exceptions ? 'Needs review' : 'All stories';
    const query = search.value.trim().toLowerCase();
    const pool = stories.filter(s => (!policy.value || s.policy === policy.value) &&
      [s.title,s.originalTitle,s.summary,s.originalSummary,...(s.paragraphs || []),s.source,s.url].join(' ').toLowerCase().includes(query));
    filters.innerHTML = Object.entries(labels).map(([key,label]) =>
      '<button data-filter="' + key + '" aria-pressed="' + (key === filter) + '">' + label + ' <span>' +
      pool.filter(s => matches(s, key)).length + '</span></button>').join('');
    const results = pool.filter(s=>matches(s,filter));
    const focusIndex = results.findIndex(s => s.id === selected);
    if (focusIndex >= limit) limit = focusIndex+1;
    const items = results.slice(0,limit);
    const current = items.find(s => s.id === selected) || items[0];
    selected = current?.id;
    list.innerHTML = items.map(s => {
      const photo = photoFor(s);
      return '<button class="review-item" data-story="' + esc(s.id) + '" aria-pressed="' + (s === current) + '">' +
        (photo ? '<img alt="" loading="lazy" src="' + deskImage(photo.url) + '">' : '') +
        '<span class="story-blurb"><span class="review-line"><span>' + stamp(s) + '</span>' + badge(s) + '</span>' +
        '<strong>' + esc(s.title) + '</strong></span></button>';
    }).join('') || '<div class="desk-empty">No stories match this view. <button class="text-btn" data-reset>Clear filters</button></div>';
    if (items.length < results.length) list.insertAdjacentHTML('beforeend',
      '<button data-more class="text-btn">Show more stories (' + (results.length-items.length) + ' left)</button>');
    if (!current) {
      details.replaceChildren();
      layout.classList.remove('inspecting');
      return;
    }
    const s = current;
    const regional = s.policy === 'regional' && !s.cornwallRelevant && s.status !== 'promoted';
    const explanation = {
      pending: s.policy === 'monitor' ? 'This source is monitored. You can choose an individual item for the Dispatch.' :
        'Regional story. Only include it if it matters to Cornwall.',
      eligible: s.kind === 'observation' ? 'This post can be used when the next edition is written.' : 'Available for automatic selection and the weekly email.',
      promoted: s.kind === 'observation' ? 'This post has priority when the next edition is written.' : 'Prioritized for the Dispatch and available for the weekly email.',
      held: 'Held out of new editions until you release it.',
      dismissed: 'Dismissed. Undo to make it available again.'
    };
    const photo = photoFor(s);
    const feature = s.kind === 'observation' ? 'Prioritize for next edition' : 'Feature in Dispatch';
    const visibleStatus = s.kind === 'observation' ? 'Source post' : s.inEdition ? 'In edition' : 'Archive';
    details.innerHTML =
      '<div class="review-body"><button class="text-btn review-back" data-back>← Back to stories</button>' +
      '<div class="review-line">' + badge(s) + '<span>' + esc(policies[s.policy]) + ' · ' +
        visibleStatus + '</span></div>' +
      '<h2>' + esc(s.title) + '</h2>' + (s.kind === 'story' ? '<div class="desk-tools">' + editButtons(s) + '</div>' : '') +
      '<div class="review-line"><span>' + stamp(s) + '</span>' + originalLink(s.url) + '</div>' +
      (photo ? '<figure><img src="' + deskImage(photo.url) + '" alt="' + esc(photo.alt) + '"><figcaption>' + esc(photo.credit) + '</figcaption></figure>' : '') +
      (s.summary && s.summary !== s.title ? '<p class="story-summary">' + esc(s.summary) + '</p>' : '') +
      (s.paragraphs || []).map(p => '<p class="story-paragraph">' + esc(p) + '</p>').join('') +
      '<p class="review-hint">' + esc(s.enabled ? explanation[s.status] : 'This feed is disabled. Enable it in Feeds to promote this item.') + '</p>' +
      '</div><div class="decision-actions">' +
        (regional && s.enabled ? '<label class="relevance"><input id="confirm-cornwall" type="checkbox"> This directly affects Cornwall residents</label>' : '') +
        (!s.enabled || s.status === 'promoted' ? '' : '<button class="btn btn-primary" data-decision="promote" ' + (regional ? 'disabled' : '') + '>' + feature + '</button>') +
        (s.status === 'held' || exceptions ? '' : '<button class="btn" data-decision="hold">Hold</button>') +
        (s.status === 'dismissed' ? '' : '<button class="btn" data-decision="dismiss">' + (exceptions ? 'Skip' : 'Dismiss') + '</button>') +
        (['eligible','pending'].includes(s.status) ? '' : '<button class="text-btn" data-decision="reset">' + (s.status === 'promoted' && s.policy === 'local' ? 'Return to automatic' : 'Undo') + '</button>') +
      '</div>';
    details.scrollTop = 0;
  }
  async function refresh(change) {
    const savingHeadline = change?.action === 'headline';
    const savingStory = change?.action === 'story';
    if (busy || (editing && !savingHeadline && !savingStory)) return;
    const request = ++version;
    feedback.textContent = change ? 'Saving…' : '';
    if (change) {
      busy = true;
      home.inert = desk.inert = true;
      if (savingStory) { storyForm.inert = true; saveStory.textContent = 'Saving…'; }
    }
    try {
      const result = await deskRequest('/api/dispatch/editorial', change);
      if (request !== version) return;
      stories = result.stories;
      photos = new Map(result.photos.map(p => [p.id,p]));
      if (savingHeadline) closeHeadline(false);
      if (savingStory) closeStory();
      renderToday(result);
      if (view === 'exceptions' && needs.hidden) view = 'today';
      render();
      feedback.textContent = savingHeadline ? 'Headline saved.' : savingStory ? 'Story saved.' : change ? 'Decision saved.' : '';
      if (change) {
        setTimeout(() => { if (version === request) feedback.textContent = ''; },2500);
        weekly.invalidate();
        if (selected !== change.id) layout.classList.remove('inspecting');
      }
    } catch (error) {
      if (request !== version) return;
      feedback.textContent = '';
      if (savingHeadline) headlineError.textContent = error.message;
      else if (savingStory) storyError.textContent = error.message;
      else feedback.textContent = error.message;
      if (!stories.length) {
        const retry = '<button class="btn" data-retry>Retry</button>';
        list.innerHTML = todayStories.innerHTML = retry;
      }
    } finally {
      if (change) { busy = false; home.inert = desk.inert = false; }
      if (savingStory) { storyForm.inert = false; saveStory.textContent = 'Save story'; }
      if (savingHeadline || savingStory) {
        if (editing) (savingStory ? saveStory : headline).focus();
        else (home.hidden ? details : home).querySelector('[data-edit-' + change.action + '="' + CSS.escape(change.id) + '"]')?.focus({preventScroll:true});
      }
    }
  }
  function resetList() {
    limit = 40;
    list.scrollTop = 0;
    selected = null;
    feedback.textContent = '';
    layout.classList.remove('inspecting');
    render();
  }
  function show(next, storyId) {
    view = next;
    filter = next === 'exceptions' ? 'pending' : 'all';
    search.value = policy.value = '';
    selected = storyId;
    limit = 40;
    layout.classList.toggle('inspecting',Boolean(selected));
    render();
    list.scrollTop = 0;
    if (storyId && !matchMedia('(max-width:760px)').matches) {
      const row = list.querySelector('[aria-pressed=true]');
      if (row) list.scrollTop = row.getBoundingClientRect().top - list.getBoundingClientRect().top;
    }
    if (next === 'today') byId('today-archive').focus({preventScroll:true});
    else byId('back-today').focus({preventScroll:true});
    if (tab.getBoundingClientRect().top < 0) tab.scrollIntoView();
  }
  byId('back-today').onclick = () => show('today');
  byId('today-archive').onclick = () => show('archive');
  needs.onclick = () => show('exceptions');
  todayStories.onclick = e => {
    const button = e.target.closest('button');
    if (button?.hasAttribute('data-retry')) refresh();
    if (button?.dataset.manage) show('archive',button.dataset.manage);
  };
  search.addEventListener('input',resetList);
  policy.addEventListener('change',resetList);
  filters.addEventListener('click',e => {
    const button = e.target.closest('[data-filter]');
    if (button) { filter = button.dataset.filter; resetList(); filters.querySelector('[aria-pressed=true]').focus(); }
  });
  list.addEventListener('click',e => {
    const button = e.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-reset')) { search.value = policy.value = ''; filter = 'all'; resetList(); return; }
    if (button.hasAttribute('data-more')) { limit += 40; render(); return; }
    if (button.hasAttribute('data-retry')) { refresh(); return; }
    selected = button.dataset.story;
    feedback.textContent = '';
    layout.classList.add('inspecting');
    render();
    if (matchMedia('(max-width: 760px)').matches) details.focus();
    else list.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
  });
  details.addEventListener('change',e => {
    if (e.target.id === 'confirm-cornwall') details.querySelector('[data-decision=promote]').disabled = !e.target.checked;
  });
  details.addEventListener('click',e => {
    const button = e.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-back')) {
      layout.classList.remove('inspecting');
      list.querySelector('[aria-pressed=true]')?.focus();
    }
    if (button.dataset.decision) refresh({id:selected,action:button.dataset.decision,cornwallRelevant:byId('confirm-cornwall')?.checked});
  });
  return {refresh, today(){if (!editing && !busy) show('today');}};
}
`;
