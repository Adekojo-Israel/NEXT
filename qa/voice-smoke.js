// QA harness for src/community-voice.js — executes the real module with a
// minimal DOM stub and drives its render + action paths. No browser, no network.
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src', 'community-voice.js');
const code = fs.readFileSync(SRC, 'utf8');

let results = [];
function check(name, ok, detail = '') { results.push([name, !!ok, detail]); }

// ---- minimal DOM/window stubs ----
const listeners = {};
const contentStub = {
  innerHTML: '',
  addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
  querySelector: () => null,
  contains: () => true
};
const navStub = { dataset: { page: 'voice' } };
global.document = {
  querySelector: sel => sel === '#content' ? contentStub : (sel === '.nav-item.active' ? navStub : null)
};
const winListeners = {};
global.window = {
  addEventListener: (type, fn) => { (winListeners[type] ||= []).push(fn); },
  scrollTo: () => {},
  NEXTToast: () => {},
  NEXT_OPEN_AUTH: () => {}
};
global.window.window = global.window;

const proposalsFixture = [{
  id: 'uuid-1', referenceCode: 'CV-TEST-0001', uuid: 'uuid-1', title: 'Fix the Alaba road',
  description: 'The road is damaged and causes flooding every rainy season.', category: 'Roads',
  state: 'Lagos', lga: 'Ojo', community: 'Alaba', area: 'Alaba, Ojo, Lagos', isAnonymous: true,
  status: 'open_for_voting', createdAt: '2026-12-14T09:00:00Z', voteCount: 3, supportCount: 2,
  opposeCount: 1, myVote: true, followed: false, commentCount: 1, source: 'cloud'
}];

const NEXTCloudStub = {
  enabled: true,
  currentUser: async () => ({ id: 'user-1' }),
  refreshProfile: async () => ({ role: 'community_member', role_status: 'active' }),
  listProposals: async () => proposalsFixture,
  getProposal: async () => proposalsFixture[0],
  listProposalComments: async () => [{ id: 'c1', message: 'I agree, this needs fixing.', isAnonymous: false, createdAt: '2026-12-14T10:00:00Z', editedAt: null }],
  listProposalStatusHistory: async () => [{ id: 'h1', old_status: 'submitted', new_status: 'open_for_voting', note: 'Status changed through authorised NEXT workflow', created_at: '2026-12-14T11:00:00Z' }],
  voteProposal: async () => ({ voteCount: 4, supportCount: 3, opposeCount: 1 }),
  removeVote: async () => ({ voteCount: 2, supportCount: 2, opposeCount: 0 }),
  followProposal: async () => true,
  unfollowProposal: async () => true,
  createProposal: async (d) => ({ ...proposalsFixture[0], referenceCode: 'CV-NEW-0001', title: d.title }),
  addProposalComment: async () => ({ id: 'c2' }),
  updateProposalStatus: async () => proposalsFixture[0],
  subscribeProposalChanges: () => ({ unsubscribe() {} }),
  listProposalReports: async () => [],
  listProposalProgress: async () => ({ reports: [], entries: [] }),
  linkReportToProposal: async () => ({ alreadyLinked: false, reportRef: 'NX-TEST-0001' }),
  unlinkReportFromProposal: async () => true
};
window.NEXTCloud = NEXTCloudStub;

// ---- load the real module ----
try {
  eval(code);
  check('module loads without throwing', true);
} catch (e) {
  check('module loads without throwing', false, e.message);
  report();
}

check('window.NEXT_VOICE_PAGE exposed', typeof window.NEXT_VOICE_PAGE === 'function');
check('delegated listeners bound on #content', ['click', 'submit', 'input', 'change'].every(t => listeners[t]?.length));

const tick = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };

