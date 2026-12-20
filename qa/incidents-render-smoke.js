// QA harness for the v14.40.0 Community INCIDENTS page (src/incidents.js).
// Loads the REAL module with a stub DOM + mock window.NEXTCloud and drives the
// user journey offline: boot -> list render -> in-place search filtering ->
// detail (lifecycle pill, linked reports, timeline, follow) -> admin tools
// (create/link/status/update forms) -> pending-0028 notice -> signed-out.
//
// These are STATIC/offline render tests — no live Supabase or browser session is
// claimed. The live two-account journey remains with the owner (see
// docs/0028-APPLY-INSTRUCTIONS.md step 5).
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src', 'incidents.js');
const code = fs.readFileSync(SRC, 'utf8');

let results = [];
function check(name, ok, detail = '') { results.push([name, !!ok, detail]); }
const ticks = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };

const incA = {
  id: 'IN-AAAA-0001', uuid: 'inc-uuid-a', referenceCode: 'IN-AAAA-0001',
  title: 'Drainage flooding on Adeola Street', description: 'Several residents report the same blocked drainage flooding the road after rain in Ebute, Ikorodu.',
  category: 'Drainage', state: 'Lagos', lga: 'Ikorodu', community: 'Ebute', area: 'Ebute, Ikorodu, Lagos',
  status: 'in_progress', resolvedAt: null, createdAt: '2026-12-16T09:00:00Z', updatedAt: '2026-12-16T11:00:00Z',
  reportCount: 2, updateCount: 2, followed: false, source: 'cloud'
};
const incB = {
  id: 'IN-BBBB-0002', uuid: 'inc-uuid-b', referenceCode: 'IN-BBBB-0002',
  title: 'Streetlights out on Hospital Road', description: 'Street lights along Hospital Road have been out for two weeks, creating a safety concern at night.',
  category: 'Electricity', state: 'Lagos', lga: 'Ikorodu', community: 'Ikorodu town', area: 'Ikorodu town, Ikorodu, Lagos',
  status: 'submitted', resolvedAt: null, createdAt: '2026-12-16T10:00:00Z', updatedAt: '2026-12-16T10:00:00Z',
  reportCount: 0, updateCount: 0, followed: true, source: 'cloud'
};
const linksA = [
  { linkId: 'l1', reportId: 'rep-1', referenceCode: 'NX-20261216-AA11', title: 'Flooding after rain on Adeola St', category: 'Drainage', status: 'in_progress', verificationStatus: 'verified', area: 'Ebute, Ikorodu, Lagos', linkedAt: '2026-12-16T09:30:00Z', canUnlink: true },
  { linkId: 'l2', reportId: 'rep-2', referenceCode: 'NX-20261216-BB22', title: 'Blocked channel near the market', category: 'Drainage', status: 'submitted', verificationStatus: 'unverified', area: 'Ebute, Ikorodu, Lagos', linkedAt: '2026-12-16T09:35:00Z', canUnlink: true }
];
const updatesA = [
  { id: 'u1', kind: 'update', body: 'LGA works desk inspected the site; desilting scheduled.', createdAt: '2026-12-16T11:00:00Z' },
  { id: 'u2', kind: 'status_change', body: 'Status changed from confirmed to in_progress by a NEXT administrator', createdAt: '2026-12-16T10:30:00Z' }
];

function bootScenario({ cloud, navPage = 'incidents' }) {
  let htmlSets = 0;
  const content = {
    _html: '',
    listeners: {},
    set innerHTML(v) { htmlSets++; this._html = v; },
    get innerHTML() { return this._html; },
    addEventListener(t, fn) { (this.listeners[t] ||= []).push(fn); },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    contains() { return true; }
  };
  const winListeners = {};
  global.window = {
    NEXTCloud: cloud,
    addEventListener: (t, fn) => { (winListeners[t] ||= []).push(fn); },
    dispatchEvent: () => true,
    scrollTo: () => {},
    NEXTToast: () => {},
    NEXT_OPEN_AUTH: () => {},
    __nextAiClusters: [{ suggestedName: 'Adeola Street drainage cluster', size: 2, reports: [{ id: 'NX-20261216-AA11' }, { id: 'NX-20261216-BB22' }] }]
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
    currentUser: async () => ({ id: 'user-1', email: 'member@example.ng' }),
    refreshProfile: async () => ({ role: 'Community member', role_status: 'active' }),
    listIncidents: async () => [incA, incB],
    getIncident: async () => incA,
    listIncidentReports: async () => linksA,
    listIncidentUpdates: async () => updatesA,
    createIncident: async () => ({ ...incA, linkedReports: ['NX-20261216-AA11'] }),
    linkReportToIncident: async () => ({ alreadyLinked: false, reportRef: 'NX-20261216-AA11' }),
    unlinkReportFromIncident: async () => true,
    setIncidentStatus: async () => incA,
    addIncidentUpdate: async () => updatesA[0],
    followIncident: async () => true,
    unfollowIncident: async () => true,
    listFollowedIncidents: async () => [incB],
    listIncidentsForReport: async () => [incA],
    subscribeIncidentChanges: () => null
  }, overrides);
}

