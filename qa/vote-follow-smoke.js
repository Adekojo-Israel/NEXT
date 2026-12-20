// QA harness for the Community Voice vote/follow data layer in src/cloud.js.
// Executes the REAL module with a mock window.NEXT_SUPABASE_CLIENT that records
// every request, then asserts the exact PostgREST operations used for
// follow / support / oppose / remove-vote / unfollow.
//
// Background (live 403 bug, rev E): PostgREST's .upsert() expands to
//   INSERT ... ON CONFLICT (cols) DO UPDATE SET <every payload column>
// which requires UPDATE privilege on EVERY payload column. Migration 0022
// grants only column-level `update (support)` on next_proposal_votes and NO
// update grant on next_proposal_follows, so both merge-upserts failed with
// SQLSTATE 42501 -> HTTP 403. The fix: plain INSERT (+23505 fallback to a
// column-level UPDATE of `support` only) for votes, and ON CONFLICT DO
// NOTHING (ignoreDuplicates) for follows. These tests lock that in.
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src', 'cloud.js');
const code = fs.readFileSync(SRC, 'utf8');

let results = [];
function check(name, ok, detail = '') { results.push([name, !!ok, detail]); }

// ---- request log + responder ----
let requests = [];
let responder = () => ({ data: null, error: null });

function makeBuilder(table) {
  const rec = { table, op: null, payload: null, options: null, filters: [] };
  requests.push(rec);
  const builder = {
    select(cols) { rec.op = 'select'; rec.cols = cols; return builder; },
    insert(payload) { rec.op = 'insert'; rec.payload = payload; return builder; },
    upsert(payload, options) { rec.op = 'upsert'; rec.payload = payload; rec.options = options; return builder; },
    update(payload) { rec.op = 'update'; rec.payload = payload; return builder; },
    delete() { rec.op = 'delete'; return builder; },
    eq(col, val) { rec.filters.push(['eq', col, val]); return builder; },
    in(col, vals) { rec.filters.push(['in', col, vals]); return builder; },
    order() { return builder; },
    limit() { return builder; },
    single() { rec.single = true; return builder; },
    maybeSingle() { rec.maybeSingle = true; return builder; },
    then(onFulfilled, onRejected) {
      return Promise.resolve(responder(rec)).then(onFulfilled, onRejected);
    }
  };
  return builder;
}

const mockClient = {
  auth: {
    getUser: async () => ({ data: { user: { id: 'user-1', email: 'voter@example.ng' } }, error: null })
  },
  from: (table) => makeBuilder(table),
  channel: () => ({ on() { return this; }, subscribe() { return this; } })
};

// ---- window/document stubs ----
const winListeners = {};
global.window = {
  NEXT_SUPABASE_CLIENT: mockClient,
  NEXT_AUTH_SESSION_READY: Promise.resolve(),
  addEventListener: (t, fn) => { (winListeners[t] ||= []).push(fn); },
  dispatchEvent: () => true,
  NEXT_OPEN_AUTH: () => {}
};
global.window.window = global.window;
global.CustomEvent = class { constructor(type) { this.type = type; } };
global.document = { querySelector: () => null };

// ---- load the real module ----
eval(code);
const NEXTCloud = global.window.NEXTCloud;

const defaultResponder = (rec) => {
  if (rec.table === 'profiles') return { data: { role_status: 'active' }, error: null };
  if (rec.table === 'next_proposal_vote_totals') {
    return { data: { proposal_id: 'p1', vote_count: 5, support_count: 3, oppose_count: 2 }, error: null };
  }
  return { data: null, error: null };
};

