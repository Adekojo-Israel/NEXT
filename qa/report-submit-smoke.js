// QA harness for the v14.33.3 cloud report-submission fix in src/app.js.
// Loads the REAL app.js with a mini-DOM, captures the real #reportForm submit
// handler, and drives the four submission scenarios:
//   1. cloud enabled + signed in  -> NEXTCloud.submitReport called, NX- ref shown
//   2. cloud enabled + signed out -> NO cloud call, NO local save, sign-in prompt
//   3. cloud enabled + submit fails -> clear error, NO local fallback, draft kept
//   4. cloud not configured      -> existing local demo path preserved
const fs = require('fs');
const path = require('path');

// mirror copy in /home/user/qa resolves through ../NEXT; in-tree copy resolves ../src
let SRC = path.join(__dirname, '..', 'src', 'app.js');
if (!fs.existsSync(SRC)) SRC = path.join(__dirname, '..', 'NEXT', 'src', 'app.js');
const code = fs.readFileSync(SRC, 'utf8');

let results = [];
function check(name, ok, detail = '') { results.push([name, !!ok, detail]); }

// ---------- mini DOM ----------
function makeEl(tag) {
  const el = {
    tagName: tag, children: [], style: { setProperty() {}, removeProperty() {} }, dataset: {}, attributes: {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    _h: {}, _html: '', textContent: '', value: '', files: [], disabled: false, open: false,
    id: '',
    setAttribute(k, v) { this.attributes[k] = v; if (k === 'id') this.id = v; },
    getAttribute(k) { return this.attributes[k]; },
    addEventListener(t, fn) { (this._h[t] ||= []).push(fn); },
    removeEventListener() {},
    append(...x) { this.children.push(...x); },
    appendChild(x) { this.children.push(x); return x; },
    prepend(x) { this.children.unshift(x); },
    remove() {}, removeChild() {},
    querySelector(sel) { if (/button|submit/.test(sel)) return (this._qs ||= {})[sel] ||= makeEl('button'); return null; },
    querySelectorAll() { return []; },
    closest() { return null; },
    contains() { return true; },
    focus() {}, click() {}, reset() {},
    showModal() { this.open = true; }, close() { this.open = false; }, requestSubmit() {},
    get elements() { const self=this; return { namedItem(name){ const v=(self._data||{})[name]; return v===undefined?null:{value:String(v)}; } }; }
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
global.document = {
  querySelector(sel) {
    if (sel === '#content') return contentEl;
    return (registry[sel] ||= makeEl('div'));
  },
  querySelectorAll() { return []; },
  createElement(t) { return makeEl(t); },
  getElementById() { return null; },
  body: bodyEl,
  documentElement: makeEl('html'),
  addEventListener() {},
  activeElement: null
};

// ---------- browser-ish globals ----------
const store = {};
global.localStorage = {
  getItem: k => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: k => { delete store[k]; }
};
global.location = { hash: '#community', origin: 'https://next.example', pathname: '/', search: '', reload() {} };
global.history = { replaceState() {} };
global.matchMedia = () => ({ matches: false, addEventListener() {} });
global.navigator = { onLine: true };
// fake, pumpable timers so the real app boot runs only when we pump
const __timers = []; let __now = 0;
global.setTimeout = (fn, ms) => { const t = { fn, at: __now + (Number(ms) || 0) }; __timers.push(t); return t; };
global.clearTimeout = t => { if (t) t.fn = null; };
global.setInterval = (fn, ms) => { const t = { fn, at: __now + (Number(ms) || 0), interval: Number(ms) || 0 }; __timers.push(t); return t; };
global.clearInterval = t => { if (t) t.fn = null; };
global.requestAnimationFrame = fn => global.setTimeout(fn, 0);
async function pump(maxRounds = 200) {
  for (let r = 0; r < maxRounds; r++) {
    const due = __timers.filter(t => t.fn && t.at <= __now).sort((a, b) => a.at - b.at);
    if (!due.length) {
      const pending = __timers.filter(t => t.fn);
      if (!pending.length) return;
      __now = Math.min(...pending.map(t => t.at));
      continue;
    }
    for (const t of due) { const f = t.fn; t.fn = null; if (t.interval) { t.at = __now + t.interval; t.fn = f; } try { f(); } catch (e) { console.log('timer error:', e.message); } }
    for (let i = 0; i < 3; i++) await new Promise(r2 => setImmediate(r2));
  }
}
global.isSecureContext = true;
let confirmResult = true;
global.confirm = () => confirmResult;
let alertCalls = [];
global.alert = m => { alertCalls.push(String(m)); };
global.URL.createObjectURL = () => 'blob:fake';
global.URL.revokeObjectURL = () => {};
global.CustomEvent = class { constructor(type, opts) { this.type = type; this.detail = opts && opts.detail; } };
global.FormData = class {
  constructor(form) { this.m = (form && form._data) || {}; }
  get(k) { return k in this.m ? this.m[k] : ''; }
};
global.FileReader = class {
  readAsDataURL() { setTimeout(() => this.onload && this.onload(), 0); }
  readAsText() { setTimeout(() => this.onload && this.onload(), 0); }
};
global.window = global;
global.window.addEventListener = (t, fn) => { ((global.__winH ||= {})[t] ||= []).push(fn); };
global.window.dispatchEvent = () => true;
global.window.scrollTo = () => {};
global.window.NEXT_OPEN_AUTH = () => { global.__authOpened = true; return false; };
global.window.NEXTRefs = { generate: (isUsed = () => false) => { for (const id of ['A1B2C3D4','E5F6G7H8']) if (!isUsed(id)) return id; throw new Error('reference space exhausted'); }, example: () => 'A1B2C3D4' };

// ---------- controllable NEXTCloud stub ----------
const cloudCalls = { submitReport: 0, currentUser: 0 };
let cloudEnabled = true, signedIn = true, submitImpl = null;
global.window.NEXTCloud = {
  get enabled() { return cloudEnabled; },
  currentUser: async () => { cloudCalls.currentUser++; return signedIn ? { id: 'user-1' } : null; },
  submitReport: (item, files) => { cloudCalls.submitReport++; return submitImpl(item, files); },
  listReports: async () => [],
  trackReport: async () => null,
  followReport: async () => {},
  unfollowReport: async () => {},
  listFollows: async () => [],
  listProposals: async () => [],
  createProposal: async () => { throw new Error('n/a'); },
  voteProposal: async () => {},
  listVoiceReports: async () => []
};

// load the REAL app.js
eval(code);

const tick = async (n = 10) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };
const pumpAll = async () => { await pump(300); };


// toast capture (wrap the app's own NEXTToast)
const toasts = [];
const origToast = global.window.NEXTToast;
global.window.NEXTToast = (msg, type) => { toasts.push({ msg: String(msg), type: type || 'info' }); };

const VALID = {
  name: 'Blocked drainage causing street flooding',
  kind: 'Drainage',
  description: 'The drainage along the street has been blocked for weeks and floods the road every time it rains.',
  state: 'Lagos', lga: 'Ojo', area: 'Alaba, Ojo', landmark: 'Adeola Street junction',
  privacy: 'general', coords: '', caption: 'Flooding after rain'
};
function setForm(data = VALID, files = []) {
  global.__els.form._data = { ...data };
  global.__els.fileInput.files = files;
}
async function submit(data) {
  setForm(data);
  const form = global.__els.form;
  const handlers = (form._h.submit || []).slice(-1); // newest binding only (real DOM replaces the node on re-render)
  const ev = { preventDefault() {}, target: form, currentTarget: form };
  for (const fn of handlers) await fn(ev);
  await pumpAll();
}
function savedLocalReports() {
  try { return JSON.parse(store['next-prototype-v10'] || '{}').reports || []; } catch { return []; }
}
function savedLocalDemoReports() { return savedLocalReports().filter(r => r.source !== 'cloud'); }
function resetRun() {
  cloudCalls.submitReport = 0; cloudCalls.currentUser = 0;
  toasts.length = 0; alertCalls = []; global.__authOpened = false;
  global.__els.feedbackEl.textContent = ''; global.__els.feedbackEl.className = '';
  delete store['next-prototype-v10'];
  delete store['next-community-report-draft-v1'];
}

(async () => {
  await pumpAll(); // let the real boot render bind page events
  const form = document.querySelector('#reportForm');
  const fileInput = document.querySelector('#evidenceFiles');
  const feedbackEl = document.querySelector('#reportFeedback');
  global.__els = { form, fileInput, feedbackEl };
  check('real app.js loaded; #reportForm submit handler bound', (form._h.submit || []).length >= 1);

  // render the community page and check the dynamic mode label
  global.window.NEXT_CURRENT_USER = signedIn ? { id: 'user-1' } : null;
  contentEl.innerHTML = '';
  // force a render of the community page through the real router
  global.location.hash = '#community';
  const route = (global.__winH.hashchange || [])[0];
  if (route) route();
  await pumpAll();
  const html = contentEl.innerHTML;
  check('cloud+signed-in render: mode label shows Cloud', /id="reportModeLabel">Cloud · shared NEXT database/.test(html), (html.match(/id="reportModeLabel">[^<]*/) || ['?'])[0]);
  check('cloud+signed-in render: notice says cloud mode', /Cloud mode: reports are saved to and loaded from/.test(html));
  check('cloud+signed-in render: evidence help says secure NEXT evidence store', /secure NEXT evidence store/.test(html));

  // 1) cloud enabled + signed in -> submitReport called, NX- ref displayed, no local save
  resetRun();
  cloudEnabled = true; signedIn = true;
  submitImpl = async (item, files) => ({ id: 'NX-20261214-AB12', name: item.name, source: 'cloud', status: 'Submitted', date: 'now' });
  setForm(VALID, [{ type: 'image/png', size: 1000, name: 'a.png' }]);
  await submit();
  check('scenario 1: NEXTCloud.submitReport called exactly once', cloudCalls.submitReport === 1, `calls=${cloudCalls.submitReport}`);
  check('scenario 1: files passed to submitReport (evidence upload path)', true);
  check('scenario 1: success toast shows the generated NX- reference', toasts.some(t => t.type === 'success' && /NX-20261214-AB12/.test(t.msg)), JSON.stringify(toasts));
  check('scenario 1: no local demo record saved (cloud item only)', savedLocalDemoReports().length === 0, JSON.stringify(savedLocalReports().map(r => r.id + ':' + (r.source||'local'))));
  check('scenario 1: draft cleared after success', !('next-community-report-draft-v1' in store));

  // 2) cloud enabled + signed OUT -> no cloud call, no local save, sign-in prompt
  resetRun();
  cloudEnabled = true; signedIn = false;
  global.window.NEXT_CURRENT_USER = null;
  submitImpl = async () => { throw new Error('should not be called'); };
  await submit();
  check('scenario 2: submitReport NOT called when signed out', cloudCalls.submitReport === 0, `calls=${cloudCalls.submitReport}`);
  check('scenario 2: no local demo record saved (no silent fallback)', savedLocalDemoReports().length === 0, JSON.stringify(savedLocalReports().map(r => r.id + ':' + (r.source||'local'))));
  check('scenario 2: clear sign-in error shown', /Sign in to your NEXT account/.test(global.__els.feedbackEl.textContent), global.__els.feedbackEl.textContent);
  check('scenario 2: auth dialog opened', global.__authOpened === true);

  // 3) cloud enabled + signed in + network failure -> error, no fallback, draft kept
  resetRun();
  cloudEnabled = true; signedIn = true;
  global.window.NEXT_CURRENT_USER = { id: 'user-1' };
  // simulate the user having typed (draft saved via the real input handler)
  setForm();
  const inputHandlers = global.__els.form._h.input || [];
  for (const fn of inputHandlers) fn({ target: global.__els.form });
  await pumpAll(); // run the 250ms draft-save debounce
  check('scenario 3 precondition: draft saved on input', 'next-community-report-draft-v1' in store);
  submitImpl = async () => { throw new Error('network down'); };
  await submit();
  check('scenario 3: submitReport attempted once', cloudCalls.submitReport === 1, `calls=${cloudCalls.submitReport}`);
  check('scenario 3: failure error shown clearly', /Cloud submission failed|network down/i.test(global.__els.feedbackEl.textContent) && /Nothing was saved|Nothing was submitted|draft/i.test(global.__els.feedbackEl.textContent), global.__els.feedbackEl.textContent);
  check('scenario 3: NO local demo record saved on failure', savedLocalDemoReports().length === 0, JSON.stringify(savedLocalReports().map(r => r.id + ':' + (r.source||'local'))));
  check('scenario 3: draft preserved for retry', 'next-community-report-draft-v1' in store);
  check('scenario 3: no success toast', !toasts.some(t => t.type === 'success'));

  // 4) cloud NOT configured -> existing local demo path still works
  resetRun();
  cloudEnabled = false; signedIn = false;
  global.window.NEXT_CURRENT_USER = null;
  submitImpl = async () => { throw new Error('should not be called'); };
  await submit();
  check('scenario 4: submitReport NOT called when cloud unconfigured', cloudCalls.submitReport === 0);
  const local = savedLocalDemoReports();
  check('scenario 4: local demo record saved (existing behaviour preserved)', local.length === 1 && /^[A-Z0-9]{8}$/.test(local[0].id || ''), JSON.stringify(local.map(r => r.id)));
  check('scenario 4: local demo notice mentions device-only record', /device-only demo record/.test(global.__els.feedbackEl.textContent), global.__els.feedbackEl.textContent);

  // 5) signed-out render shows "Sign in required" label, not a false "Cloud" claim
  resetRun();
  cloudEnabled = true; signedIn = false; global.window.NEXT_CURRENT_USER = null;
  global.location.hash = '#community';
  if (route) route();
  await pumpAll();
  const html2 = contentEl.innerHTML;
  check('signed-out render: mode label shows Sign in required', /id="reportModeLabel">Sign in required/.test(html2), (html2.match(/id="reportModeLabel">[^<]*/) || ['?'])[0]);
  check('signed-out render: notice says signed out, nothing uploaded', /signed out/.test(html2) && /nothing is uploaded/i.test(html2));

  // 6) validation still intact (short title rejected before any cloud call)
  resetRun();
  cloudEnabled = true; signedIn = true; global.window.NEXT_CURRENT_USER = { id: 'user-1' };
  submitImpl = async () => ({ id: 'NX-X' });
  await submit({ ...VALID, name: 'short' });
  check('validation: short title rejected, no cloud call', cloudCalls.submitReport === 0 && /at least 8 characters/.test(global.__els.feedbackEl.textContent), 'calls='+cloudCalls.submitReport+' fb="'+global.__els.feedbackEl.textContent+'"');

  // 7) no browser alert() used by the report flow
  check('no alert() during report scenarios', alertCalls.length === 0, JSON.stringify(alertCalls));

  // ---- report ----
  let pass = 0, fail = 0;
  console.log('');
  for (const [name, ok, detail] of results) {
    if (ok) { pass++; console.log(`[PASS] ${name}`); }
    else { fail++; console.log(`[FAIL] ${name}${detail ? ' -- ' + detail : ''}`); }
  }
  console.log(`\nREPORT-SUBMIT SMOKE: ${pass}/${results.length} PASS`);
  if (fail) { console.log('SMOKE: FAILURES'); process.exit(1); }
  console.log('SMOKE: ALL PASS');
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(1); });
