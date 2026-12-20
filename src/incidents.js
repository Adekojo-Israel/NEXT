/* NEXT v14.40.0 — Community incidents page (Community Reporting & Incident
   Resolution). Reviewed incidents that GROUP related citizen reports without
   ever merging or deleting them (every original report and its evidence stays
   intact), an admin-driven lifecycle (submitted → under review → confirmed →
   in progress → resolved / reopened), an append-only timeline, and citizen
   follow + progress tracking. All data comes from the dedicated NEXT Supabase
   project via window.NEXTCloud (tables from migration 0028); there is no
   local-only fallback and no demo data. If migration 0028 is not applied yet
   (PostgREST 42P01), the page says so honestly and disables incident
   creation/grouping. Similarity clusters shown in the Community intelligence
   panel are REVIEW LEADS ONLY — an incident is created solely by a NEXT
   administrator after review. The page is registered in app.js (pageTitles +
   views + access lists) so hash routing, the page title and the active nav item
   all work. All events are handled by delegation on #content. */
(() => {
  const content = document.querySelector('#content');
  if (!content) return;

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CATEGORIES = ['Roads','Water','Drainage','Waste','Electricity','Health facility','Education','Public facility','Safety','Other'];
  const STATUSES = ['submitted','under_review','confirmed','in_progress','resolved','reopened'];
  const STATUS_LABELS = {
    submitted: 'Submitted', under_review: 'Under review', confirmed: 'Confirmed',
    in_progress: 'In progress', resolved: 'Resolved', reopened: 'Reopened'
  };
  const STATUS_CLASS = {
    submitted: '', under_review: 'amber', confirmed: 'green',
    in_progress: 'green', resolved: 'green', reopened: 'amber'
  };

  const state = {
    booted: false, loading: false, error: null, cloudReady: !!window.NEXTCloud?.enabled,
    signedIn: null, authChecked: false, profile: null, incidents: null,
    migrationPending: false,
    mode: 'list', viewRef: null, detail: null, detailLoading: false, detailError: null,
    busy: false, filters: {}
  };
  let rtTimer = null, channel = null;

  const isIncidentsPage = () => document.querySelector('.nav-item.active')?.dataset.page === 'incidents';
  const isAdmin = () => !!state.profile && String(state.profile.role).toLowerCase() === 'administrator' && state.profile.role_status === 'active';
  const fmtDate = iso => { try { return new Date(iso).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }); } catch { return ''; } };
  const statusPill = st => `<span class="status ${STATUS_CLASS[st] || ''}">${esc(STATUS_LABELS[st] || st)}</span>`;
  const isUndefinedTable = err => err && (err.code === '42P01' || /does not exist|undefined table|next_incident/i.test(err.message || ''));

  function paint() {
    if (!isIncidentsPage()) return;
    content.innerHTML = window.NEXT_INCIDENTS_PAGE();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  // ---------------------------------------------------------------- data ----
  let loadPromise = null;
  function loadList() {
    if (loadPromise) return loadPromise;
    const run = (async () => {
      state.loading = true; state.error = null; paint();
      try {
        // v14.39.0 lesson applied: NO early return before the final paint() —
        // signed-out / cloud-off notices must render (auth.js resolves the
        // session signal before next-auth-changed, so repaint triggers dedupe).
        if (!window.NEXTCloud?.enabled) {
          state.cloudReady = false;
        } else {
          state.cloudReady = true;
          const user = await window.NEXTCloud.currentUser();
          state.authChecked = true;
          if (!user) {
            state.signedIn = false;
          } else {
            state.signedIn = true;
            state.userId = user.id;
            const [profile, incidents] = await Promise.all([
              window.NEXTCloud.refreshProfile().catch(() => null),
              window.NEXTCloud.listIncidents({})
            ]);
            state.profile = profile;
            state.incidents = incidents;
            state.migrationPending = false;
            state.error = null;
          }
        }
      } catch (err) {
        if (isUndefinedTable(err)) { state.migrationPending = true; state.incidents = []; state.error = null; }
        else state.error = err?.message || 'Could not load incidents from the NEXT cloud.';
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
        const incident = await window.NEXTCloud.getIncident(ref);
        const uuid = incident.uuid;
        // Linked reports + timeline stream in asynchronously (voice-page pattern).
        state.detail = { incident, links: null, linksError: null, updates: null, updatesError: null };
        state.detailLoading = false; state.detailError = null; paint();
        window.NEXTCloud.listIncidentReports(uuid).then(links => {
          if (state.detail && state.detail.incident.uuid === uuid) { state.detail.links = links; state.detail.linksError = null; paint(); }
        }).catch(err => {
          if (state.detail && state.detail.incident.uuid === uuid) { state.detail.linksError = err?.message || 'Could not load linked reports.'; paint(); }
        });
        window.NEXTCloud.listIncidentUpdates(uuid).then(updates => {
          if (state.detail && state.detail.incident.uuid === uuid) { state.detail.updates = updates; state.detail.updatesError = null; paint(); }
        }).catch(err => {
          if (state.detail && state.detail.incident.uuid === uuid) { state.detail.updatesError = err?.message || 'Could not load the timeline.'; paint(); }
        });
      } catch (err) {
        if (isUndefinedTable(err)) { state.migrationPending = true; state.detailError = null; }
        else state.detailError = err?.message || 'Could not load this incident.';
        state.detailLoading = false; paint();
      }
    })();
    detailInFlight = { ref, promise };
    return promise.finally(() => { detailInFlight = null; });
  }

  // ------------------------------------------------------------- rendering --
  function noticeBlock() {
    if (!state.cloudReady) return '<p class="field-help">NEXT cloud is not connected in this browser, so incidents cannot be loaded.</p>';
    if (state.authChecked && state.signedIn === false) return '<p class="field-help">Sign in with your NEXT account to browse incidents and follow their progress.</p>';
    if (state.migrationPending) return '<p class="field-help proj-notice">⚠ Migration <code>0028_next_incidents.sql</code> is <b>pending user application</b> in the dedicated <code>next-nigeria</code> project, so incident grouping is not available yet. See <code>docs/0028-APPLY-INSTRUCTIONS.md</code>. Report tracking keeps working. No data was faked.</p>';
    if (state.error) return `<p class="field-help proj-notice">⚠ ${esc(state.error)}</p>`;
    return '';
  }

  // Similarity clusters from the Community intelligence panel are review
  // leads only — the admin picks one to prefill, then reviews before creating.
  function clusterSuggestions() {
    const clusters = Array.isArray(window.__nextAiClusters) ? window.__nextAiClusters : [];
    if (!clusters.length) return '';
    return `<label class="svc-wide"><span>Prefill from a similarity cluster (review required — never auto-grouped)</span>
      <select class="select" id="incidentClusterPrefill"><option value="">— choose a suggested cluster (optional) —</option>
      ${clusters.map((c, i) => `<option value="${i}">${esc(c.suggestedName || 'Cluster ' + (i + 1))} · ${c.size} reports · ${esc((c.reports || []).map(r => r.id).join(', '))}</option>`).join('')}</select></label>`;
  }

  function createForm() {
    if (!state.signedIn || !isAdmin() || state.migrationPending) return '';
    return `<section class="panel"><div class="panel-head"><div><h3>Create an incident (administrator review)</h3><p class="field-help">Group related reports under one reviewed incident. Reports are <b>linked, never merged or deleted</b> — every original report and its evidence stays intact. Status starts at “Submitted”; only NEXT admins move the lifecycle afterwards.</p></div></div>
      <form id="incidentCreateForm" class="svc-form">
        ${clusterSuggestions()}
        <label class="svc-wide"><span>Incident title</span><input class="input" name="title" maxlength="160" required placeholder="e.g. Drainage flooding on Adeola Street, Ebute"></label>
        <label class="svc-wide"><span>Description</span><textarea class="input" name="description" rows="3" maxlength="5000" required placeholder="What is the shared problem, where, and which reports describe it? (20–5000 characters)"></textarea></label>
        <label><span>Category</span><select class="select" name="category" required>${CATEGORIES.map(c => `<option>${c}</option>`).join('')}</select></label>
        <label><span>State</span><input class="input" name="state" maxlength="100" required value="Lagos"></label>
        <label><span>LGA</span><input class="input" name="lga" maxlength="100" required placeholder="e.g. Ikorodu"></label>
        <label><span>Community</span><input class="input" name="community" maxlength="120" required placeholder="e.g. Ebute"></label>
        <label class="svc-wide"><span>Report references to link (comma-separated, optional)</span><input class="input" name="reportRefs" maxlength="600" placeholder="e.g. 7KQ2M9RT, 4W8KD2JH (legacy NX-… also works)"></label>
        <button class="btn primary" type="submit">Create incident &amp; link reports</button>
      </form>
      <p id="incidentCreateFeedback" class="field-help" aria-live="polite"></p></section>`;
  }

  function filtersBar() {
    const f = state.filters || {};
    return `<div class="proj-filters">
      <input class="input" id="incSearch" type="search" placeholder="Search title, description, community…" value="${esc(f.q || '')}">
      <select class="select" id="incCategory"><option value="">All categories</option>${CATEGORIES.map(c => `<option ${f.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select>
      <select class="select" id="incStatus"><option value="">All statuses</option>${STATUSES.map(s => `<option value="${s}" ${f.status === s ? 'selected' : ''}>${esc(STATUS_LABELS[s])}</option>`).join('')}</select>
    </div>`;
  }

  function incidentCard(inc) {
    const long = String(inc.description || '').length > 220;
    return `<article class="proj-card inc-card" data-ref="${esc(inc.referenceCode)}">
      <header class="proj-card-head">
        <span class="tag">${esc(inc.category)}</span>
        ${statusPill(inc.status)}
        <small class="proj-ref">${esc(inc.referenceCode)}</small>
      </header>
      <h4>${esc(inc.title)}</h4>
      <p class="proj-desc${long ? ' clamped' : ''}">${esc(inc.description || '')}</p>
      <footer class="proj-meta"><span>${esc(inc.area)}</span><span>${inc.reportCount || 0} linked report${inc.reportCount === 1 ? '' : 's'}</span><span>${inc.updateCount || 0} update${inc.updateCount === 1 ? '' : 's'}</span></footer>
      <button class="btn secondary" type="button" data-action="view" data-ref="${esc(inc.referenceCode)}">View incident →</button>
    </article>`;
  }

  function renderList() {
    const f = state.filters || {};
    const all = state.incidents || [];
    const q = (f.q || '').toLowerCase();
    const list = all.filter(inc =>
      (!f.category || inc.category === f.category) &&
      (!f.status || inc.status === f.status) &&
      (!q || `${inc.title} ${inc.description} ${inc.community} ${inc.referenceCode}`.toLowerCase().includes(q)));
    return `<div class="projects-page incidents-page">
      <section class="panel projects-head">
        <div class="panel-head"><div><span class="next-home-kicker">COMMUNITY INCIDENTS</span><h2>Incidents</h2>
        <p class="field-help">Reviewed incidents that group related reports about the same real-world problem — <b>reports are linked, never merged</b>; every original submission and its evidence is preserved. Lifecycle: <b>submitted → under review → confirmed → in progress → resolved</b> (reopened where appropriate). Only NEXT administrators create incidents, group reports and change status; updates shown are administrator-published. Nothing here claims an authority has accepted or acted on a report unless that is separately verified.</p></div></div>
        ${noticeBlock()}
        ${state.signedIn === true ? filtersBar() : ''}
      </section>
      ${createForm()}
      <section class="panel"><div class="panel-head"><h3>Incidents</h3><span id="incCount">${list.length} shown</span></div>
        ${state.loading ? '<div class="empty">Loading incidents…</div>' :
          all.length && !list.length ? '<div class="empty" id="incEmpty">No incidents match these filters.</div>' :
          list.length ? `<div class="proj-grid">${list.map(incidentCard).join('')}</div>` :
          '<div class="empty">No incidents recorded yet. Similar reports can be grouped into a reviewed incident by a NEXT administrator.</div>'}
      </section>
    </div>`;
  }

  function renderDetail() {
    const d = state.detail;
    if (state.detailLoading && !d) return `<div class="projects-page"><section class="panel"><h2>Incident</h2><div class="empty">Loading incident…</div></section></div>`;
    if (state.detailError) return `<div class="projects-page"><section class="panel"><h2>Incident</h2><p class="field-help">⚠ ${esc(state.detailError)}</p><button class="btn" type="button" data-action="back">← Back to incidents</button></section></div>`;
    if (!d) return `<div class="projects-page"><section class="panel"><h2>Incident</h2><div class="empty">Incident not found.</div><button class="btn" type="button" data-action="back">← Back to incidents</button></section></div>`;
    const inc = d.incident;
    const links = d.links;
    const updates = d.updates || [];
    const adminBox = isAdmin() && !state.migrationPending ? `<section class="panel inc-admin-panel">
        <div class="panel-head"><h3>Administrator tools</h3><span>RLS-enforced — only NEXT admins</span></div>
        <p class="field-help">Grouping and status changes are administrative review actions. Reports are linked, never merged; the original submissions and evidence stay untouched.</p>
        <form id="incidentStatusForm" class="svc-form" data-uuid="${esc(inc.uuid)}" style="margin-bottom:10px">
          <label><span>Incident status</span><select class="select" name="status">${STATUSES.map(s => `<option value="${s}" ${inc.status === s ? 'selected' : ''}>${esc(STATUS_LABELS[s])}</option>`).join('')}</select></label>
          <button class="btn primary" type="submit">Set status</button>
          <span id="incidentStatusFeedback" class="field-help" aria-live="polite"></span>
        </form>
        <form id="incidentLinkForm" class="svc-form" data-uuid="${esc(inc.uuid)}" style="margin-bottom:10px">
          <label class="svc-wide"><span>Link a report by reference</span><input class="input" name="ref" required maxlength="40" placeholder="e.g. 7KQ2M9RT (legacy NX-… also works)"></label>
          <button class="btn secondary" type="submit">Link report</button>
          <span id="incidentLinkFeedback" class="field-help" aria-live="polite"></span>
        </form>
        <form id="incidentUpdateForm" class="svc-form" data-uuid="${esc(inc.uuid)}">
          <label class="svc-wide"><span>Publish a verified progress update (5–2000 characters)</span><textarea class="input" name="body" rows="2" maxlength="2000" required placeholder="Factual update only — no personal data, no unverified claims."></textarea></label>
          <button class="btn secondary" type="submit">Publish update</button>
          <span id="incidentUpdateFeedback" class="field-help" aria-live="polite"></span>
        </form>
      </section>` : '';
    const followBtn = state.signedIn === true && !state.migrationPending ? `<button class="btn ${inc.followed ? 'ghost' : 'secondary'}" type="button" data-action="follow" data-ref="${esc(inc.referenceCode)}" data-followed="${inc.followed}">${inc.followed ? 'Following ✓' : 'Follow this incident'}</button>` : '';
    return `<div class="projects-page incidents-page">
      <button class="btn" type="button" data-action="back">← Back to incidents</button>
      <section class="panel">
        <div class="panel-head"><div><span class="tag">${esc(inc.category)}</span> ${statusPill(inc.status)} <small class="proj-ref">${esc(inc.referenceCode)}</small>
          <h2>${esc(inc.title)}</h2>
          <p class="field-help">${esc(inc.area)} · opened ${esc(fmtDate(inc.createdAt))}${inc.resolvedAt ? ` · resolved ${esc(fmtDate(inc.resolvedAt))}` : ''} · ${links ? `${links.length} linked report${links.length === 1 ? '' : 's'}` : '…'}</p></div></div>
        <p class="proj-desc-full">${esc(inc.description)}</p>
        <div class="toolbar">${followBtn}<span class="field-help">${inc.followed ? 'You follow this incident — its updates appear in your notifications inbox.' : 'Follow to see status changes and updates in your inbox (in-app only).'}</span></div>
      </section>
      ${adminBox}
      <section class="panel">
        <div class="panel-head"><h3>Linked reports</h3><span>originals preserved — links, not merges</span></div>
        <p class="field-help">These citizen reports describe this incident. Each keeps its own reference, status, evidence and privacy settings; private-location reports only appear for their owner or NEXT admins.</p>
        ${links === null
          ? (d.linksError ? `<div class="notice">${esc(d.linksError)}</div>` : '<div class="voice-comments-loading">Loading linked reports…</div>')
          : (links.length ? `<div class="voice-comments">${links.map(l => `<article class="voice-comment"><div class="voice-comment-head"><strong>${esc(l.referenceCode)}</strong><span class="status ${l.status === 'resolved' ? 'green' : ''}">${esc(l.status)}</span>${l.verificationStatus && l.verificationStatus !== 'unverified' ? `<span class="tag">${esc(l.verificationStatus)}</span>` : ''}</div><p>${esc(l.title)}</p><small>${esc(l.category)} · ${esc(l.area)} · linked ${esc(fmtDate(l.linkedAt))}</small><div class="toolbar" style="margin-top:6px"><button class="btn ghost" type="button" data-action="open-report" data-ref="${esc(l.referenceCode)}">Open report</button>${l.canUnlink ? `<button class="btn ghost" type="button" data-action="unlink" data-uuid="${esc(inc.uuid)}" data-report-id="${esc(l.reportId)}">Unlink</button>` : ''}</div></article>`).join('')}</div>` : '<div class="empty">No reports linked to this incident yet.</div>')}
      </section>
      <section class="panel">
        <div class="panel-head"><h3>Progress timeline</h3><span>append-only · verified updates + database-recorded status changes</span></div>
        ${updates === null
          ? (d.updatesError ? `<div class="notice">${esc(d.updatesError)}</div>` : '<div class="voice-comments-loading">Loading timeline…</div>')
          : (updates.length ? `<ol class="voice-timeline">${updates.map(u => `<li><span class="voice-timeline-dot${u.kind === 'status_change' ? ' sys' : ''}"></span><div><strong>${u.kind === 'status_change' ? '⚙ ' : ''}${esc(u.body)}</strong><small>${esc(fmtDate(u.createdAt))}${u.kind === 'status_change' ? ' · recorded by the database' : ' · administrator-published update'}</small></div></li>`).join('')}</ol>` : '<div class="empty">No updates yet. Administrators publish verified progress updates here; citizens cannot post to this timeline.</div>')}
      </section>
      ${noticeBlock()}
    </div>`;
  }

  // In-place filtering (v14.38.0 lesson): never rewrite content.innerHTML while
  // typing in the search box — that destroyed the input's focus/caret.
  function applyListFilter() {
    const f = state.filters || {};
    const q = (f.q || '').toLowerCase();
    const cards = [...content.querySelectorAll('.inc-card')];
    let shown = 0;
    for (const card of cards) {
      const inc = (state.incidents || []).find(x => x.referenceCode === card.dataset.ref);
      if (!inc) continue;
      const ok = (!f.category || inc.category === f.category) &&
                 (!f.status || inc.status === f.status) &&
                 (!q || `${inc.title} ${inc.description} ${inc.community} ${inc.referenceCode}`.toLowerCase().includes(q));
      card.hidden = !ok;
      if (ok) shown++;
    }
    const countEl = content.querySelector('#incCount');
    if (countEl) countEl.textContent = `${shown} shown`;
    const emptyEl = content.querySelector('#incEmpty');
    if (emptyEl) emptyEl.hidden = !(cards.length && shown === 0);
  }

  window.NEXT_INCIDENTS_PAGE = function () {
    if (!state.booted) { state.booted = true; loadList(); }
    return state.mode === 'detail' ? renderDetail() : renderList();
  };

  // v14.40.0: deep link from the Track-a-report page ("linked incident" box).
  window.NEXT_INCIDENTS_OPEN = function (ref) {
    if (!state.booted) { state.booted = true; loadList(); }
    state.mode = 'detail'; state.viewRef = String(ref || ''); state.detail = null;
    loadDetail(state.viewRef);
  };

  // -------------------------------------------------------------- actions ---
  async function guard() {
    if (!window.NEXTCloud?.enabled) throw new Error('NEXT cloud is not connected in this browser.');
    const user = await window.NEXTCloud.currentUser();
    if (!user) {
      window.NEXT_OPEN_AUTH?.('Sign in to your NEXT account to use community incidents.');
      throw new Error('Sign in required. Your action was not saved.');
    }
    state.userId = user.id;
    return user;
  }

  async function reloadDetail() { if (state.viewRef) await loadDetail(state.viewRef); else await loadList(); }

  content.addEventListener('click', async ev => {
    if (!isIncidentsPage()) return;
    const el = ev.target.closest('[data-action]');
    if (!el) return;
    ev.preventDefault();
    const action = el.dataset.action;
    if (action === 'view') {
      state.mode = 'detail'; state.viewRef = el.dataset.ref; state.detail = null;
      loadDetail(el.dataset.ref);   // paints the loading state itself — no empty-detail flash
      return;
    }
    if (action === 'back') { state.mode = 'list'; state.viewRef = null; state.detail = null; paint(); return; }
    if (action === 'open-report') {
      // Navigate to the existing Track-a-report page and load the reference there.
      const ref = el.dataset.ref || '';
      location.hash = 'tracking';
      setTimeout(() => {
        const input = document.querySelector('#trackingRef');
        if (input) { input.value = ref; document.querySelector('#trackingForm')?.requestSubmit?.(); }
      }, 0);
      return;
    }
    if (action === 'follow') {
      try {
        await guard();
        const ref = el.dataset.ref, was = el.dataset.followed === 'true';
        if (was) await window.NEXTCloud.unfollowIncident(ref); else await window.NEXTCloud.followIncident(ref);
        window.NEXTToast?.(was ? 'Unfollowed the incident.' : 'Following this incident — updates appear in your inbox.', 'success');
      } catch (err) {
        window.NEXTToast?.(err?.message || 'Could not update the follow state.', 'error');
      }
      await reloadDetail();
      return;
    }
    if (action === 'unlink') {
      try {
        await guard();
        await window.NEXTCloud.unlinkReportFromIncident(el.dataset.uuid, el.dataset.reportId);
        window.NEXTToast?.('Report unlinked. The original report is untouched.', 'success');
      } catch (err) {
        window.NEXTToast?.(err?.message || 'Could not unlink the report.', 'error');
      }
      await reloadDetail();
      return;
    }
  });

  // Cluster prefill: copy the suggested cluster into the create form (review
  // lead only — the admin still confirms every field and every link).
  content.addEventListener('change', ev => {
    if (!isIncidentsPage()) return;
    if (ev.target.matches('#incidentClusterPrefill')) {
      const clusters = Array.isArray(window.__nextAiClusters) ? window.__nextAiClusters : [];
      const c = clusters[Number(ev.target.value)];
      if (!c) return;
      const form = document.querySelector('#incidentCreateForm');
      if (!form) return;
      const title = form.querySelector('[name="title"]');
      const desc = form.querySelector('[name="description"]');
      const refs = form.querySelector('[name="reportRefs"]');
      if (title && !title.value) title.value = c.suggestedName || '';
      if (desc && !desc.value) desc.value = `Several reports describe the same problem (${(c.reports || []).map(r => r.id).join(', ')}). Review each original report before linking; nothing is merged automatically.`;
      if (refs) refs.value = (c.reports || []).map(r => r.id).join(', ');
      window.NEXTToast?.('Cluster suggestion copied — review before creating.', 'success');
    }
    if (ev.target.matches('#incCategory,#incStatus')) {
      state.filters.category = content.querySelector('#incCategory')?.value || '';
      state.filters.status = content.querySelector('#incStatus')?.value || '';
      applyListFilter();
    }
  });

  content.addEventListener('input', ev => {
    if (!isIncidentsPage()) return;
    if (ev.target.matches('#incSearch')) { state.filters.q = ev.target.value; applyListFilter(); }
  });

  content.addEventListener('submit', async ev => {
    if (!isIncidentsPage()) return;
    const form = ev.target.closest('form');
    if (!form) return;
    ev.preventDefault();
    const fb = content.querySelector(`#${form.id === 'incidentCreateForm' ? 'incidentCreateFeedback' : form.id === 'incidentStatusForm' ? 'incidentStatusFeedback' : form.id === 'incidentLinkForm' ? 'incidentLinkFeedback' : 'incidentUpdateFeedback'}`);
    const btn = form.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    try {
      await guard();
      const fd = new FormData(form);
      if (form.id === 'incidentCreateForm') {
        const created = await window.NEXTCloud.createIncident({
          title: fd.get('title'), description: fd.get('description'), category: fd.get('category'),
          state: fd.get('state'), lga: fd.get('lga'), community: fd.get('community'),
          reportRefs: String(fd.get('reportRefs') || '').split(',').map(s => s.trim()).filter(Boolean)
        });
        window.NEXTToast?.(`Incident ${created.referenceCode} created${created.linkedReports?.length ? ` and linked to ${created.linkedReports.length} report(s)` : ''} (status: Submitted).`, 'success');
        state.mode = 'detail'; state.viewRef = created.referenceCode; state.detail = null;
        loadDetail(created.referenceCode);
      } else if (form.id === 'incidentStatusForm') {
        await window.NEXTCloud.setIncidentStatus(form.dataset.uuid, fd.get('status'));
        if (fb) fb.textContent = 'Status updated — the timeline records the change.';
        window.NEXTToast?.('Incident status changed; recorded in the timeline.', 'success');
        await reloadDetail();
      } else if (form.id === 'incidentLinkForm') {
        const r = await window.NEXTCloud.linkReportToIncident(state.viewRef, String(fd.get('ref') || '').trim());
        if (fb) fb.textContent = r.alreadyLinked ? 'That report is already linked to this incident.' : `Linked ${r.reportRef} — the original report is untouched.`;
        window.NEXTToast?.(r.alreadyLinked ? 'Already linked.' : 'Report linked to the incident.', 'success');
        form.reset();
        await reloadDetail();
      } else if (form.id === 'incidentUpdateForm') {
        await window.NEXTCloud.addIncidentUpdate(form.dataset.uuid, fd.get('body'));
        if (fb) fb.textContent = 'Verified update published to the timeline.';
        window.NEXTToast?.('Incident update published.', 'success');
        form.reset();
        await reloadDetail();
      }
    } catch (err) {
      if (fb) fb.textContent = err?.message || 'Could not save. Nothing was changed.';
      window.NEXTToast?.(err?.message || 'Could not save.', 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  // -------------------------------------------------------------- realtime ---
  function ensureRealtime() {
    if (channel || !window.NEXTCloud?.enabled || !window.NEXTCloud.subscribeIncidentChanges) return;
    channel = window.NEXTCloud.subscribeIncidentChanges(() => {
      if (!isIncidentsPage()) return;
      clearTimeout(rtTimer);
      rtTimer = setTimeout(() => {
        if (state.mode === 'detail' && state.viewRef) loadDetail(state.viewRef);
        else loadList();
      }, 400);
    });
  }
  ensureRealtime();
  window.addEventListener('next:cloud-modules-ready', ensureRealtime);
  window.addEventListener('next-auth-changed', () => { if (isIncidentsPage()) { state.booted = true; state.userId = null; loadList(); } });
  window.addEventListener('next-cloud-refresh', () => { if (isIncidentsPage()) loadList(); });
})();
