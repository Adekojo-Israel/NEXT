// QA harness for the v14.33.0 proposal↔report link layer in src/cloud.js.
// Executes the REAL module with a mock window.NEXT_SUPABASE_CLIENT that records
// every request, and asserts the exact PostgREST operations used to link,
// unlink, list linked reports and build the progress feed.
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src', 'cloud.js');
const code = fs.readFileSync(SRC, 'utf8');

let results = [];
function check(name, ok, detail = '') { results.push([name, !!ok, detail]); }

let requests = [];
let responder = () => ({ data: null, error: null });
function makeBuilder(table) {
  const rec = { table, op: null, payload: null, options: null, filters: [] };
  requests.push(rec);
  const b = {
    select(cols) { rec.op = 'select'; rec.cols = cols; return b; },
    insert(payload) { rec.op = 'insert'; rec.payload = payload; return b; },
    upsert(payload, options) { rec.op = 'upsert'; rec.payload = payload; rec.options = options; return b; },
    update(payload) { rec.op = 'update'; rec.payload = payload; return b; },
    delete() { rec.op = 'delete'; return b; },
    eq(c, v) { rec.filters.push(['eq', c, v]); return b; },
    in(c, v) { rec.filters.push(['in', c, v]); return b; },
    order() { return b; }, limit() { return b; },
    single() { rec.single = true; return b; }, maybeSingle() { rec.maybeSingle = true; return b; },
    then(f, r) { return Promise.resolve(responder(rec)).then(f, r); }
  };
  return b;
}
const mockClient = {
  auth: { getUser: async () => ({ data: { user: { id: 'user-1' } }, error: null }) },
  from: t => makeBuilder(t),
  channel: () => ({ on() { return this; }, subscribe() { return this; } })
};
global.window = {
  NEXT_SUPABASE_CLIENT: mockClient,
  NEXT_AUTH_SESSION_READY: Promise.resolve(),
  NEXT_CURRENT_USER: { id: 'user-1' },
  addEventListener: () => {}, dispatchEvent: () => true, NEXT_OPEN_AUTH: () => {}
};
global.window.window = global.window;
global.CustomEvent = class { constructor(t) { this.type = t; } };
global.document = { querySelector: () => null };

eval(code);
const NEXTCloud = global.window.NEXTCloud;

const baseResponder = (rec) => {
  if (rec.table === 'profiles' && rec.op === 'select' && rec.cols === 'role_status') return { data: { role_status: 'active' }, error: null };
  if (rec.table === 'profiles' && rec.op === 'select' && rec.cols === 'role') return { data: { role: 'community_member' }, error: null };
  return { data: null, error: null };
};

