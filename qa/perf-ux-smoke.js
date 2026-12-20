// QA harness for the rev F performance/UX rework in src/community-voice.js.
// Executes the REAL module with a controllable session gate, deferred cloud
// operations, a toast recorder and an alert tripwire, and asserts:
//   - the page shell renders immediately while the session is still restoring
//   - no sign-in screen before auth has definitively resolved
//   - optimistic vote/follow UI with pending-dedupe and rollback on failure
//   - server-confirmed totals applied after success
//   - comments render shell-first with inline loading, cached + deduped, refreshed
//     after posting
//   - no alert() is ever used
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src', 'community-voice.js');
const code = fs.readFileSync(SRC, 'utf8');

let results = [];
function check(name, ok, detail = '') { results.push([name, !!ok, detail]); }

// ---- DOM / window stubs ----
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
const toasts = [];
let alertCalls = 0;
global.alert = () => { alertCalls++; };
global.FormData = class { constructor(f) { this.m = (f && f._data) || {}; } get(k) { return this.m[k]; } };
global.window = {
  addEventListener: (type, fn) => { (winListeners[type] ||= []).push(fn); },
  scrollTo: () => {},
  NEXTToast: (msg, type) => toasts.push({ msg: String(msg), type: type || 'info' }),
  NEXT_OPEN_AUTH: () => {},
  NEXT_REQUIRE_SIGN_IN: async () => true
};
global.window.window = global.window;

// ---- controllable cloud stub ----
const calls = { listProposals: 0, refreshProfile: 0, getProposal: 0, listProposalComments: 0, listProposalStatusHistory: 0, voteProposal: 0, removeVote: 0, followProposal: 0, unfollowProposal: 0, addProposalComment: 0 };
let sessionGateResolve = null;
const sessionGate = new Promise(r => { sessionGateResolve = r; });
let voteDeferred = null, followDeferred = null, commentsDeferred = null;

const proposal = {
  id: 'uuid-1', uuid: 'uuid-1', referenceCode: 'CV-TEST-0001', title: 'Fix the Alaba road',
  description: 'The road is damaged and causes flooding every rainy season in the community.',
  category: 'Roads', state: 'Lagos', lga: 'Ojo', community: 'Alaba', area: 'Alaba, Ojo, Lagos',
  isAnonymous: true, status: 'open_for_voting', createdAt: '2026-12-14T09:00:00Z',
  voteCount: 3, supportCount: 2, opposeCount: 1, myVote: null, followed: false, commentCount: 1, source: 'cloud'
};
let commentsList = [{ id: 'c1', message: 'I agree, this needs fixing.', isAnonymous: false, createdAt: '2026-12-14T10:00:00Z', editedAt: null }];

const NEXTCloudStub = {
  enabled: true,
  currentUser: () => sessionGate, // pending until the test resolves it
  refreshProfile: async () => { calls.refreshProfile++; return { role: 'community_member', role_status: 'active' }; },
  listProposals: async () => { calls.listProposals++; return [proposal]; },
  getProposal: async () => { calls.getProposal++; return proposal; },
  listProposalComments: () => {
    calls.listProposalComments++;
    if (commentsDeferred) return commentsDeferred.promise.then(() => commentsList);
    return Promise.resolve(commentsList);
  },
  listProposalStatusHistory: async () => { calls.listProposalStatusHistory++; return [{ old_status: 'submitted', new_status: 'open_for_voting', created_at: '2026-12-14T11:00:00Z', note: '' }]; },
  voteProposal: () => {
    calls.voteProposal++;
    if (voteDeferred) return voteDeferred.promise;
    return Promise.resolve({ voteCount: proposal.voteCount, supportCount: proposal.supportCount, opposeCount: proposal.opposeCount });
  },
  removeVote: async () => { calls.removeVote++; return { voteCount: 0, supportCount: 0, opposeCount: 0 }; },
  followProposal: () => { calls.followProposal++; return followDeferred ? followDeferred.promise : Promise.resolve(true); },
  unfollowProposal: async () => { calls.unfollowProposal++; return true; },
  addProposalComment: async (uuid, message) => {
    calls.addProposalComment++;
    commentsList = [...commentsList, { id: 'c' + (commentsList.length + 1), message, isAnonymous: false, createdAt: '2026-12-14T12:00:00Z', editedAt: null }];
    return commentsList[commentsList.length - 1];
  },
  subscribeProposalChanges: () => ({ unsubscribe() {} }),
  listProposalReports: async () => [],
  listProposalProgress: async () => ({ reports: [], entries: [] }),
  linkReportToProposal: async () => ({ alreadyLinked: false, reportRef: 'NX-TEST-0001' }),
  unlinkReportFromProposal: async () => true
};
window.NEXTCloud = NEXTCloudStub;

