export const WEEKLY_EDITOR = `
  <section id="tab-newsletter" class="tab-panel">
    <div class="desk-head">
      <h1>Weekly email</h1>
      <div class="desk-tools">
        <input id="nl-week-input" class="filter-input" type="week" aria-label="Edition week" placeholder="YYYY-Www">
        <button class="btn btn-primary" id="btn-nl-save">Save draft</button>
      </div>
    </div>
    <div class="weekly-layout" id="weekly-layout">
      <div class="weekly-compose">
        <div class="review-line">
          <span id="nl-dates"></span>
          <span id="nl-status-badge" class="desk-label">Draft</span>
        </div>
        <div class="form-field">
          <label for="nl-intro">A note from the Market</label>
          <textarea id="nl-intro" rows="4" placeholder="What’s happening at the Market this week? A few words are plenty."></textarea>
        </div>
        <div class="form-field nl-subject-line">
          <label for="nl-subject">Subject</label>
          <textarea id="nl-subject" rows="1" placeholder="This week in Cornwall"></textarea>
        </div>
        <div class="review-line nl-agenda-heading">
          <h2>Around town</h2>
          <button class="text-btn" id="nl-choose-photos" aria-controls="nl-extras">Choose photos</button>
        </div>
        <div>
          <button class="text-btn" hidden id="nl-restore">Use suggested events</button>
        </div>
        <div id="nl-summary"></div>
        <details id="nl-extras">
          <summary>Change events or add stories and photos</summary>
          <div class="review-filters" id="nl-groups" role="group" aria-label="Email content">
            <button data-kind="events">Events <span></span></button>
            <button data-kind="stories">Stories <span></span></button>
            <button data-kind="photos">Photos <span></span></button>
          </div>
          <div class="weekly-filter">
            <input class="filter-input" type="search" placeholder="Search events" id="nl-search" aria-label="Search available items">
            <label><input type="checkbox" id="nl-only"> Selected only</label>
          </div>
          <p class="review-hint" id="nl-photo-hint" hidden></p>
          <div id="nl-options"></div>
          <div class="review-line">
            <span id="nl-totals"></span>
            <button class="text-btn" id="nl-clear">Clear events</button>
          </div>
          <button class="text-btn" hidden id="btn-nl-generate">Draft subject and note with Parallel</button>
        </details>
      </div>
      <div class="weekly-output">
        <div class="desk-tools">
          <label for="nl-mode">Preview</label>
          <select class="filter-input" id="nl-mode">
            <option value="preview">Email</option>
            <option value="html">HTML source</option>
            <option value="markdown">Markdown</option>
            <option value="plainText">Plain text</option>
          </select>
          <button class="btn" id="nl-copy">Copy HTML</button>
        </div>
        <iframe id="nl-preview-iframe" class="nl-preview-frame" sandbox="allow-same-origin" title="Weekly email preview"></iframe>
        <pre id="nl-source-pre" tabindex="0" hidden></pre>
        <div class="review-line">
          <button class="text-btn" id="btn-nl-publish">Mark published</button>
          <span>Mark published before sending so the photo links work. No email is sent here.</span>
        </div>
      </div>
    </div>
    <div role="status" id="nl-toast" class="desk-feedback"></div>
  </section>`;

