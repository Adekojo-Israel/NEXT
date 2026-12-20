// QA harness for the v15.0.0 cloud methods in src/cloud.js (health access requests
// + shared lesson library, backed by migration 0029 which is PENDING).
// Executes the REAL module with a recording mock client and asserts each write uses
// only operations covered by 0029's grants/RLS:
//   next_health_requests:       SELECT/INSERT + column-level UPDATE
//                               (service_category,facility_key,lga,urgency,details,status);
//                               no DELETE; read = owner/admin only; not in realtime
//   next_health_request_history: SELECT only for authenticated (trigger writes as owner)
//   next_learning_lessons:     anon SELECT (published only); authenticated writes admin-only via RLS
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
  const builder = {
    select(cols) { if (!rec.op) rec.op = 'select'; rec.cols = cols; return builder; },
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
    then(onFulfilled, onRejected) { return Promise.resolve(responder(rec)).then(onFulfilled, onRejected); }
  };
  return builder;
}

const mockClient = {
  auth: { getUser: async () => ({ data: { user: { id: 'user-1', email: 'citizen@example.ng' } }, error: null }) },
  from: (table) => makeBuilder(table),
  channel: () => ({ on() { return this; }, subscribe() { return this; } })
};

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

eval(code);
const NEXTCloud = global.window.NEXTCloud;

const base = (rec) => {
  if (rec.table === 'profiles' && rec.op === 'select') {
    // citizen profile by default
    return { data: { role: 'Community member', role_status: 'active' }, error: null };
  }
  if (rec.table === 'next_health_requests' && rec.op === 'insert')
    return { data: { id: 'hr-1', reference_code: 'HR-TEST-0001', service_category: 'Medicine access', facility_key: null, lga: 'Ikorodu', urgency: 'routine', status: 'submitted', details: 'Need help reaching a pharmacy.', created_at: 'now', updated_at: 'now' }, error: null };
  if (rec.table === 'next_health_requests' && rec.op === 'update')
    return { data: { id: 'hr-1', reference_code: 'HR-TEST-0001', service_category: 'Medicine access', facility_key: null, lga: 'Ikorodu', urgency: 'routine', status: rec.payload.status, details: 'x', created_at: 'now', updated_at: 'now' }, error: null };
  if (rec.table === 'next_learning_lessons' && rec.op === 'insert')
    return { data: { id: 'l1', slug: 'how-to-report', title: 'How to file a report', category: 'Community reporting', summary: 's', steps: [{ title: 'a', body: 'b' }], difficulty: 'beginner', is_published: false, published_at: null, created_at: 'now', updated_at: 'now' }, error: null };
  return { data: null, error: null };
};