// ---- load the real module ----
eval(code);
const tick = async (n = 8) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };
const html = () => window.NEXT_VOICE_PAGE();
const click = (dataset) => {
  const el = { dataset, closest: () => null };
  for (const fn of (listeners.click || [])) fn({ target: { closest: () => el }, preventDefault: () => {} });
};
const defer = () => { let resolve, reject; const promise = new Promise((res, rej) => { resolve = res; reject = rej; }); return { promise, resolve, reject }; };
const voteBtn = (h, support) => (h.match(/<button[^>]*data-voice-action="vote"[^>]*>/g) || []).find(t => t.includes(`data-support="${support}"`)) || '';

(async () => {
  check('module loads and exposes NEXT_VOICE_PAGE', typeof window.NEXT_VOICE_PAGE === 'function');

  // 1) SHELL FIRST: render while the session is still restoring
  let h = html();
  check('shell renders immediately while session pending (header + panel)', h.includes('Community Voice') && h.includes('Discover proposals'), h.slice(0, 120));
  check('pending session: lightweight inline checking state, not a bare full-page panel', h.includes('Checking your NEXT session') && h.includes('voice-comments-loading'));
  check('pending session: NO sign-in screen', !h.includes('Sign in to participate'));
  check('pending session: no proposal request fired yet', calls.listProposals === 0, `calls=${calls.listProposals}`);
  await tick();
  check('still pending after ticks: still no sign-in, no data request', !html().includes('Sign in to participate') && calls.listProposals === 0);

  // 2) session resolves signed-in -> dashboard (parallel profile+list)
  sessionGateResolve({ id: 'user-1' });
  await tick();
  h = html();
  check('after restore: dashboard renders (card visible)', h.includes('CV-TEST-0001'));
  check('after restore: sign-in never shown', !h.includes('Sign in to participate'));
  check('after restore: profile AND proposals both fetched (parallel)', calls.refreshProfile >= 1 && calls.listProposals === 1, `profile=${calls.refreshProfile} list=${calls.listProposals}`);
  check('after restore: vote counts shown', h.includes('2 support') && h.includes('1 oppose') && h.includes('3 votes'));

  // 3) DETAIL + COMMENTS: shell first, comments stream in, cache dedupe
  commentsDeferred = defer();
  click({ voiceAction: 'open', ref: 'CV-TEST-0001' });
  await tick();
  h = html();
  check('detail renders proposal immediately', h.includes('Fix the Alaba road'));
  check('discussion section + composer render before comments resolve', h.includes('Discussion') && h.includes('voiceCommentForm'));
  check('inline comments loading indicator shown', h.includes('Loading comments…'));
  check('comment NOT rendered yet (still loading)', !h.includes('I agree, this needs fixing.'));
  const callsBefore = calls.listProposalComments;
  html(); html(); // repeated renders
  await tick(2);
  check('repeated renders do not re-request comments (cache/in-flight dedupe)', calls.listProposalComments === callsBefore, `calls=${calls.listProposalComments} before=${callsBefore}`);
  commentsDeferred.resolve();
  await tick();
  h = html();
  check('comments render after async load', h.includes('I agree, this needs fixing.'));
  check('status history loaded too', h.includes('voice-timeline'));

  // 4) OPTIMISTIC SUPPORT VOTE (detail view)
  voteDeferred = defer();
  click({ voiceAction: 'vote', uuid: 'uuid-1', support: 'true' });
  await tick(2); // guard + optimistic paint; cloud call still pending
  h = html();
  const supBtn = voteBtn(h, 'true'), oppBtn = voteBtn(h, 'false');
  check('optimistic vote: support button selected immediately (primary)', supBtn.includes('btn primary'), supBtn);
  check('optimistic vote: totals updated immediately (3 support, 4 votes)', h.includes('3 support') && h.includes('4 votes'), (h.match(/▲ \d+ support/) || ['?'])[0] + ' | ' + (h.match(/\d+ votes?/) || ['?'])[0]);
  check('optimistic vote: pending disables both vote buttons', supBtn.includes('disabled') && oppBtn.includes('disabled'), supBtn + ' / ' + oppBtn);
  check('optimistic vote: db call sent exactly once', calls.voteProposal === 1, `calls=${calls.voteProposal}`);
  click({ voiceAction: 'vote', uuid: 'uuid-1', support: 'false' }); // conflicting op while pending
  await tick(2);
  check('conflicting simultaneous vote blocked while pending', calls.voteProposal === 1, `calls=${calls.voteProposal}`);
  voteDeferred.resolve({ voteCount: 4, supportCount: 3, opposeCount: 1 }); // server confirms
  await tick();
  h = html();
  check('after server confirm: totals match server result', h.includes('3 support') && h.includes('4 votes'));
  check('after server confirm: success toast shown', toasts.some(t => t.msg === 'Your support has been recorded.' && t.type === 'success'), JSON.stringify(toasts.slice(-2)));

  // 5) FAILURE ROLLBACK (oppose vote that fails)
  voteDeferred = defer();
  click({ voiceAction: 'vote', uuid: 'uuid-1', support: 'false' });
  await tick(2);
  h = html();
  check('optimistic oppose applied immediately (2 support / 2 oppose / 4 votes)', h.includes('2 support') && h.includes('2 oppose'), (h.match(/▲ \d+ support/) || ['?'])[0] + ' ' + (h.match(/▼ \d+ oppose/) || ['?'])[0]);
  voteDeferred.reject(new Error('network down'));
  await tick();
  h = html();
  check('rollback on failure: previous totals restored (3 support / 1 oppose / 4 votes)', h.includes('3 support') && h.includes('1 oppose') && h.includes('4 votes'));
  check('rollback on failure: myVote restored (support selected again)', voteBtn(h, 'true').includes('btn primary') && !voteBtn(h, 'true').includes('disabled'), voteBtn(h, 'true'));
  check('failure: error toast shown', toasts.some(t => t.msg === "We couldn't save your vote. Please try again." && t.type === 'error'), JSON.stringify(toasts.slice(-2)));

  // 6) OPTIMISTIC FOLLOW (detail view)
  followDeferred = defer();
  click({ voiceAction: 'follow', uuid: 'uuid-1', followed: 'false' });
  await tick(2);
  h = html();
  check('optimistic follow: button shows Following immediately', h.includes('Following ✓'));
  check('optimistic follow: db call once', calls.followProposal === 1, `calls=${calls.followProposal}`);
  click({ voiceAction: 'follow', uuid: 'uuid-1', followed: 'true' }); // duplicate while pending
  await tick(2);
  check('duplicate follow blocked while pending', calls.followProposal === 1, `calls=${calls.followProposal}`);
  followDeferred.resolve(true);
  await tick();
  check('follow success toast', toasts.some(t => t.msg === "You're now following this proposal." && t.type === 'success'), JSON.stringify(toasts.slice(-2)));

  // 7) POST COMMENT -> cache refreshed once, new comment visible
  const before = calls.listProposalComments;
  const submitBtn = { disabled: false };
  const form = { id: 'voiceCommentForm', dataset: { uuid: 'uuid-1' }, _data: { message: 'New comment from the test', anonymous: null }, querySelector: () => submitBtn, closest: () => null, reset() {} };
  for (const fn of (listeners.submit || [])) fn({ target: form, preventDefault: () => {} });
  await tick();
  h = html();
  check('posting a comment refreshes the comment cache (exactly one new request)', calls.listProposalComments === before + 1, `calls=${calls.listProposalComments} before=${before}`);
  check('new comment visible after post', h.includes('New comment from the test'));
  check('comment success toast', toasts.some(t => t.msg === 'Comment posted.' && t.type === 'success'));

  // 8) signed-out flow after definitive resolution (back to list first)
  click({ voiceAction: 'back' });
  await tick(2);
  window.NEXTCloud.currentUser = async () => null;
  for (const fn of (winListeners['next-auth-changed'] || [])) fn();
  await tick();
  h = html();
  check('signed-out after resolution: sign-in panel appears (only now)', h.includes('Sign in to participate'));

  // 9) no browser alert() anywhere
  check('no alert() calls during all scenarios', alertCalls === 0, `alertCalls=${alertCalls}`);

  // ---- report ----
  let pass = 0, fail = 0;
  console.log('');
  for (const [name, ok, detail] of results) {
    if (ok) { pass++; console.log(`[PASS] ${name}`); }
    else { fail++; console.log(`[FAIL] ${name}${detail ? ' -- ' + detail : ''}`); }
  }
  console.log(`\nPERF/UX SMOKE: ${pass}/${results.length} PASS`);
  if (fail) { console.log('SMOKE: FAILURES'); process.exit(1); }
  console.log('SMOKE: ALL PASS');
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(1); });