// The editor keeps three independent sets. Sending [] explicitly must preserve
// a cleared section, even after loading another week or re-rendering a filter.
export const WEEKLY_SCRIPT = String.raw`
function weeklyEditor() {
  const subject = byId('nl-subject'), note = byId('nl-intro'), week = byId('nl-week-input');
  const linkedWeek = new URLSearchParams(window.location.search).get('weekId');
  if (linkedWeek && /^[1-9]\d{3}-W(?:0[1-9]|[1-4]\d|5[0-3])$/.test(linkedWeek)) week.value = linkedWeek;
  const mode = byId('nl-mode'), frame = byId('nl-preview-iframe'), code = byId('nl-source-pre');
  const notice = byId('nl-toast'), copy = byId('nl-copy'), choices = byId('nl-options');
  const search = byId('nl-search'), only = byId('nl-only'), groups = byId('nl-groups');
  const save = byId('btn-nl-save'), published = byId('btn-nl-publish'), ai = byId('btn-nl-generate');
  const fields = {stories:'includedStoryIds',photos:'includedPhotoIds',events:'includedEventIds'};
  let data, preview, version = 0, timer, dirty = false, stale = true, category = 'events';
  const checked = { stories:new Set(), photos:new Set(), events:new Set() };
  const shortDate = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', {month:'short',day:'numeric',timeZone:'UTC'});
  const agenda = byId('nl-summary'), restore = byId('nl-restore');
  function renderAgenda() {
    const picked = data.events.filter(e => checked.events.has(e.id));
    const suggested = data.suggestedEventIds;
    const automatic = suggested.length === picked.length && suggested.every(id => checked.events.has(id));
    restore.hidden = automatic || !suggested.length;
    const extras = [checked.stories.size && (checked.stories.size + (checked.stories.size === 1 ? ' story' : ' stories')),
      checked.photos.size && (checked.photos.size + (checked.photos.size === 1 ? ' photo' : ' photos'))].filter(Boolean);
    const summary = !picked.length ? (suggested.length ? 'No events selected.' : 'No suggested events left this week.') :
      (automatic ? 'From the town calendar' : 'Your selection');
    agenda.innerHTML = '<p>' + [summary,...extras].join(' · ') +
      (!picked.length && !suggested.length ? ' <button class="text-btn" data-next>Try next week →</button>' : '') + '</p>' +
      picked.map(e => '<div><time datetime="' + esc(e.date) + '">' + shortDate(e.date) + '</time>' +
        '<span><strong>' + esc(e.displayTitle || e.title) + '</strong><small>' + esc([e.time,e.location?.split(',')[0]].filter(Boolean).join(' · ')) +
        '</small></span><button class="text-btn" data-remove="' + esc(e.id) +
        '" aria-label="Remove ' + esc(e.title) + ' from this email" title="Remove from email">×</button></div>').join('');
  }
  function renderCounts() {
    renderAgenda();
    const kind = category;
    byId('nl-choose-photos').textContent = 'Choose photos (' + data.photos.length + ')';
    groups.querySelectorAll('button').forEach(b => {
      b.setAttribute('aria-pressed',String(b.dataset.kind === kind));
      const key = b.dataset.kind;
      b.querySelector('span').textContent = checked[key].size + ' of ' + data[key].length;
    });
    const count = checked[kind].size;
    byId('nl-totals').textContent = count + ' of ' + data[kind].length + ' ' + kind + ' selected';
    byId('nl-clear').textContent = 'Clear ' + kind;
    byId('nl-clear').disabled = !count;
  }
  const photoDate = new Intl.DateTimeFormat('en-US', {month:'short', day:'numeric', year:'numeric', timeZone:'America/New_York'});
  function renderChoices() {
    renderCounts();
    const kind = category;
    const names = {stories:'Stories', photos:'Photos', events:'Events'};
    const query = search.value.trim().toLowerCase();
    search.placeholder = kind === 'photos' ? 'Search Instagram accounts or photos' : 'Search ' + kind;
    const hint = byId('nl-photo-hint');
    hint.hidden = kind !== 'photos';
    hint.textContent = data.photoWarning || 'Choose Instagram photos independently of stories. The newest photos appear first.';
    choices.dataset.mode = kind;
    choices.setAttribute('aria-label',names[kind]);
    const items = data[kind].filter(item => (!only.checked || checked[kind].has(item.id)) &&
      [item.title,item.source,item.location,item.summary,item.handle && '@' + item.handle,item.alt].join(' ').toLowerCase().includes(query));
    choices.innerHTML = items.map(item => {
      const selected = checked[kind].has(item.id);
      const checkbox = '<input type="checkbox" value="' + esc(item.id) + '" ' + (selected?'checked':'') + '>';
      if (kind === 'photos') {
        return '<label class="photo-option">' + checkbox + '<img loading="lazy" alt="' + esc(item.alt) +
          '" src="' + deskImage('/api/dispatch/editorial/photo/' + encodeURIComponent(item.id)) + '">' +
          '<span>@' + esc(item.handle) +
          (item.publishedAt ? ' · ' + photoDate.format(new Date(item.publishedAt)) : '') + '</span></label>';
      }
      const line = kind === 'events' ? [shortDate(item.date),item.time,item.location].filter(Boolean).join(' · ') :
        [(item.status === 'promoted' ? 'Promoted' : ''),item.source,
          item.publishedAt ? shortDate(item.publishedAt.slice(0,10)) : ''].filter(Boolean).join(' · ');
      return '<label class="weekly-option">' + checkbox + '<span><strong>' + esc(item.displayTitle || item.title) +
        '</strong><small>' + esc(line) + '</small></span></label>';
    }).join('') || '<div class="desk-empty">' + (only.checked || query ? 'No matches.' :
      kind === 'events' ? 'No approved events this week.' : 'No eligible ' + kind + ' available.') + '</div>';
  }
  function renderPreview() {
    const showEmail = mode.value === 'preview';
    frame.hidden = !showEmail;
    code.hidden = showEmail;
    copy.textContent = 'Copy ' + ({preview:'HTML',html:'HTML',markdown:'Markdown',plainText:'text'})[mode.value];
    copy.disabled = !preview;
    if (showEmail) {
      // Only the signed-in preview uses the private rendition. The copied
      // HTML and plain-text links keep the public Cornwall Market origin.
      let photoIndex = 0;
      const html = (preview?.html || '').replace(/src="https:\/\/cornwallmarket\.com\/whats-on\?photo=([a-f0-9]{64})"/g,
        (_, digest) => {
          const id = preview.status === 'published' ? digest : preview.includedPhotoIds[photoIndex++];
          return 'src="' + deskImage('/api/dispatch/editorial/photo/' + id) + '"';
        });
      if (frame.srcdoc !== html) frame.srcdoc = html;
    } else code.textContent = preview?.[mode.value] || '';
  }
  function payload(action) {
    const body = {weekId:data.weekId,action,subject:subject.value.replace(/[\r\n]+/g,' '),introNote:note.value};
    for (const [kind,key] of Object.entries(fields)) body[key] = Array.from(checked[kind]);
    return body;
  }
  function lock(state) {
    byId('weekly-layout').inert = state;
    save.disabled = state;
    week.disabled = state;
  }
  function setStatus(value) {
    byId('nl-status-badge').textContent = value;
    published.disabled = value === 'published' || !data?.draft || dirty;
  }
  async function submit(action) {
    clearTimeout(timer);
    const seq = ++version;
    const writing = action !== 'preview';
    const body = payload(action);
    if (action === 'generate') {
      body.subject = '';
      body.introNote = '';
    }
    if (writing) { lock(true); notice.textContent = action === 'generate' ? 'Drafting…' : 'Saving…'; }
    try {
      const result = await deskRequest('/api/newsletter',body);
      if (seq !== version) return;
      preview = result.draft;
      if (writing) {
        subject.value = preview.subject;
        note.value = preview.introNote;
        data.draft = preview;
        dirty = false;
        setStatus(preview.status);
        notice.textContent = action === 'publish' ? 'Marked published. No email sent.' : 'Draft saved.';
        setTimeout(() => { if (version === seq) notice.textContent=''; },2800);
      }
      renderPreview();
    } catch (e) {
      if (seq !== version) return;
      notice.textContent = e.message;
      preview = undefined;
      renderPreview();
    } finally { if (writing) lock(false); }
  }
  function edit() {
    dirty = true;
    setStatus('Unsaved');
    notice.textContent = '';
    preview = undefined;
    copy.disabled = true;
    clearTimeout(timer);
    ++version;
    timer = setTimeout(() => submit('preview'),260);
  }
  async function load() {
    if (data && !stale && data.weekId === week.value) return;
    const retain = data && dirty && week.value === data.weekId;
    if (dirty && !retain && !confirm('Discard unsaved changes to this email?')) {
      week.value = data.weekId;
      return;
    }
    clearTimeout(timer);
    const seq = ++version;
    const url = '/api/newsletter' + (week.value ? '?weekId=' + encodeURIComponent(week.value) : '');
    notice.textContent = 'Loading week…';
    lock(true);
    try {
      const next = await deskRequest(url);
      if (seq !== version) return;
      const draft = retain ? payload('preview') : next.draft;
      data = next;
      week.value = data.weekId;
      stale = false;
      dirty = Boolean(retain);
      ai.hidden = !data.canGenerate;
      byId('nl-dates').textContent = shortDate(data.weekStartIso) + ' – ' + shortDate(data.weekEndIso);
      subject.value = draft?.subject ?? next.suggestedSubject;
      note.value = draft?.introNote || '';
      setStatus(dirty ? 'Unsaved' : draft?.status || 'draft');
      let removed = retain ? 0 : (next.removedCount || 0);
      for (const [kind,key] of Object.entries(fields)) {
        const ids = draft?.[key] ?? (kind === 'events' ? next.suggestedEventIds : []);
        const allowed = new Set(data[kind].map(i=>i.id));
        checked[kind] = new Set(ids.filter(id => allowed.has(id)));
        removed += ids.length - checked[kind].size;
      }
      if (!retain) {
        category = 'events';
        byId('nl-extras').open = false;
      }
      only.checked = false;
      search.value = '';
      choices.scrollTop = 0;
      renderChoices();
      preview = undefined;
      renderPreview();
      if (removed) { dirty = true; setStatus('Unsaved'); }
      notice.textContent = removed ? 'Removed unavailable items. Review and save the updated draft.' : '';
      if (!dirty && draft?.status === 'published') {
        preview = draft;
        renderPreview();
      } else await submit('preview');
    } catch(e) {
      if (seq !== version) return;
      notice.textContent = e.message;
      if (data) week.value = data.weekId;
    } finally {
      lock(!data);
      week.disabled = false;
    }
  }
  agenda.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button || !data) return;
    if (button.hasAttribute('data-next')) {
      week.value = data.nextWeekId;
      load();
    } else if (button.dataset.remove) {
      checked.events.delete(button.dataset.remove);
      renderChoices();
      edit();
    }
  });
  restore.onclick = () => {
    checked.events = new Set(data.suggestedEventIds);
    renderChoices();
    edit();
  };
  function selectGroup(kind) {
    category = kind;
    search.value = '';
    only.checked = false;
    choices.scrollTop = 0;
    renderChoices();
  }
  byId('nl-choose-photos').onclick = () => {
    if (!data) return;
    byId('nl-extras').open = true;
    selectGroup('photos');
    groups.querySelector('[data-kind="photos"]').focus();
  };
  groups.addEventListener('click',e => {
    const b = e.target.closest('button');
    if (b && data) selectGroup(b.dataset.kind);
  });
  choices.addEventListener('change',e => {
    const box = e.target;
    if (box.checked) checked[category].add(box.value); else checked[category].delete(box.value);
    // Keep the signed-in thumbnail elements and keyboard focus when checking
    // a box. Replacing the grid would download each private image again.
    if (only.checked) renderChoices();
    else renderCounts();
    edit();
  });
  byId('nl-clear').onclick = () => { checked[category].clear(); renderChoices(); edit(); };
  search.addEventListener('input',renderChoices);
  only.addEventListener('change',renderChoices);
  mode.addEventListener('change',renderPreview);
  subject.addEventListener('input',edit);
  subject.addEventListener('keydown',e=>{ if (e.key === 'Enter') { e.preventDefault(); note.focus(); } });
  note.addEventListener('input',edit);
  week.addEventListener('change',load);
  save.onclick = () => submit('update');
  published.onclick = () => { if (confirm('Mark this edition as published and keep the selected photo links available? No email will be sent.')) submit('publish'); };
  ai.onclick = () => {
    if ((!subject.value && !note.value) || confirm('Replace the subject and opening note and save this draft?')) submit('generate');
  };
  copy.onclick = async () => {
    if (!preview) return;
    try {
      await navigator.clipboard.writeText(preview[mode.value === 'preview' ? 'html' : mode.value]);
      notice.textContent = 'Copied to clipboard.';
      setTimeout(()=>{ if(notice.textContent === 'Copied to clipboard.') notice.textContent=''; },2200);
    } catch { notice.textContent = 'Clipboard access failed. Select and copy the source text instead.'; }
  };
  window.addEventListener('beforeunload',e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  lock(true);
  return {load,invalidate(){stale = true;}};
}
`;