(async () => {
  check('module exposes link methods', ['linkReportToProposal', 'unlinkReportFromProposal', 'listProposalReports', 'listProposalProgress'].every(m => typeof NEXTCloud[m] === 'function'));

  // 1) linkReportToProposal happy path: RLS-scoped lookups + plain INSERT (no upsert)
  requests = []; responder = (rec) => {
    if (rec.table === 'profiles') return baseResponder(rec);
    if (rec.table === 'next_community_proposals') return { data: { id: 'p1' }, error: null };
    if (rec.table === 'community_reports') return { data: { id: 'r1', reference_code: 'NX-20261214-AB12' }, error: null };
    return { data: null, error: null };
  };
  const linkRes = await NEXTCloud.linkReportToProposal('p1', 'nx-20261214-ab12'); // case-insensitive ref
  const ins = requests.filter(r => r.table === 'next_proposal_report_links');
  check('link: exactly one write on next_proposal_report_links', ins.length === 1 && ins[0].op === 'insert', JSON.stringify(ins.map(r => r.op)));
  check('link: plain insert, NO upsert/onConflict (no UPDATE grant needed)', ins[0].op === 'insert' && !ins[0].options, JSON.stringify(ins[0].options));
  check('link: payload is {proposal_id, report_id, linked_by=self}', JSON.stringify(ins[0].payload) === JSON.stringify({ proposal_id: 'p1', report_id: 'r1', linked_by: 'user-1' }), JSON.stringify(ins[0].payload));
  check('link: proposal looked up through RLS select first', requests.some(r => r.table === 'next_community_proposals' && r.op === 'select' && r.filters.some(f => f[0] === 'eq' && f[1] === 'id' && f[2] === 'p1')));
  check('link: report looked up by reference_code (uppercased)', requests.some(r => r.table === 'community_reports' && r.filters.some(f => f[1] === 'reference_code' && f[2] === 'NX-20261214-AB12')));
  check('link: returns reportRef', linkRes && linkRes.reportRef === 'NX-20261214-AB12' && linkRes.alreadyLinked === false, JSON.stringify(linkRes));

  // 2) duplicate link -> 23505 -> alreadyLinked, no error
  requests = []; responder = (rec) => {
    if (rec.table === 'profiles') return baseResponder(rec);
    if (rec.table === 'next_community_proposals') return { data: { id: 'p1' }, error: null };
    if (rec.table === 'community_reports') return { data: { id: 'r1', reference_code: 'NX-20261214-AB12' }, error: null };
    if (rec.table === 'next_proposal_report_links') return { data: null, error: { code: '23505', message: 'duplicate key' } };
    return { data: null, error: null };
  };
  const dup = await NEXTCloud.linkReportToProposal('p1', 'NX-20261214-AB12');
  check('duplicate link: 23505 mapped to alreadyLinked, not an error', dup && dup.alreadyLinked === true, JSON.stringify(dup));

  // 3) invalid reference rejected before any request
  requests = []; responder = baseResponder;
  let threw = null;
  try { await NEXTCloud.linkReportToProposal('p1', 'not-a-ref'); } catch (e) { threw = e; }
  check('invalid reference rejected before any request', threw && requests.filter(r => r.table === 'next_proposal_report_links').length === 0, String(threw && threw.message));

  // 4) invisible report (RLS returns nothing) -> clear error, no insert
  requests = []; responder = (rec) => {
    if (rec.table === 'profiles') return baseResponder(rec);
    if (rec.table === 'next_community_proposals') return { data: { id: 'p1' }, error: null };
    if (rec.table === 'community_reports') return { data: null, error: null }; // RLS hid it
    return { data: null, error: null };
  };
  let hidThrew = null;
  try { await NEXTCloud.linkReportToProposal('p1', 'NX-20261214-ZZ99'); } catch (e) { hidThrew = e; }
  check('invisible/private report: clear error, no link inserted', hidThrew && /not found|not visible/i.test(hidThrew.message) && requests.filter(r => r.table === 'next_proposal_report_links').length === 0, String(hidThrew && hidThrew.message));

  // 5) unlink: delete scoped to proposal + report
  requests = []; responder = baseResponder;
  await NEXTCloud.unlinkReportFromProposal('p1', 'r1');
  const del = requests.filter(r => r.table === 'next_proposal_report_links');
  check('unlink: single delete with eq proposal_id + report_id', del.length === 1 && del[0].op === 'delete' && del[0].filters.some(f => f[1] === 'proposal_id' && f[2] === 'p1') && del[0].filters.some(f => f[1] === 'report_id' && f[2] === 'r1'), JSON.stringify(del[0] || {}));

  // 6) listProposalReports: links select + reports .in() (RLS), no identity leak in output
  requests = []; responder = (rec) => {
    if (rec.table === 'profiles') return baseResponder(rec);
    if (rec.table === 'next_proposal_report_links') return { data: [{ id: 'l1', report_id: 'r1', linked_by: 'user-1', created_at: '2026-12-14T10:00:00Z' }], error: null };
    if (rec.table === 'community_reports') return { data: [{ id: 'r1', reference_code: 'NX-20261214-AB12', title: 'Flooded road', category: 'Roads', status: 'in_progress', verification_status: 'verified', state: 'Lagos', lga: 'Ojo', community: 'Alaba', location_privacy: 'general', created_at: '2026-12-14T09:00:00Z' }], error: null };
    return { data: null, error: null };
  };
  const list = await NEXTCloud.listProposalReports('p1');
  const linksSel = requests.find(r => r.table === 'next_proposal_report_links');
  const repSel = requests.find(r => r.table === 'community_reports');
  check('list: links selected with eq proposal_id', linksSel && linksSel.op === 'select' && linksSel.filters.some(f => f[1] === 'proposal_id' && f[2] === 'p1'));
  check('list: reports fetched by .in(id, ids) so report RLS applies', repSel && repSel.filters.some(f => f[0] === 'in' && f[1] === 'id'), JSON.stringify(repSel && repSel.filters));
  check('list: report select never includes owner_id', repSel && !/owner_id/.test(repSel.cols), repSel && repSel.cols);
  check('list: mapped output exposes NO raw user id (linked_by -> boolean only)', list.length === 1 && list[0].referenceCode === 'NX-20261214-AB12' && !('linkedBy' in list[0]) && list[0].canUnlink === true && !JSON.stringify(list[0]).includes('user-1'), JSON.stringify(list[0]));
  check('list: includes status + verification + area', list[0].status === 'in_progress' && list[0].verificationStatus === 'verified' && list[0].area === 'Alaba, Ojo, Lagos');

  // 7) listProposalProgress: merges proposal history + linked report updates, sorted desc, no actor/author ids
  requests = []; responder = (rec) => {
    if (rec.table === 'profiles') return baseResponder(rec);
    if (rec.table === 'next_proposal_report_links') return { data: [{ id: 'l1', report_id: 'r1', linked_by: 'user-1', created_at: '2026-12-14T10:00:00Z' }], error: null };
    if (rec.table === 'community_reports') return { data: [{ id: 'r1', reference_code: 'NX-20261214-AB12', title: 'Flooded road', category: 'Roads', status: 'in_progress', verification_status: 'unverified', state: 'Lagos', lga: 'Ojo', community: 'Alaba', location_privacy: 'general', created_at: '2026-12-14T09:00:00Z' }], error: null };
    if (rec.table === 'next_proposal_status_history') return { data: [{ id: 'h1', old_status: 'submitted', new_status: 'open_for_voting', note: 'Status changed through authorised NEXT workflow', created_at: '2026-12-14T11:00:00Z' }], error: null };
    if (rec.table === 'public_incident_updates') return { data: [{ id: 'u1', report_id: 'r1', update_type: 'Progress update', message: 'Drainage cleared on the main stretch.', created_at: '2026-12-14T12:00:00Z' }], error: null };
    return { data: null, error: null };
  };
  const prog = await NEXTCloud.listProposalProgress('p1');
  const histSel = requests.find(r => r.table === 'next_proposal_status_history');
  const updSel = requests.find(r => r.table === 'public_incident_updates');
  check('progress: proposal history select excludes actor_id', histSel && !/actor_id/.test(histSel.cols), histSel && histSel.cols);
  check('progress: public updates select excludes author_id', updSel && !/author_id/.test(updSel.cols), updSel && updSel.cols);
  check('progress: updates fetched by .in(report_id, ...)', updSel && updSel.filters.some(f => f[0] === 'in' && f[1] === 'report_id'), JSON.stringify(updSel && updSel.filters));
  check('progress: merged entries sorted newest-first', prog.entries.length === 2 && new Date(prog.entries[0].at) > new Date(prog.entries[1].at), JSON.stringify(prog.entries.map(e => e.at)));
  check('progress: entries tagged with kind + source (report ref)', prog.entries.some(e => e.kind === 'report-update' && e.source === 'NX-20261214-AB12') && prog.entries.some(e => e.kind === 'proposal-status' && e.source === 'Proposal'));
  check('progress: report summary carries status/verification', prog.reports.length === 1 && prog.reports[0].status === 'in_progress' && prog.reports[0].verificationStatus === 'unverified');

  // 8) realtime channel covers the links table
  const src = code;
  check('realtime: subscribeProposalChanges includes next_proposal_report_links', src.includes("table: 'next_proposal_report_links'"));

  // ---- report ----
  let pass = 0, fail = 0;
  console.log('');
  for (const [name, ok, detail] of results) {
    if (ok) { pass++; console.log(`[PASS] ${name}`); }
    else { fail++; console.log(`[FAIL] ${name}${detail ? ' -- ' + detail : ''}`); }
  }
  console.log(`\nPROPOSAL-LINKS SMOKE: ${pass}/${results.length} PASS`);
  if (fail) { console.log('SMOKE: FAILURES'); process.exit(1); }
  console.log('SMOKE: ALL PASS');
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(1); });
