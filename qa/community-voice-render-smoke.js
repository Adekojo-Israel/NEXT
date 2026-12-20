// QA harness for the v16.2.4 Community Voice core detail flow.
// Proposal evidence is restored. This test verifies owner upload controls when 0027
// is available, safe read-only gallery access for members, and fail-closed gating while pending.
// These are local mock-DOM tests, not live Supabase or browser verification.
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src', 'community-voice.js');
const code = fs.readFileSync(SRC, 'utf8');

let results = [];
function check(name, ok, detail = '') { results.push([name, !!ok, detail]); }
const ticks = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };

const proposalA = {
  id: 'CV-TEST-0001', uuid: 'uuid-a', referenceCode: 'CV-TEST-0001',
  title: 'Repair the drainage on Adeola Street', description: 'The drainage floods after every heavy rain and damages the road surface near the market.',
  category: 'Drainage', state: 'Lagos', lga: 'Ikorodu', community: 'Ebute', area: 'Ebute, Ikorodu, Lagos',
  isAnonymous: false, status: 'open_for_voting', relatedReportId: null,
  createdAt: '2026-12-14T10:00:00Z', updatedAt: '2026-12-14T10:00:00Z',
  voteCount: 3, supportCount: 3, opposeCount: 0, myVote: true, followed: false, commentCount: 1, source: 'cloud'
};
const evidenceItems = [
  { id: 'ev-1', url: 'https://uvzreyitzqmncfqdkzwy.supabase.co/storage/v1/object/sign/next-proposal-evidence/user-1/uuid-a/a.jpg?token=abc', caption: 'Flooding after rain', mediaType: 'image/jpeg', createdAt: '2026-12-14T11:00:00Z' },
  { id: 'ev-2', url: 'https://uvzreyitzqmncfqdkzwy.supabase.co/storage/v1/object/sign/next-proposal-evidence/user-1/uuid-a/b.png?token=def', caption: 'Blocked channel', mediaType: 'image/png', createdAt: '2026-12-14T11:05:00Z' }
];

function bootScenario({ cloud, navPage = 'voice' }) {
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
  let viewerCalls = [];
  global.window = {
    NEXTCloud: cloud,
    addEventListener: (t, fn) => { (winListeners[t] ||= []).push(fn); },
    dispatchEvent: () => true,
    scrollTo: () => {},
    NEXTToast: () => {},
    NEXT_OPEN_AUTH: () => {},
    NEXT_OPEN_MEDIA_VIEWER: (items, idx) => { viewerCalls.push({ items: items.map(i => i.src), idx }); }
  };
  global.window.window = global.window;
  global.document = {
    querySelector: (sel) => sel === '#content' ? content
      : sel === '.nav-item.active' ? { dataset: { page: navPage } }
      : null
  };
  eval(code);
  return { win: global.window, content, winListeners, htmlSets: () => htmlSets, html: () => content._html, viewerCalls: () => viewerCalls };
}

function voiceCloudMock(overrides = {}) {
  return Object.assign({
    enabled: true,
    currentUser: async () => ({ id: 'user-1', email: 'voter@example.ng' }),
    refreshProfile: async () => ({ full_name: 'Test Voter', role: 'Community member', role_status: 'active' }),
    listProposals: async () => [proposalA],
    getProposal: async () => proposalA,
    listProposalComments: async () => [{ id: 'c1', message: 'I support this too.', isAnonymous: false, createdAt: '2026-12-14T12:00:00Z', editedAt: null }],
    listProposalStatusHistory: async () => [],
    listProposalReports: async () => [],
    listProposalProgress: async () => ({ reports: [], entries: [] }),
    listProposalVoteTotals: async () => ({}),
    amProposalOwner: async () => true,
    listProposalEvidence: async () => evidenceItems,
    uploadProposalEvidence: async (uuid, files, caption) => evidenceItems,
    deleteProposalEvidence: async () => true,
    voteProposal: async () => ({}), removeVote: async () => true, followProposal: async () => true, unfollowProposal: async () => true,
    getProposalTotals: async () => ({ voteCount: 3, supportCount: 3, opposeCount: 0 }),
    updateProposalStatus: async () => proposalA,
    linkReportToProposal: async () => ({ alreadyLinked: false, reportRef: 'NX-1' }),
    unlinkReportFromProposal: async () => true,
    subscribeProposalChanges: () => null
  }, overrides);
}

