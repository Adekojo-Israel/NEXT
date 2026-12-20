/* NEXT v16.2.4 — Workforce cloud data layer (window.NEXT_WF_CLOUD).
   v16.2.1 fix: mapApplication keeps the internal project UUID separate (projectUuid)
   and always exposes the PUBLIC project reference (project_reference snapshot) plus
   title/status/history/offer — a worker's application list can always resolve its
   project without any internal UUID leaking as a public reference.
   Uses ONLY the existing anon-key Supabase client (window.NEXT_SUPABASE_CLIENT,
   created in protected src/auth.js from src/backend-config.js). No service_role,
   no secrets, no raw SQL from the client: every mutation goes through the
   audited RPC functions of migration 0030
   (supabase/migrations/0030_next_workforce_cloud.sql — APPLIED by the project
   owner on 2026-12-20). Reads are plain RLS-filtered selects.

   Honesty contract:
   - If the user is signed out, the client is missing, or migration 0030 is not
     applied (probe returns 42P01), available() is false and the UI stays in
     labelled LOCAL mode. The app NEVER pretends local data has synchronised.
   - available()/mode labels drive a LIVE vs LOCAL badge in the UI.
   - Migration 0030 is applied. Cross-account and concurrent live behaviour
     remain NOT VERIFIED until tested with separate authorised accounts; this
     client does not simulate those tests. */
