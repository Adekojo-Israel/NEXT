/* NEXT v14.37.0 — Public project tracking page (roadmap item "public project
   tracking"). Community-registered public projects with an append-only
   progress timeline; only NEXT admins change a project's status.
   All data comes from the dedicated NEXT Supabase project via window.NEXTCloud
   (tables from migration 0026); there is no local-only fallback and no demo
   data. If migration 0026 is not applied yet (PostgREST 42P01), the page says
   so honestly and disables creating projects/updates. The page is registered
   in app.js (pageTitles + views + access lists) so hash routing, the page
   title and the active nav item all work. All events are handled by
   delegation on #content. */
(() => {
  const content = document.querySelector('#content');
  if (!content) return;

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CATEGORIES = ['Roads','Water','Drainage','Electricity','Waste','Health facility','Education','Public facility','Safety','Other'];
  const STATUSES = ['announced','in_progress','delayed','completed','suspended','cancelled'];
  const STATUS_LABELS = {
    announced: 'Announced', in_progress: 'In progress', delayed: 'Delayed',
    completed: 'Completed', suspended: 'Suspended', cancelled: 'Cancelled'
  };
  const STATUS_CLASS = {
    announced: '', in_progress: 'green', delayed: 'amber',
    completed: 'green', suspended: 'gray', cancelled: 'gray'
  };

  const state = {
    booted: false, loading: false, error: null, cloudReady: !!window.NEXTCloud?.enabled,
    signedIn: null, authChecked: false, profile: null, projects: null,
    migrationPending: false,
    mode: 'list', viewRef: null, detail: null, detailLoading: false, detailError: null,
    busy: false, feedback: ''
  };
  let rtTimer = null, channel = null;

  const isProjectsPage = () => document.querySelector('.nav-item.active')?.dataset.page === 'projects';
  const isAdmin = () => !!state.profile && String(state.profile.role).toLowerCase() === 'administrator' && state.profile.role_status === 'active';
  const fmtDate = iso => { try { return new Date(iso).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }); } catch { return ''; } };
  const statusPill = st => `<span class="status ${STATUS_CLASS[st] || ''}">${esc(STATUS_LABELS[st] || st)}</span>`;
  const progressBar = p => `<div class="proj-progress" role="img" aria-label="Progress ${p}%"><div class="proj-progress-bar" style="width:${Math.max(0, Math.min(100, Number(p) || 0))}%"></div><span>${Math.round(Number(p) || 0)}%</span></div>`;
  const isUndefinedTable = err => err && (err.code === '42P01' || /does not exist|undefined table/i.test(err.message || ''));

  function paint() {
    if (!isProjectsPage()) return;
    content.innerHTML = window.NEXT_PROJECTS_PAGE();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  // ---------------------------------------------------------------- data ----
  let loadPromise = null;
  function loadList() {
    if (loadPromise) return loadPromise;
    const run = (async () => {
      state.loading = true; state.error = null; paint();
      try {
        // v14.38.0 fix: no early `return` here — an early return skipped the
        // final paint() below, so the signed-out / cloud-off notice never rendered.
        if (!window.NEXTCloud?.enabled) { state.cloudReady = false; }
        else {
          state.cloudReady = true;
          const user = await window.NEXTCloud.currentUser();
          state.authChecked = true;
          if (!user) { state.signedIn = false; }
          else {
            state.signedIn = true;
            state.userId = user.id;
            const [profile, projects] = await Promise.all([
              window.NEXTCloud.refreshProfile().catch(() => null),
              window.NEXTCloud.listProjects({})
            ]);
            state.profile = profile;
            state.projects = projects;
            state.migrationPending = false;
            state.error = null;
          }
        }
      } catch (err) {
        if (isUndefinedTable(err)) { state.migrationPending = true; state.projects = []; state.error = null; }
        else state.error = err?.message || 'Could not load public projects from the NEXT cloud.';
      }
      state.loading = false; paint();
    })();
    loadPromise = run.finally(() => { loadPromise = null; });
    return loadPromise;
  }

  let detailInFlight = null;
  function loadDetail(ref) {
    if (detailInFlight && detailInFlight.ref === ref) return detailInFlight.promise;
    const promise = (async () => {
      state.detailLoading = true; state.detailError = null; paint();
      try {
        const project = await window.NEXTCloud.getProject(ref);
        const updates = await window.NEXTCloud.listProjectUpdates(project.uuid);
        state.detail = { project, updates };
        state.detailError = null;
      } catch (err) {
        if (isUndefinedTable(err)) { state.migrationPending = true; state.detailError = null; }
        else state.detailError = err?.message || 'Could not load this project.';
      }
      state.detailLoading = false; paint();
    })();
    detailInFlight = { ref, promise };
    return promise.finally(() => { detailInFlight = null; });
  }

  // ------------------------------------------------------------- rendering --
  function noticeBlock() {
    if (!state.cloudReady) return '<p class="field-help">NEXT cloud is not connected in this browser, so public projects cannot be loaded.</p>';
    if (state.authChecked && state.signedIn === false) return '<p class="field-help">Sign in with your NEXT account to browse and register public projects.</p>';
    if (state.migrationPending) return '<p class="field-help proj-notice">⚠ The expected public-project tables are unavailable, although migration 0026 is recorded as applied. Project tracking is temporarily unavailable in this session. Check the NEXT Supabase project configuration; no local or fabricated project records are shown.</p>';
    if (state.error) return `<p class="field-help proj-notice">⚠ ${esc(state.error)}</p>`;
    return '';
  }

  function createForm() {
    if (!state.signedIn || state.migrationPending) return '';
    return `<section class="panel"><div class="panel-head"><div><h3>Register a public project</h3><p class="field-help">Community-registered entries — not officially verified. Status starts at “Announced”; only NEXT admins change status later.</p></div></div>
      <form id="projectCreateForm" class="svc-form">
        <label class="svc-wide"><span>Title</span><input class="input" name="title" maxlength="160" required placeholder="e.g. Ikorodu township road rehabilitation"></label>
        <label class="svc-wide"><span>Description</span><textarea class="input" name="description" rows="3" maxlength="5000" required placeholder="What is the project, where, and what should citizens watch? (20–5000 characters)"></textarea></label>
        <label><span>Category</span><select class="select" name="category" required>${CATEGORIES.map(c => `<option>${c}</option>`).join('')}</select></label>
        <label><span>State</span><input class="input" name="state" maxlength="100" required placeholder="e.g. Lagos"></label>
        <label><span>LGA</span><input class="input" name="lga" maxlength="100" required placeholder="e.g. Ikorodu"></label>
        <label><span>Community</span><input class="input" name="community" maxlength="120" required placeholder="e.g. Ebute"></label>
        <label><span>Progress (%)</span><input class="input" name="progress" type="number" min="0" max="100" value="0"></label>
        <label class="svc-wide"><span>Source note (optional)</span><input class="input" name="sourceNote" maxlength="500" placeholder="e.g. Community-registered from a public notice — not officially verified"></label>
        <label class="feed-composer-field"><input type="checkbox" name="isAnonymous"> Show as anonymous</label>
        <button class="btn primary" type="submit">Register project</button>
      </form>
      <p id="projectCreateFeedback" class="field-help" aria-live="polite"></p></section>`;
  }

  function filtersBar() {
    const f = state.filters || {};
    return `<div class="proj-filters">
      <input class="input" id="projSearch" type="search" placeholder="Search title, description, community…" value="${esc(f.q || '')}">
      <select class="select" id="projCategory"><option value="">All categories</option>${CATEGORIES.map(c => `<option ${f.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select>
      <select class="select" id="projStatus"><option value="">All statuses</option>${STATUSES.map(s => `<option value="${s}" ${f.status === s ? 'selected' : ''}>${esc(STATUS_LABELS[s])}</option>`).join('')}</select>
    </div>`;
  }

  function projectCard(p) {
    const long = String(p.description || '').length > 220;
    const desc = esc(p.description || '');
    const progress = Number(p.progress);
    const hasProgress = p.progress !== null && p.progress !== undefined && p.progress !== '' && !Number.isNaN(progress);
    return `<article class="proj-card" data-ref="${esc(p.referenceCode)}">
      <header class="proj-card-head">
        <span class="tag proj-cat">${esc(p.category)}</span>
        ${statusPill(p.status)}
      </header>
      <h4 class="proj-title">${esc(p.title)}</h4>
      <p class="proj-desc${long ? ' clamped' : ''}">${desc}</p>
      ${hasProgress ? progressBar(progress) : '<p class="field-help proj-noprogress">No progress percentage recorded yet.</p>'}
      <dl class="proj-meta">
        <div><dt>Location</dt><dd>${esc(p.area)}</dd></div>
        <div><dt>Reference</dt><dd>${esc(p.referenceCode)}</dd></div>
        <div><dt>Updates</dt><dd>${p.updateCount || 0}</dd></div>
        <div><dt>Last updated</dt><dd>${esc(fmtDate(p.updatedAt)) || 'Not recorded'}</dd></div>
      </dl>
      <button class="btn secondary proj-open" type="button" data-action="view" data-ref="${esc(p.referenceCode)}">View details &amp; updates →</button>
    </article>`;
  }

  function renderList() {
    const f = state.filters || {};
    const all = state.projects || [];
    const q = (f.q || '').toLowerCase();
    const list = all.filter(p =>
      (!f.category || p.category === f.category) &&
      (!f.status || p.status === f.status) &&
      (!q || `${p.title} ${p.description} ${p.community} ${p.referenceCode}`.toLowerCase().includes(q)));
    return `<div class="projects-page">
      <section class="panel projects-head">
        <div class="panel-head"><div><span class="next-home-kicker">PUBLIC PROJECT TRACKING</span><h2>Public projects</h2>
        <p class="field-help">Community-registered public project entries with an append-only progress timeline. These are citizen-tracked records — <b>not officially verified government data</b>. Votes are never involved; only NEXT administrators change a project’s status.</p></div></div>
        ${noticeBlock()}
        ${filtersBar()}
      </section>
      ${createForm()}
      <section class="panel"><div class="panel-head"><h3>Projects</h3><span id="projCount">${list.length} shown</span></div>
        ${state.loading ? '<div class="empty">Loading projects…</div>' :
          all.length && !list.length ? '<div class="empty" id="projEmpty">No projects match these filters.</div>' :
          list.length ? `<div class="proj-grid">${list.map(projectCard).join('')}</div>` :
          '<div class="empty">No public projects registered yet. Be the first to register one above.</div>'}
      </section>
    </div>`;
  }

  function renderDetail() {
    const d = state.detail;
    if (state.detailLoading && !d) return `<div class="projects-page"><section class="panel"><h2>Project</h2><div class="empty">Loading project…</div></section></div>`;
    if (state.detailError) return `<div class="projects-page"><section class="panel"><h2>Project</h2><p class="field-help">⚠ ${esc(state.detailError)}</p><button class="btn" type="button" data-action="back">← Back to projects</button></section></div>`;
    if (!d) return `<div class="projects-page"><section class="panel"><h2>Project</h2><div class="empty">Project not found.</div><button class="btn" type="button" data-action="back">← Back to projects</button></section></div>`;
    const p = d.project;
    const updates = d.updates || [];
    const canEdit = state.signedIn && !state.migrationPending && p.ownerId && p.ownerId === state.userId;
    const editBox = canEdit ? `<section class="panel"><div class="panel-head"><h3>Edit your project</h3><span>details &amp; progress only — status is admin-only</span></div>
      <form id="projectEditForm" class="svc-form" data-uuid="${esc(p.uuid)}">
        <label class="svc-wide"><span>Title</span><input class="input" name="title" maxlength="160" required value="${esc(p.title)}"></label>
        <label class="svc-wide"><span>Description</span><textarea class="input" name="description" rows="3" maxlength="5000" required>${esc(p.description)}</textarea></label>
        <label><span>Category</span><select class="select" name="category">${CATEGORIES.map(c => `<option ${p.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
        <label><span>State</span><input class="input" name="state" maxlength="100" required value="${esc(p.state)}"></label>
        <label><span>LGA</span><input class="input" name="lga" maxlength="100" required value="${esc(p.lga)}"></label>
        <label><span>Community</span><input class="input" name="community" maxlength="120" required value="${esc(p.community)}"></label>
        <label><span>Progress (%)</span><input class="input" name="progress_percent" type="number" min="0" max="100" value="${Number(p.progress) || 0}"></label>
        <label class="svc-wide"><span>Source note (optional)</span><input class="input" name="source_note" maxlength="500" value="${esc(p.sourceNote || '')}"></label>
        <button class="btn primary" type="submit">Save changes</button>
      </form><p id="projectEditFeedback" class="field-help" aria-live="polite"></p></section>` : '';
    const adminBox = isAdmin() ? `<section class="panel"><div class="panel-head"><h3>Administrator status change</h3><span>only NEXT admins</span></div>
      <form id="projectStatusForm" class="svc-form" data-uuid="${esc(p.uuid)}">
        <label><span>New status</span><select class="select" name="status">${STATUSES.map(s => `<option value="${s}" ${p.status === s ? 'selected' : ''}>${esc(STATUS_LABELS[s])}</option>`).join('')}</select></label>
        <button class="btn primary" type="submit">Set status</button>
      </form><p class="field-help">The database appends a status-change entry to the timeline. Community members cannot change status.</p></section>` : '';
    return `<div class="projects-page">
      <button class="btn" type="button" data-action="back">← Back to projects</button>
      <section class="panel">
        <div class="panel-head"><div><span class="tag proj-cat">${esc(p.category)}</span> ${statusPill(p.status)}
          <h2 class="proj-title">${esc(p.title)}</h2>
          <p class="field-help">${esc(p.referenceCode)} · community-registered record, not officially verified government data</p></div></div>
        <p class="proj-desc-full">${esc(p.description)}</p>
        ${(() => { const pr = Number(p.progress); const has = p.progress !== null && p.progress !== undefined && p.progress !== '' && !Number.isNaN(pr);
          return has ? progressBar(pr) : '<p class="field-help proj-noprogress">No progress percentage recorded yet.</p>'; })()}
        <dl class="proj-meta proj-meta-detail">
          <div><dt>Location</dt><dd>${esc(p.area)}</dd></div>
          <div><dt>Category</dt><dd>${esc(p.category)}</dd></div>
          <div><dt>Status</dt><dd>${esc(STATUS_LABELS[p.status] || p.status)}</dd></div>
          <div><dt>Registered</dt><dd>${esc(fmtDate(p.createdAt)) || 'Not recorded'}</dd></div>
          <div><dt>Last updated</dt><dd>${esc(fmtDate(p.updatedAt)) || 'Not recorded'}</dd></div>
          <div><dt>Source</dt><dd>${p.sourceNote ? esc(p.sourceNote) : 'Not supplied'}</dd></div>
        </dl>
        <p class="field-help">Responsible organisation, budget and official timelines are shown only when a verified source supplies them; this record does not claim them.</p>
      </section>
      ${editBox}
      ${adminBox}
      <section class="panel"><div class="panel-head"><h3>Progress timeline</h3><span>append-only</span></div>
        ${updates.length ? `<ol class="voice-timeline">${updates.map(u => `<li><span class="voice-timeline-dot${u.kind === 'status_change' ? ' sys' : ''}"></span><div><strong>${u.kind === 'status_change' ? '⚙ ' : ''}${esc(u.body)}</strong><small>${esc(fmtDate(u.createdAt))}${u.kind === 'status_change' ? ' · recorded by the database' : ' · community member'}</small></div></li>`).join('')}</ol>` : '<div class="empty">No updates yet.</div>'}
      </section>
      ${state.signedIn && !state.migrationPending ? `<section class="panel"><div class="panel-head"><h3>Add a progress update</h3></div>
        <form id="projectUpdateForm" class="svc-form" data-uuid="${esc(p.uuid)}">
          <label class="svc-wide"><span>Update (10–2000 characters)</span><textarea class="input" name="body" rows="2" maxlength="2000" required placeholder="What has changed on the ground? Observations only — no personal data."></textarea></label>
          <button class="btn primary" type="submit">Post update</button>
        </form><p id="projectUpdateFeedback" class="field-help" aria-live="polite"></p></section>` : ''}
      ${noticeBlock()}
    </div>`;
  }

  // In-place filtering (v14.38.0 fix): re-rendering on every keystroke used
  // to destroy the search input's focus/caret, so filtering now toggles card
  // visibility without rewriting content.innerHTML.
  function applyListFilter() {
    const f = state.filters || {};
    const q = (f.q || '').toLowerCase();
    const cards = [...content.querySelectorAll('.proj-card')];
    let shown = 0;
    for (const card of cards) {
      const p = (state.projects || []).find(x => x.referenceCode === card.dataset.ref);
      if (!p) continue;
      const ok = (!f.category || p.category === f.category) &&
                 (!f.status || p.status === f.status) &&
                 (!q || `${p.title} ${p.description} ${p.community} ${p.referenceCode}`.toLowerCase().includes(q));
      card.hidden = !ok;
      if (ok) shown++;
    }
    const countEl = content.querySelector('#projCount');
    if (countEl) countEl.textContent = `${shown} shown`;
    const emptyEl = content.querySelector('#projEmpty');
    if (emptyEl) emptyEl.hidden = !(cards.length && shown === 0);
  }

  window.NEXT_PROJECTS_PAGE = function () {
    if (!state.booted) { state.booted = true; state.filters = {}; loadList(); }
    return state.mode === 'detail' ? renderDetail() : renderList();
  };

  // -------------------------------------------------------------- actions ---
  async function guard() {
    if (!window.NEXTCloud?.enabled) throw new Error('NEXT cloud is not connected in this browser.');
    const user = await window.NEXTCloud.currentUser();
    if (!user) {
      window.NEXT_OPEN_AUTH?.('Sign in to your NEXT account to use public project tracking.');
      throw new Error('Sign in required. Your action was not saved.');
    }
    state.userId = user.id;
    return user;
  }

  content.addEventListener('click', async ev => {
    if (!isProjectsPage()) return;
    const btn = ev.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'view') {
      state.mode = 'detail'; state.viewRef = btn.dataset.ref; state.detail = null;
      loadDetail(btn.dataset.ref);   // paints the loading state itself — no empty-detail flash
      return;
    }
    if (action === 'back') { state.mode = 'list'; state.viewRef = null; state.detail = null; paint(); return; }
  });

  content.addEventListener('submit', async ev => {
    if (!isProjectsPage()) return;
    const form = ev.target.closest('form');
    if (!form) return;
    ev.preventDefault();
    const fb = form.parentElement.querySelector('.field-help[aria-live], #projectCreateFeedback, #projectUpdateFeedback');
    try {
      await guard();
      if (form.id === 'projectCreateForm') {
        const btn = form.querySelector('button[type="submit"]'); if (btn) btn.disabled = true;
        const fd = new FormData(form);
        const created = await window.NEXTCloud.createProject({
          title: fd.get('title'), description: fd.get('description'), category: fd.get('category'),
          state: fd.get('state'), lga: fd.get('lga'), community: fd.get('community'),
          progress: fd.get('progress'), sourceNote: fd.get('sourceNote'), isAnonymous: fd.get('isAnonymous') === 'on'
        });
        window.NEXTToast?.(`Project ${created.referenceCode} registered (status: Announced).`, 'success');
        state.mode = 'detail'; state.viewRef = created.referenceCode; state.detail = null;
        loadDetail(created.referenceCode);   // paints the loading state itself — no empty-detail flash
      } else if (form.id === 'projectUpdateForm') {
        const btn = form.querySelector('button[type="submit"]'); if (btn) btn.disabled = true;
        const fd = new FormData(form);
        await window.NEXTCloud.addProjectUpdate(form.dataset.uuid, fd.get('body'));
        window.NEXTToast?.('Progress update posted.', 'success');
        if (state.viewRef) loadDetail(state.viewRef); else loadList();
      } else if (form.id === 'projectStatusForm') {
        const btn = form.querySelector('button[type="submit"]'); if (btn) btn.disabled = true;
        const fd = new FormData(form);
        await window.NEXTCloud.setProjectStatus(form.dataset.uuid, fd.get('status'));
        window.NEXTToast?.('Project status changed; the timeline records it.', 'success');
        if (state.viewRef) loadDetail(state.viewRef); else loadList();
      } else if (form.id === 'projectEditForm') {
        const btn = form.querySelector('button[type="submit"]'); if (btn) btn.disabled = true;
        const fd = new FormData(form);
        await window.NEXTCloud.updateProject(form.dataset.uuid, {
          title: fd.get('title'), description: fd.get('description'), category: fd.get('category'),
          state: fd.get('state'), lga: fd.get('lga'), community: fd.get('community'),
          progress_percent: fd.get('progress_percent'), source_note: fd.get('source_note')
        });
        window.NEXTToast?.('Project details saved.', 'success');
        if (state.viewRef) loadDetail(state.viewRef); else loadList();
      }
    } catch (err) {
      if (fb) fb.textContent = err?.message || 'Could not save. Nothing was changed.';
      window.NEXTToast?.(err?.message || 'Could not save.', 'error');
      const btn = form.querySelector('button[type="submit"]'); if (btn) btn.disabled = false;
    }
  });

  // Filter changes re-render the (cached) list without a network round-trip.
  content.addEventListener('input', ev => {
    if (!isProjectsPage()) return;
    if (ev.target.matches('#projSearch')) { state.filters = state.filters || {}; state.filters.q = ev.target.value; applyListFilter(); }
  });
  content.addEventListener('change', ev => {
    if (!isProjectsPage()) return;
    if (ev.target.matches('#projCategory,#projStatus')) {
      state.filters = state.filters || {};
      state.filters.category = content.querySelector('#projCategory')?.value || '';
      state.filters.status = content.querySelector('#projStatus')?.value || '';
      applyListFilter();
    }
  });

  // -------------------------------------------------------------- realtime ---
  function ensureRealtime() {
    if (channel || !window.NEXTCloud?.enabled || !window.NEXTCloud.subscribeProjectChanges) return;
    channel = window.NEXTCloud.subscribeProjectChanges(() => {
      if (!isProjectsPage()) return;
      clearTimeout(rtTimer);
      rtTimer = setTimeout(() => {
        if (state.mode === 'detail' && state.viewRef) loadDetail(state.viewRef);
        else loadList();
      }, 400);
    });
  }
  ensureRealtime();
  window.addEventListener('next:cloud-modules-ready', ensureRealtime);
  window.addEventListener('next-auth-changed', () => { if (isProjectsPage()) { state.booted = true; state.userId = null; loadList(); } });
  window.addEventListener('next-cloud-refresh', () => { if (isProjectsPage()) loadList(); });
})();