function report() {
  console.log('');
  let pass = true;
  for (const [name, ok, detail] of results) { console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}${ok ? '' : ' -- ' + detail}`); pass = pass && ok; }
  console.log('\nSMOKE:', pass ? 'ALL PASS' : 'FAILURES');
  process.exit(pass ? 0 : 1);
}

(async () => {
  // 1) initial render triggers boot + loadList; wait for async load
  let html = window.NEXT_VOICE_PAGE();
  check('initial render returns HTML string', typeof html === 'string' && html.length > 0);
  await tick();
  html = window.NEXT_VOICE_PAGE();
  check('list renders welcome header', html.includes('Community Voice'));
  check('list renders stats', html.includes('Open for voting') && html.includes('My votes cast'));
  check('list renders proposal card with ref', html.includes('CV-TEST-0001'));
  check('list renders vote bar + counts', html.includes('voice-vote-bar') && html.includes('2 support') && html.includes('1 oppose'));
  check('list renders filters', ['voiceSearch', 'voiceCategory', 'voiceStatus', 'voiceState', 'voiceLga', 'voiceCommunity'].every(id => html.includes(`id="${id}"`)));
  check('list renders create dialog + form', html.includes('voiceProposalDialog') && html.includes('voiceProposalForm'));
  check('list shows cloud tag', html.includes('SHARED CLOUD'));
  check('anonymous proposal shows Anonymous badge', html.includes('Anonymous'));
  check('community-signal disclaimer present', html.includes('not an official government decision') || html.includes('not official government decisions'));
  check('no owner identity leaked in markup', !html.includes('user-1'));

  // 2) drive the "open" action through the real delegated click handler
  const clickHandlers = listeners.click || [];
  const fakeEl = { dataset: { voiceAction: 'open', ref: 'CV-TEST-0001' }, closest: () => null };
  const ev = { target: { closest: () => fakeEl }, preventDefault: () => {} };
  for (const fn of clickHandlers) fn(ev);
  await tick();
  html = window.NEXT_VOICE_PAGE();
  check('detail view renders after open action', html.includes('Fix the Alaba road'));
  check('detail renders status pill', html.includes('Open for voting'));
  check('detail renders vote buttons', html.includes('data-voice-action="vote"'));
  check('detail renders remove-vote (myVote=true)', html.includes('Remove my vote'));
  check('detail renders follow button', html.includes('data-voice-action="follow"'));
  check('detail renders comments', html.includes('I agree, this needs fixing.'));
  check('detail renders comment form', html.includes('voiceCommentForm'));
  check('detail renders status history timeline', html.includes('voice-timeline') && html.includes('Submitted'));
  check('detail hides admin panel for non-admin', !html.includes('voice-admin-panel'));
  check('detail vote feedback mentions one vote', html.includes('one vote per proposal') || html.includes('You support this proposal'));

  // 3) vote action via handler
  const voteEl = { dataset: { voiceAction: 'vote', uuid: 'uuid-1', support: 'false' }, closest: () => null };
  for (const fn of clickHandlers) fn({ target: { closest: () => voteEl }, preventDefault: () => {} });
  await tick();
  check('vote action completes without throw', true);

  // 4) back action returns to list
  const backEl = { dataset: { voiceAction: 'back' }, closest: () => null };
  for (const fn of clickHandlers) fn({ target: { closest: () => backEl }, preventDefault: () => {} });
  await tick();
  html = window.NEXT_VOICE_PAGE();
  check('back action returns to list view', html.includes('Discover proposals') && !html.includes('Fix the Alaba road</h2>'));

  // 5) signed-out state renders sign-in panel
  window.NEXTCloud.currentUser = async () => null;
  for (const fn of (winListeners['next-auth-changed'] || [])) fn();
  await tick();
  html = window.NEXT_VOICE_PAGE();
  check('signed-out renders sign-in panel', html.includes('Sign in to participate'));

  // 6) cloud-disabled state renders diagnostic panel
  window.NEXTCloud = { enabled: false };
  for (const fn of (winListeners['next-cloud-refresh'] || [])) fn();
  await tick();
  html = window.NEXT_VOICE_PAGE();
  check('cloud-disabled renders diagnostic notice', html.includes('NEXT_CLOUD_SDK_ERROR'));

  // 7) error state renders retry
  window.NEXTCloud = { ...NEXTCloudStub, enabled: true, currentUser: async () => ({ id: 'user-1' }), listProposals: async () => { throw new Error('Your NEXT account is awaiting approval or is not active.'); } };
  for (const fn of (winListeners['next-cloud-refresh'] || [])) fn();
  await tick();
  html = window.NEXT_VOICE_PAGE();
  check('error state renders message + retry', html.includes('awaiting approval') && html.includes('data-voice-action="retry"'));

  report();
})();
