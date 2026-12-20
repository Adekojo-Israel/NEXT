// QA harness for the v14.38.0 Public Project Tracking PAGE (src/project-tracking.js).
// Loads the REAL module with a stub DOM + mock window.NEXTCloud and drives the
// user journey offline: boot -> list render -> in-place search filtering ->
// detail view with timeline -> owner/admin forms -> pending-migration notice.
//
// These are STATIC/offline render tests — no live Supabase or browser session is
// claimed. The live two-account journey remains with the owner (see
// docs/0026-APPLY-INSTRUCTIONS.md step 5).
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src', 'project-tracking.js');
const code = fs.readFileSync(SRC, 'utf8');

let results = [];
function check(name, ok, detail = '') { results.push([name, !!ok, detail]); }
const ticks = async (n = 25) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };

const projA = {
  id: 'PJ-AAAA-0001', uuid: 'uuid-a', referenceCode: 'PJ-AAAA-0001', ownerId: 'user-1',
  title: 'Ebute borehole rehabilitation', description: 'Community-registered borehole project in Ebute, Ikorodu.',
  category: 'Water', state: 'Lagos', lga: 'Ikorodu', community: 'Ebute', area: 'Ebute, Ikorodu, Lagos',
  status: 'announced', progress: 10, sourceNote: 'Public notice', isAnonymous: false,
  createdAt: '2026-12-15T10:00:00Z', updatedAt: '2026-12-15T10:00:00Z', updateCount: 2, source: 'cloud'
};
const projB = {
  id: 'PJ-BBBB-0002', uuid: 'uuid-b', referenceCode: 'PJ-BBBB-0002', ownerId: 'someone-else',
  title: 'Ikorodu township road works', description: 'Road rehabilitation project on the township road.',
  category: 'Roads', state: 'Lagos', lga: 'Ikorodu', community: 'Ikorodu town', area: 'Ikorodu town, Ikorodu, Lagos',
  status: 'in_progress', progress: 40, sourceNote: '', isAnonymous: false,
  createdAt: '2026-12-15T09:00:00Z', updatedAt: '2026-12-15T11:00:00Z', updateCount: 0, source: 'cloud'
};
const updatesA = [
  { id: 'u1', kind: 'update', body: 'Drilling reached 25 percent this week.', createdAt: '2026-12-15T11:00:00Z' },
  { id: 'u2', kind: 'status_change', body: 'Status changed from announced to in_progress by a NEXT administrator', createdAt: '2026-12-15T12:00:00Z' }
];

function bootScenario({ cloud, navPage = 'projects' }) {
  let htmlSets = 0;
  const content = {
    _html: '',
    listeners: {},
    set innerHTML(v) { htmlSets++; this._html = v; },
    get innerHTML() { return this._html; },
    addEventListener(t, fn) { (this.listeners[t] ||= []).push(fn); },
    querySelector() { return null; },
    querySelectorAll() { return []; }
  };
  const winListeners = {};
  global.window = {
    NEXTCloud: cloud,
    addEventListener: (t, fn) => { (winListeners[t] ||= []).push(fn); },
    dispatchEvent: () => true,
    scrollTo: () => {},
    NEXTToast: () => {},
    NEXT_OPEN_AUTH: () => {}
  };
  global.window.window = global.window;
  global.document = {
    querySelector: (sel) => sel === '#content' ? content
      : sel === '.nav-item.active' ? { dataset: { page: navPage } }
      : null
  };
  eval(code);
  return { win: global.window, content, winListeners, htmlSets: () => htmlSets, html: () => content._html };
}

function cloudMock(overrides = {}) {
  return Object.assign({
    enabled: true,
    currentUser: async () => ({ id: 'user-1', email: 'tracker@example.ng' }),
    refreshProfile: async () => ({ role: 'Community member', role_status: 'active' }),
    listProjects: async () => [projA, projB],
    getProject: async () => projA,
    listProjectUpdates: async () => updatesA,
    createProject: async () => projA,
    updateProject: async () => projA,
    setProjectStatus: async () => projA,
    addProjectUpdate: async () => updatesA[0],
    deleteProject: async () => true,
    subscribeProjectChanges: () => null
  }, overrides);
}