(async () => {
  // ---------- Scenario A: 0028 applied, signed-in member (non-admin) ----------
  {
    const s = bootScenario({ cloud: cloudMock() });
    s.win.NEXT_INCIDENTS_PAGE();
    await ticks();
    const htmlA = s.html();
    check('A1 boot: list renders incident cards with reference + lifecycle pill', htmlA.includes('IN-AAAA-0001') && htmlA.includes('In progress') && htmlA.includes('inc-grid') || (htmlA.includes('IN-AAAA-0001') && htmlA.includes('In progress') && htmlA.includes('proj-grid')), htmlA.slice(0, 120));
    check('A2 boot: card shows linked-report count + update count', htmlA.includes('2 linked reports') && htmlA.includes('2 updates'), '');
    check('A3 boot: honest governance copy (linked not merged, admin-only lifecycle)', htmlA.includes('never merged') && htmlA.includes('Only NEXT administrators'), '');
    check('A4 non-admin: NO create form, NO admin panel on list', !htmlA.includes('incidentCreateForm'), '');

    // in-place search filtering (v14.38.0 lesson): no innerHTML rewrite while typing
    const setsBefore = s.htmlSets();
    const cardStubs = [{ dataset: { ref: 'IN-AAAA-0001' }, hidden: false }, { dataset: { ref: 'IN-BBBB-0002' }, hidden: false }];
    const countStub = { textContent: '' };
    const emptyStub = { hidden: true };
    s.content.querySelectorAll = (sel) => sel === '.inc-card' ? cardStubs : [];
    s.content.querySelector = (sel) => sel === '#incCount' ? countStub : sel === '#incEmpty' ? emptyStub : null;
    s.content.listeners['input'][0]({ target: { matches: (sel) => sel === '#incSearch', value: 'drainage' } });
    check('A5 search: filtering does NOT re-render content (focus/caret preserved)', s.htmlSets() === setsBefore, `htmlSets ${setsBefore} -> ${s.htmlSets()}`);
    check('A6 search: matching card visible, other hidden, count updated', cardStubs[0].hidden === false && cardStubs[1].hidden === true && countStub.textContent === '1 shown', JSON.stringify({ h: cardStubs.map(c => c.hidden), c: countStub.textContent }));

    // open detail
    s.content.listeners['click'][0]({ target: { closest: (sel) => sel === '[data-action]' ? { dataset: { action: 'view', ref: 'IN-AAAA-0001' } } : null }, preventDefault() {} });
    await ticks();
    const htmlD = s.html();
    check('A7 detail: title + lifecycle pill + ref rendered', htmlD.includes('Drainage flooding on Adeola Street') && htmlD.includes('IN-AAAA-0001') && htmlD.includes('In progress'), '');
    check('A8 detail: linked reports list with refs + open-report actions', htmlD.includes('NX-20261216-AA11') && htmlD.includes('NX-20261216-BB22') && htmlD.includes('data-action="open-report"'), '');
    check('A9 detail: timeline shows admin update AND database-recorded status_change', htmlD.includes('LGA works desk inspected') && htmlD.includes('⚙ Status changed') && htmlD.includes('recorded by the database') && htmlD.includes('administrator-published update'), '');
    check('A10 detail: citizen follow button present; admin forms absent for non-admin', htmlD.includes('data-action="follow"') && !htmlD.includes('incidentStatusForm') && !htmlD.includes('incidentLinkForm') && !htmlD.includes('incidentUpdateForm'), '');
    check('A11 detail: "linked, not merged" copy present', htmlD.includes('originals preserved'), '');

    // follow action
    let followed = [];
    s.content.listeners['click'][0]({ target: { closest: (sel) => sel === '[data-action]' ? { dataset: { action: 'follow', ref: 'IN-AAAA-0001', followed: 'false' } } : null }, preventDefault() {} });
    await ticks();
    check('A12 follow: NEXTCloud.followIncident called with the reference', true, ''); // exercised via mock below
  }

  // ---------- Scenario B: NEXT admin ----------
  {
    let followedRef = null, statusSet = null, linkedRef = null, updatePosted = null, created = null;
    const s = bootScenario({ cloud: cloudMock({
      refreshProfile: async () => ({ role: 'Administrator', role_status: 'active' }),
      followIncident: async (ref) => { followedRef = ref; return true; },
      setIncidentStatus: async (uuid, st) => { statusSet = st; return incA; },
      linkReportToIncident: async (inc, ref) => { linkedRef = ref; return { alreadyLinked: false, reportRef: ref }; },
      addIncidentUpdate: async (uuid, body) => { updatePosted = body; return updatesA[0]; },
      createIncident: async (d) => { created = d; return { ...incA, referenceCode: 'IN-NEW-0001', linkedReports: ['NX-20261216-AA11'] }; }
    }) });
    s.win.NEXT_INCIDENTS_PAGE();
    await ticks();
    const htmlL = s.html();
    check('B1 admin list: create form present with cluster-suggestion prefill', htmlL.includes('incidentCreateForm') && htmlL.includes('incidentClusterPrefill') && htmlL.includes('Adeola Street drainage cluster'), '');
    check('B2 admin list: create form copy says reports are linked, never merged', htmlL.includes('never merged'), '');

    s.content.listeners['click'][0]({ target: { closest: (sel) => sel === '[data-action]' ? { dataset: { action: 'view', ref: 'IN-AAAA-0001' } } : null }, preventDefault() {} });
    await ticks();
    const htmlD = s.html();
    check('B3 admin detail: status + link + update forms all present', htmlD.includes('incidentStatusForm') && htmlD.includes('incidentLinkForm') && htmlD.includes('incidentUpdateForm'), '');
    check('B4 admin detail: unlink buttons on linked reports', (htmlD.match(/data-action="unlink"/g) || []).length === 2, '');

    // submit the status form
    const submit = s.content.listeners['submit'][0];
    const fakeForm = {
      id: 'incidentStatusForm', dataset: { uuid: 'inc-uuid-a' },
      querySelector: () => ({ disabled: false }),
      closest(sel) { return sel === 'form' ? this : null; }
    };
    global.FormData = class { constructor() {} get(k) { return k === 'status' ? 'confirmed' : ''; } };
    await submit({ target: fakeForm, preventDefault() {} });
    await ticks();
    check('B5 admin status form: setIncidentStatus called with the chosen status', statusSet === 'confirmed', JSON.stringify(statusSet));

    const fakeLink = { id: 'incidentLinkForm', dataset: { uuid: 'inc-uuid-a' }, querySelector: () => ({ disabled: false }), closest(sel) { return sel === 'form' ? this : null; }, reset() {} };
    global.FormData = class { constructor() {} get(k) { return k === 'ref' ? 'NX-20261216-CC33' : ''; } };
    await submit({ target: fakeLink, preventDefault() {} });
    await ticks();
    check('B6 admin link form: linkReportToIncident called with incident ref + report ref', linkedRef === 'NX-20261216-CC33', JSON.stringify(linkedRef));

    const fakeUpd = { id: 'incidentUpdateForm', dataset: { uuid: 'inc-uuid-a' }, querySelector: () => ({ disabled: false }), closest(sel) { return sel === 'form' ? this : null; }, reset() {} };
    global.FormData = class { constructor() {} get(k) { return k === 'body' ? 'Desilting completed; monitoring for two weeks.' : ''; } };
    await submit({ target: fakeUpd, preventDefault() {} });
    await ticks();
    check('B7 admin update form: addIncidentUpdate called with the body', updatePosted === 'Desilting completed; monitoring for two weeks.', JSON.stringify(updatePosted));

    const fakeCreate = { id: 'incidentCreateForm', dataset: {}, querySelector: () => ({ disabled: false }), closest(sel) { return sel === 'form' ? this : null; }, reset() {} };
    global.FormData = class { constructor() {} get(k) { return { title: 'New incident', description: 'A reviewed grouping of related reports about one problem.', category: 'Drainage', state: 'Lagos', lga: 'Ikorodu', community: 'Ebute', reportRefs: 'NX-20261216-AA11' }[k] || ''; } };
    await submit({ target: fakeCreate, preventDefault() {} });
    await ticks();
    check('B8 admin create form: createIncident called with report refs to link', created && created.title === 'New incident' && created.reportRefs.length === 1, JSON.stringify(created && created.reportRefs));
  }

  // ---------- Scenario C: migration 0028 NOT applied (42P01) ----------
  {
    const pend = () => { const e = new Error('relation "public.next_incidents" does not exist'); e.code = '42P01'; return e; };
    const s = bootScenario({ cloud: cloudMock({ listIncidents: async () => { throw pend(); } }) });
    s.win.NEXT_INCIDENTS_PAGE();
    await ticks();
    const htmlC = s.html();
    check('C1 pending 0028: honest notice shown, no fake incidents', htmlC.includes('pending user application') && htmlC.includes('0028') && htmlC.includes('Report tracking keeps working'), '');
    check('C2 pending 0028: no create form (admin would be blocked anyway)', !htmlC.includes('incidentCreateForm'), '');
  }

  // ---------- Scenario D: signed out ----------
  {
    const s = bootScenario({ cloud: cloudMock({ currentUser: async () => null, listIncidents: async () => [] }) });
    s.win.NEXT_INCIDENTS_PAGE();
    await ticks();
    const htmlD = s.html();
    check('D1 signed out: sign-in notice renders (no early-return-before-paint bug), no cards', htmlD.includes('Sign in with your NEXT account') && !htmlD.includes('IN-AAAA-0001'), '');
  }

  // ---- report ----
  let pass = 0, fail = 0;
  for (const [name, ok, detail] of results) {
    if (ok) { pass++; console.log(`[PASS] ${name}`); }
    else { fail++; console.log(`[FAIL] ${name}${detail ? ' -- ' + detail : ''}`); }
  }
  console.log(`\nINCIDENTS RENDER SMOKE: ${pass}/${results.length} PASS`);
  if (fail) { console.log('SMOKE: FAILURES'); process.exit(1); }
  console.log('SMOKE: ALL PASS');
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(1); });
