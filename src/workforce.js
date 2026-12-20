/* NEXT Workforce + shared professional profile — v16.2.4.
   v16.2.0: optional LIVE cloud mode (window.NEXT_WF_CLOUD, migration 0030 RPCs) with the
   v16.1.0 LOCAL device fallback fully preserved. The UI always shows whether the
   current view is LIVE (signed-in cloud account) or LOCAL (this device); local data is
   never presented as synchronised. Migration 0030 was applied by the project owner on
   2026-12-20; separate-account and concurrent live behaviour remain NOT VERIFIED.
   v16.1.0: generic 8-character references (NEXTRefs), a validated recruitment
   lifecycle (no nonsensical transitions), duplicate-application prevention with an
   explicit re-apply rule, openings tracking, milestone acknowledgement, and in-app
   NEXT Service inbox notifications for every status event (LOCAL — no email/SMS/push).
   Local-first fallback data (key next-workforce-v1). Demo records are always
   labelled. Cloud persistence uses the owner-applied migration 0030 and its
   RLS-protected tables/RPCs; this frontend never uses a service-role key.
   AI assistance uses ONLY the existing authenticated next-ai Edge Function with
   strict validation and a clearly labelled deterministic fallback.
   Verification badges are never granted by a form; only 'unverified' or a
   'pending' review request can be set from the UI. NEXT does not process payments. */
