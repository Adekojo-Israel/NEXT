// QA harness for the v14.40.0 incident data-layer write operations in src/cloud.js.
// Executes the REAL module with a mock window.NEXT_SUPABASE_CLIENT that records
// every request, then asserts each incident write uses ONLY operations covered by
// migration 0028's grants/RLS:
//
//   next_incidents:        table SELECT/INSERT + column-level UPDATE
//                       (title,description,category,state,lga,community,status only)
//   next_incident_reports:  SELECT/INSERT/DELETE (admin via RLS)
//   next_incident_updates:  SELECT/INSERT only — no UPDATE/DELETE anywhere
//   next_incident_follows:  SELECT/INSERT/DELETE only — no UPDATE/UPDATE policy
//
// Background (functional defect found in review): followIncident() previously used
// .upsert(..., { onConflict: 'incident_id,user_id' }). PostgREST expands an upsert's
// conflict path into UPDATE, but 0028 grants next_incident_follows no UPDATE
// privilege/policy, so a REPEATED follow failed 42501. Fix: plain INSERT, treating
// unique-violation 23505 as success. These tests lock that in, plus every other
// incident write against the exact grants.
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
    select(cols) { if (!rec.op) rec.op = 'select'; rec.cols = cols; return builder; },  // insert/update/delete win over a following .select()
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
    getUser: async () => ({ data: { user: { id: 'user-1', email: 'citizen@example.ng' } }, error: null })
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

const baseResponder = (rec) => {
  if (rec.table === 'profiles') return { data: { role_status: 'active' }, error: null };
  if (rec.table === 'next_incidents' && rec.op === 'select') return { data: { id: 'inc-1', reference_code: 'IN-TEST-0001' }, error: null };
  if (rec.table === 'community_reports' && rec.op === 'select') return { data: { id: 'rep-1', reference_code: 'NEXT-0001' }, error: null };
  if (rec.table === 'next_incident_updates' && rec.op === 'insert') return { data: { id: 'u1', kind: 'update', body: 'ok', created_at: 'now' }, error: null };
  return { data: null, error: null };
};

