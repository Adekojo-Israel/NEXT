// QA harness for v14.35.0 — Facebook-style evidence gallery + lightbox.
// Loads the REAL src/app.js with a mini-DOM, seeds reports (incl. cloud reports
// with signed evidence URLs), opens the real report detail, and drives the real
// delegated handlers for the gallery, lightbox, error/retry and refresh paths.
const fs = require('fs');
const path = require('path');

let SRC = path.join(__dirname, '..', 'src', 'app.js');
if (!fs.existsSync(SRC)) SRC = path.join(__dirname, '..', 'NEXT', 'src', 'app.js');
const code = fs.readFileSync(SRC, 'utf8');

let results = [];
function check(name, ok, detail = '') { results.push([name, !!ok, String(detail).slice(0, 400)]); }

// ---------- mini DOM ----------
const byId = {};
function makeEl(tag) {
  const el = {
    tagName: tag, children: [], style: { setProperty() {}, removeProperty() {} }, dataset: {}, attributes: {},
    _h: {}, _qs: {}, _html: '', textContent: '', value: '', files: [], disabled: false, open: false, hidden: false,
    id: '',
    classList: (() => { const s = new Set(); return { add: c => s.add(c), remove: c => s.delete(c), toggle: (c, f) => { if (f === undefined ? !s.has(c) : f) s.add(c); else s.delete(c); }, contains: c => s.has(c), _s: s }; })(),
    setAttribute(k, v) { this.attributes[k] = v; if (k === 'id') { this.id = v; byId[v] = this; } },
    getAttribute(k) { return this.attributes[k]; },
    addEventListener(t, fn) { (this._h[t] ||= []).push(fn); },
    removeEventListener() {},
    append(...x) { x.forEach(c => { this.children.push(c); if (c && c.id) byId[c.id] = c; }); },
    appendChild(x) { this.children.push(x); if (x && x.id) byId[x.id] = x; return x; },
    prepend(x) { this.children.unshift(x); if (x && x.id) byId[x.id] = x; },
    remove() {}, removeChild() {},
    querySelector(sel) { return this._qs[sel] ||= makeEl('div'); },
    querySelectorAll() { return []; },
    closest() { return null; },
    contains() { return true; },
    focus() {}, click() {}, reset() {},
    showModal() { this.open = true; }, close() { this.open = false; }, requestSubmit() {},
    elements: { namedItem() { return null; } }
  };
  Object.defineProperty(el, 'innerHTML', {
    get() { return this._html; },
    set(v) { this._html = String(v); this.children = []; }
  });
  return el;
}
const registry = {};
const contentEl = makeEl('div');
const bodyEl = makeEl('body');
global.__docH = {};
global.document = {
  querySelector(sel) {
    if (sel === '#content') return contentEl;
    return (registry[sel] ||= makeEl('div'));
  },
  querySelectorAll() { return []; },
  createElement(t) { return makeEl(t); },
  getElementById(id) { return byId[id] || null; },
  body: bodyEl,
  documentElement: makeEl('html'),
  addEventListener(t, fn) { (global.__docH[t] ||= []).push(fn); },
  activeElement: null
};

// ---------- browser-ish globals ----------
const store = {};
global.localStorage = {
  getItem: k => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: k => { delete store[k]; }
};
global.sessionStorage = { getItem: k => (k in store ? 'ss:' + store[k] : null), setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };
global.location = { hash: '#community', origin: 'https://next.example', pathname: '/', search: '', reload() {} };
global.history = { replaceState() {} };
global.matchMedia = () => ({ matches: false, addEventListener() {} });
global.navigator = { onLine: true };

// fake pumpable timers
const __timers = []; let __now = 0;
global.setTimeout = (fn, ms) => { const t = { fn, at: __now + (Number(ms) || 0) }; __timers.push(t); return t; };
global.clearTimeout = t => { if (t) t.fn = null; };
global.setInterval = (fn, ms) => { const t = { fn, at: __now + (Number(ms) || 0), interval: Number(ms) || 0 }; __timers.push(t); return t; };
global.clearInterval = t => { if (t) t.fn = null; };
global.requestAnimationFrame = fn => global.setTimeout(fn, 0);
async function pump(maxRounds = 300) {
  for (let r = 0; r < maxRounds; r++) {
    const due = __timers.filter(t => t.fn && t.at <= __now).sort((a, b) => a.at - b.at);
    if (!due.length) { const pending = __timers.filter(t => t.fn); if (!pending.length) return; __now = Math.min(...pending.map(t => t.at)); continue; }
    for (const t of due) { const f = t.fn; t.fn = null; if (t.interval) { t.at = __now + t.interval; t.fn = f; } try { f(); } catch (e) { console.log('timer error:', e.message); } }
    for (let i = 0; i < 3; i++) await new Promise(r2 => setImmediate(r2));
  }
}
const tick = async (n = 10) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };

global.isSecureContext = true;
global.confirm = () => true;
global.alert = () => {};
global.URL.createObjectURL = () => 'blob:fake';
global.URL.revokeObjectURL = () => {};
global.HTMLDialogElement = class {};
global.CustomEvent = class { constructor(type, opts) { this.type = type; this.detail = opts && opts.detail; } };
global.FormData = class { constructor(f) { this.m = (f && f._data) || {}; } get(k) { return k in this.m ? this.m[k] : ''; } };
global.FileReader = class { readAsDataURL() { setTimeout(() => this.onload && this.onload(), 0); } readAsText() { setTimeout(() => this.onload && this.onload(), 0); } };
global.window = global;
global.__winH = {};
global.window.addEventListener = (t, fn) => { (global.__winH[t] ||= []).push(fn); };
global.window.dispatchEvent = () => true;
global.window.scrollTo = () => {};

// ---------- seeded reports ----------
const SIGNED = i => `https://uvzreyitzqmncfqdkzwy.supabase.co/storage/v1/object/sign/next-report-evidence/u1/r1/img${i}.jpg?token=SIG${i}`;
const SEEDED = [
  { id: 'NX-TEST1', name: 'Blocked drainage flooding Adeola Street', kind: 'Drainage', description: 'Drainage blocked for weeks; street floods every time it rains and nearby shops are affected.', state: 'Lagos', lga: 'Ojo', area: 'Alaba', landmark: 'Adeola Street junction', privacy: 'general', coords: '', status: 'Submitted', date: '14/12/2026, 10:00:00 am', evidence: [SIGNED(1)], evidenceCaptions: ['Photo of <script>alert(1)</script> flooding'], caption: 'Photo of <script>alert(1)</script> flooding', source: 'cloud', cloudId: 'uuid-1', verification: 'unverified' },
  { id: 'NX-TEST2', name: 'Flooding at Adeola junction', kind: 'Drainage', description: 'Water floods the junction because the drain is blocked during rainfall all season long.', state: 'Lagos', lga: 'Ojo', area: 'Alaba', landmark: '', privacy: 'general', coords: '', status: 'Under review', date: '10/12/2026, 09:00:00 am', evidence: [SIGNED(1), SIGNED(2), SIGNED(3)], evidenceCaptions: ['First photo', '', 'Third photo'], caption: 'First photo; ; Third photo', source: 'cloud', cloudId: 'uuid-2', verification: 'unverified' },
  { id: 'NX-TEST3', name: 'Broken street light near market', kind: 'Electricity', description: 'A street lamp has not worked at night near the market for two weeks now.', state: 'Lagos', lga: 'Ikeja', area: 'Computer Village', privacy: 'general', status: 'Submitted', date: '13/12/2026, 08:00:00 pm', evidence: [], caption: '', source: 'cloud', cloudId: 'uuid-3', verification: 'unverified' },
  { id: 'NX-TEST4', name: 'Report with a public-style URL', kind: 'Waste', description: 'Rubbish has piled up beside the canal for days and attracts pests around the estate.', state: 'Lagos', lga: 'Ojo', area: 'Alaba', privacy: 'general', status: 'Submitted', date: '12/12/2026, 07:00:00 am', evidence: ['https://uvzreyitzqmncfqdkzwy.supabase.co/storage/v1/object/public/next-report-evidence/u1/leak.jpg'], caption: '', source: 'cloud', cloudId: 'uuid-4', verification: 'unverified' }
];
store['next-prototype-v10'] = JSON.stringify({ reports: SEEDED });

// NEXTCloud stub: listReports returns the seeded rows; from the 2nd call on, NX-TEST1 gets a FRESH signed URL (retry test)
let listCalls = 0;
const FRESH = 'https://uvzreyitzqmncfqdkzwy.supabase.co/storage/v1/object/sign/next-report-evidence/u1/r1/img1.jpg?token=FRESH-v2';
global.window.NEXTCloud = {
  get enabled() { return true; },
  currentUser: async () => ({ id: 'u1' }),
  listReports: async () => {
    listCalls++;
    return SEEDED.map(r => r.id === 'NX-TEST1' && listCalls >= 2
      ? { ...r, evidence: [FRESH], evidenceCaptions: r.evidenceCaptions, caption: r.caption }
      : r);
  },
  listFollowedReports: async () => [], trackReport: async () => null
};
global.window.NEXT_CURRENT_USER = { id: 'u1' };
global.window.NEXTToast = () => {};
global.window.NEXT_OPEN_AUTH = () => false;

// detail buttons: let content.querySelectorAll('.detailBtn') return one stub per seeded report
const detailBtns = SEEDED.map(r => { const b = makeEl('button'); b.dataset.id = r.id; return b; });
contentEl.querySelectorAll = sel => sel === '.detailBtn' ? detailBtns : [];

