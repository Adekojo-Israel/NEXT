// QA harness: regression test for the signed-out flicker on Community Voice.
// Drives the REAL src/community-voice.js with a controllable
// NEXT_AUTH_SESSION_READY promise (the same global auth.js now provides).
const fs = require('fs');
const path = require('path');
const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'community-voice.js'), 'utf8');

let results = [];
const check = (n, ok, d = '') => results.push([n, !!ok, d]);
const tick = async (n = 8) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };

const listeners = {};
const contentStub = {
  innerHTML: '',
  addEventListener: (t, fn) => { (listeners[t] ||= []).push(fn); },
  querySelector: () => null,
  contains: () => true
};
const navStub = { dataset: { page: 'voice' } };
global.document = { querySelector: s => s === '#content' ? contentStub : (s === '.nav-item.active' ? navStub : null) };
const winListeners = {};
global.window = { addEventListener: (t, fn) => { (winListeners[t] ||= []).push(fn); }, scrollTo: () => {}, NEXTToast: () => {}, NEXT_OPEN_AUTH: () => {} };
global.window.window = global.window;

const proposal = { id: 'uuid-1', referenceCode: 'CV-TEST-0001', uuid: 'uuid-1', title: 'Fix the Alaba road', description: 'Damaged road causes flooding.', category: 'Roads', state: 'Lagos', lga: 'Ojo', community: 'Alaba', area: 'Alaba, Ojo, Lagos', isAnonymous: false, status: 'open_for_voting', createdAt: '2026-12-14T09:00:00Z', voteCount: 1, supportCount: 1, opposeCount: 0, myVote: null, followed: false, commentCount: 0, source: 'cloud' };

function makeCloud(listCalls) {
  return {
    enabled: true,
    currentUser: async () => { await window.NEXT_AUTH_SESSION_READY; return makeCloud.user; },
    refreshProfile: async () => ({ role: 'community_member', role_status: 'active' }),
    listProposals: async () => { listCalls.n++; return [proposal]; },
    getProposal: async () => proposal,
    listProposalComments: async () => [],
    listProposalStatusHistory: async () => [],
    subscribeProposalChanges: () => ({ unsubscribe() {} })
  };
}

function report() {
  console.log('');
  let pass = true;
  for (const [n, ok, d] of results) { console.log(`[${ok ? 'PASS' : 'FAIL'}] ${n}${ok ? '' : ' -- ' + d}`); pass = pass && ok; }
  console.log('\nAUTH-FLICKER SMOKE:', pass ? 'ALL PASS' : 'FAILURES');
  process.exit(pass ? 0 : 1);
}

(async () => {
  // ===== scenario 1: authenticated user, session restoration still pending =====
  let resolveReady;
  window.NEXT_AUTH_SESSION_READY = new Promise(r => { resolveReady = r; });
  const listCalls = { n: 0 };
  makeCloud.user = { id: 'user-1' };
  window.NEXTCloud = makeCloud(listCalls);

  eval(code); // load the real module
  check('module loads', typeof window.NEXT_VOICE_PAGE === 'function');

  let html = window.NEXT_VOICE_PAGE(); // boots loadList (in flight, ready pending)
  check('pending session: shows "Checking your NEXT session"', html.includes('Checking your NEXT session'));
  check('pending session: does NOT show "Sign in to participate"', !html.includes('Sign in to participate'), html.slice(0, 200));

  html = window.NEXT_VOICE_PAGE(); // an intermediate re-render while still pending
  check('intermediate render still not sign-in screen', !html.includes('Sign in to participate') && html.includes('Checking your NEXT session'));

  // concurrent triggers while pending must not start duplicate loads
  for (const fn of (winListeners['next-cloud-refresh'] || [])) fn();
  for (const fn of (winListeners['next-auth-changed'] || [])) fn();
  await tick();
  check('no data request fired before session resolved', listCalls.n === 0, `listProposals calls=${listCalls.n}`);

  resolveReady(); // Supabase finishes restoring the persisted session
  await tick();
  html = window.NEXT_VOICE_PAGE();
  check('after restore: dashboard renders (proposal card visible)', html.includes('CV-TEST-0001'));
  check('after restore: sign-in screen never shown', !html.includes('Sign in to participate'));
  check('list loaded exactly once', listCalls.n === 1, `calls=${listCalls.n}`);

  // duplicate concurrent refresh triggers dedupe to a single request
  for (const fn of (winListeners['next-cloud-refresh'] || [])) fn();
  for (const fn of (winListeners['next-auth-changed'] || [])) fn();
  await tick(2);
  const afterBurst = listCalls.n;
  await tick();
  check('burst of auth/refresh events deduped to one extra load', listCalls.n === afterBurst && afterBurst === 2, `calls=${listCalls.n}`);

  // ===== scenario 2: genuinely signed-out user — sign-in panel only AFTER resolution =====
  let resolveReady2;
  window.NEXT_AUTH_SESSION_READY = new Promise(r => { resolveReady2 = r; });
  const calls2 = { n: 0 };
  makeCloud.user = null;
  window.NEXTCloud = makeCloud(calls2);
  eval(code); // fresh module instance (new closure state)

  html = window.NEXT_VOICE_PAGE();
  check('signed-out, pending: shows checking state', html.includes('Checking your NEXT session'));
  check('signed-out, pending: no sign-in button yet', !html.includes('Sign in to participate'));
  resolveReady2();
  await tick();
  html = window.NEXT_VOICE_PAGE();
  check('signed-out, resolved: NOW shows sign-in panel (definitive)', html.includes('Sign in to participate'));
  check('signed-out: no proposals requested', calls2.n === 0, `calls=${calls2.n}`);

  report();
})();