(() => {
  const esc = s => (window.escapeHtml ? escapeHtml(s) : String(s));
  let probeCache = null; // {available, reason}

  function client() { return window.NEXT_SUPABASE_CLIENT || null; }

  async function currentUser() {
    const c = client(); if (!c) return null;
    try {
      if (window.NEXT_CURRENT_USER !== undefined) return window.NEXT_CURRENT_USER;
      const { data } = await c.auth.getSession();
      return (data && data.session && data.session.user) || null;
    } catch (_) { return null; }
  }

  // One-time probe: signed in + next_wf_* tables exist (migration 0030 applied).
  async function probe() {
    if (probeCache) return probeCache;
    const c = client();
    if (!c) { probeCache = { available: false, reason: 'no cloud client configured' }; return probeCache; }
    const user = await currentUser();
    if (!user) { probeCache = { available: false, reason: 'signed out' }; return probeCache; }
    try {
      const { error } = await c.from('next_wf_projects').select('id').limit(1);
      if (error) {
        if (error.code === '42P01') probeCache = { available: false, reason: 'migration 0030 not applied yet' };
        else probeCache = { available: false, reason: 'cloud check failed: ' + (error.message || error.code) };
      } else {
        probeCache = { available: true, reason: 'live', user };
      }
    } catch (e) {
      probeCache = { available: false, reason: 'cloud check failed: ' + (e && e.message || 'network error') };
    }
    return probeCache;
  }
  function resetProbe() { probeCache = null; }
  window.addEventListener('next-auth-changed', resetProbe);

  // ---------- row mappers (DB rows -> the shapes workforce.js already renders) ----------
  // In cloud mode `id` IS the public reference_code, so existing handlers that
  // pass data-id around keep working and never expose internal uuids.
  function mapProject(p) {
    return {
      id: p.reference_code, ref: p.reference_code, demo: false, cloud: true,
      ownerName: p.owner_name, ownerKind: p.owner_kind,
      title: p.title, category: p.category, location: p.location || '',
      arrangement: p.arrangement || 'Onsite', employmentType: p.employment_type,
      paid: p.paid,
      compensation: { amount: p.comp_amount || '', currency: p.comp_currency || 'NGN', arrangement: p.comp_arrangement || '' },
      openings: p.openings, deadline: p.deadline || '', startDate: p.start_date || '', endDate: p.end_date || '',
      problem: p.problem || '', description: p.description, responsibilities: p.responsibilities || '',
      skillsRequired: p.skills_required || [], qualifications: p.qualifications || [],
      status: p.status, createdAt: p.created_at,
      applications: (p.next_wf_applications || []).map(mapApplication),
      milestones: (p.next_wf_milestones || []).map(mapMilestone)
    };
  }
  function mapApplication(a) {
    // DB row: project_id = internal uuid (NEVER exposed as a public ref), project_reference =
    // public 8-char snapshot written at apply time. `id`/`ref` are always the application's
    // own reference_code.
    const offer = (a.next_wf_offers || []).find(o => o.status === 'sent') || (a.next_wf_offers || [])[0] || null;
    return {
      id: a.reference_code, ref: a.reference_code, cloud: true,
      projectUuid: a.project_id || null,                                  // internal only
      projectId: a.project_reference || null,                            // public project ref
      projectRef: a.project_reference || null,
      projectTitle: a.project_title || null,                             // filled by listMyApplications when visible
      workerName: a.worker_name || 'Worker',
      note: a.note || '', skills: a.skills_snapshot || [], status: a.status,
      createdAt: a.created_at,
      history: (a.next_wf_application_history || []).map(h => ({ at: h.created_at, status: h.status, actor: h.actor, note: h.note || '' })),
      offer: offer ? { status: offer.status, terms: offer.terms, compAmount: offer.comp_amount, compCurrency: offer.comp_currency, compArrangement: offer.comp_arrangement, createdAt: offer.created_at, decidedAt: offer.decided_at } : null
    };
  }
  function mapMilestone(m) {
    return {
      id: m.id, cloudId: m.id, title: m.title, status: m.status, due: m.due || '',
      evidence: m.evidence_note || '', acknowledgedBy: m.acknowledged_by, acknowledgedAt: m.acknowledged_at,
      history: (m.next_wf_milestone_history || []).map(h => ({ at: h.created_at, status: h.status, actor: h.actor }))
    };
  }
  function mapNotification(n) {
    return { id: n.id, cloud: true, kind: n.kind, title: n.title, body: n.body, link: n.link || '#workforce',
             ref: n.reference_code || '', at: n.created_at, read: !!n.read_at };
  }

  const PROJ_COLS = 'reference_code,owner_id,owner_kind,owner_name,title,problem,description,responsibilities,category,location,arrangement,employment_type,paid,comp_amount,comp_currency,comp_arrangement,openings,deadline,start_date,end_date,skills_required,qualifications,status,created_at';
  const APP_COLS = 'reference_code,project_id,project_reference,worker_id,note,skills_snapshot,status,created_at,next_wf_application_history(status,actor,note,created_at),next_wf_offers(status,terms,comp_amount,comp_currency,comp_arrangement,created_at,decided_at)';

  async function mustReady() {
    const p = await probe();
    if (!p.available) { const e = new Error('Workforce cloud is not available (' + p.reason + '). Using LOCAL device data instead.'); e.code = 'WF_NOT_LIVE'; throw e; }
    return p;
  }

  // ---------- reads (RLS-filtered) ----------
  async function listPublished() {
    await mustReady();
    const c = client();
    const { data, error } = await c.from('next_wf_projects').select(PROJ_COLS)
      .eq('status', 'published').order('created_at', { ascending: false }).limit(200);
    if (error) throw error;
    return (data || []).map(mapProject);
  }
  async function listMyProjects() {
    await mustReady();
    const p = await probe(); const c = client();
    const { data, error } = await c.from('next_wf_projects')
      .select(PROJ_COLS + ',next_wf_applications(' + APP_COLS + '),next_wf_milestones(*,next_wf_milestone_history(status,actor,note,created_at))')
      .eq('owner_id', p.user.id).order('created_at', { ascending: false }).limit(200);
    if (error) throw error;
    return (data || []).map(pr => { const m = mapProject(pr); m.applications = (pr.next_wf_applications || []).map(a => { const am = mapApplication(a); am.projectId = a.project_reference || pr.reference_code; am.projectRef = a.project_reference || pr.reference_code; am.projectTitle = pr.title; return am; }); return m; });
  }
  async function listMyApplications() {
    await mustReady();
    const p = await probe(); const c = client();
    const { data, error } = await c.from('next_wf_applications').select(APP_COLS)
      .eq('worker_id', p.user.id).order('created_at', { ascending: false }).limit(200);
    if (error) throw error;
    const apps = (data || []).map(mapApplication);
    // v16.2.1: resolve titles by the PUBLIC reference via project_reference; match visible
    // project rows on reference_code (not on the uuid). If the project row is not visible to
    // this worker (e.g. closed), projectId stays the public reference and the title falls
    // back honestly — the internal uuid is never placed in projectId/projectRef.
    const refs = [...new Set(apps.map(a => a.projectRef || a.project_reference).filter(Boolean))];
    if (refs.length) {
      const { data: projs } = await c.from('next_wf_projects').select('reference_code,title,status').in('reference_code', refs);
      const byRef = {}; (projs || []).forEach(pr => byRef[pr.reference_code] = pr);
      apps.forEach(a => { const pr = byRef[a.projectRef || a.project_reference]; if (pr) { a.projectTitle = pr.title; a.projectStatus = pr.status; } });
    }
    apps.forEach(a => { if (!a.projectTitle) a.projectTitle = 'Project ' + (a.projectRef || a.project_reference || 'unavailable'); });
    return apps;
  }
  async function listMyProfile() {
    await mustReady();
    const p = await probe(); const c = client();
    const { data, error } = await c.from('next_wf_profiles').select('*').eq('user_id', p.user.id).maybeSingle();
    if (error) throw error;
    return data;
  }
  async function listNotifications() {
    const p = await probe();
    if (!p.available) return [];
    const c = client();
    const { data, error } = await c.from('next_wf_notifications').select('id,kind,title,body,reference_code,link,read_at,created_at')
      .eq('recipient_user_id', p.user.id).order('created_at', { ascending: false }).limit(100);
    if (error) throw error;
    return (data || []).map(mapNotification);
  }

  // ---------- writes (audited RPCs only) ----------
  async function rpc(name, args) {
    await mustReady();
    const c = client();
    const { data, error } = await c.rpc(name, args);
    if (error) { const e = new Error(error.message || ('RPC ' + name + ' failed')); e.code = error.code || error.details || ''; throw e; }
    return data;
  }
  const createProject = d => rpc('wf_create_project', {
    p_title: d.title, p_category: d.category, p_description: d.description,
    p_owner_kind: d.ownerKind || 'individual', p_owner_name: d.ownerName,
    p_location: d.location || null, p_arrangement: d.arrangement || 'Onsite',
    p_employment_type: d.employmentType || 'Contract work', p_paid: !!d.paid,
    p_comp_amount: d.compAmount || null, p_comp_currency: d.compCurrency || 'NGN', p_comp_arrangement: d.compArrangement || null,
    p_openings: d.openings || 1, p_deadline: d.deadline || null, p_start_date: d.startDate || null, p_end_date: d.endDate || null,
    p_problem: d.problem || null, p_responsibilities: d.responsibilities || null,
    p_skills_required: d.skillsRequired || [], p_qualifications: d.qualifications || []
  });
  const updateProject = (ref, d) => rpc('wf_update_project', {
    p_ref: ref, p_title: d.title, p_category: d.category, p_description: d.description,
    p_location: d.location || null, p_arrangement: d.arrangement || null, p_employment_type: d.employmentType || null,
    p_paid: d.paid == null ? null : !!d.paid,
    p_comp_amount: d.compAmount || null, p_comp_currency: d.compCurrency || null, p_comp_arrangement: d.compArrangement || null,
    p_openings: d.openings || null, p_deadline: d.deadline || null, p_start_date: d.startDate || null, p_end_date: d.endDate || null,
    p_problem: d.problem || null, p_responsibilities: d.responsibilities || null,
    p_skills_required: d.skillsRequired || null, p_qualifications: d.qualifications || null
  });
  const setProjectStatus = (ref, status) => rpc('wf_set_project_status', { p_ref: ref, p_new: status });
  const apply = (projectRef, note) => rpc('wf_apply', { p_project_ref: projectRef, p_note: note || '' });
  const setApplicationStatus = (appRef, status, note) => rpc('wf_set_application_status', { p_app_ref: appRef, p_new: status, p_note: note || null });
  const makeOffer = (appRef, terms, comp) => rpc('wf_make_offer', { p_app_ref: appRef, p_terms: terms, p_comp_amount: comp && comp.amount || null, p_comp_currency: comp && comp.currency || null, p_comp_arrangement: comp && comp.arrangement || null });
  const respondToOffer = (appRef, decision) => rpc('wf_respond_to_offer', { p_app_ref: appRef, p_decision: decision });
  const addMilestone = (projectRef, title, due) => rpc('wf_add_milestone', { p_project_ref: projectRef, p_title: title, p_due: due || null });
  const setMilestoneStatus = (mid, status, evidence) => rpc('wf_set_milestone_status', { p_milestone_id: mid, p_new: status, p_evidence: evidence || null });
  const submitReport = (targetType, targetRef, reason, details) => rpc('wf_submit_report', { p_target_type: targetType, p_target_ref: targetRef, p_reason: reason, p_details: details || null });
  const saveProfile = d => rpc('wf_save_profile', {
    p_display_name: d.displayName || null, p_headline: d.headline || null, p_bio: d.bio || null,
    p_availability: d.availability || null, p_locations: d.locations || null, p_arrangements: d.arrangements || null,
    p_employment_types: d.employmentTypes || null, p_categories: d.categories || null,
    p_skills: d.skills || null, p_experience: d.experience || null,
    p_owner_kind: d.ownerKind || null, p_owner_name: d.ownerName || null, p_registration_note: d.registrationNote || null
  });
  const requestVerification = () => rpc('wf_request_verification', {});
  const markNotificationRead = id => rpc('wf_mark_notification_read', { p_id: id });

  // ---------- realtime (read-through-RLS; triggers a refresh callback) ----------
  function subscribe(onChange) {
    const c = client(); if (!c) return null;
    const ch = c.channel('next-wf-cloud')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'next_wf_projects' }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'next_wf_applications' }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'next_wf_notifications' }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'next_wf_milestones' }, onChange)
      .subscribe();
    return ch;
  }

  window.NEXT_WF_CLOUD = {
    probe, resetProbe,
    available: async () => (await probe()).available,
    mode: async () => { const p = await probe(); return p.available ? 'LIVE' : 'LOCAL (' + p.reason + ')'; },
    currentUser, listPublished, listMyProjects, listMyApplications, listMyProfile, listNotifications,
    createProject, updateProject, setProjectStatus, apply, setApplicationStatus,
    makeOffer, respondToOffer, addMilestone, setMilestoneStatus, submitReport,
    saveProfile, requestVerification, markNotificationRead, subscribe
  };
})();