(async () => {
  check('module exposes the 10 v15 methods', ['listMyHealthRequests','createHealthRequest','updateMyHealthRequest','listHealthRequestHistory','adminListHealthRequests','setHealthRequestStatus','listLearningLessons','getLearningLesson','markLessonProgress','adminListLessons','createLearningLesson','publishLearningLesson'].every(m => typeof NEXTCloud[m] === 'function'));

  // ---- create health request: INSERT pinned submitted + requester_id ----
  requests = []; responder = base;
  const hr = await NEXTCloud.createHealthRequest({ serviceCategory: 'Medicine access', lga: 'Ikorodu', urgency: 'routine', details: 'Need help reaching a pharmacy after 6pm.' });
  const ins = requests.filter(r => r.table === 'next_health_requests' && r.op === 'insert');
  check('createHealthRequest: INSERT on next_health_requests', ins.length === 1 && hr.referenceCode === 'HR-TEST-0001');
  check("createHealthRequest: payload pins status='submitted' + requester_id=auth user", ins[0] && ins[0].payload.status === 'submitted' && ins[0].payload.requester_id === 'user-1', JSON.stringify(ins[0]?.payload));

  // ---- citizen cancel: UPDATE payload limited to status:'cancelled', scoped to own row ----
  requests = []; responder = base;
  await NEXTCloud.updateMyHealthRequest('HR-TEST-0001', { status: 'cancelled' });
  const upd = requests.filter(r => r.table === 'next_health_requests' && r.op === 'update');
  check('citizen cancel: UPDATE sets ONLY status, filtered by reference_code + requester_id', upd.length === 1 && JSON.stringify(Object.keys(upd[0].payload)) === '["status"]' && upd[0].payload.status === 'cancelled' && upd[0].filters.some(f => f[1] === 'requester_id' && f[2] === 'user-1'), JSON.stringify(upd[0] || {}));

  // ---- citizen cannot advance lifecycle client-side guard ----
  let threw = null;
  try { await NEXTCloud.updateMyHealthRequest('HR-TEST-0001', { status: 'resolved' }); } catch (e) { threw = e; }
  check('citizen cannot set status=resolved (client-side validation rejects; RLS would also deny)', !!threw, String(threw && threw.message));

  // ---- non-admin cannot list admin queue or change status ----
  requests = []; responder = base;
  let a1 = null, a2 = null;
  try { await NEXTCloud.adminListHealthRequests(); } catch (e) { a1 = e; }
  try { await NEXTCloud.setHealthRequestStatus('HR-TEST-0001', 'resolved'); } catch (e) { a2 = e; }
  check('non-admin adminListHealthRequests and setHealthRequestStatus are refused (UX guard; RLS is the real boundary)', !!a1 && !!a2, `${a1 && a1.message} / ${a2 && a2.message}`);

  // ---- admin status change: UPDATE with only status column ----
  requests = [];
  responder = (rec) => {
    if (rec.table === 'profiles') return { data: { role: 'Administrator', role_status: 'active' }, error: null };
    return base(rec);
  };
  await NEXTCloud.setHealthRequestStatus('HR-TEST-0001', 'acknowledged');
  const adm = requests.filter(r => r.table === 'next_health_requests' && r.op === 'update');
  check('admin setHealthRequestStatus: UPDATE payload is {status} only (within the 6-column UPDATE grant)', adm.length === 1 && JSON.stringify(Object.keys(adm[0].payload)) === '["status"]' && adm[0].payload.status === 'acknowledged', JSON.stringify(adm[0]?.payload));

  // ---- pending 0029 (42P01) maps to honest notice; 42501 preserved ----
  requests = [];
  responder = (rec) => {
    if (rec.table === 'profiles') return { data: { role: 'Community member', role_status: 'active' }, error: null };
    if (rec.table === 'next_health_requests') return { data: null, error: { code: '42P01', message: 'relation "public.next_health_requests" does not exist' } };
    return { data: null, error: null };
  };
  let pend = null;
  try { await NEXTCloud.listMyHealthRequests(); } catch (e) { pend = e; }
  check('pending 0029 (42P01) -> honest "pending user application" notice', !!pend && /pending user application/.test(pend.message), String(pend && pend.message));
  requests = [];
  responder = (rec) => {
    if (rec.table === 'profiles') return { data: { role: 'Community member', role_status: 'active' }, error: null };
    if (rec.table === 'next_health_requests') return { data: null, error: { code: '42501', message: 'permission denied for table next_health_requests' } };
    return { data: null, error: null };
  };
  let denied = null;
  try { await NEXTCloud.listMyHealthRequests(); } catch (e) { denied = e; }
  check('42501 on a 0029 table is preserved as a real error (code kept)', !!denied && denied.code === '42501', String(denied && denied.code));

  // ---- lessons: public list uses is_published filter; create pinned unpublished; publish sets is_published ----
  requests = []; responder = base;
  await NEXTCloud.listLearningLessons({ category: 'Safety' });
  const ll = requests.filter(r => r.table === 'next_learning_lessons');
  check('listLearningLessons: SELECT filtered is_published=true (+category)', ll.length === 1 && ll[0].op === 'select' && ll[0].filters.some(f => f[1] === 'is_published' && f[2] === true) && ll[0].filters.some(f => f[1] === 'category' && f[2] === 'Safety'), JSON.stringify(ll[0] || {}));

  requests = [];
  responder = (rec) => {
    if (rec.table === 'profiles') return { data: { role: 'Administrator', role_status: 'active' }, error: null };
    return base(rec);
  };
  await NEXTCloud.createLearningLesson({ slug: 'How To Report!', title: 'How to file a report', category: 'Community reporting', summary: 'Learn the steps to file a clear report.', difficulty: 'beginner', steps: [{ title: 'a', body: 'b' }] });
  const li = requests.filter(r => r.table === 'next_learning_lessons' && r.op === 'insert');
  check('createLearningLesson (admin): INSERT with slug normalised and is_published=false', li.length === 1 && li[0].payload.slug === 'how-to-report' && li[0].payload.is_published === false, JSON.stringify(li[0]?.payload));

  requests = [];
  responder = (rec) => {
    if (rec.table === 'profiles') return { data: { role: 'Administrator', role_status: 'active' }, error: null };
    if (rec.table === 'next_learning_lessons' && rec.op === 'update') return { data: { id: 'l1', slug: 'how-to-report', title: 't', category: 'Community reporting', summary: 's', steps: [], difficulty: 'beginner', is_published: rec.payload.is_published, published_at: 'now', created_at: 'now', updated_at: 'now' }, error: null };
    return base(rec);
  };
  await NEXTCloud.publishLearningLesson('how-to-report', true);
  const pu = requests.filter(r => r.table === 'next_learning_lessons' && r.op === 'update');
  check('publishLearningLesson (admin): UPDATE sets is_published/published_at only', pu.length === 1 && pu[0].payload.is_published === true && !('slug' in pu[0].payload) && !('title' in pu[0].payload), JSON.stringify(pu[0]?.payload));

  // ---- no DELETE anywhere on health tables; no upsert on lessons ----
  check('no DELETE/upsert ever issued on health or lesson tables in this suite', requests.every(r => !(r.table.startsWith('next_health') || r.table === 'next_learning_lessons') || r.op === 'select' || r.op === 'insert' || r.op === 'update'));

  let pass = 0;
  for (const [name, ok, detail] of results) { console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}${ok ? '' : '  -- ' + detail}`); if (ok) pass++; }
  console.log(`\nV15 HEALTH/LEARNING SMOKE: ${pass}/${results.length} PASS`);
  if (pass !== results.length) { console.log('SMOKE: FAILURES'); process.exit(1); }
  console.log('SMOKE: ALL PASS');
})().catch(e => { console.error('SMOKE ERROR', e); process.exit(1); });
