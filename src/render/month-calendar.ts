// The reader has a single set of approved event cards. Both calendar views
// derive their counts, filters and selected-day details from those same cards.
export const CALENDAR_CONTROLS = `
  <section class="month-panel" aria-labelledby="month-title" hidden>
    <div class="month-nav">
      <h2 id="month-title" aria-live="polite"></h2>
      <button type="button" id="month-today">Today</button>
      <button type="button" data-move="-1" aria-label="Previous month">←</button>
      <button type="button" data-move="1" aria-label="Next month">→</button>
    </div>
    <div class="week-labels" aria-hidden="true">
      <span>Sun</span><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span>
    </div>
    <div class="month-grid" role="group" aria-labelledby="month-title"></div>
    <div class="month-guide"><span>Event</span><span>Chronicle feed</span></div>
  </section>`;

// Calendar arithmetic uses whole ISO dates in the town's time zone. UTC is
// only a convenient way of rolling civil dates across months and DST changes.
export const CALENDAR_SCRIPT = String.raw`
  const calendar = document.getElementById('calendar');
  const panel = calendar.querySelector('.month-panel');
  const grid = panel.querySelector('.month-grid');
  const modes = calendar.querySelector('.calendar-modes');
  const search = document.getElementById('whats-on-search');
  const issue = document.getElementById('chronicle-only');
  const clearDay = document.getElementById('clear-day');
  const cards = [...calendar.querySelectorAll('.event-card')].map(card => ({
    card, start: card.dataset.date, end: card.dataset.endDate || card.dataset.date,
    title: card.querySelector('.event-title').textContent.trim(),
    text: card.textContent.toLowerCase(), chronicle: card.hasAttribute('data-chronicle')
  }));
  const date = iso => new Date(iso + 'T12:00:00Z');
  const iso = day => day.toISOString().slice(0, 10);
  const format = (day, options) => day.toLocaleDateString('en-US', { timeZone:'UTC', ...options });
  const monthOf = day => date(day.slice(0,7) + '-01');
  const label = day => format(day, { weekday:'short', month:'short', day:'numeric' });
  const count = n => n + (n === 1 ? ' event' : ' events');
  const overlaps = (event, start, end) => event.start <= end && event.end >= start;
  const ranges = { today:[TODAY_ISO,TODAY_ISO], weekend:[WEEKEND_START,WEEKEND_END], 'next-week':[NEXT_WEEK_START,NEXT_WEEK_END] };
  let month = null;
  let selected = '';
  let category = 'all';
  let range = 'all';
  let monthView = location.hash === '#calendar';

  function drawMonth(items, last) {
    document.getElementById('month-title').textContent = format(month, {month:'long',year:'numeric'});
    const cells = document.createDocumentFragment();
    for (let i = 0; i < month.getUTCDay(); ++i) cells.append(document.createElement('span'));
    for (let i = 1; i <= last.getUTCDate(); ++i) {
      const day = new Date(month);
      day.setUTCDate(i);
      const key = iso(day);
      const matches = items.filter(item => overlaps(item, key, key));
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.date = key;
      button.setAttribute('aria-pressed', String(selected === key));
      button.setAttribute('aria-label', label(day) + ', ' + count(matches.length));
      if (key === TODAY_ISO) button.setAttribute('aria-current', 'date');
      if (key < TODAY_ISO) button.classList.add('elapsed');
      const number = document.createElement('span');
      number.textContent = String(i);
      button.append(number);
      if (matches.length) {
        const dots = document.createElement('span');
        dots.className = 'day-dots';
        const marks = matches.slice(0,3);
        if (matches.length > 3 && !marks.some(item => item.chronicle)) {
          const other = matches.find(item => item.chronicle);
          if (other) marks[2] = other;
        }
        for (const mark of marks) {
          const dot = document.createElement('i');
          if (mark.chronicle) dot.className = 'in-issue';
          dots.append(dot);
        }
        const note = document.createElement('span');
        note.className = 'day-note';
        note.textContent = matches.length === 1 && matches[0].title.length <= 28 ? matches[0].title : count(matches.length);
        button.append(dots, note);
      }
      cells.append(button);
    }
    for (let i = last.getUTCDay(); i < 6; ++i) cells.append(document.createElement('span'));
    grid.replaceChildren(cells);
  }

  function renderCalendar() {
    calendar.classList.toggle('month-view', monthView);
    panel.hidden = !monthView;
    const query = search.value.trim().toLowerCase();
    const items = cards.filter(item => (!issue.checked || item.chronicle) &&
      (category === 'all' || item.card.dataset.category === category) && item.text.includes(query));
    // Choose a month only on entry. Arrows, Today and subsequent filters
    // must leave the reader in the month they picked, even if it is empty.
    if (!month) {
      let next = '';
      for (const {start, end} of items) {
        if (end < TODAY_ISO || !/^\d{4}-\d{2}-\d{2}$/.test(start) || !Number.isFinite(date(start).getTime())) continue;
        const day = start < TODAY_ISO ? TODAY_ISO : start;
        if (!next || day < next) next = day;
      }
      month = monthOf(next || TODAY_ISO);
    }
    const last = new Date(month);
    last.setUTCMonth(last.getUTCMonth() + 1, 0);
    const first = iso(month);
    const from = first === iso(monthOf(TODAY_ISO)) ? TODAY_ISO : first;
    const bounds = selected ? [selected,selected] : monthView ? [from,iso(last)] : ranges[range];
    const visible = new Set(items.filter(item => bounds ? overlaps(item, bounds[0], bounds[1]) :
      !/^\d{4}-\d{2}-\d{2}$/.test(item.end) || item.end >= TODAY_ISO));
    for (const item of cards) item.card.hidden = !visible.has(item);
    if (monthView) drawMonth(items,last);
    for (const button of calendar.querySelectorAll('[data-mode], [data-range], [data-cat], [data-day-iso]')) {
      const key = button.dataset;
      const active = key.mode === (monthView ? 'month' : 'list') || key.cat === category ||
        (!selected && key.range === range) || key.dayIso === selected;
      button.setAttribute('aria-pressed',String(active));
      button.classList.toggle('active',active);
      if (key.dayIso) button.querySelector('.day-chip-count').textContent =
        count(items.filter(item => overlaps(item, key.dayIso, key.dayIso)).length);
    }
    const activeFilter = category !== 'all' || issue.checked || query || range !== 'all';
    document.getElementById('filter-status').textContent = activeFilter ? count(visible.size) : '';
    document.getElementById('whats-on-count').textContent = count(visible.size);
    document.getElementById('whats-on-empty').classList.toggle('visible', !visible.size);
    document.getElementById('agenda-heading').textContent = selected ? label(date(selected))
      : monthView ? (from === TODAY_ISO ? 'From today' : format(month,{month:'long'}) + ' events') : 'Coming up';
    clearDay.hidden = !selected;
  }

  function resetDate() {
    selected = '';
    range = 'all';
    month = null;
  }
  function selectDay(key) {
    selected = selected === key ? '' : key;
    range = 'all';
    renderCalendar();
    if (monthView) grid.querySelector('[data-date="' + key + '"]')?.focus({preventScroll:true});
  }
  modes.hidden = false;
  calendar.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const key = button.dataset;
    if (key.mode) {
      monthView = key.mode === 'month';
      resetDate();
    } else if (key.move) {
      selected = '';
      month.setUTCMonth(month.getUTCMonth() + Number(key.move));
    } else if (button.id === 'month-today') {
      resetDate();
      month = monthOf(TODAY_ISO);
      selected = TODAY_ISO;
    } else if (key.date || key.dayIso) {
      return selectDay(key.date || key.dayIso);
    } else if (key.range) {
      range = key.range;
      selected = '';
    } else if (key.cat) {
      category = key.cat;
    } else if (button === clearDay) {
      selected = '';
    } else if (button.id === 'reset-filters-btn') {
      resetDate();
      monthView = false;
      category = 'all';
      search.value = '';
      issue.checked = false;
    } else return;
    renderCalendar();
  });
  search.addEventListener('input',renderCalendar);
  issue.addEventListener('change',renderCalendar);
  window.addEventListener('hashchange', () => {
    monthView = location.hash === '#calendar';
    resetDate();
    renderCalendar();
  });
  renderCalendar();
`;

