// QA harness for the v14.37.0 public project tracking data layer in src/cloud.js.
// Executes the REAL module with a mock window.NEXT_SUPABASE_CLIENT that records
// every request, then asserts the exact PostgREST operations used for
// list/get/create/update/status/update-timeline/delete of next_public_projects
// and next_project_updates (migration 0026).
//
// Security invariants locked in here:
//   - createProject always inserts status='announced' (RLS pins it too);
//   - updateProject REFUSES any patch containing `status` (owner can never
//     change status; only NEXT admins via setProjectStatus, RLS-enforced);
//   - addProjectUpdate pins kind='update' and never selects/returns author_id;
//   - listProjectUpdates never selects author_id (identity stays protected);
//   - a missing table (PostgREST 42P01) propagates as err.code='42P01', which
//     src/project-tracking.js uses for the honest "migration 0026 pending" UI.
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
  const rec = { table, op: null, ops: [], payload: null, options: null, filters: [] };
  requests.push(rec);
  const builder = {
    select(cols) { rec.ops.push('select'); rec.op = 'select'; rec.cols = cols; return builder; },
    insert(payload) { rec.ops.push('insert'); rec.op = 'insert'; rec.payload = payload; return builder; },
    upsert(payload, options) { rec.ops.push('upsert'); rec.op = 'upsert'; rec.payload = payload; rec.options = options; return builder; },
    update(payload) { rec.ops.push('update'); rec.op = 'update'; rec.payload = payload; return builder; },
    delete() { rec.ops.push('delete'); rec.op = 'delete'; return builder; },
    eq(col, val) { rec.filters.push(['eq', col, val]); return builder; },
    in(col, vals) { rec.filters.push(['in', col, vals]); return builder; },
    or(expr) { rec.filters.push(['or', expr]); return builder; },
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
    getUser: async () => ({ data: { user: { id: 'user-1', email: 'tracker@example.ng' } }, error: null })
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

const projectRow = {
  id: 'uuid-1', reference_code: 'PJ-20261215-AB12', owner_id: 'user-1',
  title: 'Ikorodu township road rehabilitation', description: 'Community-registered test entry for the 0026 smoke test.',
  category: 'Roads', state: 'Lagos', lga: 'Ikorodu', community: 'Ebute',
  status: 'announced', progress_percent: 10, source_note: 'Public notice', is_anonymous: false,
  created_at: '2026-12-15T10:00:00Z', updated_at: '2026-12-15T10:00:00Z'
};

const defaultResponder = (rec) => {
  if (rec.table === 'profiles') return { data: { role_status: 'active' }, error: null };
  if (rec.table === 'next_public_projects') return { data: rec.single || rec.maybeSingle ? projectRow : [projectRow], error: null };
  if (rec.table === 'next_project_updates') return { data: rec.single ? { id: 'u1', project_id: 'uuid-1', kind: 'update', body: 'Drilling started.', created_at: '2026-12-15T11:00:00Z' } : [{ project_id: 'uuid-1' }], error: null };
  return { data: null, error: null };
};

(async () => {
  check('module exposes the 9 project-tracking methods', ['listProjects','getProject','createProject','updateProject','setProjectStatus','addProjectUpdate','listProjectUpdates','deleteProject','subscribeProjectChanges'].every(m => typeof NEXTCloud[m] === 'function'));

  // 1) listProjects: select on next_public_projects + update-count query on next_project_updates (project_id only).
  requests = []; responder = defaultResponder;
  const list = await NEXTCloud.listProjects({ category: 'Roads', status: 'announced' });
  const sel = requests.filter(r => r.table === 'next_public_projects' && r.ops.includes('select') && !r.payload);
  check('listProjects: one select on next_public_projects with PROJECT_COLUMNS', sel.length === 1 && /reference_code/.test(sel[0].cols) && /progress_percent/.test(sel[0].cols), JSON.stringify(sel[0] && sel[0].cols));
  check('listProjects: filters applied (category + status eq)', sel[0] && sel[0].filters.some(f => f[0] === 'eq' && f[1] === 'category' && f[2] === 'Roads') && sel[0].filters.some(f => f[0] === 'eq' && f[1] === 'status' && f[2] === 'announced'), JSON.stringify(sel[0] && sel[0].filters));
  const cnt = requests.filter(r => r.table === 'next_project_updates' && r.ops.includes('select') && !r.payload);
  check('listProjects: update counts read from next_project_updates selecting project_id ONLY (no author_id)', cnt.length === 1 && cnt[0].cols === 'project_id', JSON.stringify(cnt[0] && cnt[0].cols));
  check('listProjects: maps rows (reference code as id, updateCount)', list.length === 1 && list[0].referenceCode === 'PJ-20261215-AB12' && list[0].updateCount === 1, JSON.stringify(list[0]));

  // 2) createProject: insert with status pinned to 'announced', generic 8-character reference, owner = current user.
  requests = []; responder = defaultResponder;
  const created = await NEXTCloud.createProject({ title: 'Test borehole', description: 'Community-registered test entry for the 0026 smoke test.', category: 'Water', state: 'Lagos', lga: 'Ikorodu', community: 'Ebute', progress: 10 });
  const ins = requests.filter(r => r.table === 'next_public_projects' && r.ops[0] === 'insert');
  check('createProject: exactly one insert on next_public_projects', ins.length === 1, JSON.stringify(requests.map(r => [r.table, r.op])));
  check('createProject: payload keys are exactly the safe set', ins[0] && JSON.stringify(Object.keys(ins[0].payload).sort()) === '["category","community","description","is_anonymous","lga","owner_id","progress_percent","reference_code","source_note","state","status","title"]', JSON.stringify(ins[0] && Object.keys(ins[0].payload).sort()));
  check('createProject: status is pinned to announced and reference is exactly 8 alphanumeric characters', ins[0] && ins[0].payload.status === 'announced' && /^[A-Z0-9]{8}$/.test(ins[0].payload.reference_code) && ins[0].payload.owner_id === 'user-1', JSON.stringify(ins[0] && { status: ins[0].payload.status, ref: ins[0].payload.reference_code }));
  check('createProject: progress clamped to 0-100 integer', ins[0] && ins[0].payload.progress_percent === 10, String(ins[0] && ins[0].payload.progress_percent));

  // 3) createProject validation rejects a short title before any table request.
  requests = []; responder = defaultResponder;
  let badThrew = null;
  try { await NEXTCloud.createProject({ title: 'abc', description: 'short', category: 'Water', state: 'Lagos', lga: 'Ikorodu', community: 'Ebute' }); } catch (e) { badThrew = e; }
  check('createProject: invalid input rejected client-side before any request', !!badThrew && requests.filter(r => r.table === 'next_public_projects').length === 0, String(badThrew && badThrew.message));

  // 4) updateProject: refuses any patch containing status (owner can never change status).
  requests = []; responder = defaultResponder;
  let statusThrew = null;
  try { await NEXTCloud.updateProject('uuid-1', { title: 'Renamed', status: 'completed' }); } catch (e) { statusThrew = e; }
  const updAttempt = requests.filter(r => r.table === 'next_public_projects' && r.ops[0] === 'update');
  check('updateProject: patch containing status is rejected before any request', !!statusThrew && updAttempt.length === 0, String(statusThrew && statusThrew.message));

  // 5) updateProject: normal patch touches only allowed keys, scoped by id.
  requests = []; responder = defaultResponder;
  await NEXTCloud.updateProject('uuid-1', { title: 'Renamed road project', progress_percent: 25, status: undefined });
  const upd = requests.filter(r => r.table === 'next_public_projects' && r.ops[0] === 'update');
  check('updateProject: UPDATE payload never contains status', upd.length === 1 && !('status' in upd[0].payload) && upd[0].payload.title === 'Renamed road project' && upd[0].payload.progress_percent === 25, JSON.stringify(upd[0] && upd[0].payload));
  check('updateProject: UPDATE scoped to eq(id)', upd[0] && upd[0].filters.some(f => f[0] === 'eq' && f[1] === 'id' && f[2] === 'uuid-1'), JSON.stringify(upd[0] && upd[0].filters));

  // 6) setProjectStatus: the ONLY path that writes status — payload is exactly {status}.
  requests = []; responder = defaultResponder;
  await NEXTCloud.setProjectStatus('uuid-1', 'in_progress');
  const st = requests.filter(r => r.table === 'next_public_projects' && r.ops[0] === 'update');
  check('setProjectStatus: UPDATE payload is exactly {status}', st.length === 1 && JSON.stringify(Object.keys(st[0].payload)) === '["status"]' && st[0].payload.status === 'in_progress', JSON.stringify(st[0] && st[0].payload));
  let badStatus = null;
  try { await NEXTCloud.setProjectStatus('uuid-1', 'hacked'); } catch (e) { badStatus = e; }
  check('setProjectStatus: invalid status rejected client-side', !!badStatus, String(badStatus && badStatus.message));

  // 7) addProjectUpdate: insert pins kind='update'; select never returns author_id.
  requests = []; responder = defaultResponder;
  const up = await NEXTCloud.addProjectUpdate('uuid-1', 'Drilling reached 25 percent this week.');
  const uins = requests.filter(r => r.table === 'next_project_updates' && r.ops[0] === 'insert');
  check('addProjectUpdate: insert payload is exactly {project_id, author_id, kind, body} with kind=update', uins.length === 1 && JSON.stringify(Object.keys(uins[0].payload).sort()) === '["author_id","body","kind","project_id"]' && uins[0].payload.kind === 'update', JSON.stringify(uins[0] && uins[0].payload));
  check('addProjectUpdate: returned/select columns exclude author_id', uins[0].cols === 'id,project_id,kind,body,created_at' && !('authorId' in (up || {})), JSON.stringify({ cols: uins[0].cols, up }));

  // 8) listProjectUpdates: read never selects author_id; ordered by created_at.
  requests = []; responder = defaultResponder;
  await NEXTCloud.listProjectUpdates('uuid-1');
  const usel = requests.filter(r => r.table === 'next_project_updates' && r.ops.includes('select') && !r.payload);
  check('listProjectUpdates: select excludes author_id, scoped to project', usel.length === 1 && usel[0].cols === 'id,kind,body,created_at' && usel[0].filters.some(f => f[0] === 'eq' && f[1] === 'project_id' && f[2] === 'uuid-1'), JSON.stringify(usel[0] && { cols: usel[0].cols, filters: usel[0].filters }));

  // 9) deleteProject: plain delete scoped to id.
  requests = []; responder = defaultResponder;
  await NEXTCloud.deleteProject('uuid-1');
  const del = requests.filter(r => r.table === 'next_public_projects' && r.ops[0] === 'delete');
  check('deleteProject: delete on next_public_projects scoped to eq(id)', del.length === 1 && del[0].filters.some(f => f[0] === 'eq' && f[1] === 'id' && f[2] === 'uuid-1'), JSON.stringify(del[0] && del[0].filters));

  // 10) Missing table (migration 0026 not applied) propagates as 42P01 — the page uses this for the honest pending notice.
  requests = [];
  responder = (rec) => {
    if (rec.table === 'profiles') return { data: { role_status: 'active' }, error: null };
    if (rec.table === 'next_public_projects') return { data: null, error: { code: '42P01', message: 'relation "public.next_public_projects" does not exist' } };
    return { data: null, error: null };
  };
  let missErr = null;
  try { await NEXTCloud.listProjects({}); } catch (e) { missErr = e; }
  check('listProjects: undefined table (42P01) propagates with code intact for the pending-migration UI', !!missErr && missErr.code === '42P01', String(missErr && missErr.code));

  // ---- report ----
  let pass = 0, fail = 0;
  for (const [name, ok, detail] of results) {
    if (ok) { pass++; console.log(`[PASS] ${name}`); }
    else { fail++; console.log(`[FAIL] ${name}${detail ? ' -- ' + detail : ''}`); }
  }
  console.log(`\nPROJECT TRACKING SMOKE: ${pass}/${results.length} PASS`);
  if (fail) { console.log('SMOKE: FAILURES'); process.exit(1); }
  console.log('SMOKE: ALL PASS');
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(1); });