(() => {
  const KEY = 'next-workforce-v1';
  const esc = s => (window.escapeHtml ? escapeHtml(s) : String(s));
  const CATEGORIES = ['Education', 'Healthcare outreach', 'Agriculture', 'Technology', 'Construction & infrastructure', 'Environmental sanitation', 'Small business & entrepreneurship', 'Community development', 'Arts & media', 'Other'];
  const EMPLOYMENT_TYPES = ['Full-time employment', 'Part-time employment', 'Permanent employment', 'Contract work', 'Temporary work', 'Freelance assignment', 'Apprenticeship', 'Internship', 'Paid community project', 'Volunteering (unpaid)'];
  const ARRANGEMENTS = ['Onsite', 'Remote', 'Hybrid'];
  const SKILL_LEVELS = ['Beginner', 'Intermediate', 'Advanced', 'Expert'];
  const EVIDENCE_LABELS = {
    'self-declared': 'Self-declared (not checked)',
    'evidence-submitted': 'Evidence submitted (awaiting review)',
    'demonstrated-learn': 'Demonstrated in a completed NEXT Learn session',
    'demonstrated-project': 'Demonstrated through a completed project on NEXT'
  };
  const VERIF_LABELS = {
    unverified: 'Unverified', pending: 'Verification pending', verified: 'Verified',
    rejected: 'Verification rejected', suspended: 'Suspended'
  };
  const APPLICANT_FLOW = ['submitted', 'under review', 'shortlisted', 'interview/assessment', 'offer', 'accepted', 'onboarding', 'in progress', 'completed'];
  const SIDE_STATES = ['rejected', 'declined', 'withdrawn', 'cancelled', 'expired'];
  // v16.1.0: the ONLY allowed application-status transitions. Anything else is refused
  // with an explanation — e.g. work can never start before an accepted offer, and a
  // rejected application can never silently become active.
  const TRANSITIONS = {
    submitted: ['received', 'under review', 'rejected', 'withdrawn', 'cancelled', 'expired'],
    received: ['under review', 'rejected', 'withdrawn', 'cancelled', 'expired'],
    'under review': ['shortlisted', 'interview/assessment', 'rejected', 'withdrawn', 'cancelled', 'expired'],
    shortlisted: ['interview/assessment', 'offer', 'rejected', 'withdrawn', 'cancelled', 'expired'],
    'interview/assessment': ['offer', 'rejected', 'withdrawn', 'cancelled', 'expired'],
    offer: ['accepted', 'declined', 'rejected', 'cancelled', 'expired'],
    accepted: ['onboarding', 'in progress', 'cancelled'],
    onboarding: ['in progress', 'cancelled'],
    'in progress': ['completed', 'cancelled'],
    completed: [], rejected: [], declined: [], withdrawn: [], cancelled: [], expired: []
  };
  const ACTIVE_STATUSES = ['submitted', 'received', 'under review', 'shortlisted', 'interview/assessment', 'offer', 'accepted', 'onboarding', 'in progress'];
  const REAPPLY_STATUSES = ['rejected', 'declined', 'withdrawn', 'cancelled', 'expired'];
  function canTransition(from, to) { return (TRANSITIONS[from] || []).includes(to); }
  function notifySvc(kind, title, body, link) { window.NEXT_SERVICE?.notify(kind, title, body, link || '#workforce'); }
  function refExists(ref) { return state.projects.some(p => (p.ref || '').toUpperCase() === ref) || state.myApplications.some(a => (a.ref || '').toUpperCase() === ref); }
  const PROJECT_STATUSES = ['draft', 'published', 'paused', 'closed', 'cancelled'];
  const SKILLS_CATALOGUE = ['Digital literacy', 'Microsoft Office', 'Data entry', 'Graphic design', 'Social media management', 'Bookkeeping & basic accounting', 'Teaching / tutoring', 'Community mobilisation', 'First aid', 'Nursing assistant (qualified only)', 'Pharmacy technician (qualified only)', 'Carpentry', 'Masonry', 'Plumbing', 'Electrical work', 'Driving', 'Cooking / catering', 'Tailoring', 'Hairdressing', 'Farming & crop handling', 'Waste collection & sorting', 'Solar panel installation (trained)', 'Basic programming', 'Writing & report writing', 'Translation (English–Hausa/Yoruba/Igbo)', 'Customer service', 'Sales & marketing', 'Project coordination', 'Monitoring & evaluation'];

  function demoSeed() {
    const now = Date.now();
    return {
      workerProfile: {
        displayName: '', headline: '', bio: '',
        skills: [], education: [], experience: [], portfolio: [],
        locations: [], arrangements: ['Onsite', 'Remote'], availability: 'Available now',
        employmentTypes: [], categories: [], minorsGuard: true
      },
      ownerProfile: { kind: 'individual', name: '', orgType: '', registrationNote: '', verification: 'unverified', verificationNote: 'No verification has been requested or granted. A submitted form never creates a verified badge; verification requires evidence and authorized review outside this prototype.' },
      projects: [
        { id: 'demo-proj-1', ref: 'PJK7M2Q9', demo: true, ownerName: 'Demo Community Group (sample)', title: 'Weekend school renovation clean-up', category: 'Education', location: 'Ikorodu, Lagos', arrangement: 'Onsite', employmentType: 'Paid community project', paid: true, compensation: { amount: '5000', currency: 'NGN', arrangement: 'Cash on completion, arranged directly between owner and workers — NEXT does not process payments' }, openings: 6, responsibilities: 'Clear and sort debris, wash classrooms, paint one wall.', skillsRequired: ['Community mobilisation', 'Waste collection & sorting'], qualifications: [], description: 'A primary school in Ikorodu needs its classrooms cleaned and one wall repainted before the new term.', problem: 'Classrooms are dusty and one wall is stained; the school cannot afford a cleaning crew.', startDate: '', endDate: '', deadline: '', status: 'published', createdAt: new Date(now - 864e5 * 3).toISOString(), applications: [], milestones: [] },
        { id: 'demo-proj-2', ref: 'PJK4W8D3', demo: true, ownerName: 'Demo Health NGO (sample)', title: 'Community malaria-awareness outreach volunteers', category: 'Healthcare outreach', location: 'Remote + field visits, Lagos', arrangement: 'Hybrid', employmentType: 'Volunteering (unpaid)', paid: false, compensation: { amount: '', currency: 'NGN', arrangement: 'Unpaid volunteering; no payment is processed or promised by NEXT' }, openings: 10, responsibilities: 'Share accurate malaria prevention information at markets and bus stops using approved materials.', skillsRequired: ['Community mobilisation', 'First aid', 'Writing & report writing'], qualifications: ['Volunteers must not present themselves as medical professionals; regulated clinical roles require real qualifications and verification.'], description: 'A registered NGO needs volunteers for a weekend awareness outreach. This is volunteering, not employment.', problem: 'Malaria misinformation is common in the community.', startDate: '', endDate: '', deadline: '', status: 'published', createdAt: new Date(now - 864e5 * 1).toISOString(), applications: [], milestones: [] },
        { id: 'demo-proj-3', ref: 'PJK9R6T2', demo: true, ownerName: 'Demo Agro Cooperative (sample)', title: 'Harvest helpers for cassava farm (paid, 2 weeks)', category: 'Agriculture', location: 'Epe, Lagos', arrangement: 'Onsite', employmentType: 'Temporary work', paid: true, compensation: { amount: '3000', currency: 'NGN', arrangement: 'Per day, paid directly by the farm owner — recorded here as an arrangement, not processed by NEXT' }, openings: 8, responsibilities: 'Dig, bundle and load cassava. Safety briefing on day one.', skillsRequired: ['Farming & crop handling'], qualifications: [], description: 'Cassava harvest on a small cooperative farm for two weeks.', problem: 'The farm needs extra hands during harvest week.', startDate: '', endDate: '', deadline: '', status: 'published', createdAt: new Date(now - 3600e3 * 5).toISOString(), applications: [], milestones: [] }
      ],
      myApplications: [],
      reports: [],
      audit: [{ at: new Date().toISOString(), action: 'demo-seed', detail: 'Sample demo listings created and clearly labelled. They are not real job offers.' }]
    };
  }

  let state = load();
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) { const s = JSON.parse(raw); if (s && typeof s === 'object') return Object.assign(demoSeed(), s); }
    } catch (_) {}
    return demoSeed();
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (_) { window.NEXTToast?.('Could not save — browser storage may be full.', 'error'); } }
  function audit(action, detail) { state.audit.unshift({ at: new Date().toISOString(), action, detail: String(detail || '').slice(0, 300) }); if (state.audit.length > 200) state.audit.length = 200; save(); }
  const uid = () => 'me'; // single local account; cloud user id used only when signed in
  function myProjects() { return state.projects; }
  function publishedProjects() { return state.projects.filter(p => p.status === 'published' && !expired(p)); }
  function expired(p) { return p.deadline && new Date(p.deadline) < new Date() && (p.status === 'published'); }

  // ---------- deterministic, explainable matching (NOT an AI/validated assessment) ----------
  function matchProject(p, wp) {
    let score = 0; const reasons = []; const max = 20;
    const mySkills = (wp.skills || []).map(s => s.name.toLowerCase());
    const req = (p.skillsRequired || []);
    req.forEach(r => { if (mySkills.includes(r.toLowerCase())) { score += 3; reasons.push('You list the required skill "' + r + '"'); } });
    if ((p.qualifications || []).length === 0) { score += 1; reasons.push('No formal qualification required'); }
    else reasons.push('Qualification needed: ' + p.qualifications.join('; ') + ' — check before applying');
    const locs = (wp.locations || []).map(l => String(l).toLowerCase());
    const projLoc = String(p.location || '').toLowerCase();
    const place = projLoc.split(',')[0].trim();
    if (p.arrangement === 'Remote') { score += 2; reasons.push('Remote work — location does not matter'); }
    else if (locs.some(l => l.includes('remote') || (place && l.includes(place)) || (place && place.includes(l)))) { score += 2; reasons.push('Location matches your preferred locations (' + p.location + ')'); }
    if ((wp.arrangements || []).includes(p.arrangement)) { score += 2; reasons.push('Work arrangement matches: ' + p.arrangement); }
    if ((wp.employmentTypes || []).includes(p.employmentType)) { score += 2; reasons.push('Employment type matches your interests: ' + p.employmentType); }
    if ((wp.categories || []).includes(p.category)) { score += 2; reasons.push('Category matches your interests: ' + p.category); }
    if (wp.availability && /available/i.test(wp.availability)) { score += 1; reasons.push('You are available now'); }
    if (p.paid) { score += 1; reasons.push('Paid work — compensation shown on the listing'); }
    else reasons.push('Unpaid volunteering — no payment is involved');
    if (req.length && !req.some(r => mySkills.includes(r.toLowerCase()))) reasons.push('None of the required skills are on your profile yet — consider a NEXT Learn session first');
    return { pct: Math.min(100, Math.round(100 * Math.min(score, max) / max)), reasons };
  }

  // ---------- AI assist via the EXISTING authenticated next-ai edge; strict validation; labelled fallback ----------
  async function aiAssist(prompt, fallbackFn, validate) {
    const fallback = { source: 'fallback', text: fallbackFn() };
    try {
      const client = window.NEXT_SUPABASE_CLIENT;
      if (!client || !client.functions) return fallback;
      let user = null;
      try { user = window.NEXT_CURRENT_USER !== undefined ? window.NEXT_CURRENT_USER : await client.auth.getSession().then(r => r.data && r.data.session && r.data.session.user).catch(() => null); } catch (_) {}
      if (!user) return fallback;
      const { data, error } = await client.functions.invoke('next-ai', { body: { message: prompt, history: [], memoryEnabled: false, personalisationEnabled: false } });
      if (error) return fallback;
      const txt = String((data && data.reply) || '').trim();
      if (!validate(txt)) return fallback;
      return { source: 'ai', text: txt };
    } catch (_) { return fallback; }
  }

  // ---------- view state ----------
  const view = { tab: 'opportunities', projectId: null, filter: { q: '', category: '', location: '', arrangement: '', type: '', pay: '' }, prefill: null };
  // ---- v16.2.0 cloud (LIVE) mode state; LOCAL fallback below is unchanged ----
  const wfc = () => window.NEXT_WF_CLOUD;
  let cloudMode = false, cloudBusy = false;
  let C = { published: [], myProjects: [], myApplications: [], notifications: [] };
  async function refreshCloud() {
    const w = wfc();
    if (!w) { cloudMode = false; return; }
    try {
      const p = await w.probe();
      cloudMode = !!p.available;
      if (!cloudMode) return;
      const [published, myProjects, myApplications] = await Promise.all([w.listPublished(), w.listMyProjects(), w.listMyApplications()]);
      C = { published, myProjects, myApplications, notifications: C.notifications };
    } catch (e) { cloudMode = false; console.warn('NEXT workforce cloud refresh failed — staying LOCAL:', e && e.message); }
  }
  async function cloudAction(cloudFn, localFn) {
    if (!cloudMode) { if (localFn) localFn(); return; }
    if (cloudBusy) return;
    cloudBusy = true;
    try { await cloudFn(); await refreshCloud(); render(); }
    catch (e) {
      const msg = (e && (e.message || e.code)) || 'network error';
      window.NEXTToast?.(e && e.code === '23505' ? 'Already applied — you have an active application for this project.' : 'Cloud action failed, nothing changed in the cloud: ' + String(msg).slice(0, 180), 'error');
    }
    finally { cloudBusy = false; }
  }
  const projectsSource = () => cloudMode ? C.myProjects : state.projects;
  const myAppsSource = () => cloudMode ? C.myApplications : state.myApplications;
  const publishedSource = () => cloudMode ? C.published : publishedProjects();
  window.addEventListener('next-workforce:new-project', ev => { view.tab = 'myprojects'; view.prefill = ev.detail || null; go('workforce'); });
  window.addEventListener('next-workforce:add-evidence', ev => {
    const e = ev.detail || {};
    const label = EVIDENCE_LABELS['demonstrated-learn'];
    state.workerProfile.experience.unshift({
      kind: 'learn-result', title: (e.subject || 'NEXT Learn') + ' session — ' + (e.topic || 'practice'),
      detail: 'Score ' + (e.score != null ? e.score + '/' + e.total : '—') + (e.level ? ' · level: ' + e.level : '') + (e.gaps && e.gaps.length ? ' · gaps: ' + e.gaps.join(', ') : ''),
      evidence: 'demonstrated-learn', evidenceLabel: label, at: e.completedAt || new Date().toISOString(), demo: false
    });
    (e.subject && !state.workerProfile.skills.some(s => s.name === e.subject + ' basics')) && state.workerProfile.skills.push({ name: e.subject + ' basics', level: 'Intermediate', evidence: 'demonstrated-learn' });
    save(); audit('learn-evidence-added', (e.subject || 'Learn') + ' result added to professional profile as demonstrated evidence');
    window.NEXTToast?.('Added to your professional profile (saved on this device).', 'success');
  });

  function go(page, extra) { if (page) location.hash = page; Object.assign(view, extra || {}); render(); }
  function render() {
    const content = document.getElementById('content');
    if (!content) return;
    const pg = location.hash.replace('#', '');
    if (pg === 'workforce') content.innerHTML = page();
    else if (pg === 'profile') content.innerHTML = profilePageHtml();
  }
  window.NEXT_WORKFORCE_PAGE = () => page();
  window.NEXT_PROFILE_PAGE = () => profilePageHtml();

  function page() {
    const tabs = [['opportunities', '💼 Opportunities'], ['myprojects', '🗂 My projects'], ['applications', '📨 Applications'], ['trust', '🛡 Trust & safety']];
    return `
  <div class="wf-shell">
    <div class="wf-hero">
      <div><span class="eyebrow">NEXT WORKFORCE · v16.2.3</span><h2>Work, projects and opportunities</h2>
      <p>Find paid work, contracts, apprenticeships and volunteering — or publish a project and find people. NEXT never processes payments and never auto-verifies anyone. ${cloudMode
        ? '<span class="tag" style="background:#20b99a;color:#04110d"><strong>LIVE — signed-in cloud account (migration 0030): projects, applications, offers and milestones are shared between real accounts and secured by database RLS.</strong></span> Cross-account status changes appear here in real time.'
        : '<span class="tag"><strong>LOCAL — this device only</strong></span> Data is stored in this browser (sample listings are labelled <strong>DEMO</strong>). On one device a single profile plays both worker and owner — this is NOT real cross-account recruitment. LIVE multi-user mode requires the owner to apply migration <code>0030_next_workforce_cloud.sql</code> (see <code>docs/0030-APPLY-INSTRUCTIONS.md</code>); until then this view is honestly LOCAL.'}</p></div>
      <div class="wf-hero-actions"><button class="btn primary" data-wf="new-project">＋ New project</button><button class="btn secondary" data-go="profile">👤 My professional profile</button></div>
    </div>
    <div class="wf-tabs" role="tablist">${tabs.map(t => `<button class="btn ghost ${view.tab === t[0] ? 'is-active' : ''}" role="tab" aria-selected="${view.tab === t[0]}" data-wf-tab="${t[0]}">${t[1]}</button>`).join('')}</div>
    ${view.tab === 'opportunities' ? opportunitiesHtml() : view.tab === 'myprojects' ? myProjectsHtml() : view.tab === 'applications' ? applicationsHtml() : trustHtml()}
    ${view.editing ? projectFormHtml(view.editing) : ''}
    ${view.applyFor ? applyFormHtml(state.projects.find(x => x.id === view.applyFor) || { id: view.applyFor, title: 'project' }) : ''}
    ${view.reportFor ? reportFormHtml(view.reportFor) : ''}
  </div>`;
  }

  // ---------- Opportunities ----------
  function opportunitiesHtml() {
    const f = view.filter;
    let list = publishedSource();
    if (f.q) { const q = f.q.toLowerCase(); list = list.filter(p => (p.title + ' ' + p.description + ' ' + p.location + ' ' + p.category + ' ' + (p.skillsRequired || []).join(' ')).toLowerCase().includes(q)); }
    if (f.category) list = list.filter(p => p.category === f.category);
    if (f.location) list = list.filter(p => (p.location || '').toLowerCase().includes(f.location.toLowerCase()));
    if (f.arrangement) list = list.filter(p => p.arrangement === f.arrangement);
    if (f.type) list = list.filter(p => p.employmentType === f.type);
    if (f.pay === 'paid') list = list.filter(p => p.paid);
    if (f.pay === 'volunteer') list = list.filter(p => !p.paid);
    const scored = list.map(p => ({ p, m: matchProject(p, state.workerProfile) })).sort((a, b) => b.m.pct - a.m.pct);
    return `
    <section class="panel">
      <div class="panel-head"><h3>Open opportunities</h3><span>${list.length} published · sorted by deterministic skills match</span></div>
      <div class="wf-filters">
        <input class="input" data-wf-filter="q" placeholder="Search title, skill, place…" value="${esc(f.q)}">
        <select class="select" data-wf-filter="category"><option value="">All categories</option>${CATEGORIES.map(c => `<option ${f.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select>
        <input class="input" data-wf-filter="location" placeholder="Location" value="${esc(f.location)}">
        <select class="select" data-wf-filter="arrangement"><option value="">Any arrangement</option>${ARRANGEMENTS.map(a => `<option ${f.arrangement === a ? 'selected' : ''}>${a}</option>`).join('')}</select>
        <select class="select" data-wf-filter="type"><option value="">Any type</option>${EMPLOYMENT_TYPES.map(t => `<option ${f.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
        <select class="select" data-wf-filter="pay"><option value="">Paid + volunteering</option><option value="paid" ${f.pay === 'paid' ? 'selected' : ''}>Paid only</option><option value="volunteer" ${f.pay === 'volunteer' ? 'selected' : ''}>Volunteering only</option></select>
      </div>
      <p class="field-help">Match scores are a <strong>transparent deterministic skills match</strong> computed on this device from your profile — not an AI assessment, not a validated ranking, and never a hiring decision.</p>
      ${scored.length ? scored.map(({ p, m }) => opportunityCard(p, m)).join('') : '<div class="empty">No published opportunities match these filters. Project owners can publish from “My projects”.</div>'}
    </section>`;
  }
  function filled(p) { return p.applications.filter(a => ['accepted', 'onboarding', 'in progress', 'completed'].includes(a.status)).length; }
  function opportunityCard(p, m) {
    const existing = myAppsSource().find(a => a.projectId === p.id || a.projectRef === p.id);
    const applied = !!existing && ACTIVE_STATUSES.includes(existing.status);
    const canReapply = !!existing && REAPPLY_STATUSES.includes(existing.status);
    return `
    <article class="wf-card ${p.demo ? 'is-demo' : ''}">
      ${p.demo ? '<span class="wf-demo-badge">DEMO listing — not a real offer</span>' : ''}
      <div class="wf-card-head"><h4>${esc(p.title)}</h4><span class="wf-status ${p.paid ? 'paid' : 'vol'}">${p.paid ? 'PAID' : 'VOLUNTEER'}</span></div>
      <p class="wf-meta">Ref <strong>${esc(p.ref || p.id)}</strong> · ${esc(p.category)} · ${esc(p.location)} · ${esc(p.arrangement)} · ${esc(p.employmentType)} · ${p.openings} needed · ${filled(p)}/${p.openings} filled</p>
      <p>${esc(p.description)}</p>
      <p class="wf-comp">${p.paid ? 'Compensation: <strong>' + esc(p.compensation.amount || '—') + ' ' + esc(p.compensation.currency || 'NGN') + '</strong> — ' + esc(p.compensation.arrangement || '') : 'Unpaid volunteering — ' + esc(p.compensation.arrangement || 'no payment involved')}</p>
      <p class="wf-skills">Skills: ${(p.skillsRequired || []).map(s => `<span class="wf-chip">${esc(s)}</span>`).join('') || 'none required'}</p>
      ${m ? `<div class="wf-match"><strong>Match ${m.pct}%</strong> (deterministic) <ul>${m.reasons.slice(0, 5).map(r => `<li>${esc(r)}</li>`).join('')}</ul></div>` : ''}
      <div class="toolbar">
        ${applied ? `<span class="status green">Applied (${esc(existing.status)} · ref ${esc(existing.ref || existing.id)}) — see Applications tab</span>` : `<button class="btn primary" data-wf="apply" data-id="${esc(p.id)}">${canReapply ? 'Re-apply (previous application was ' + esc(existing.status) + ')' : 'Apply'}</button>`}
        <button class="btn ghost" data-wf="report" data-id="${esc(p.id)}">⚑ Report listing</button>
        <button class="btn ghost" data-wf="detail" data-id="${esc(p.id)}">Details</button>
      </div>
    </article>`;
  }

  // ---------- My projects (owner side) ----------
  function myProjectsHtml() {
    const mine = projectsSource();
    return `
    <section class="panel">
      <div class="panel-head"><h3>My projects</h3><button class="btn primary" data-wf="new-project">＋ New project</button></div>
      <p class="field-help">Lifecycle: draft → published → (paused) → closed / cancelled. Applications move: submitted → under review → shortlisted → interview/assessment → offer → accepted → onboarding → in progress → completed (or rejected / withdrawn / cancelled / expired). Both sides always see the same status.</p>
      ${view.prefill ? `<div class="notice">Prefilled from a community need: <strong>${esc(view.prefill.title || '')}</strong> — edit before publishing. ${esc(view.prefill.note || '')}</div>` : ''}
      ${mine.length ? mine.map(projectRow).join('') : '<div class="empty">You have no projects yet. Create one — individuals, registered organisations, NGOs, startups and community groups can all post legitimate projects.</div>'}
    </section>
    ${view.projectId ? projectDetailHtml(view.projectId) : ''}`;
  }
  function projectRow(p) {
    const n = p.applications.length;
    return `
    <article class="wf-card ${p.demo ? 'is-demo' : ''}">
      ${p.demo ? '<span class="wf-demo-badge">DEMO</span>' : ''}
      <div class="wf-card-head"><h4>${esc(p.title)}</h4><span class="wf-status">${esc(p.status)}${expired(p) ? ' (deadline passed)' : ''}</span></div>
      <p class="wf-meta">Ref <strong>${esc(p.ref || p.id)}</strong></p>
      <p class="wf-meta">${esc(p.category)} · ${esc(p.location)} · ${esc(p.employmentType)} · ${p.paid ? 'PAID ' + esc(p.compensation.amount || '') + ' ' + esc(p.compensation.currency || '') : 'VOLUNTEER'} · ${n} application(s)</p>
      <div class="toolbar">
        <button class="btn ghost" data-wf="detail" data-id="${esc(p.id)}">Open</button>
        ${p.status === 'draft' ? '<button class="btn primary" data-wf="publish" data-id="' + esc(p.id) + '">Publish</button>' : ''}
        ${p.status === 'published' ? '<button class="btn secondary" data-wf="pause" data-id="' + esc(p.id) + '">Pause</button>' : ''}
        ${p.status === 'paused' ? '<button class="btn primary" data-wf="publish" data-id="' + esc(p.id) + '">Resume</button>' : ''}
        ${['draft', 'published', 'paused'].includes(p.status) ? '<button class="btn ghost" data-wf="close" data-id="' + esc(p.id) + '">Close</button><button class="btn ghost" data-wf="cancel" data-id="' + esc(p.id) + '">Cancel</button>' : ''}
        ${!p.demo && !p.cloud ? '<button class="btn ghost" data-wf="delete" data-id="' + esc(p.id) + '">Delete</button>' : ''}
      </div>
    </article>`;
  }
  function projectDetailHtml(id) {
    const p = projectsSource().find(x => x.id === id); if (!p) return '';
    const flowIdx = p.status;
    return `
    <section class="panel" style="margin-top:14px">
      <div class="panel-head"><h3>${esc(p.title)}</h3><span>${esc(p.status)} · ref ${esc(p.ref || p.id)}</span></div>
      ${p.demo ? '<span class="wf-demo-badge">DEMO listing</span>' : ''}
      <p class="field-help">Application lifecycle (validated transitions only): ${APPLICANT_FLOW.join(' → ')} — plus ${SIDE_STATES.join(' / ')}. A worker cannot start before accepting an offer; a closed project accepts no new applications; only the project owner manages recruitment decisions.</p>
      <div class="wf-grid2">
        <div><strong>Problem / objective</strong><p>${esc(p.problem || '—')}</p>
        <strong>Description</strong><p>${esc(p.description || '—')}</p>
        <strong>Responsibilities</strong><p>${esc(p.responsibilities || '—')}</p>
        <strong>Skills required</strong><p>${(p.skillsRequired || []).join(', ') || '—'}</p>
        <strong>Qualifications</strong><p>${(p.qualifications || []).join('; ') || 'None required'}</p></div>
        <div><strong>Category</strong><p>${esc(p.category)}</p>
        <strong>Location / arrangement</strong><p>${esc(p.location)} · ${esc(p.arrangement)}</p>
        <strong>Type</strong><p>${esc(p.employmentType)} · ${p.paid ? 'Paid: ' + esc(p.compensation.amount || '') + ' ' + esc(p.compensation.currency || 'NGN') + ' — ' + esc(p.compensation.arrangement || '') : 'Volunteering (unpaid)'}</p>
        <strong>Openings</strong><p>${p.openings}</p>
        <strong>Dates</strong><p>Start ${esc(p.startDate || 'flexible')} · End ${esc(p.endDate || 'flexible')} · Application deadline ${esc(p.deadline || 'none')}</p></div>
      </div>
      <div class="toolbar"><button class="btn secondary" data-wf="edit" data-id="${esc(p.id)}">✎ Edit</button><button class="btn ghost" data-wf="close-detail">← Back to list</button></div>
      <h4 style="margin:18px 0 8px">Applications (${p.applications.length})</h4>
      ${p.applications.length ? p.applications.map(a => applicantRow(p, a)).join('') : '<div class="empty">No applications yet.</div>'}
      <h4 style="margin:18px 0 8px">Milestones</h4>
      <div class="toolbar">${['todo', 'in progress', 'done'].map(s => `<button class="btn ghost" data-wf="milestone-add" data-id="${esc(p.id)}" data-status="${s}">＋ milestone (${s})</button>`).join('')}</div>
      ${p.milestones.length ? p.milestones.map(m => `<div class="report-row"><div><strong>${esc(m.title)}</strong><small>${esc(m.status)}${m.due ? ' · due ' + esc(m.due) : ''}${m.evidence ? ' · evidence: ' + esc(m.evidence) : ''}${m.history && m.history.length ? ' · history: ' + esc(m.history.map(h => h.status).join(' → ')) : ''}</small></div><div class="toolbar"><button class="btn ghost" data-wf="milestone-cycle" data-id="${esc(p.id)}" data-mid="${esc(m.id)}">Next status</button>${m.status === 'done' ? `<button class="btn secondary" data-wf="milestone-ack" data-id="${esc(p.id)}" data-mid="${esc(m.id)}">Owner: acknowledge</button>` : ''}</div></div>`).join('') : '<p class="field-help">Add milestones to track progress after workers are onboarded. Status flow: todo → in progress → done → acknowledged (by the owner).</p>'}
    </section>`;
  }
  function applicantRow(p, a) {
    const steps = ['received', 'under review', 'shortlisted', 'interview/assessment', 'offer', 'rejected'];
    const allowed = steps.filter(s => canTransition(a.status, s));
    return `
    <div class="report-row">
      <div><strong>${esc(a.workerName || 'Worker')}</strong><small>Status: <b>${esc(a.status)}</b> · applied ${esc((a.history[0] || {}).at || '')}<br>${esc(a.note || '')}<br>Skills: ${esc((a.skills || []).join(', ') || '—')}</small></div>
      <div class="toolbar">${allowed.length ? allowed.map(s => `<button class="btn ghost" data-wf="applicant-set" data-id="${esc(p.id)}" data-aid="${esc(a.id)}" data-status="${s}">${s}</button>`).join('') : '<span class="field-help">No further transitions from “' + esc(a.status) + '”.</span>'}</div>
    </div>`;
  }

  // ---------- Applications (worker side) ----------
  function applicationsHtml() {
    const apps = myAppsSource();
    return `
    <section class="panel">
      <div class="panel-head"><h3>My applications</h3><span>${apps.length} total</span></div>
      ${apps.length ? apps.map(a => {
        const p = projectsSource().find(x => x.id === a.projectId) || (cloudMode && C.published.find(x => x.id === a.projectId)) || (cloudMode && { title: a.projectTitle || ('Project ' + (a.projectRef || a.projectId)), category: '', location: '', employmentType: '', paid: true, compensation: { amount: '', currency: 'NGN', arrangement: '' }, demo: false, ref: a.projectRef || a.projectId, id: a.projectId });
        return `<article class="wf-card ${p && p.demo ? 'is-demo' : ''}">
          ${p && p.demo ? '<span class="wf-demo-badge">DEMO</span>' : ''}
          <div class="wf-card-head"><h4>${esc(p ? p.title : a.projectId)}</h4><span class="wf-status">${esc(a.status)} · ref ${esc(a.ref || a.id)}</span></div>
          <p class="wf-meta">${p ? esc(p.category) + ' · ' + esc(p.location) + ' · ' + esc(p.employmentType) : ''}</p>
          <p class="field-help">History: ${(a.history || []).map(h => esc(h.at.slice(0, 16)) + ' — ' + esc(h.status)).join(' → ') || '—'}</p>
          <div class="toolbar">
            ${a.status === 'offer' ? '<button class="btn primary" data-wf="offer-accept" data-id="' + esc(a.id) + '">Accept offer</button><button class="btn ghost" data-wf="offer-decline" data-id="' + esc(a.id) + '">Decline offer</button>' : ''}
            ${['submitted', 'received', 'under review', 'shortlisted', 'interview/assessment'].includes(a.status) ? '<button class="btn ghost" data-wf="withdraw" data-id="' + esc(a.id) + '">Withdraw application</button>' : ''}
            ${['accepted', 'onboarding'].includes(a.status) ? '<button class="btn primary" data-wf="start-work" data-id="' + esc(a.id) + '">Start work (→ in progress)</button>' : ''}
            ${a.status === 'in progress' ? '<button class="btn primary" data-wf="complete" data-id="' + esc(a.id) + '">Mark completed + give feedback</button>' : ''}
          </div>
        </article>`;
      }).join('') : '<div class="empty">You have not applied to anything yet. Browse the Opportunities tab.</div>'}
    </section>`;
  }

  // ---------- Trust & safety ----------
  function trustHtml() {
    return `
    <section class="panel">
      <div class="panel-head"><h3>Trust & safety</h3><span>reports, warnings, audit</span></div>
      <div class="notice"><strong>How NEXT keeps this safe in this prototype:</strong> verification badges are never granted by a form (only “Unverified” or a “Verification pending” request); demo listings are labelled; NEXT does <strong>not</strong> process payments — compensation is a recorded arrangement between owner and worker; reports create moderation records; sensitive actions are written to a local audit history; minors are protected — exploitative or unsafe listings can be reported and are never auto-approved.</div>
      <h4>Verification status</h4>
      <p>Your project-owner profile: <strong>${esc(VERIF_LABELS[state.ownerProfile.verification] || state.ownerProfile.verification)}</strong></p>
      <p class="field-help">${esc(state.ownerProfile.verificationNote || '')}</p>
      ${state.ownerProfile.verification === 'unverified' ? '<button class="btn secondary" data-wf="request-verification">Request verification (sets “pending” only)</button>' : ''}
      <h4 style="margin-top:16px">Reports</h4>
      ${state.reports.length ? state.reports.map(r => `<div class="report-row"><div><strong>${esc(r.targetType)}: ${esc(r.targetId)}</strong><small>${esc(r.reason)} · status: <b>${esc(r.status)}</b> · ${esc(r.at.slice(0, 19))}</small></div><div class="toolbar">${['under review', 'resolved', 'dismissed'].map(s => `<button class="btn ghost" data-wf="report-set" data-id="${esc(r.id)}" data-status="${s}">${s}</button>`).join('')}</div></div>`).join('') : '<div class="empty">No reports yet.</div>'}
      <h4 style="margin-top:16px">Audit history (sensitive actions, local)</h4>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>When</th><th>Action</th><th>Detail</th></tr></thead><tbody>${state.audit.slice(0, 30).map(a => `<tr><td>${esc(a.at.slice(0, 19))}</td><td>${esc(a.action)}</td><td>${esc(a.detail)}</td></tr>`).join('')}</tbody></table></div>
    </section>`;
  }

  // ---------- Forms (new/edit project, apply, report, profile) ----------
  function projectFormHtml(p) {
    p = p || view.prefill || {};
    const edit = !!p.id;
    return `
    <section class="panel" style="margin-top:14px">
      <div class="panel-head"><h3>${edit ? 'Edit project' : 'New project'}</h3><span>${p.demo ? 'DEMO' : 'your listing'}</span></div>
      <form id="wfProjectForm" class="form-grid" data-edit="${edit ? esc(p.id) : ''}">
        <label>Project title<input class="input" name="title" required maxlength="120" value="${esc(p.title || '')}" placeholder="e.g. Weekend school clean-up"></label>
        <label>Category<select class="select" name="category">${CATEGORIES.map(c => `<option ${p.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
        <label>Location<input class="input" name="location" maxlength="120" value="${esc(p.location || '')}" placeholder="e.g. Ikorodu, Lagos"></label>
        <label>Work arrangement<select class="select" name="arrangement">${ARRANGEMENTS.map(a => `<option ${p.arrangement === a ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
        <label>Employment type<select class="select" name="employmentType">${EMPLOYMENT_TYPES.map(t => `<option ${p.employmentType === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label>Paid or volunteering<select class="select" name="paid"><option value="yes" ${p.paid !== false ? 'selected' : ''}>Paid work</option><option value="no" ${p.paid === false ? 'selected' : ''}>Volunteering (unpaid)</option></select></label>
        <label>Compensation amount (if paid)<input class="input" name="compAmount" maxlength="20" value="${esc(p.compensation ? p.compensation.amount : '')}" placeholder="e.g. 5000"></label>
        <label>Currency<select class="select" name="compCurrency">${['NGN', 'USD', 'GBP', 'EUR'].map(c => `<option ${p.compensation && p.compensation.currency === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
        <label>Payment arrangement (text only — NEXT does not process payments)<input class="input" name="compArrangement" maxlength="200" value="${esc(p.compensation ? p.compensation.arrangement : '')}" placeholder="e.g. Cash on completion, arranged directly with the owner"></label>
        <label>People needed<input class="input" name="openings" type="number" min="1" max="500" value="${esc(p.openings || 1)}"></label>
        <label>Application deadline<input class="input" name="deadline" type="date" value="${esc(p.deadline || '')}"></label>
        <label>Start date<input class="input" name="startDate" type="date" value="${esc(p.startDate || '')}"></label>
        <label>End date (if known)<input class="input" name="endDate" type="date" value="${esc(p.endDate || '')}"></label>
        <label class="wide">Problem / objective<textarea class="input" name="problem" rows="2" maxlength="600">${esc(p.problem || '')}</textarea></label>
        <label class="wide">Description<textarea class="input" name="description" rows="3" maxlength="2000" required>${esc(p.description || '')}</textarea></label>
        <label class="wide">Responsibilities<textarea class="input" name="responsibilities" rows="2" maxlength="1500">${esc(p.responsibilities || '')}</textarea></label>
        <label class="wide">Required skills (comma separated)<input class="input" name="skillsRequired" maxlength="300" value="${esc((p.skillsRequired || []).join(', '))}" placeholder="e.g. Community mobilisation, First aid"></label>
        <label class="wide">Qualifications required (comma separated; regulated roles must state real qualifications)<input class="input" name="qualifications" maxlength="300" value="${esc((p.qualifications || []).join(', '))}"></label>
        <div class="toolbar">
          <button class="btn primary" type="submit">${edit ? 'Save changes' : 'Save as draft'}</button>
          <button class="btn secondary" type="button" data-wf="ai-draft">✦ Draft description with NEXT AI</button>
          <button class="btn ghost" type="button" data-wf="close-detail">Cancel</button>
        </div>
        <p class="field-help" id="wfAiNote">AI drafting uses the existing authenticated NEXT AI function; when unavailable, a clearly labelled deterministic template is used instead. AI text is a suggestion, not verified content.</p>
      </form>
    </section>`;
  }
  function applyFormHtml(p) {
    return `
    <section class="panel" style="margin-top:14px">
      <div class="panel-head"><h3>Apply: ${esc(p.title)}</h3><span>${p.paid ? 'PAID' : 'VOLUNTEER'}</span></div>
      ${p.demo ? '<span class="wf-demo-badge">DEMO listing — applying is a local prototype action, not a real application</span>' : ''}
      <form id="wfApplyForm" class="form-grid" data-id="${esc(p.id)}">
        <label>Short note to the project owner<textarea class="input" name="note" rows="3" maxlength="800" placeholder="Why are you a good fit? Mention relevant skills and experience."></textarea></label>
        <p class="field-help">Your professional profile skills are attached automatically: ${(state.workerProfile.skills || []).map(s => esc(s.name)).join(', ') || 'none yet — add skills on the My profile page'}. Do not share passwords, ID documents or bank details in this note.</p>
        <div class="toolbar"><button class="btn primary" type="submit">Submit application</button><button class="btn ghost" type="button" data-wf="close-detail">Cancel</button></div>
      </form>
    </section>`;
  }
  function reportFormHtml(targetId) {
    return `
    <section class="panel" style="margin-top:14px">
      <div class="panel-head"><h3>Report a listing or worker</h3></div>
      <form id="wfReportForm" class="form-grid" data-id="${esc(targetId || '')}">
        <label>Reason<select class="select" name="reason"><option>Fraudulent listing or payment scam</option><option>Exploitative or unsafe work / minors at risk</option><option>Inappropriate direct contact</option><option>Fake or misleading qualifications</option><option>Spam or duplicate listing</option><option>Other safety concern</option></select></label>
        <label class="wide">Details<textarea class="input" name="details" rows="3" maxlength="800" placeholder="Describe the concern. Do not include passwords, ID numbers or bank details."></textarea></label>
        <div class="toolbar"><button class="btn primary" type="submit">Submit report</button><button class="btn ghost" type="button" data-wf="close-detail">Cancel</button></div>
      </form>
    </section>`;
  }

  // ---------- Professional profile page ----------
  function profilePageHtml() {
    const wp = state.workerProfile, op = state.ownerProfile;
    return `
  <div class="wf-shell">
    <div class="wf-hero"><div><span class="eyebrow">SHARED PROFILE · used by Learn, Workforce and Economy</span><h2>My professional profile</h2>
    <p>One profile for the whole platform. Evidence is labelled honestly: <em>self-declared</em>, <em>evidence submitted</em>, <em>demonstrated in NEXT Learn</em>, <em>demonstrated through a completed project</em>. Only an authorized review can mark something verified — never a form.</p></div>
    <div class="wf-hero-actions"><button class="btn secondary" data-wf="export-profile">⬇ Export profile (JSON, this device)</button><button class="btn ghost" data-wf="import-profile">⬆ Import</button></div></div>
    <section class="panel">
      <div class="panel-head"><h3>Worker profile</h3><span>${cloudMode ? 'LIVE · saved to your NEXT account (cloud)' : 'local-first · device storage'}</span></div>
      <form id="wfWorkerForm" class="form-grid">
        <label>Display name<input class="input" name="displayName" maxlength="80" value="${esc(wp.displayName || '')}"></label>
        <label>Headline<input class="input" name="headline" maxlength="120" value="${esc(wp.headline || '')}" placeholder="e.g. Community mobiliser and beginner bookkeeper"></label>
        <label>Availability<select class="select" name="availability">${['Available now', 'Available in 2 weeks', 'Available weekends only', 'Not available'].map(a => `<option ${wp.availability === a ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
        <label>Preferred locations (comma separated)<input class="input" name="locations" maxlength="200" value="${esc((wp.locations || []).join(', '))}" placeholder="e.g. Ikorodu, Lagos; Remote"></label>
        <label>Work arrangements<select class="select" name="arrangements" multiple size="3">${ARRANGEMENTS.map(a => `<option ${ (wp.arrangements||[]).includes(a) ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
        <label>Employment interests<select class="select" name="employmentTypes" multiple size="4">${EMPLOYMENT_TYPES.map(t => `<option ${(wp.employmentTypes || []).includes(t) ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label>Category interests<select class="select" name="categories" multiple size="4">${CATEGORIES.map(c => `<option ${(wp.categories || []).includes(c) ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
        <label class="wide">Bio<textarea class="input" name="bio" rows="3" maxlength="1000">${esc(wp.bio || '')}</textarea></label>
        <div class="toolbar"><button class="btn primary" type="submit">Save worker profile</button>
        <button class="btn secondary" type="button" data-wf="ai-skills">✦ Suggest skills from my bio with NEXT AI</button></div>
        <p class="field-help" id="wfSkillAiNote"></p>
      </form>
      <h4 style="margin-top:16px">Skills (with honest evidence labels)</h4>
      <div class="toolbar">${SKILLS_CATALOGUE.map(s => `<button class="btn ghost" data-wf="skill-add" data-skill="${esc(s)}">＋ ${esc(s)}</button>`).join('')}</div>
      ${wp.skills.length ? `<ul class="wf-skilllist">${wp.skills.map((s, i) => `<li><strong>${esc(s.name)}</strong> · ${esc(s.level)} · <em>${esc(EVIDENCE_LABELS[s.evidence] || s.evidence)}</em> <button class="btn ghost" data-wf="skill-remove" data-i="${i}">✕</button></li>`).join('')}</ul>` : '<div class="empty">No skills yet. Add from the catalogue, from a NEXT Learn result, or let NEXT AI suggest some from your bio (labelled as suggestions).</div>'}
      <h4 style="margin-top:16px">Education, experience & portfolio</h4>
      ${[...wp.education, ...wp.experience, ...wp.portfolio].length ? `<ul class="wf-skilllist">${[...wp.education.map(x => ({ ...x, kind: 'education' })), ...wp.experience.map(x => ({ ...x, kind: 'experience' })), ...wp.portfolio.map(x => ({ ...x, kind: 'portfolio' }))].map(x => `<li><strong>${esc(x.title || x.kind)}</strong> <em>${esc(x.evidenceLabel || EVIDENCE_LABELS[x.evidence] || x.evidence || x.kind)}</em><br><small>${esc(x.detail || '')}</small></li>`).join('')}</ul>` : '<div class="empty">Nothing yet. Complete a NEXT Learn session and use “Add to my professional profile” on the result, or add experience manually below.</div>'}
      <form id="wfEvidenceForm" class="form-grid" style="margin-top:10px">
        <label>Add experience / portfolio / education item<input class="input" name="title" maxlength="120" placeholder="Title"></label>
        <label>Evidence level<select class="select" name="evidence"><option value="self-declared">Self-declared (not checked)</option><option value="evidence-submitted">Evidence submitted (awaiting review)</option><option value="demonstrated-learn">Demonstrated in a completed NEXT Learn session</option><option value="demonstrated-project">Demonstrated through a completed project</option></select></label>
        <label class="wide">Details<textarea class="input" name="detail" rows="2" maxlength="600"></textarea></label>
        <div class="toolbar"><button class="btn secondary" type="submit">Add item</button></div>
      </form>
    </section>
    <section class="panel" style="margin-top:14px">
      <div class="panel-head"><h3>Project-owner profile</h3><span>individuals and organisations</span></div>
      <form id="wfOwnerForm" class="form-grid">
        <label>Owner type<select class="select" name="kind"><option value="individual" ${op.kind === 'individual' ? 'selected' : ''}>Individual with a legitimate project</option><option value="organisation" ${op.kind === 'organisation' ? 'selected' : ''}>Organisation (company, NGO, startup, association, public institution)</option></select></label>
        <label>Name<input class="input" name="name" maxlength="120" value="${esc(op.name || '')}" placeholder="Person or organisation name"></label>
        <label class="wide">Registration / legitimacy note (never shown publicly with documents)<input class="input" name="registrationNote" maxlength="300" value="${esc(op.registrationNote || '')}" placeholder="e.g. CAC registration number of the business (stored locally, not displayed publicly)"></label>
        <label>Verification status<select class="select" name="verification"><option value="unverified" ${op.verification === 'unverified' ? 'selected' : ''}>Unverified</option><option value="pending" ${op.verification === 'pending' ? 'selected' : ''}>Verification pending</option><option value="rejected" ${op.verification === 'rejected' ? 'selected' : ''}>Verification rejected</option><option value="suspended" ${op.verification === 'suspended' ? 'selected' : ''}>Suspended</option></select></label>
        <div class="toolbar"><button class="btn primary" type="submit">Save owner profile</button></div>
        <p class="field-help">“Verified” is intentionally <strong>not</strong> offered in this select: a self-submitted form must never create a verified badge. Verification requires actual evidence and authorized review outside this prototype. Status shown: <strong>${esc(VERIF_LABELS[op.verification] || op.verification)}</strong>.</p>
      </form>
    </section>
  </div>`;
  }

  // ---------- events ----------
  document.addEventListener('click', ev => {
    const t = ev.target.closest('[data-wf],[data-wf-tab],[data-go]');
    if (!t) return;
    const pageName = location.hash.replace('#', '');
    if (!(pageName === 'workforce' || pageName === 'profile') && !t.dataset.go) return;
    const act = t.dataset.wf || t.dataset.wfTab;
    if (t.dataset.go) return; // handled by app.js
    if (t.dataset.wfTab) { view.tab = t.dataset.wfTab; view.projectId = null; render(); return; }
    switch (act) {
      case 'new-project': view.tab = 'myprojects'; view.projectId = null; view.editing = Object.assign({}, view.prefill || {}); view.prefill = null; render(); window.scrollTo({ top: 0 }); break;
      case 'detail': view.tab = 'myprojects'; view.projectId = t.dataset.id; view.editing = false; render(); break;
      case 'close-detail': view.projectId = null; view.editing = false; view.applyFor = null; view.reportFor = null; render(); break;
      case 'edit': { const p = projectsSource().find(x => x.id === t.dataset.id); view.editing = p ? Object.assign({}, p) : {}; render(); break; }
      case 'publish': cloudAction(() => wfc().setProjectStatus(t.dataset.id, 'published'), () => setProjectStatus(t.dataset.id, 'published', 'published')); break;
      case 'pause': cloudAction(() => wfc().setProjectStatus(t.dataset.id, 'paused'), () => setProjectStatus(t.dataset.id, 'paused', 'paused')); break;
      case 'close': cloudAction(() => wfc().setProjectStatus(t.dataset.id, 'closed'), () => setProjectStatus(t.dataset.id, 'closed', 'closed')); break;
      case 'cancel': cloudAction(() => wfc().setProjectStatus(t.dataset.id, 'cancelled'), () => setProjectStatus(t.dataset.id, 'cancelled', 'cancelled')); break;
      case 'delete': { const p = state.projects.find(x => x.id === t.dataset.id); if (p && !p.demo && confirm('Delete this project and its applications from this device?')) { state.projects = state.projects.filter(x => x.id !== p.id); audit('project-deleted', p.title); save(); render(); } break; }
      case 'apply': view.applyFor = t.dataset.id; render(); break;
      case 'report': view.reportFor = t.dataset.id; view.tab = 'opportunities'; render(); break;
      case 'request-verification':
        if (cloudMode) { cloudAction(async () => { const r = await wfc().requestVerification(); state.ownerProfile.verification = r; save(); window.NEXTToast?.('Verification request recorded as “' + r + '” in your account. It is not a verified badge.', 'success'); }, null); break; }
        state.ownerProfile.verification = 'pending'; state.ownerProfile.verificationNote = 'Verification requested on ' + new Date().toISOString().slice(0, 10) + '. Still NOT verified: requires evidence and authorized review by an approved reviewer outside this prototype.'; audit('verification-requested', 'owner profile set to pending (not verified)'); save(); render(); window.NEXTToast?.('Verification request recorded as “pending”. It is not a verified badge.', 'success'); break;
      case 'applicant-set': cloudAction(() => wfc().setApplicationStatus(t.dataset.aid, t.dataset.status), () => applicantSet(t.dataset.id, t.dataset.aid, t.dataset.status)); break;
      case 'offer-accept': cloudAction(() => wfc().respondToOffer(t.dataset.id, 'accepted'), () => offerRespond(t.dataset.id, 'accepted')); break;
      case 'offer-decline': cloudAction(() => wfc().respondToOffer(t.dataset.id, 'declined'), () => offerRespond(t.dataset.id, 'rejected')); break;
      case 'withdraw': cloudAction(() => wfc().setApplicationStatus(t.dataset.id, 'withdrawn'), () => appSet(t.dataset.id, 'withdrawn', 'worker-withdrew')); break;
      case 'start-work': cloudAction(() => wfc().setApplicationStatus(t.dataset.id, 'in progress'), () => appSet(t.dataset.id, 'in progress', 'work-started')); break;
      case 'complete': cloudAction(() => wfc().setApplicationStatus(t.dataset.id, 'completed', 'work completed by worker'), () => appComplete(t.dataset.id)); break;
      case 'milestone-add': { const p = projectsSource().find(x => x.id === t.dataset.id); const title = prompt('Milestone title:', 'Milestone ' + ((p && p.milestones.length) + 1 || 1)); if (!title) break;
        if (cloudMode) { cloudAction(() => wfc().addMilestone(t.dataset.id, title), null); break; }
        p.milestones.push({ id: 'm' + Date.now(), title, status: t.dataset.status, due: '', evidence: '' }); audit('milestone-added', p.title + ' — ' + title); save(); render(); break; }
      case 'milestone-cycle': { const p = projectsSource().find(x => x.id === t.dataset.id); const m = p && p.milestones.find(x => (x.cloudId || x.id) === t.dataset.mid); if (!m) break;
        const order = ['todo', 'in progress', 'done', 'acknowledged']; const next = order[(order.indexOf(m.status) + 1) % 4];
        if (cloudMode) { let ev = ''; if (next === 'done') ev = prompt('Evidence note for this milestone (optional):', '') || ''; cloudAction(() => wfc().setMilestoneStatus(m.cloudId || m.id, next, ev), null); break; }
        m.status = next; if (m.status === 'done') { const ev = prompt('Evidence note for this milestone (optional):', '') || ''; if (ev) m.evidence = ev; } m.history = (m.history || []).concat({ at: new Date().toISOString(), status: m.status }); audit('milestone-updated', p.title + ' — ' + m.title + ' → ' + m.status); notifySvc('workforce', 'Milestone update', p.title + ' — “' + m.title + '” → ' + m.status + '.', '#workforce'); save(); render(); break; }
      case 'milestone-ack': { const p = projectsSource().find(x => x.id === t.dataset.id); const m = p && p.milestones.find(x => (x.cloudId || x.id) === t.dataset.mid); if (!m || m.status !== 'done') break;
        if (cloudMode) { cloudAction(() => wfc().setMilestoneStatus(m.cloudId || m.id, 'acknowledged'), null); break; }
        m.status = 'acknowledged'; m.history = (m.history || []).concat({ at: new Date().toISOString(), status: 'acknowledged', by: 'owner' }); audit('milestone-acknowledged', p.title + ' — ' + m.title); notifySvc('workforce', 'Work acknowledged by owner', p.title + ' — milestone “' + m.title + '” acknowledged.', '#workforce'); save(); render(); break; }
      case 'report-set': { const r = state.reports.find(x => x.id === t.dataset.id); if (r) { r.status = t.dataset.status; audit('report-updated', r.reason + ' → ' + r.status); save(); render(); } break; }
      case 'skill-add': { const s = t.dataset.skill; if (!state.workerProfile.skills.some(x => x.name === s)) { state.workerProfile.skills.push({ name: s, level: 'Beginner', evidence: 'self-declared' }); save(); render(); } break; }
      case 'skill-remove': state.workerProfile.skills.splice(Number(t.dataset.i), 1); save(); render(); break;
      case 'ai-draft': aiDraftDescription(); break;
      case 'ai-skills': aiSuggestSkills(); break;
      case 'export-profile': exportProfile(); break;
      case 'import-profile': importProfile(); break;
    }
  });

  document.addEventListener('submit', async ev => {
    const f = ev.target;
    const pageName = location.hash.replace('#', '');
    if (!(pageName === 'workforce' || pageName === 'profile')) return;
    if (f.id === 'wfProjectForm') {
      ev.preventDefault();
      const d = new FormData(f);
      if (cloudMode) {
        const editing = f.dataset.edit;
        const paid = d.get('paid') === 'yes';
        const data = {
          title: String(d.get('title') || '').trim().slice(0, 120),
          category: String(d.get('category') || 'Other'),
          description: String(d.get('description') || '').trim().slice(0, 2000),
          ownerKind: state.ownerProfile.kind || 'individual',
          ownerName: state.ownerProfile.name || state.workerProfile.displayName || 'Me',
          location: String(d.get('location') || '').trim().slice(0, 120),
          arrangement: String(d.get('arrangement') || 'Onsite'),
          employmentType: String(d.get('employmentType') || 'Contract work'),
          paid,
          compAmount: String(d.get('compAmount') || '').trim().slice(0, 20),
          compCurrency: String(d.get('compCurrency') || 'NGN'),
          compArrangement: paid ? String(d.get('compArrangement') || 'Arranged directly between owner and worker — NEXT does not process payments.').slice(0, 200) : 'Unpaid volunteering — no payment is processed or promised by NEXT.',
          openings: Math.max(1, Math.min(500, Number(d.get('openings')) || 1)),
          deadline: String(d.get('deadline') || ''), startDate: String(d.get('startDate') || ''), endDate: String(d.get('endDate') || ''),
          problem: String(d.get('problem') || '').trim().slice(0, 600),
          responsibilities: String(d.get('responsibilities') || '').trim().slice(0, 1500),
          skillsRequired: String(d.get('skillsRequired') || '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 12),
          qualifications: String(d.get('qualifications') || '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 6)
        };
        cloudBusy = true;
        try {
          const ref = editing ? (await wfc().updateProject(editing, data), editing) : await wfc().createProject(data);
          audit(editing ? 'project-edited' : 'project-created', data.title + ' (cloud, ref ' + ref + ')');
          window.NEXTToast?.(editing ? 'Project updated in your NEXT account (LIVE).' : 'Project saved as draft in your NEXT account (LIVE) · ref ' + ref + ' — publish it from My projects.', 'success');
          view.editing = null; view.prefill = null; view.tab = 'myprojects'; if (!editing) view.projectId = ref;
          await refreshCloud(); render();
        } catch (e) { window.NEXTToast?.('Cloud save failed — nothing was changed in the cloud: ' + String((e && (e.message || e.code)) || e).slice(0, 180), 'error'); }
        finally { cloudBusy = false; }
        return;
      }
      const editing = f.dataset.edit;
      const oldRef = editing ? (state.projects.find(x => x.id === editing) || {}).ref : undefined;
      const paid = d.get('paid') === 'yes';
      const proj = {
        id: editing || ('proj-' + Date.now().toString(36)),
        ref: editing ? oldRef : window.NEXTRefs.generate(refExists),
        demo: false, ownerName: state.ownerProfile.name || state.workerProfile.displayName || 'Me (local profile)',
        title: String(d.get('title') || '').trim().slice(0, 120),
        category: String(d.get('category') || 'Other'),
        location: String(d.get('location') || '').trim().slice(0, 120),
        arrangement: String(d.get('arrangement') || 'Onsite'),
        employmentType: String(d.get('employmentType') || 'Contract work'),
        paid,
        compensation: { amount: String(d.get('compAmount') || '').trim().slice(0, 20), currency: String(d.get('compCurrency') || 'NGN'), arrangement: paid ? String(d.get('compArrangement') || 'Arranged directly between owner and worker — NEXT does not process payments.').slice(0, 200) : 'Unpaid volunteering — no payment is processed or promised by NEXT.' },
        openings: Math.max(1, Math.min(500, Number(d.get('openings')) || 1)),
        deadline: String(d.get('deadline') || ''), startDate: String(d.get('startDate') || ''), endDate: String(d.get('endDate') || ''),
        problem: String(d.get('problem') || '').trim().slice(0, 600),
        description: String(d.get('description') || '').trim().slice(0, 2000),
        responsibilities: String(d.get('responsibilities') || '').trim().slice(0, 1500),
        skillsRequired: String(d.get('skillsRequired') || '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 12),
        qualifications: String(d.get('qualifications') || '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 6),
        status: 'draft', createdAt: new Date().toISOString(), applications: [], milestones: []
      };
      if (editing) { const old = state.projects.find(x => x.id === editing); Object.assign(old, proj, { id: editing, ref: (old && old.ref) || proj.ref, status: old.status, createdAt: old.createdAt, applications: old.applications, milestones: old.milestones, demo: old.demo }); audit('project-edited', proj.title); }
      else { state.projects.unshift(proj); audit('project-created', proj.title + ' (draft, ref ' + proj.ref + ')'); notifySvc('workforce', 'Project created (draft)', proj.title + ' · ref ' + proj.ref + ' — publish it from My projects.', '#workforce'); }
      save(); view.editing = null; view.projectId = proj.id; view.prefill = null; view.tab = 'myprojects'; render();
      window.NEXTToast?.('Project saved as draft on this device. Publish it from the list.', 'success');
    } else if (f.id === 'wfApplyForm') {
      ev.preventDefault();
      const pid = f.dataset.id;
      if (cloudMode) {
        const noteText = String(new FormData(f).get('note') || '').trim().slice(0, 800);
        cloudBusy = true;
        try {
          const ref = await wfc().apply(pid, noteText);
          audit('application-submitted', 'cloud project ' + pid + ' (ref ' + ref + ')');
          notifySvc('workforce', 'Application submitted (LIVE)', 'Project ref ' + pid + ' · application ref ' + ref + ' · status: submitted. The project owner sees it in their account.', '#workforce');
          window.NEXTToast?.('Application submitted to the project owner (LIVE) · ref ' + ref, 'success');
          view.applyFor = null; view.tab = 'applications';
          await refreshCloud(); render();
        } catch (e) {
          window.NEXTToast?.(e && e.code === '23505' ? 'You already have an active application for this project (the server refused the duplicate).' : 'Application failed — nothing was sent: ' + String((e && (e.message || e.code)) || e).slice(0, 180), 'error');
        } finally { cloudBusy = false; }
        return;
      }
      const p = state.projects.find(x => x.id === pid); if (!p) return;
      // v16.1.0 guards: closed/paused projects, passed deadlines and filled openings accept no applications
      if (p.status !== 'published') { window.NEXTToast?.('This project is ' + p.status + ' — it is not accepting applications.', 'error'); return; }
      if (expired(p) || (p.deadline && new Date(p.deadline + 'T23:59:59') < new Date())) { window.NEXTToast?.('The application deadline for this project has passed.', 'error'); return; }
      if (filled(p) >= p.openings) { window.NEXTToast?.('All ' + p.openings + ' position(s) for this project are already filled.', 'error'); return; }
      const existing = state.myApplications.find(a => a.projectId === pid);
      if (existing && ACTIVE_STATUSES.includes(existing.status)) { window.NEXTToast?.('You already have an active application (ref ' + (existing.ref || existing.id) + ', status ' + existing.status + ') for this project.', 'error'); return; }
      if (existing && !REAPPLY_STATUSES.includes(existing.status)) { window.NEXTToast?.('You already applied to this project.', 'error'); return; }
      const noteText = String(new FormData(f).get('note') || '').trim().slice(0, 800);
      const ref = window.NEXTRefs.generate(refExists);
      const app = { id: 'app-' + Date.now().toString(36), ref, projectId: pid, workerName: state.workerProfile.displayName || 'Me', note: noteText, skills: (state.workerProfile.skills || []).map(s => s.name), status: 'submitted', history: [{ at: new Date().toISOString(), status: 'submitted' }] };
      state.myApplications.unshift(app);
      p.applications.push({ id: app.id, ref, workerName: app.workerName, note: noteText, skills: app.skills, status: 'submitted', history: [{ at: new Date().toISOString(), status: 'submitted' }] });
      audit('application-submitted', p.title + ' (ref ' + ref + (existing ? ', re-application after ' + existing.status : '') + ')');
      notifySvc('workforce', existing ? 'Re-application submitted' : 'Application submitted', p.title + ' · ref ' + ref + ' · status: submitted. Stored on this device — the owner sees it in My projects.', '#workforce');
      save(); view.applyFor = null; view.tab = 'applications'; render();
      window.NEXTToast?.('Application submitted (ref ' + ref + ', stored on this device).', 'success');
    } else if (f.id === 'wfReportForm') {
      ev.preventDefault();
      const d = new FormData(f);
      if (cloudMode) {
        cloudBusy = true;
        try {
          const ref = await wfc().submitReport('listing', String(f.dataset.id || 'general'), String(d.get('reason') || ''), String(d.get('details') || '').trim().slice(0, 400));
          audit('report-submitted', 'cloud report ref ' + ref);
          notifySvc('safety', 'Report submitted (LIVE)', 'Report ref ' + ref + ' — recorded against listing ' + (f.dataset.id || 'general') + '. Reporter identity is never shown publicly.', '#workforce');
          window.NEXTToast?.('Report recorded (LIVE) · ref ' + ref + '. Visible to NEXT administrators only.', 'success');
          view.reportFor = null; view.tab = 'trust'; await refreshCloud(); render();
        } catch (e) { window.NEXTToast?.('Report failed: ' + String((e && (e.message || e.code)) || e).slice(0, 180), 'error'); }
        finally { cloudBusy = false; }
        return;
      }
      const r = { id: 'rep-' + Date.now().toString(36), targetType: 'listing', targetId: f.dataset.id || 'general', reason: String(d.get('reason') || '') + (d.get('details') ? ' — ' + String(d.get('details')).trim().slice(0, 400) : ''), status: 'open', at: new Date().toISOString() };
      state.reports.unshift(r); audit('report-submitted', r.targetId + ': ' + r.reason.slice(0, 80)); notifySvc('safety', 'Listing/worker reported', r.reason.slice(0, 120) + ' — recorded locally; visible in Trust & safety.', '#workforce'); save(); view.reportFor = null; view.tab = 'trust'; render();
      window.NEXTToast?.('Report recorded (local). It is visible in Trust & safety; no public accusation is made.', 'success');
    } else if (f.id === 'wfWorkerForm') {
      ev.preventDefault();
      const d = new FormData(f);
      if (cloudMode) {
        cloudBusy = true;
        try {
          await wfc().saveProfile({
            displayName: String(d.get('displayName') || '').trim().slice(0, 80),
            headline: String(d.get('headline') || '').trim().slice(0, 120),
            bio: String(d.get('bio') || '').trim().slice(0, 1000),
            availability: String(d.get('availability') || 'Available now'),
            locations: String(d.get('locations') || '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 8),
            arrangements: d.getAll('arrangements'), employmentTypes: d.getAll('employmentTypes'), categories: d.getAll('categories')
          });
          Object.assign(state.workerProfile, { displayName: String(d.get('displayName') || '').trim().slice(0, 80), headline: String(d.get('headline') || '').trim().slice(0, 120) });
          save();
          window.NEXTToast?.('Worker profile saved to your NEXT account (LIVE).', 'success');
          await refreshCloud(); render();
        } catch (e) { window.NEXTToast?.('Cloud save failed — kept on this device only: ' + String((e && (e.message || e.code)) || e).slice(0, 160), 'error'); }
        finally { cloudBusy = false; }
        return;
      }
      Object.assign(state.workerProfile, {
        displayName: String(d.get('displayName') || '').trim().slice(0, 80),
        headline: String(d.get('headline') || '').trim().slice(0, 120),
        bio: String(d.get('bio') || '').trim().slice(0, 1000),
        availability: String(d.get('availability') || 'Available now'),
        locations: String(d.get('locations') || '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 8),
        arrangements: d.getAll('arrangements'), employmentTypes: d.getAll('employmentTypes'), categories: d.getAll('categories')
      });
      audit('worker-profile-saved', state.workerProfile.displayName || 'profile'); save(); render();
      window.NEXTToast?.('Worker profile saved on this device.', 'success');
    } else if (f.id === 'wfOwnerForm') {
      ev.preventDefault();
      const d = new FormData(f);
      if (cloudMode) {
        cloudBusy = true;
        try {
          await wfc().saveProfile({ ownerKind: String(d.get('kind') || 'individual'), ownerName: String(d.get('name') || '').trim().slice(0, 120), registrationNote: String(d.get('registrationNote') || '').trim().slice(0, 300) });
          state.ownerProfile = Object.assign({}, state.ownerProfile, { kind: String(d.get('kind') || 'individual'), name: String(d.get('name') || '').trim().slice(0, 120), registrationNote: String(d.get('registrationNote') || '').trim().slice(0, 300) });
          save();
          window.NEXTToast?.('Owner profile saved to your NEXT account (LIVE). Verification can only become "pending" from here — never "verified".', 'success');
          await refreshCloud(); render();
        } catch (e) { window.NEXTToast?.('Cloud save failed — kept on this device only: ' + String((e && (e.message || e.code)) || e).slice(0, 160), 'error'); }
        finally { cloudBusy = false; }
        return;
      }
      const prev = state.ownerProfile.verification;
      state.ownerProfile = Object.assign({}, state.ownerProfile, {
        kind: String(d.get('kind') || 'individual'), name: String(d.get('name') || '').trim().slice(0, 120),
        orgType: state.ownerProfile.orgType, registrationNote: String(d.get('registrationNote') || '').trim().slice(0, 300),
        verification: String(d.get('verification') || 'unverified')
      });
      if (prev !== state.ownerProfile.verification) audit('verification-status-changed', prev + ' → ' + state.ownerProfile.verification + ' (UI can never set “verified”)');
      save(); render(); window.NEXTToast?.('Owner profile saved on this device.', 'success');
    } else if (f.id === 'wfEvidenceForm') {
      ev.preventDefault();
      const d = new FormData(f);
      const ev = String(d.get('evidence') || 'self-declared');
      state.workerProfile.experience.unshift({ kind: 'experience', title: String(d.get('title') || '').trim().slice(0, 120), detail: String(d.get('detail') || '').trim().slice(0, 600), evidence: ev, evidenceLabel: EVIDENCE_LABELS[ev] || ev, at: new Date().toISOString(), demo: false });
      audit('evidence-added', (d.get('title') || '') + ' [' + ev + ']'); save(); render();
      window.NEXTToast?.('Item added with an honest evidence label.', 'success');
    }
  });

  document.addEventListener('change', ev => {
    const t = ev.target;
    if (t.dataset && t.dataset.wfFilter) {
      const pageName = location.hash.replace('#', '');
      if (pageName !== 'workforce') return;
      view.filter[t.dataset.wfFilter] = t.value; render();
    }
  });

  function setProjectStatus(id, status, action) {
    const p = state.projects.find(x => x.id === id); if (!p) return;
    p.status = status; audit('project-' + action, p.title + ' (ref ' + (p.ref || p.id) + ')');
    if (['closed', 'cancelled'].includes(status)) {
      // v16.1.0: a closed/cancelled project accepts no new applications and every still-open
      // application is moved to 'cancelled' — recorded as a NEW history event (append-only).
      for (const a of p.applications) {
        if (ACTIVE_STATUSES.includes(a.status) && a.status !== 'in progress') {
          a.status = 'cancelled'; a.history.push({ at: new Date().toISOString(), status: 'cancelled', why: 'project ' + status });
          const mine = state.myApplications.find(x => x.id === a.id);
          if (mine) { mine.status = 'cancelled'; mine.history.push({ at: new Date().toISOString(), status: 'cancelled', why: 'project ' + status }); }
          notifySvc('workforce', 'Application cancelled', p.title + ' was ' + status + ' — application ref ' + (a.ref || a.id) + ' is now cancelled.', '#workforce');
        }
      }
    }
    notifySvc('workforce', 'Project ' + status, p.title + ' · ref ' + (p.ref || p.id), '#workforce');
    save(); render();
    window.NEXTToast?.('Project ' + status + '.', 'success');
  }
  function applicantSet(pid, aid, status) {
    const p = state.projects.find(x => x.id === pid); const a = p && p.applications.find(x => x.id === aid); if (!a) return;
    if (!canTransition(a.status, status)) { window.NEXTToast?.('Not allowed: an application cannot move from “' + a.status + '” to “' + status + '”.', 'error'); return; }
    a.status = status; a.history.push({ at: new Date().toISOString(), status });
    const mine = state.myApplications.find(x => x.id === aid); if (mine) { mine.status = status; mine.history.push({ at: new Date().toISOString(), status }); }
    audit('applicant-status', p.title + ' / ' + a.workerName + ' → ' + status);
    notifySvc('workforce', 'Application status changed', p.title + ' · application ref ' + (a.ref || a.id) + ' → ' + status + '.', '#workforce');
    save(); render();
  }
  function appSet(appId, status, action) {
    const mine = state.myApplications.find(x => x.id === appId); if (!mine) return;
    if (!canTransition(mine.status, status)) { window.NEXTToast?.('Not allowed: this application cannot move from “' + mine.status + '” to “' + status + '”.', 'error'); return; }
    mine.status = status; mine.history.push({ at: new Date().toISOString(), status });
    const p = state.projects.find(x => x.id === mine.projectId); const a = p && p.applications.find(x => x.id === appId);
    if (a) { a.status = status; a.history.push({ at: new Date().toISOString(), status }); }
    audit(action, (p ? p.title : mine.projectId) + ' → ' + status);
    notifySvc('workforce', 'Application ' + status, (p ? p.title : mine.projectId) + ' · ref ' + (mine.ref || mine.id) + ' → ' + status + '.', '#workforce');
    save(); render();
  }
  function offerRespond(appId, status) {
    // v16.1.0: only a live 'offer' can be accepted/declined; duplicate or conflicting
    // acceptance actions are impossible because the transition guard refuses them.
    const mine = state.myApplications.find(x => x.id === appId);
    if (mine && mine.status !== 'offer') { window.NEXTToast?.('There is no live offer to respond to (status: ' + mine.status + ').', 'error'); return; }
    appSet(appId, status, 'offer-' + status);
    if (status === 'accepted') { const p = state.projects.find(x => x.id === mine.projectId); audit('onboarding', 'Offer accepted for ' + (p ? p.title : '')); notifySvc('workforce', 'Offer accepted — onboarding next', (p ? p.title : '') + ' · ref ' + (mine.ref || mine.id) + '. Next step: onboarding, then start work.', '#workforce'); }
    if (status === 'declined') notifySvc('workforce', 'Offer declined', (mine ? mine.ref : appId) + ' — the offer was declined; the application is recorded as declined.', '#workforce');
  }
  function appComplete(appId) {
    const mine = state.myApplications.find(x => x.id === appId); if (!mine) return;
    if (mine.status !== 'in progress') { window.NEXTToast?.('Work can only be marked completed from “in progress”.', 'error'); return; }
    const feedback = prompt('Fair feedback for the project owner (optional, stored locally):', '') || '';
    appSet(appId, 'completed', 'work-completed');
    notifySvc('workforce', 'Work completed', (mine.ref || mine.id) + ' marked completed — experience added to the profile as demonstrated evidence.', '#profile');
    const p = state.projects.find(x => x.id === mine.projectId);
    state.workerProfile.experience.unshift({ kind: 'project', title: p ? p.title : mine.projectId, detail: 'Completed project work' + (feedback ? ' · owner feedback: ' + feedback.slice(0, 200) : ''), evidence: 'demonstrated-project', evidenceLabel: EVIDENCE_LABELS['demonstrated-project'], at: new Date().toISOString(), demo: !!(p && p.demo) });
    audit('project-completed', (p ? p.title : '') + ' recorded as demonstrated experience'); save(); render();
    window.NEXTToast?.('Marked completed and added to your profile as demonstrated experience.', 'success');
  }
  async function aiDraftDescription() {
    const f = document.getElementById('wfProjectForm'); if (!f) return;
    const d = new FormData(f);
    const note = document.getElementById('wfAiNote');
    note.textContent = 'Asking NEXT AI…';
    const prompt = 'Write a clear, honest 3-4 sentence project description for a Nigerian community work listing. Title: ' + (d.get('title') || '') + '. Category: ' + (d.get('category') || '') + '. Problem: ' + (d.get('problem') || '') + '. Responsibilities: ' + (d.get('responsibilities') || '') + '. Paid: ' + (d.get('paid') === 'yes' ? 'yes, compensation ' + (d.get('compAmount') || '') + ' ' + (d.get('compCurrency') || 'NGN') : 'no — volunteering') + '. Do not invent qualifications, do not promise payment processing, do not claim endorsements. Reply with the description text only, max 120 words.';
    const r = await aiAssist(prompt,
      () => 'Draft (deterministic template — NEXT AI unavailable, NOT AI-written): ' + (d.get('title') || 'This project') + ' needs ' + (d.get('openings') || '1') + ' person(s) for ' + (d.get('category') || 'community work') + ' in ' + (d.get('location') || 'the local area') + '. Work: ' + (d.get('responsibilities') || 'as agreed with the owner') + '. ' + (d.get('paid') === 'yes' ? 'Paid ' + (d.get('compAmount') || '') + ' ' + (d.get('compCurrency') || 'NGN') + ', arranged directly with the owner — NEXT does not process payments.' : 'This is unpaid volunteering.'),
      t => t.length >= 40 && t.length <= 2500);
    f.querySelector('[name=description]').value = r.text;
    note.textContent = r.source === 'ai' ? '✦ Description drafted by NEXT AI (a suggestion — review before publishing).' : 'Built-in template used (NEXT AI unavailable or invalid) — NOT AI-written.';
  }
  async function aiSuggestSkills() {
    const f = document.getElementById('wfWorkerForm'); if (!f) return;
    const bio = String(new FormData(f).get('bio') || '');
    const note = document.getElementById('wfSkillAiNote');
    note.textContent = 'Asking NEXT AI…';
    const prompt = 'From this profile text, list up to 6 relevant skills from this catalogue only: ' + SKILLS_CATALOGUE.join(', ') + '. Profile text: "' + bio.slice(0, 600) + '". Reply ONLY a JSON array of strings, e.g. ["Digital literacy","Bookkeeping & basic accounting"].';
    const r = await aiAssist(prompt, () => '[]',
      t => { try { const a = JSON.parse(t); return Array.isArray(a) && a.length <= 6 && a.every(x => typeof x === 'string' && SKILLS_CATALOGUE.includes(x)); } catch (_) { return false; } });
    let added = 0;
    if (r.source === 'ai') {
      try { for (const s of JSON.parse(r.text)) if (!state.workerProfile.skills.some(x => x.name === s)) { state.workerProfile.skills.push({ name: s, level: 'Beginner', evidence: 'self-declared' }); added++; } } catch (_) {}
    }
    save(); render(); // render() replaces the DOM, so re-query the note element afterwards
    const note2 = document.getElementById('wfSkillAiNote');
    if (note2) note2.textContent = r.source === 'ai' ? `✦ NEXT AI suggested ${added} skill(s) from the catalogue (added as self-declared — suggestions, not verification).` : 'NEXT AI unavailable or returned an invalid list — no skills added (deterministic fallback, NOT AI-suggested).';
  }
  function exportProfile() {
    const blob = new Blob([JSON.stringify({ app: 'NEXT', kind: 'workforce-profile', version: 1, exportedAt: new Date().toISOString(), data: state }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'NEXT-workforce-profile.json'; a.click(); URL.revokeObjectURL(a.href);
  }
  function importProfile() {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json';
    inp.onchange = () => { const fr = new FileReader(); fr.onload = () => { try { const d = JSON.parse(fr.result); if (d && d.kind === 'workforce-profile' && d.data) { state = Object.assign(demoSeed(), d.data); save(); render(); window.NEXTToast?.('Profile imported (device-local).', 'success'); } else alert('Not a NEXT workforce profile backup.'); } catch (_) { alert('Could not read that file.'); } }; fr.readAsText(inp.files[0]); };
    inp.click();
  }

  window.NEXT_WORKFORCE = {
    getState: () => state, matchProject, CATEGORIES, EMPLOYMENT_TYPES, VERIF_LABELS, EVIDENCE_LABELS,
    publishedProjects, save, TRANSITIONS, canTransition, ACTIVE_STATUSES,
    isCloud: () => cloudMode, cloudState: () => C, refreshCloud
  };
  // v16.2.0: keep the LIVE/LOCAL mode fresh on auth changes and page entry
  window.addEventListener('next-auth-changed', () => { wfc() && wfc().resetProbe(); refreshCloud().then(() => render()); });
  window.addEventListener('hashchange', () => { if (['workforce', 'profile'].includes(location.hash.replace('#', ''))) refreshCloud().then(() => render()); });
  if (wfc()) { wfc().probe().then(() => refreshCloud().then(() => render())); }
})();
