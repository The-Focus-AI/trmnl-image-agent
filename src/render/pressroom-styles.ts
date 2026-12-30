import { PAPER_TYPE } from './notebook.js';

export const PRESSROOM_STYLES = `
  ${PAPER_TYPE}
  :root {
    --serif: Georgia, 'Times New Roman', serif;
    --ledger-card: var(--print);
    --ledger-surface: #e2dfd4;
    --ledger-accent-soft: #e9ecfb;
    --ledger-accent-hover: #10267e;
    --measure: min(1280px, 92vw);
    --hairline: #d6d2c6;
    accent-color: var(--accent);
  }
  [hidden] { display:none !important }
  :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px }
  :is(button, input, select, textarea) { font: inherit; color:inherit }
  button:disabled { opacity:.48; cursor:default }
  .topbar, .container { padding:0; width:var(--measure); max-width:none; margin:auto }
  .container { padding-bottom:46px }
  .topbar { position:relative; gap:18px; padding:23px 0; border-bottom:2px solid; background:none }
  .brand { gap:20px }
  .brand-title { font:500 27px/1.35 var(--serif); padding-left:20px; border-left:1px solid var(--border) }
  .desk-logo { display:block; width:157px; color:var(--ink) }
  .desk-logo svg { display:block; width:100% }
  .nav-actions { gap:20px }
  .nav-actions .nav-link { padding:8px 0; font-weight:600; background:none; border:0; font-size:14px }
  .nav-link:hover { color:var(--accent) }
  .press-tools > div { right:0; left:auto; background:var(--print); padding:12px 22px; gap:0; box-shadow:0 6px 24px #1e16191a }
  .admin-tabs { gap:clamp(12px,3.2vw,44px); border-bottom:1px solid var(--border); margin-bottom:28px }
  .admin-tab-btn { padding:14px 0; margin:0 0 -1px; font-size:15px }
  .admin-tab-btn:last-child { margin-left:auto }
  .admin-tab-btn.active { box-shadow:inset 0 -1px var(--accent) }
  .desk-head,.desk-tools,.review-line,.decision-actions,.weekly-filter {
    display:flex; align-items:center; flex-wrap:wrap; gap:10px;
  }
  .desk-head,.review-line { justify-content:space-between }
  .desk-head { margin-bottom:20px }
  .desk-head h1, :is(#tab-calendar,#tab-instagram,#tab-sources) .section-title {
    font:700 clamp(30px,3.1vw,42px)/1.08 var(--serif); letter-spacing:-.045em; margin:0
  }
  .desk-tools .filter-input, #src-policy { width:auto; min-width:0 }
  .desk-tools input[type=search] { width:clamp(220px,22vw,320px) }
  .filter-input, .feed-policy, .form-field :is(input,select,textarea) {
    color:var(--ink); background:var(--print); border-radius:4px; border:1px solid var(--border); padding:9px 12px;
  }
  select.filter-input,.feed-policy { cursor:pointer }
  .btn, .pill-btn, .btn-sm { font-size:13px; padding:9px 14px; line-height:1.4; font-weight:600; border-radius:4px }
  .btn-sm { font-size:12px; padding:6px 9px }
  .btn-primary:not(:disabled):hover { color:white; background:var(--ledger-accent-hover) }
  .text-btn { background:none; padding:4px 0; border:0; font:600 13px/1.4 var(--sans); color:var(--accent); cursor:pointer }
  .text-btn:hover:not(:disabled) { text-decoration:underline; text-underline-offset:3px }
  .desk-empty { color:var(--muted); padding:32px 16px; font-size:14px }
  .desk-feedback:not(:empty) {
    padding:12px 18px; background:var(--ink); color:#fff; z-index:36; position:fixed; bottom:22px;
    right:4vw; width:fit-content; max-width:min(92vw,400px); font-size:14px; pointer-events:none; border-radius:4px;
  }
  #today-view .desk-tools { gap:22px }
  #today-review { background:transparent; border:1px solid #b6864a; color:#723c0c }
  #today-review::before { content:''; display:inline-block; width:7px; height:7px; border-radius:50%; margin-right:8px; vertical-align:1px; background:#a1610b }
  #today-review:hover { background:var(--warn-bg) }
  .today-paper { display:grid; grid-template-columns:minmax(0,2.15fr) minmax(280px,1fr); gap:clamp(24px,3vw,54px); overflow-wrap:anywhere }
  .today-paper h2 { margin:0; font:700 26px/1.1 var(--serif); color:var(--ink); letter-spacing:-.035em }
  .today-paper h2 a,.today-event { text-decoration:none; color:var(--ink) }
  .today-paper h2 a:hover,.today-event:hover strong { color:var(--accent); text-decoration:underline; text-underline-offset:4px }
  .today-events, #today-stories { border-top:2px solid }
  .today-events > .review-line { padding:18px 0 14px }
  .today-event { display:flex; gap:20px; align-items:flex-start; padding:16px 0; border-top:1px solid var(--border) }
  .today-event time { min-width:42px; text-align:center; color:var(--accent); font:700 13px/1.1 var(--mono); text-transform:uppercase }
  .today-event time b { display:block; font:700 30px/1.05 var(--serif); letter-spacing:-.04em }
  .today-event strong { font:700 19px/1.15 var(--serif); letter-spacing:-.015em }
  .today-event span span { display:block; color:var(--muted); font-size:13px; line-height:1.45; margin-top:5px }
  .today-photo { display:block; overflow:hidden }
  .today-photo img { display:block; width:100%; height:100%; object-fit:cover }
  .today-copy { min-width:0 }
  .today-copy > span { display:block; margin-bottom:10px; color:var(--muted); font-size:13px }
  .today-copy .text-btn { margin-top:8px }
  #review-article .desk-tools { gap:6px 18px; margin-bottom:6px }
  #today-stories .today-copy > .desk-tools { gap:0 16px }
  #headline-editor { min-width:0; margin:12px 0; gap:8px }
  #headline-editor textarea {
    width:100%; field-sizing:content; min-height:4em; resize:vertical; font:700 20px/1.2 var(--serif); letter-spacing:-.015em;
    background:var(--print); border-color:var(--accent);
  }
  #headline-editor .desk-tools { gap:8px 12px }
  #headline-editor .text-btn { margin:0 }
  #headline-error, #story-error { font-size:14px; color:var(--alert) }
  #headline-error:empty, #story-error:empty { display:none }
  #story-dialog {
    margin:auto; width:min(640px,calc(100% - 24px)); max-height:calc(100dvh - 32px); padding:clamp(16px,4vw,26px);
    color:var(--ink); background:var(--paper); overscroll-behavior:contain; overflow-wrap:anywhere;
  }
  #story-dialog::backdrop { background:rgba(30,22,25,.56) }
  #story-heading { margin:10px 0 20px; font:700 clamp(23px,4vw,30px)/1.1 var(--serif); letter-spacing:-.025em }
  #story-editor .form-field { gap:7px; margin:0 0 14px }
  #story-editor label { color:var(--ink); font-size:15px }
  #story-editor label span,#story-help { color:var(--muted); font:400 13px/1.4 var(--sans) }
  #story-editor textarea { width:100%; resize:vertical; font:16px/1.4 var(--sans); padding:10px 12px }
  #story-editor #story-body { height:clamp(144px,26dvh,300px) }
  #story-editor .review-hint { line-height:1.45; margin-bottom:16px }
  #story-restore { margin-left:auto }
  .today-lead,.today-empty { padding:22px 0 }
  .today-lead { display:flex; gap:clamp(15px,2vw,32px); align-items:center }
  .today-lead .today-photo { flex:0 0 41%; aspect-ratio:1 }
  .today-lead h2 { font-size:clamp(30px,3vw,42px); line-height:1.04 }
  .today-lead p,.today-empty p { font:18px/1.45 var(--serif); margin:14px 0 0 }
  .town-stories { border-top:1px solid var(--ink); padding:17px 0 24px }
  .town-stories > div { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:22px; margin-top:18px }
  .today-brief h2 { font-size:21px }
  .today-brief .today-photo { aspect-ratio:1.57; margin-bottom:12px }
  .today-brief .today-copy > span { margin-bottom:6px }
  #back-today { margin-bottom:12px }
  #story-desk .review-layout { --list-height:max(465px,calc(100dvh - 362px)) }
  #story-desk:has(#review-filters[hidden]) .review-layout { --list-height:max(465px,calc(100dvh - 312px)) }
  @media(max-width:970px) {
    .today-lead { display:block }
    .today-lead .today-photo { aspect-ratio:1.8; margin:0 0 18px }
    .town-stories > div { grid-template-columns:1fr }
    .today-brief { display:flex; gap:14px }
    .today-brief .today-photo { flex:0 0 30%; aspect-ratio:1; align-self:flex-start }
  }
  @media(max-width:760px) {
    .today-paper { display:flex; flex-direction:column; gap:0 }
    #today-stories { display:contents }
    .today-lead,.today-empty { border-top:2px solid; padding:18px 0 }
    .today-lead .today-photo { aspect-ratio:1.5 }
    .today-events { order:1 }
    .town-stories { order:2 }
  }
  .review-filters { display:flex; gap:6px; flex-wrap:wrap; margin:0 0 18px }
  .review-filters button {
    background:none; border:1px solid var(--border); border-radius:4px;
    padding:7px 12px; font:600 13px/1.35 var(--sans); cursor:pointer;
  }
  .review-filters button span { margin-left:5px; font-weight:500; font-variant-numeric:tabular-nums; opacity:.78 }
  .review-filters button:hover { border-color:var(--ink) }
  .review-filters button[aria-pressed=true] { background:var(--ink); color:var(--print); border-color:var(--ink) }
  .review-layout,.weekly-layout { display:grid; gap:clamp(20px,2.8vw,42px); grid-template-columns:minmax(0,1fr) minmax(0,1.1fr); align-items:start }
  .review-layout { --list-height:max(510px,calc(100dvh - 354px)); border-top:2px solid var(--ink); gap:0; background:var(--print); border-bottom:1px solid var(--border) }
  #review-list { max-height:var(--list-height); overflow:auto; overscroll-behavior:contain; border-right:1px solid var(--border) }
  #review-list [data-more] { display:block; margin:12px auto }
  .review-item {
    display:flex; text-align:left; gap:16px; align-items:center; width:100%; padding:16px 20px;
    background:none; border:0; border-bottom:1px solid var(--hairline); cursor:pointer; outline-offset:-3px;
  }
  .review-item:hover { background:#f4f2ea }
  .review-item[aria-pressed=true] { box-shadow:inset 4px 0 var(--accent); background:var(--accent-bg) }
  .review-item img { width:72px; height:72px; object-fit:cover; flex-shrink:0 }
  .story-blurb { flex:auto; min-width:0; overflow-wrap:anywhere }
  .review-line { font-size:13px; color:var(--muted); line-height:1.5; gap:6px }
  .review-line a,#src-table-body a { color:var(--accent); font-weight:600; text-underline-offset:3px }
  .desk-label {
    color:var(--ink); font:bold 12px/1.3 var(--mono); letter-spacing:.025em; text-transform:uppercase;
    display:inline-flex; align-items:center; gap:6px;
  }
  .desk-label:before { content:''; width:7px; height:7px; border-radius:50%; background:currentColor }
  .desk-label[data-status=eligible],.desk-label[data-status=dismissed] { color:var(--muted) }
  .desk-label[data-status=promoted],#nl-status-badge { color:var(--accent) }
  .desk-label[data-status=pending], .desk-label[data-status=held] { color:#905100 }
  .story-blurb strong { font:700 clamp(18px,1.5vw,21px)/1.17 var(--serif); letter-spacing:-.018em; display:block; margin-top:6px }
  #review-article { max-height:var(--list-height); overflow:auto; padding:clamp(20px,2.4vw,36px); overflow-wrap:anywhere }
  #review-article:empty { display:none }
  #review-article h2 { font:700 clamp(26px,2.5vw,36px)/1.06 var(--serif); margin:14px 0 10px; letter-spacing:-.035em }
  #review-article figure { position:relative; margin:18px auto 12px; text-align:right }
  #review-article img { display:block; width:100%; height:clamp(150px,22vh,240px); object-fit:contain; background:#eeece3 }
  #review-article figcaption { font:12px var(--mono); color:var(--muted); margin-top:5px }
  .story-summary { font:18px/1.42 var(--serif); margin:14px 0 18px }
  .story-paragraph { font:16px/1.5 var(--sans); max-width:65ch; margin:0 0 14px }
  .review-hint { color:var(--muted); font-size:13px; margin:12px 0 }
  .decision-actions .relevance { display:flex; flex:0 0 100%; align-items:center; gap:8px; padding:8px 10px; margin:0; font-size:13px; font-weight:600; background:var(--warn-bg) }
  .decision-actions { position:sticky; bottom:0; padding:12px 0; background:var(--card); border-top:1px solid var(--hairline); box-shadow:0 24px var(--card) }
  .decision-actions .text-btn { margin-left:auto }
  @media(min-width:761px) {
    #review-article:not(:empty) { display:flex; flex-direction:column; height:var(--list-height); padding-bottom:6px; overflow:visible }
    .review-body { min-height:0; overflow:auto; overscroll-behavior:contain }
    .decision-actions { flex-shrink:0; margin-top:auto; position:static; box-shadow:none }
  }
  .review-back { display:none }
  #review-article:focus { outline-offset:-2px }
  .weekly-compose,.weekly-output { min-width:0; border-top:2px solid var(--ink); padding-top:16px }
  .weekly-compose > .review-line:first-child { margin-bottom:14px; font:700 14px var(--mono); color:var(--ink) }
  .weekly-compose .form-field { margin-bottom:12px }
  .weekly-compose .form-field label { color:var(--ink) }
  .weekly-compose textarea { resize:vertical; line-height:1.45; field-sizing:content; max-height:220px }
  .weekly-compose label[for=nl-intro],.nl-agenda-heading h2 { color:var(--ink); font:700 24px/1.15 var(--serif); letter-spacing:-.03em; margin:0 }
  .weekly-compose #nl-intro { font:18px/1.4 var(--serif); padding:14px 16px; min-height:120px; margin-top:6px }
  .weekly-compose .nl-subject-line { display:flex; flex-direction:row; align-items:center; gap:16px; margin:0 0 24px }
  .nl-subject-line label { font-size:13px; margin:0 }
  #nl-subject { flex:1; font-size:14px; min-width:0; resize:none }
  .nl-agenda-heading { border-top:1px solid var(--border); padding-top:18px }
  #nl-summary { font-size:13px; line-height:1.4; overflow-wrap:anywhere }
  #nl-summary p { color:var(--muted); margin:5px 0 10px }
  #nl-summary > div { display:flex; align-items:start; gap:12px; padding:12px 0; border-top:1px solid var(--border) }
  #nl-summary time { min-width:50px; margin-top:3px; color:var(--accent); font:700 13px var(--mono) }
  #nl-summary strong { display:block; font:700 17px/1.2 var(--serif); margin:0 0 3px }
  #nl-summary small { font-size:13px; color:var(--muted) }
  #nl-summary button[data-remove] { font:400 22px/1 var(--sans); padding:5px 9px; margin:-5px 0 0 auto; color:var(--muted) }
  #nl-summary button[data-remove]:hover { color:var(--ink); text-decoration:none; background:var(--ledger-surface) }
  #nl-extras { border:0; border-top:1px solid var(--border); margin:0 0 20px; background:transparent }
  #nl-extras summary { width:fit-content; padding:14px 0; cursor:pointer; color:var(--accent); font-size:14px; font-weight:600 }
  #nl-extras .review-filters { margin-top:0 }
  #btn-nl-generate { margin-top:12px }
  .weekly-compose .text-btn { align-self:flex-start }
  .weekly-compose .review-filters { margin-top:18px; margin-bottom:12px }
  .weekly-filter { flex-wrap:nowrap; gap:12px; margin-bottom:12px }
  .weekly-filter input[type=search] { flex:1; min-width:0 }
  .weekly-filter label { white-space:nowrap; font-size:13px; cursor:pointer }
  .weekly-filter label input { vertical-align:middle }
  input[type=checkbox] { accent-color:var(--accent); flex-shrink:0; cursor:pointer; width:16px; height:16px }
  #nl-options { max-height:max(265px,33vh); overflow:auto; background:var(--print); border-block:1px solid var(--border); margin-bottom:8px }
  .weekly-option { display:flex; gap:12px; padding:12px; line-height:1.3; border-bottom:1px solid var(--hairline); cursor:pointer }
  .weekly-option strong { font:700 16px/1.25 var(--serif) }
  .weekly-option small { display:block; color:var(--muted); font-size:12px; margin-top:4px }
  .weekly-option:has(:checked) { background:var(--accent-bg) }
  #nl-options[data-mode=photos] { display:grid; padding:12px; gap:12px; grid-template-columns:repeat(auto-fill,minmax(128px,1fr)) }
  #nl-options .desk-empty { grid-column:1/-1 }
  .photo-option { cursor:pointer; position:relative; min-width:0; color:var(--muted); font-size:12px; overflow-wrap:anywhere }
  .photo-option img { aspect-ratio:4/3; width:100%; display:block; object-fit:cover; margin-bottom:6px }
  .photo-option input { position:absolute; top:4px; left:4px; width:20px; height:20px }
  .photo-option:has(:checked) img { outline:3px solid var(--accent) }
  .weekly-output .desk-tools { margin-bottom:15px; font-size:13px; font-weight:600 }
  #nl-copy { margin-left:auto }
  .nl-preview-frame,#nl-source-pre { display:block; width:100%; height:max(480px,calc(100dvh - 374px)); margin:0 0 12px; border:1px solid var(--border); background:var(--print); overflow:auto }
  #nl-source-pre { white-space:pre-wrap; overflow-wrap:anywhere; color:var(--ink); padding:18px }
  #tab-instagram,#tab-calendar .section,#tab-sources .section { background:none; border:none; box-shadow:none }
  :is(#tab-instagram,#tab-calendar,#tab-sources) .section-header { padding:0 0 18px; background:none; border:0 }
  :is(#tab-instagram,#tab-calendar,#tab-sources) .section-body { padding:0; min-width:0 }
  .section-title .badge { letter-spacing:normal }
  .feed-guidance,.feed-notes { font-size:13px; line-height:1.5; color:var(--muted) }
  .feed-guidance strong { color:var(--ink) }
  .feed-policy { font-size:13px; max-width:100%; padding:7px }
  .feed-policy:has(option[value=regional]:checked) { color:var(--accent); font-weight:700; border-color:var(--accent) }
  #tab-sources table,#tab-calendar table { background:var(--print); border-top:2px solid }
  #src-table-body td:first-child { width:26%; overflow-wrap:anywhere }
  #src-table-body td:nth-child(2) { width:24% }
  #tab-sources #src-search { flex:1; min-width:160px }
  @media(max-width:940px) {
    .admin-tabs { gap:18px }
    .admin-tab-btn { font-size:14px }
    .review-item { gap:10px; padding:13px 14px }
    .review-item img { width:54px; height:64px }
    .weekly-layout { grid-template-columns:minmax(0,1fr) minmax(0,1fr) }
  }
  @media(max-width:760px) {
    .topbar { padding:15px 0; gap:10px; align-items:center }
    .brand { gap:12px }
    .brand-title { padding-left:12px; font-size:21px }
    .desk-logo { width:126px }
    .nav-actions { gap:16px }
    .nav-actions .nav-link { font-size:13px; padding:4px 0 }
    .admin-tabs { gap:0 12px; margin-bottom:20px }
    .admin-tab-btn { font-size:13px; padding:10px 0 }
    .admin-tab-btn:last-child { margin-left:0 }
    .admin-tabs:has([data-tab="review"]) { flex-wrap:nowrap; justify-content:space-between; gap:6px }
    .admin-tab-btn[data-tab=instagram] span { display:none }
    @media(max-width:370px) {
      .admin-tabs:has([data-tab="review"]) { flex-wrap:wrap; justify-content:flex-start; gap:0 14px }
    }
    .desk-head { gap:15px; margin-bottom:16px }
    .desk-head .desk-tools { width:100% }
    .desk-head .desk-tools input { flex:1; min-width:0; width:0 }
    .desk-tools .filter-input { font-size:13px; padding:9px 7px }
    .review-filters button { font-size:12px; padding:7px 8px }
    .review-filters button span { margin-left:1px }
    .review-layout,.weekly-layout { grid-template-columns:minmax(0,1fr) }
    #review-list { border:0; max-height:none }
    .review-back { display:block; margin-bottom:18px }
    #review-article { padding:18px; max-height:none; overflow:visible }
    #review-article img { height:auto; max-height:350px }
    .review-layout:not(.inspecting) #review-article,.review-layout.inspecting #review-list { display:none }
    .decision-actions { box-shadow:none; gap:6px; justify-content:flex-start }
    .decision-actions .btn { padding-inline:10px }
    .weekly-output .desk-tools { gap:5px }
    #nl-copy { padding-inline:8px }
    #tab-sources .table-scroll { overflow:visible }
    #tab-sources table,#tab-sources tbody,#tab-sources tr,#tab-sources td { display:block; min-width:0; width:100% !important }
    #tab-sources thead { display:none }
    #src-table-body tr { border-bottom:1px solid var(--border); padding:10px 14px }
    #src-table-body td { padding:5px 0; border:0; white-space:normal }
    #src-table-body :is(td:nth-child(3),td:nth-child(4)) { display:flex; align-items:center; gap:12px; flex-wrap:wrap }
    #src-table-body :is(td:nth-child(3),td:nth-child(4))::before { content:attr(data-label); font-size:13px; color:var(--muted) }
  }
`;