(async () => {
  // ---------- Scenario A: 0027 applied, signed-in OWNER of the proposal ----------
  {
    const s = bootScenario({ cloud: voiceCloudMock() });
    s.win.NEXT_VOICE_PAGE();
    await ticks();
    const htmlA = s.html();
    check('A1 boot: list renders proposal card with reference + status pill', htmlA.includes('CV-TEST-0001') && htmlA.includes('Open for voting') && htmlA.includes('voice-grid'), htmlA.slice(0, 120));

    // open the proposal detail
    s.content.listeners['click'][0]({ target: { closest: (sel) => sel === '[data-voice-action]' ? { dataset: { voiceAction: 'open', ref: 'CV-TEST-0001' } } : null }, preventDefault() {} });
    await ticks();
    const htmlD = s.html();
    check('A2 detail: renders proposal title + votes panel', htmlD.includes('Repair the drainage on Adeola Street') && htmlD.includes('Community votes'), '');
    check('A3 owner: proposal evidence gallery and upload form render after successful 0027 access', htmlD.includes('Proposal evidence') && htmlD.includes('voiceEvidenceForm') && htmlD.includes('Flooding after rain') && htmlD.includes('Upload evidence'), '');
    check('A4 detail: core report links and progress remain available', htmlD.includes('Link a report by reference') && htmlD.includes('Progress &amp; outcomes'), '');
    check('A5 owner: comments, voting and evidence remain available together', htmlD.includes('Community votes') && htmlD.includes('Discussion') && htmlD.includes('voice-evidence-grid'), '');
  }

  // ---------- Scenario B: non-owner signed-in member ----------
  {
    const s = bootScenario({ cloud: voiceCloudMock({ amProposalOwner: async () => false }) });
    s.win.NEXT_VOICE_PAGE();
    await ticks();
    s.content.listeners['click'][0]({ target: { closest: (sel) => sel === '[data-voice-action]' ? { dataset: { voiceAction: 'open', ref: 'CV-TEST-0001' } } : null }, preventDefault() {} });
    await ticks();
    const htmlB = s.html();
    check('B1 non-owner: can view signed evidence gallery but cannot upload or remove', htmlB.includes('Proposal evidence') && htmlB.includes('voice-evidence-grid') && !htmlB.includes('voiceEvidenceForm') && !htmlB.includes('data-voice-action="remove-evidence"'), '');
    check('B2 non-owner: core proposal detail still renders', htmlB.includes('Community votes') && htmlB.includes('Discussion'), '');
  }

  // ---------- Scenario C: pending 0027 must fail closed with no upload controls ----------
  {
    let evidenceCalls = 0;
    const s = bootScenario({ cloud: voiceCloudMock({
      listProposalEvidence: async () => { evidenceCalls++; throw new Error('42P01'); },
      uploadProposalEvidence: async () => { evidenceCalls++; throw new Error('42P01'); }
    }) });
    s.win.NEXT_VOICE_PAGE();
    await ticks();
    s.content.listeners['click'][0]({ target: { closest: (sel) => sel === '[data-voice-action]' ? { dataset: { voiceAction: 'open', ref: 'CV-TEST-0001' } } : null }, preventDefault() {} });
    await ticks();
    const htmlC = s.html();
    check('C1 pending 0027: evidence panel explains setup requirement and exposes retry', htmlC.includes('Proposal evidence') && htmlC.includes('temporarily unavailable') && htmlC.includes('retry-evidence'), '');
    check('C2 pending 0027: listing is attempted once, but upload controls remain hidden', evidenceCalls === 1 && !htmlC.includes('voiceEvidenceForm'), 'calls=' + evidenceCalls);
    check('C3 pending 0027: core proposal detail, votes and discussion still work', htmlC.includes('Community votes') && htmlC.includes('Discussion'), '');
  }

  // ---------- Scenario D: signed out ----------
  {
    const s = bootScenario({ cloud: voiceCloudMock({ currentUser: async () => null, listProposals: async () => { throw new Error('Sign in required. Your community action has not been saved.'); } }) });
    s.win.NEXT_VOICE_PAGE();
    await ticks();
    const htmlD0 = s.html();
    check('D1 signed out: list shows sign-in notice, no proposal cards', htmlD0.includes('Sign in') && !htmlD0.includes('CV-TEST-0001'), '');
  }

  // ---- report ----
  let pass = 0, fail = 0;
  for (const [name, ok, detail] of results) {
    if (ok) { pass++; console.log(`[PASS] ${name}`); }
    else { fail++; console.log(`[FAIL] ${name}${detail ? ' -- ' + detail : ''}`); }
  }
  console.log(`\nCOMMUNITY VOICE CORE RENDER SMOKE: ${pass}/${results.length} PASS`);
  if (fail) { console.log('SMOKE: FAILURES'); process.exit(1); }
  console.log('SMOKE: ALL PASS');
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(1); });