(async () => {
  check('module exposes vote/follow methods', ['voteProposal', 'removeVote', 'followProposal', 'unfollowProposal', 'getProposalTotals'].every(m => typeof NEXTCloud[m] === 'function'));

  // 1) First-time vote: plain INSERT only, no upsert/on_conflict on votes.
  requests = []; responder = defaultResponder;
  const totals1 = await NEXTCloud.voteProposal('p1', true);
  const voteReqs = requests.filter(r => r.table === 'next_proposal_votes');
  check('first vote: exactly one write request on next_proposal_votes', voteReqs.length === 1, JSON.stringify(voteReqs.map(r => r.op)));
  check('first vote: uses plain insert (no upsert/on_conflict)', voteReqs[0]?.op === 'insert' && !voteReqs[0]?.options, JSON.stringify(voteReqs[0] || {}));
  check('first vote: insert payload is exactly {proposal_id,user_id,support}',
    voteReqs[0] && JSON.stringify(Object.keys(voteReqs[0].payload).sort()) === '["proposal_id","support","user_id"]'
      && voteReqs[0].payload.proposal_id === 'p1' && voteReqs[0].payload.user_id === 'user-1' && voteReqs[0].payload.support === true,
    JSON.stringify(voteReqs[0]?.payload));
  check('first vote: returns totals from the vote-totals view', totals1 && totals1.voteCount === 5 && totals1.supportCount === 3 && totals1.opposeCount === 2, JSON.stringify(totals1));

  // 2) Repeat vote (row exists -> 23505): falls back to UPDATE of `support` ONLY.
  requests = [];
  responder = (rec) => {
    if (rec.table === 'profiles') return { data: { role_status: 'active' }, error: null };
    if (rec.table === 'next_proposal_vote_totals') return { data: { proposal_id: 'p1', vote_count: 5, support_count: 2, oppose_count: 3 }, error: null };
    if (rec.table === 'next_proposal_votes' && rec.op === 'insert') return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "next_proposal_votes_pkey"' } };
    return { data: null, error: null };
  };
  const totals2 = await NEXTCloud.voteProposal('p1', false);
  const vReqs = requests.filter(r => r.table === 'next_proposal_votes');
  check('repeat vote: insert attempted first, then one update', vReqs.length === 2 && vReqs[0].op === 'insert' && vReqs[1].op === 'update', JSON.stringify(vReqs.map(r => r.op)));
  const upd = vReqs[1];
  check('repeat vote: UPDATE sets ONLY the support column (column-level grant covers it)',
    upd && JSON.stringify(Object.keys(upd.payload)) === '["support"]' && upd.payload.support === false, JSON.stringify(upd?.payload));
  check('repeat vote: UPDATE is scoped to own row (proposal_id + user_id filters)',
    upd && upd.filters.some(f => f[0] === 'eq' && f[1] === 'proposal_id' && f[2] === 'p1') && upd.filters.some(f => f[0] === 'eq' && f[1] === 'user_id' && f[2] === 'user-1'),
    JSON.stringify(upd?.filters));
  check('repeat vote: returns refreshed totals', totals2 && totals2.supportCount === 2 && totals2.opposeCount === 3, JSON.stringify(totals2));

  // 3) Non-23505 insert error propagates, no update issued.
  requests = [];
  responder = (rec) => {
    if (rec.table === 'profiles') return { data: { role_status: 'active' }, error: null };
    if (rec.table === 'next_proposal_votes') return { data: null, error: { code: '42501', message: 'permission denied for table next_proposal_votes' } };
    return { data: null, error: null };
  };
  let threw = null;
  try { await NEXTCloud.voteProposal('p1', true); } catch (e) { threw = e; }
  check('vote insert failure (42501) is thrown, not swallowed', threw && threw.code === '42501', String(threw && threw.code));
  check('vote insert failure: no UPDATE fallback issued', requests.filter(r => r.table === 'next_proposal_votes').length === 1);

  // 4) Non-boolean vote rejected before any request.
  requests = []; responder = defaultResponder;
  let badThrew = false;
  try { await NEXTCloud.voteProposal('p1', 'yes'); } catch { badThrew = true; }
  check('non-boolean vote rejected before any votes request', badThrew && requests.filter(r => r.table === 'next_proposal_votes').length === 0);

  // 5) Follow: ON CONFLICT DO NOTHING (ignoreDuplicates) — needs only INSERT + SELECT.
  requests = []; responder = defaultResponder;
  const followed = await NEXTCloud.followProposal('p1');
  const fReqs = requests.filter(r => r.table === 'next_proposal_follows');
  check('follow: exactly one request on next_proposal_follows', fReqs.length === 1, JSON.stringify(fReqs.map(r => r.op)));
  check('follow: upsert uses ignoreDuplicates (DO NOTHING) with the composite conflict target',
    fReqs[0]?.op === 'upsert' && fReqs[0].options?.onConflict === 'proposal_id,user_id' && fReqs[0].options?.ignoreDuplicates === true,
    JSON.stringify(fReqs[0] || {}));
  check('follow: returns true', followed === true);

  // 6) Follow failure propagates.
  requests = [];
  responder = (rec) => {
    if (rec.table === 'profiles') return { data: { role_status: 'active' }, error: null };
    if (rec.table === 'next_proposal_follows') return { data: null, error: { code: '42501', message: 'permission denied' } };
    return { data: null, error: null };
  };
  let fThrew = null;
  try { await NEXTCloud.followProposal('p1'); } catch (e) { fThrew = e; }
  check('follow failure is thrown', fThrew && fThrew.code === '42501');

  // 7) Unfollow: DELETE scoped to own row.
  requests = []; responder = defaultResponder;
  await NEXTCloud.unfollowProposal('p1');
  const uf = requests.filter(r => r.table === 'next_proposal_follows');
  check('unfollow: delete on next_proposal_follows scoped to proposal_id + user_id',
    uf.length === 1 && uf[0].op === 'delete' && uf[0].filters.some(f => f[1] === 'proposal_id' && f[2] === 'p1') && uf[0].filters.some(f => f[1] === 'user_id' && f[2] === 'user-1'),
    JSON.stringify(uf[0] || {}));

  // 8) Remove vote: DELETE scoped to own row.
  requests = []; responder = defaultResponder;
  await NEXTCloud.removeVote('p1');
  const rv = requests.filter(r => r.table === 'next_proposal_votes');
  check('remove vote: delete on next_proposal_votes scoped to proposal_id + user_id',
    rv.length === 1 && rv[0].op === 'delete' && rv[0].filters.some(f => f[1] === 'proposal_id' && f[2] === 'p1') && rv[0].filters.some(f => f[1] === 'user_id' && f[2] === 'user-1'),
    JSON.stringify(rv[0] || {}));

  // 9) Cross-cutting security: no merge-duplicates upsert on votes/follows ever.
  requests = []; responder = defaultResponder;
  await NEXTCloud.voteProposal('p1', true).catch(() => {});
  await NEXTCloud.followProposal('p1').catch(() => {});
  await NEXTCloud.removeVote('p1').catch(() => {});
  await NEXTCloud.unfollowProposal('p1').catch(() => {});
  const mergeUpserts = requests.filter(r => r.op === 'upsert' && r.options?.onConflict && !r.options?.ignoreDuplicates
    && (r.table === 'next_proposal_votes' || r.table === 'next_proposal_follows'));
  check('security: no merge-duplicates upsert on votes/follows in any action', mergeUpserts.length === 0, JSON.stringify(mergeUpserts));
  const badUpdates = requests.filter(r => r.op === 'update' && r.table === 'next_proposal_votes'
    && Object.keys(r.payload || {}).some(k => k !== 'support'));
  check('security: votes UPDATE payload never touches proposal_id/user_id/created_at', badUpdates.length === 0, JSON.stringify(badUpdates));

  // 10) Totals read only from the aggregate view, never from the base votes table.
  requests = []; responder = defaultResponder;
  await NEXTCloud.getProposalTotals('p1');
  const viewSel = requests.filter(r => r.op === 'select' && r.table === 'next_proposal_vote_totals');
  const baseSel = requests.filter(r => r.op === 'select' && r.table === 'next_proposal_votes');
  check('totals: SELECT comes from next_proposal_vote_totals (aggregate view only), never the base votes table',
    viewSel.length === 1 && !viewSel[0].cols.includes('user_id') && baseSel.length === 0,
    JSON.stringify(requests.filter(r => r.op === 'select').map(r => [r.table, r.cols])));

  // ---- report ----
  let pass = 0, fail = 0;
  for (const [name, ok, detail] of results) {
    if (ok) { pass++; console.log(`[PASS] ${name}`); }
    else { fail++; console.log(`[FAIL] ${name}${detail ? ' -- ' + detail : ''}`); }
  }
  console.log(`\nVOTE/FOLLOW SMOKE: ${pass}/${results.length} PASS`);
  if (fail) { console.log('SMOKE: FAILURES'); process.exit(1); }
  console.log('SMOKE: ALL PASS');
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(1); });