export const CALENDAR_STYLES = `
  .ledger-shell:has(#calendar:target) { --sheet: 75rem; }
  #calendar:target .reader-only h1 { font-size: var(--text-section); }
  #calendar:target .reader-only h1::after { width: 114px; margin-bottom: 0; }
  .calendar-modes, .calendar-modes button, .agenda-top, .month-nav, .month-guide, .month-guide span, .chronicle-only {
    display: flex; align-items: center; gap: 8px;
  }
  .calendar-modes { border: 1px solid; gap: 0; margin-left: auto; }
  #calendar:target .calendar-modes { margin-left: 0; }
  .calendar-modes button { font-size: var(--text-sm); font-weight: 600; padding: 0 14px; min-height: 38px; }
  .calendar-modes svg { fill: none; stroke: currentColor; stroke-width: 1.6; width: 16px; }
  .chronicle-only { font-size: var(--text-sm); cursor: pointer; }
  .chronicle-only input { width: 18px; height: 18px; margin: 0; accent-color: var(--ledger-accent); }
  .month-view :is(.time-tabs,.seven-day-strip), .calendar-section:has(#filter-status:not(:empty)) .posted-events { display: none; }
  .month-view .search-input { width: 100%; }
  .month-view .calendar-layout { display: grid; grid-template-columns: minmax(0,1.8fr) minmax(0,1fr); gap: var(--gutter); }
  .month-panel { align-self: start; }
  .month-nav, .agenda-top { min-height: 52px; padding-bottom: 8px; }
  .month-nav h2 { font-size: clamp(1.25rem, 4vw, 1.85rem); margin-right: auto; }
  .month-nav button { height: 40px; min-width: 40px; font-size: 1.35rem; line-height: 1; }
  .month-nav button:hover, .month-grid button:hover { background: #203dbb12; }
  #month-today, #clear-day, .issue-credit { color: var(--ledger-accent); font-weight: 600; font-size: var(--text-sm); }
  #clear-day, #month-today { text-decoration: underline; text-underline-offset: .2em; }
  .week-labels, .month-grid { display: grid; grid-template-columns: repeat(7, minmax(0,1fr)); }
  .week-labels { border-top: 1.5px solid; text-align: center; font-weight: 700; font-size: var(--text-sm); padding-block: 6px; }
  .month-grid { border-top: 1px solid var(--ledger-rule); border-left: 1px solid var(--ledger-rule); }
  .month-grid > * { border-bottom: 1px solid var(--ledger-rule); border-right: 1px solid var(--ledger-rule); }
  .month-grid button {
    padding: 5px; min-height: 84px; background: #ffffff80;
    display: grid; align-content: start; justify-items: center;
    font: 700 1.2rem/1 var(--font-display);
  }
  .month-grid button.elapsed { background: #ffffff22; color: var(--ledger-muted); }
  .month-grid button > span:first-child { min-width: 30px; line-height: 28px; }
  .month-grid button[aria-current] > span:first-child { color: var(--ledger-accent); outline: 2px solid; border-radius: 52% 42% 49% 46%; }
  .month-grid button[aria-pressed="true"] { box-shadow: inset 0 0 0 2px var(--ledger-accent); background: #203dbb14; }
  .month-grid button:focus-visible { outline-offset: -3px; }
  .day-note { font: 600 .8125rem/1.15 var(--font-sans); text-wrap: balance; }
  .day-dots { display: flex; justify-content: center; align-items: center; height: 13px; gap: 3px; }
  .day-dots i, .month-guide span::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: var(--ledger-ink); }
  .day-dots .in-issue, .month-guide span:last-child::before { background: var(--ledger-accent); border-radius: 0; transform: rotate(45deg); }
  .month-guide { font-size: var(--text-sm); color: var(--ledger-muted); gap: 20px; margin: 10px 3px; }
  .agenda-top { justify-content: space-between; flex-wrap: wrap; }
  .agenda-top h3 { font-size: var(--text-heading); }
  .issue-credit, .empty-state button { margin-top: 8px; }
  .month-view .event-cta, .month-view .event-meta { display: none; }
  #calendar.month-view .event-card { grid-template-columns: 64px minmax(0,1fr); gap: 12px; padding-block: 16px; }
  .month-view .event-date-top { font: 700 1rem/1.25 var(--mono); text-transform: uppercase; }
  .month-view .event-title { font-size: 1.25rem; }
  @media (max-width: 990px) {
    .month-view .calendar-layout { display: block; }
    .month-panel { margin-bottom: 14px; }
  }
  @media (max-width: 680px) {
    .calendar-heading { flex-wrap: wrap; }
    .calendar-heading h2 { width: 100%; }
    .calendar-modes { margin-left: 0; }
    .calendar-modes button { padding-inline: 10px; gap: 5px; }
    .month-nav { gap: 0; }
    .month-grid button { padding: 4px 0; min-height: 50px; font-size: 1.125rem; }
    .day-note { display: none; }
    #calendar:target .calendar-filters { margin: 2px 0; }
    .calendar-filters[open] { padding-bottom: 16px; }
  }
  @media (max-width: 370px) {
    .calendar-modes svg { display: none; }
    .month-nav button { min-width: 32px; }
    .month-nav h2 { font-size: 1.12rem; }
  }
`;