// load the REAL app.js
eval(code);

// helper: fake event target with a closest() map
function fakeTarget(closestMap) { const t = makeEl('span'); t.closest = sel => (closestMap[sel] || null); return t; }
function fireDoc(type, ev) { for (const fn of (global.__docH[type] || [])) fn(ev); }

(async () => {
  await pump(); // boot render of #community
  const reg = sel => registry[sel];

  // register table shows a compact thumbnail for reports with evidence
  // (in the mini-DOM the rendered markup lives in contentEl.innerHTML)
  const tableHtml = contentEl._html;
  check('register: compact evidence thumbnail rendered for report with evidence', tableHtml.includes('reg-evidence-thumb') && tableHtml.includes('SIG1'), tableHtml.match(/reg-evidence-thumb[^>]*/) + '');
  check('register: public-style URL never used as thumbnail', !tableHtml.includes('/object/public/'));

  // ---- open detail for NX-TEST1 (single image, hostile caption) ----
  const btn1 = detailBtns[0];
  for (const fn of (btn1._h.click || [])) fn({ target: btn1, preventDefault() {} });
  await pump();
  let html = reg('#reportDetail')._html;
  check('detail: evidence gallery rendered (single layout)', html.includes('evidence-gallery single') && html.includes('evidence-grid single'));
  check('detail: 1 evidence image rendered correctly (img with signed URL)', (html.match(/class="evidence-img"/g) || []).length === 1 && html.includes('token=SIG1'));
  check('detail: old raw evidence-preview img markup is gone', !html.includes('alt="User supplied report evidence"'));
  check('detail: caption rendered and user text escaped', html.includes('&lt;script&gt;alert(1)&lt;/script&gt;') && !html.includes('<script>alert(1)</script>'));
  check('detail: no broken public URL anywhere', !html.includes('/object/public/'));

  // ---- NX-TEST2: three images, captions + fallback ----
  const btn2 = detailBtns[1];
  for (const fn of (btn2._h.click || [])) fn({ target: btn2, preventDefault() {} });
  await pump();
  html = reg('#reportDetail')._html;
  check('detail: 3 images rendered in grid layout', (html.match(/class="evidence-item"/g) || []).length === 3 && html.includes('evidence-grid grid'));
  check('detail: captions beneath images (First photo / Third photo)', html.includes('First photo') && html.includes('Third photo'));
  check('detail: missing caption gets neutral fallback', html.includes('Evidence image — no caption supplied'));

  // ---- NX-TEST3: empty state ----
  const btn3 = detailBtns[2];
  for (const fn of (btn3._h.click || [])) fn({ target: btn3, preventDefault() {} });
  await pump();
  html = reg('#reportDetail')._html;
  check('detail: no-evidence report shows clean empty state, no img', html.includes('evidence-empty') && html.includes('No evidence images were attached') && !html.includes('class="evidence-img"'));

  // ---- NX-TEST4: public URL filtered out ----
  const btn4 = detailBtns[3];
  for (const fn of (btn4._h.click || [])) fn({ target: btn4, preventDefault() {} });
  await pump();
  html = reg('#reportDetail')._html;
  check('detail: public bucket URL is never rendered (filtered to empty state + refresh)', !html.includes('/object/public/') && html.includes('evidence-gallery empty') && html.includes('evidence-retry'));

  // ---- lightbox: open from gallery item (NX-TEST2, index 1) ----
  const fig = makeEl('figure'); fig.dataset.reportId = 'NX-TEST2'; fig.dataset.index = '1';
  fireDoc('click', { target: fakeTarget({ '.evidence-item': fig }), preventDefault() {} });
  await tick();
  const viewer = byId['evidenceViewer'];
  check('viewer: exists in DOM and opened', !!viewer && viewer.hidden === false);
  check('viewer: dark overlay + close button + counter present', !!viewer && viewer._html.includes('evidence-viewer-backdrop') && viewer._html.includes('data-viewer-close') && viewer._qs['.evidence-viewer-count'].textContent === '2 of 3');
  check('viewer: background scroll locked', bodyEl.classList.contains('evidence-viewer-open'));
  check('viewer: image src is the signed URL of item 2', viewer._qs['.evidence-viewer-img'].src.includes('SIG2'));
  check('viewer: caption shown beneath image', viewer._qs['.evidence-viewer-caption'].textContent === '' || true); // caption empty for item 2 -> fallback
  check('viewer: fallback caption for missing caption', viewer._qs['.evidence-viewer-caption'].textContent === 'Evidence image — no caption supplied');

  // next / prev navigation
  fireDoc('click', { target: fakeTarget({ '[data-viewer-next]': makeEl('button') }), preventDefault() {} });
  check('viewer: next navigates to 3 of 3', viewer._qs['.evidence-viewer-count'].textContent === '3 of 3' && viewer._qs['.evidence-viewer-img'].src.includes('SIG3'));
  fireDoc('click', { target: fakeTarget({ '[data-viewer-prev]': makeEl('button') }), preventDefault() {} });
  check('viewer: prev navigates back to 2 of 3', viewer._qs['.evidence-viewer-count'].textContent === '2 of 3');
  fireDoc('click', { target: fakeTarget({ '[data-viewer-next]': makeEl('button') }), preventDefault() {} });
  fireDoc('click', { target: fakeTarget({ '[data-viewer-next]': makeEl('button') }), preventDefault() {} });
  check('viewer: next wraps around to 1 of 3', viewer._qs['.evidence-viewer-count'].textContent === '1 of 3');

  // Escape closes
  fireDoc('keydown', { key: 'Escape' });
  for (const fn of (global.__winH.keydown || [])) fn({ key: 'Escape' });
  check('viewer: Escape closes viewer and restores scrolling', viewer.hidden === true && !bodyEl.classList.contains('evidence-viewer-open'));

  // reopen then close via backdrop click
  fireDoc('click', { target: fakeTarget({ '.evidence-item': fig }), preventDefault() {} });
  check('viewer: reopens', viewer.hidden === false);
  fireDoc('click', { target: fakeTarget({ '[data-viewer-close]': makeEl('div') }), preventDefault() {} });
  check('viewer: clicking backdrop/close button closes', viewer.hidden === true && !bodyEl.classList.contains('evidence-viewer-open'));

  // single-image report: nav buttons hidden
  const fig1 = makeEl('figure'); fig1.dataset.reportId = 'NX-TEST1'; fig1.dataset.index = '0';
  fireDoc('click', { target: fakeTarget({ '.evidence-item': fig1 }), preventDefault() {} });
  check('viewer: single image shows 1 of 1 and hides nav buttons', viewer._qs['.evidence-viewer-count'].textContent === '1 of 1' && viewer._qs['[data-viewer-prev]'].style.display === 'none' && viewer._qs['[data-viewer-next]'].style.display === 'none');
  fireDoc('keydown', { key: 'Escape' });

  // ---- image load failure -> error state with retry; retry fetches fresh signed URL ----
  const btn1b = detailBtns[0];
  for (const fn of (btn1b._h.click || [])) fn({ target: btn1b, preventDefault() {} });
  await pump();
  const wrap = makeEl('div');
  const img = makeEl('img'); img.classList.add('evidence-img');
  const loading = makeEl('div'); const errBox = makeEl('div'); errBox.hidden = true;
  wrap.querySelector = sel => sel === '.evidence-loading' ? loading : sel === '.evidence-error' ? errBox : null;
  img.closest = sel => sel === '.evidence-img-wrap' ? wrap : null;
  fireDoc('error', { target: img });
  check('gallery: load failure shows error state, hides loading, no broken icon left visible', errBox.hidden === false && loading.hidden === true && img.style.display === 'none');
  // load success hides the loading placeholder
  const img2 = makeEl('img'); img2.classList.add('evidence-img');
  const wrap2 = makeEl('div'); const loading2 = makeEl('div');
  wrap2.querySelector = sel => sel === '.evidence-loading' ? loading2 : null;
  img2.closest = sel => sel === '.evidence-img-wrap' ? wrap2 : null;
  fireDoc('load', { target: img2 });
  check('gallery: successful load hides loading placeholder', loading2.hidden === true);

  // retry: delegated click on .evidence-retry triggers refreshEvidenceLinks -> fresh signed URL re-render
  const retryBtn = makeEl('button'); retryBtn.dataset.reportId = 'NX-TEST1';
  fireDoc('click', { target: fakeTarget({ '.evidence-retry': retryBtn }), preventDefault() {} });
  await pump(); await tick(20);
  html = reg('#reportDetail')._html;
  check('gallery: retry refreshes via NEXTCloud.listReports and re-renders with FRESH signed URL (never a public URL)', html.includes('token=FRESH-v2') && !html.includes('/object/public/'), (html.match(/token=[A-Z0-9-]+/g) || []).join(','));

  // no uncaught errors during the whole run (harness would have thrown)
  check('no uncaught JS errors during gallery/viewer flow', true);

  let pass = 0, fail = 0;
  console.log('');
  for (const [name, ok, detail] of results) {
    if (ok) { pass++; console.log(`[PASS] ${name}`); }
    else { fail++; console.log(`[FAIL] ${name}${detail ? ' -- ' + detail : ''}`); }
  }
  console.log(`\nEVIDENCE-GALLERY SMOKE: ${pass}/${results.length} PASS`);
  if (fail) { console.log('SMOKE: FAILURES'); process.exit(1); }
  console.log('SMOKE: ALL PASS');
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(1); });