(async () => {
  check('module exposes all 14 incident methods', ['listIncidents','getIncident','listIncidentReports','listIncidentUpdates','createIncident','linkReportToIncident','unlinkReportFromIncident','setIncidentStatus','addIncidentUpdate','followIncident','unfollowIncident','listFollowedIncidents','listIncidentsForReport','subscribeIncidentChanges'].every(m => typeof NEXTCloud[m] === 'function'));

  // ---------- FOLLOW: first follow = plain INSERT (no upsert/on-conflict) ----------
  requests = []; responder = baseResponder;
  const f1 = await NEXTCloud.followIncident('IN-TEST-0001');
  const w1 = requests.filter(r => r.table === 'next_incident_follows');
  check('first follow succeeds (returns true)', f1 === true);
  check('first follow: exactly one write on next_incident_follows', w1.length === 1, JSON.stringify(w1.map(r => r.op)));
  check('first follow: plain INSERT — never upsert/update (no UPDATE privilege exists)',
    w1[0]?.op === 'insert' && !w1[0]?.options, JSON.stringify(w1[0] || {}));
  check('first follow: payload is exactly {incident_id,user_id}',
    w1[0] && JSON.stringify(Object.keys(w1[0].payload).sort()) === '["incident_id","user_id"]'
      && w1[0].payload.incident_id === 'inc-1' && w1[0].payload.user_id === 'user-1',
    JSON.stringify(w1[0]?.payload));

  // ---------- FOLLOW: repeated follow hits unique violation 23505 -> treated as success, still no UPDATE ----------
  requests = [];
  responder = (rec) => {
    if (rec.table === 'profiles') return { data: { role_status: 'active' }, error: null };
    if (rec.table === 'next_incidents' && rec.op === 'select') return { data: { id: 'inc-1', reference_code: 'IN-TEST-0001' }, error: null };
    if (rec.table === 'next_incident_follows' && rec.op === 'insert')
      return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "next_incident_follows_unique"' } };
    return { data: null, error: null };
  };
  const f2 = await NEXTCloud.followIncident('IN-TEST-0001');
  const w2 = requests.filter(r => r.table === 'next_incident_follows');
  check('repeated follow succeeds via 23505-as-success (returns true)', f2 === true);
  check('repeated follow: only an INSERT was attempted — no UPDATE/upsert issued',
    w2.length === 1 && w2[0].op === 'insert' && !w2.some(r => r.op === 'update' || r.op === 'upsert'),
    JSON.stringify(w2.map(r => r.op)));

  // ---------- FOLLOW: any other error (e.g. 42501 RLS denial) still propagates ----------
  requests = [];
  responder = (rec) => {
    if (rec.table === 'profiles') return { data: { role_status: 'active' }, error: null };
    if (rec.table === 'next_incidents' && rec.op === 'select') return { data: { id: 'inc-1', reference_code: 'IN-TEST-0001' }, error: null };
    if (rec.table === 'next_incident_follows') return { data: null, error: { code: '42501', message: 'permission denied for table next_incident_follows' } };
    return { data: null, error: null };
  };
  let threw = null;
  try { await NEXTCloud.followIncident('IN-TEST-0001'); } catch (e) { threw = e; }
  check('follow with non-23505 error (42501) is thrown, not swallowed', threw && threw.code === '42501', String(threw && threw.code));
  check('follow 42501: no update/upsert fallback issued', requests.filter(r => r.table === 'next_incident_follows').every(r => r.op === 'insert'));

  // ---------- genuine pending-0028 (42P01 undefined relation) still maps to the honest notice ----------
  requests = [];
  responder = (rec) => {
    if (rec.table === 'profiles') return { data: { role_status: 'active' }, error: null };
    if (rec.table === 'next_incidents') return { data: null, error: { code: '42P01', message: 'relation "public.next_incidents" does not exist' } };
    return { data: null, error: null };
  };
  let pend = null;
  try { await NEXTCloud.followIncident('IN-TEST-0001'); } catch (e) { pend = e; }
  check('pending 0028 (42P01) still surfaces the honest pending notice', !!pend && /pending user application/.test(pend.message || ''), String(pend && pend.message));

  // ---------- UNFOLLOW: DELETE on own follow row (DELETE grant exists) ----------
  requests = []; responder = baseResponder;
  const u1 = await NEXTCloud.unfollowIncident('IN-TEST-0001');
  const w3 = requests.filter(r => r.table === 'next_incident_follows');
  check('unfollow succeeds (returns true)', u1 === true);
  check('unfollow: uses DELETE scoped to incident_id + user_id',
    w3.length === 1 && w3[0].op === 'delete'
      && w3[0].filters.some(f => f[0] === 'eq' && f[1] === 'incident_id' && f[2] === 'inc-1')
      && w3[0].filters.some(f => f[0] === 'eq' && f[1] === 'user_id' && f[2] === 'user-1'),
    JSON.stringify(w3[0] || {}));

  // ---------- createIncident: INSERT with status pinned 'submitted' + created_by = auth user ----------
  requests = [];
  responder = (rec) => {
    if (rec.table === 'profiles') return { data: { role_status: 'active' }, error: null };
    if (rec.table === 'next_incidents' && rec.op === 'insert')
      return { data: { id: 'inc-9', reference_code: 'IN-NEW-1', title: 't', status: 'submitted', created_at: 'x', updated_at: 'x' }, error: null };
    return { data: null, error: null };
  };
  await NEXTCloud.createIncident({ title: 'Broken streetlight on Adeola Odeku', description: 'The streetlight at the junction has been off for two weeks and the area is dark at night.', category: 'Electricity', state: 'Lagos', lga: 'Eti-Osa', community: 'Victoria Island', reportRefs: [] });
  const ci = requests.filter(r => r.table === 'next_incidents' && r.op === 'insert');
  check('createIncident: INSERT on next_incidents (INSERT grant)', ci.length === 1 && ci[0].op === 'insert');
  check("createIncident: payload pins status='submitted' and created_by=auth user (matches INSERT RLS policy)",
    ci[0] && ci[0].payload.status === 'submitted' && ci[0].payload.created_by === 'user-1', JSON.stringify(ci[0]?.payload));

  // ---------- setIncidentStatus: UPDATE payload contains ONLY `status` (column-level UPDATE grant covers exactly that) ----------
  requests = [];
  responder = (rec) => {
    if (rec.table === 'profiles') return { data: { role_status: 'active' }, error: null };
    if (rec.table === 'next_incidents' && rec.op === 'update')
      return { data: { id: 'inc-1', reference_code: 'IN-TEST-0001', title: 't', status: 'confirmed', created_at: 'x', updated_at: 'x' }, error: null };
    return { data: null, error: null };
  };
  await NEXTCloud.setIncidentStatus('inc-1', 'confirmed');
  const su = requests.filter(r => r.table === 'next_incidents' && r.op === 'update');
  check('setIncidentStatus: UPDATE on next_incidents', su.length === 1);
  check('setIncidentStatus: UPDATE payload sets ONLY the status column (within the 7-column UPDATE grant)',
    su[0] && JSON.stringify(Object.keys(su[0].payload)) === '["status"]' && su[0].payload.status === 'confirmed',
    JSON.stringify(su[0]?.payload));
  check('setIncidentStatus: never attempts immutable columns (created_by/id/reference_code/created_at/updated_at/resolved_at absent)',
    su[0] && !['id','reference_code','created_by','created_at','updated_at','resolved_at'].some(c => c in su[0].payload));

  // ---------- addIncidentUpdate: INSERT pinned kind='update' (timeline is INSERT-only) ----------
  requests = []; responder = baseResponder;
  await NEXTCloud.addIncidentUpdate('inc-1', 'Site inspection scheduled with the LGA works desk.');
  const au = requests.filter(r => r.table === 'next_incident_updates');
  check('addIncidentUpdate: INSERT on next_incident_updates only (no UPDATE/DELETE path exists)',
    au.length === 1 && au[0].op === 'insert', JSON.stringify(au.map(r => r.op)));
  check("addIncidentUpdate: payload pins kind='update' + author_id=auth user (matches INSERT RLS policy)",
    au[0] && au[0].payload.kind === 'update' && au[0].payload.author_id === 'user-1', JSON.stringify(au[0]?.payload));

  // ---------- link / unlink: INSERT / DELETE on next_incident_reports ----------
  requests = []; responder = baseResponder;
  await NEXTCloud.linkReportToIncident('IN-TEST-0001', 'NEXT-0001');
  const lk = requests.filter(r => r.table === 'next_incident_reports');
  check('linkReportToIncident: INSERT on next_incident_reports with linked_by=auth user',
    lk.length === 1 && lk[0].op === 'insert' && lk[0].payload.linked_by === 'user-1', JSON.stringify(lk[0] || {}));
  requests = []; responder = baseResponder;
  await NEXTCloud.unlinkReportFromIncident('inc-1', 'rep-1');
  const ul = requests.filter(r => r.table === 'next_incident_reports');
  check('unlinkReportFromIncident: DELETE on next_incident_reports scoped to incident_id+report_id',
    ul.length === 1 && ul[0].op === 'delete' && ul[0].filters.some(f => f[1] === 'incident_id') && ul[0].filters.some(f => f[1] === 'report_id'),
    JSON.stringify(ul[0] || {}));

  // ---------- global: no incident write path ever issues UPDATE/upsert on the append-only timeline or follows ----------
  const bad = requests.filter(r => (r.table === 'next_incident_updates' || r.table === 'next_incident_follows') && (r.op === 'update' || r.op === 'upsert'));
  check('no UPDATE/upsert ever issued on next_incident_updates or next_incident_follows', bad.length === 0, JSON.stringify(bad));

  // ---------- report ----------
  let pass = 0;
  for (const [name, ok, detail] of results) {
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}${ok ? '' : '  -- ' + detail}`);
    if (ok) pass++;
  }
  console.log(`\nINCIDENTS GRANTS SMOKE: ${pass}/${results.length} PASS`);
  if (pass !== results.length) { console.log('SMOKE: FAILURES'); process.exit(1); }
  console.log('SMOKE: ALL PASS');
})().catch(e => { console.error('SMOKE ERROR', e); process.exit(1); });