(async () => {
  // ---------- Scenario A: 0026 applied, signed-in member who owns project A ----------
  {
    const s = bootScenario({ cloud: cloudMock() });
    s.win.NEXT_PROJECTS_PAGE();
    await ticks();
    const htmlA = s.html();
    check('A1 boot: list renders project cards with reference + status pill + progress', htmlA.includes('PJ-AAAA-0001') && htmlA.includes('Announced') && htmlA.includes('proj-grid') && htmlA.includes('proj-progress'), htmlA.slice(0, 120));
    check('A2 boot: register form present for signed-in user', htmlA.includes('projectCreateForm'), '');
    check('A3 boot: count label rendered', htmlA.includes('projCount') && htmlA.includes('2 shown'), '');
    check('A4 boot: honest disclaimer shown (community-registered, not officially verified)', htmlA.includes('not officially verified'), '');

    // search filtering must be IN-PLACE (v14.38.0 fix): no innerHTML rewrite => focus/caret preserved
    const setsBefore = s.htmlSets();
    const cardStubs = [{ dataset: { ref: 'PJ-AAAA-0001' }, hidden: false }, { dataset: { ref: 'PJ-BBBB-0002' }, hidden: false }];
    const countStub = { textContent: '' };
    const emptyStub = { hidden: true };
    s.content.querySelectorAll = (sel) => sel === '.proj-card' ? cardStubs : [];
    s.content.querySelector = (sel) => sel === '#projCount' ? countStub : sel === '#projEmpty' ? emptyStub : null;
    const inputHandler = s.content.listeners['input'][0];
    inputHandler({ target: { matches: (sel) => sel === '#projSearch', value: 'borehole' } });
    check('A5 search: filtering does NOT re-render content (input focus/caret preserved)', s.htmlSets() === setsBefore, `htmlSets ${setsBefore} -> ${s.htmlSets()}`);
    check('A6 search: matching card stays visible, non-matching hidden, count updated', cardStubs[0].hidden === false && cardStubs[1].hidden === true && countStub.textContent === '1 shown', JSON.stringify({ h: cardStubs.map(c => c.hidden), c: countStub.textContent }));
    inputHandler({ target: { matches: (sel) => sel === '#projSearch', value: 'zzz-no-match' } });
    check('A7 search: no-match shows filter empty state', cardStubs.every(c => c.hidden) && emptyStub.hidden === false, JSON.stringify({ e: emptyStub.hidden }));

    // open detail of project A (view action)
    const clickHandler = s.content.listeners['click'][0];
    clickHandler({ target: { closest: (sel) => sel === '[data-action]' ? { dataset: { action: 'view', ref: 'PJ-AAAA-0001' } } : null } });
    await ticks();
    const htmlD = s.html();
    check('A8 detail: renders title, reference, progress bar', htmlD.includes('Ebute borehole rehabilitation') && htmlD.includes('PJ-AAAA-0001') && htmlD.includes('proj-progress'), '');
    check('A9 detail: timeline shows citizen update AND system status_change entry', htmlD.includes('Drilling reached 25 percent') && htmlD.includes('⚙ Status changed') && htmlD.includes('recorded by the database'), '');
    check('A10 detail: signed-in member sees add-update form, NOT the admin status form', htmlD.includes('projectUpdateForm') && !htmlD.includes('projectStatusForm'), '');
    check('A11 detail: owner sees own edit form (ownerId match)', htmlD.includes('projectEditForm'), '');
    check('A12 detail: back action present', htmlD.includes('data-action="back"'), '');
  }

  // ---------- Scenario B: NEXT admin viewing someone else's project ----------
  {
    const s = bootScenario({ cloud: cloudMock({ refreshProfile: async () => ({ role: 'Administrator', role_status: 'active' }), getProject: async () => Object.assign({}, projA, { ownerId: 'someone-else' }) }) });
    s.win.NEXT_PROJECTS_PAGE();
    await ticks();
    s.content.listeners['click'][0]({ target: { closest: (sel) => sel === '[data-action]' ? { dataset: { action: 'view', ref: 'PJ-AAAA-0001' } } : null } });
    await ticks();
    const htmlB = s.html();
    check('B1 admin: sees admin-only status form', htmlB.includes('projectStatusForm'), '');
    check('B2 admin: does NOT see owner edit form for another user\'s project', !htmlB.includes('projectEditForm'), '');
    check('B3 admin: still sees timeline + add-update form', htmlB.includes('Progress timeline') && htmlB.includes('projectUpdateForm'), '');
  }

  // ---------- Scenario C: expected tables missing despite owner-applied migration 0026 (42P01) ----------
  {
    const s = bootScenario({ cloud: cloudMock({ listProjects: async () => { const e = new Error('relation "public.next_public_projects" does not exist'); e.code = '42P01'; throw e; } }) });
    s.win.NEXT_PROJECTS_PAGE();
    await ticks();
    const htmlC = s.html();
    check('C1: missing-table notice does not falsely claim migration 0026 is pending', htmlC.includes('migration 0026 is recorded as applied') && htmlC.includes('temporarily unavailable'), '');
    check('C2: register form disabled/hidden when expected cloud tables are missing (no fake data)', !htmlC.includes('projectCreateForm'), '');
  }

  // ---------- Scenario D: signed out ----------
  {
    const s = bootScenario({ cloud: cloudMock({ currentUser: async () => null }) });
    s.win.NEXT_PROJECTS_PAGE();
    await ticks();
    const htmlD = s.html();
    check('D1 signed out: sign-in notice, no create form', htmlD.includes('Sign in') && !htmlD.includes('projectCreateForm'), '');
  }

  // ---- report ----
  let pass = 0, fail = 0;
  for (const [name, ok, detail] of results) {
    if (ok) { pass++; console.log(`[PASS] ${name}`); }
    else { fail++; console.log(`[FAIL] ${name}${detail ? ' -- ' + detail : ''}`); }
  }
  console.log(`\nPROJECT TRACKING RENDER SMOKE: ${pass}/${results.length} PASS`);
  if (fail) { console.log('SMOKE: FAILURES'); process.exit(1); }
  console.log('SMOKE: ALL PASS');
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(1); });
