/* NEXT v14.32.0 — Community Voice page.
   Proposals, one-vote-per-user voting, discussion, follows and status history.
   All data comes from the dedicated NEXT Supabase project via window.NEXTCloud;
   there is no local-only fallback and no demo data. The page is registered in
   app.js (pageTitles + views) so hash routing, the page title and the active
   nav item all work correctly. All events are handled by delegation on #content. */
(() => {
  const content = document.querySelector('#content');
  if (!content) return;

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // v14.39.0: only https signed URLs are allowed into <img src>; public bucket
  // URLs (/storage/v1/object/public/) are always rejected, same guard as app.js.
  const safeMediaUrl = src => { const s = String(src || ''); return (/^https:\/\//.test(s) && !s.includes('/storage/v1/object/public/')) ? s : ''; };
  const CATEGORIES = ['Drainage','Roads','Water','Waste','Electricity','Public facility','Safety concern','Health access','Education','Other'];
  const STATUSES = ['draft','submitted','under_discussion','open_for_voting','community_priority','awaiting_response','accepted','rejected','completed','archived'];
  const STATUS_LABELS = {
    draft: 'Draft', submitted: 'Submitted', under_discussion: 'Under discussion',
    open_for_voting: 'Open for voting', community_priority: 'Community priority',
    awaiting_response: 'Awaiting response', accepted: 'Accepted', rejected: 'Rejected',
    completed: 'Completed', archived: 'Archived'
  };
  const STATUS_CLASS = {
    draft: 'gray', submitted: '', under_discussion: '', open_for_voting: '',
    community_priority: 'green', awaiting_response: '', accepted: 'green',
    rejected: 'gray', completed: 'green', archived: 'gray'
  };
  const VOTABLE = ['submitted','under_discussion','open_for_voting'];

  const state = {
    booted: false, loading: false, error: null, cloudReady: !!window.NEXTCloud?.enabled,
    signedIn: null, authChecked: false, profile: null, proposals: null,  // signedIn: null = session not yet resolved
    mode: 'list', viewRef: null, detail: null, detailLoading: false, detailError: null,
    busy: false, feedback: ''
  };
  let rtTimer = null, channel = null;
  // rev F: per-action pending set (blocks duplicate/conflicting submissions while
  // an optimistic operation is in flight) and a per-proposal comment cache
  // (comments are fetched once per proposal per session, refreshed after posting).
  const pending = new Set();
  const commentCache = new Map(); // proposal uuid -> { comments, error, promise }

  const isVoicePage = () => document.querySelector('.nav-item.active')?.dataset.page === 'voice';
  const isAdmin = () => !!state.profile && String(state.profile.role).toLowerCase() === 'administrator' && state.profile.role_status === 'active';
  const fmtDate = iso => { try { return new Date(iso).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }); } catch { return ''; } };
  const statusPill = st => `<span class="status ${STATUS_CLASS[st] || ''}">${esc(STATUS_LABELS[st] || st)}</span>`;

  function paint() {
    if (!isVoicePage()) return;
    content.innerHTML = window.NEXT_VOICE_PAGE();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  // ---------------------------------------------------------------- data ----
  let loadPromise = null;
  function loadList() {
    // Dedupe: concurrent triggers (boot, next-auth-changed, next-cloud-refresh,
    // realtime) share a single in-flight request instead of duplicating it.
    if (loadPromise) return loadPromise;
    const run = (async () => {
      state.loading = true; state.error = null; paint();
      try {
        // v14.39.0 fix: NO early return before the final paint() — auth.js resolves
        // the one-shot session signal BEFORE dispatching next-auth-changed, so all
        // repaint triggers fire while this run is still in flight and get deduped;
        // an early return here left signed-out users stuck on "Checking your NEXT
        // session…" forever (same bug class fixed for the projects page in v14.38.0).
        if (!window.NEXTCloud?.enabled) {
          state.cloudReady = false;
        } else {
          state.cloudReady = true;
          // currentUser() awaits the one-shot initial-session signal (auth.js),
          // so by this point "no user" is definitive, not a restoration race.
          const user = await window.NEXTCloud.currentUser();
          state.authChecked = true;
          if (!user) {
            state.signedIn = false;
          } else {
            state.signedIn = true;
            // rev F: profile and proposals are independent once the session is known —
            // fetch them in parallel instead of sequentially.
            const [profile, proposals] = await Promise.all([
              window.NEXTCloud.refreshProfile().catch(() => null),
              window.NEXTCloud.listProposals({})
            ]);
            state.profile = profile;
            state.proposals = proposals;
            state.error = null;
          }
        }
      } catch (err) {
        state.error = err?.message || 'Could not load proposals from the NEXT cloud.';
      }
      state.loading = false; paint();
    })();
    // Clear the in-flight marker in a .finally microtask so a synchronously
    // completing body can never leave a stale resolved promise behind.
    loadPromise = run.finally(() => { loadPromise = null; });
    return loadPromise;
  }

  let detailInFlight = null;
  // Comment cache (rev F): one in-flight promise per proposal; renders reuse the
  // cached list; posting a comment invalidates and refetches it once.
  function loadComments(uuid) {
    const entry = commentCache.get(uuid);
    if (entry) {
      if (entry.promise) return entry.promise;
      if (entry.comments) return Promise.resolve(entry.comments);
    }
    const promise = window.NEXTCloud.listProposalComments(uuid).then(comments => {
      commentCache.set(uuid, { comments, error: null, promise: null });
      return comments;
    }).catch(err => {
      commentCache.set(uuid, { comments: null, error: err, promise: null });
      throw err;
    });
    commentCache.set(uuid, { comments: null, error: null, promise });
    return promise;
  }

  function loadDetail(ref) {
    if (detailInFlight && detailInFlight.ref === ref) return detailInFlight.promise;
    const promise = (async () => {
      state.detailLoading = true; state.detailError = null; paint();
      let proposal;
      try {
        proposal = await window.NEXTCloud.getProposal(ref);
      } catch (err) {
        state.detailError = err?.message || 'Could not load this proposal.';
        state.detailLoading = false; paint();
        return;
      }
      const uuid = proposal.uuid;
      const cached = commentCache.get(uuid);
      // rev F: render the detail (incl. the Discussion section and composer)
      // immediately; comments/history fill in asynchronously with an inline
      // loading indicator instead of blocking the whole detail view.
      state.detail = {
        proposal,
        comments: cached && cached.comments ? cached.comments : null,
        commentsError: cached && cached.error ? cached.error : null,
        history: null,
        links: null, linksError: null, progress: null,
        evidence: null, evidenceError: null, evidenceReady: false, canManageEvidence: false  // v14.39.0
      };
      state.detailLoading = false; state.detailError = null; paint();
      loadComments(uuid).then(comments => {
        if (state.detail && state.detail.proposal.uuid === uuid) {
          state.detail.comments = comments; state.detail.commentsError = null; paint();
        }
      }).catch(err => {
        if (state.detail && state.detail.proposal.uuid === uuid) {
          state.detail.commentsError = err?.message || 'Could not load comments.'; paint();
        }
      });
      window.NEXTCloud.listProposalStatusHistory(uuid).then(history => {
        if (state.detail && state.detail.proposal.uuid === uuid) { state.detail.history = history; paint(); }
      }).catch(() => { /* history is decorative; keep the loading state */ });
      // v14.33.0: linked reports + progress feed stream in asynchronously too.
      loadLinksAndProgress(uuid);
      // v14.39.0: proposal evidence gallery + owner upload permission stream in
      // asynchronously as well (same pattern as comments/links/progress).
      loadProposalEvidencePanel(uuid);
      if (state.signedIn === true && window.NEXTCloud.amProposalOwner) {
        window.NEXTCloud.amProposalOwner(uuid).then(ok => {
          if (state.detail && state.detail.proposal.uuid === uuid) { state.detail.canManageEvidence = !!ok; paint(); }
        }).catch(() => { /* ownership probe is best-effort; upload stays RLS-guarded */ });
      }
    })();
    detailInFlight = { ref, promise };
    promise.finally(() => { if (detailInFlight && detailInFlight.promise === promise) detailInFlight = null; });
    return promise;
  }

  // v14.39.0: proposal evidence gallery (migration 0027). Streams in like
  // comments/links/progress; a missing migration surfaces as an honest notice
  // (the cloud layer maps 42P01 to a "pending user application" message).
  function loadProposalEvidencePanel(uuid) {
    if (!window.NEXTCloud.listProposalEvidence) return Promise.resolve();
    const alive = () => state.detail && state.detail.proposal.uuid === uuid;
    if (state.signedIn !== true) {
      // Signed-out visitors see a sign-in note instead of a request/error.
      if (alive()) { state.detail.evidence = []; state.detail.evidenceError = null; paint(); }
      return Promise.resolve();
    }
    return window.NEXTCloud.listProposalEvidence(uuid).then(items => {
      if (alive()) { state.detail.evidence = items; state.detail.evidenceError = null; state.detail.evidenceReady = true; paint(); }
    }).catch(err => {
      if (alive()) { state.detail.evidenceError = err?.message || 'Could not load evidence.'; state.detail.evidenceReady = false; paint(); }
    });
  }

  // v14.33.0: linked community reports + chronological progress feed.
  // Loaded asynchronously (like comments) so the detail shell renders first.
  function loadLinksAndProgress(uuid) {
    if (!window.NEXTCloud.listProposalReports || !window.NEXTCloud.listProposalProgress) return Promise.resolve();
    const alive = () => state.detail && state.detail.proposal.uuid === uuid;
    return Promise.all([
      window.NEXTCloud.listProposalReports(uuid).then(links => {
        if (alive()) { state.detail.links = links; state.detail.linksError = null; paint(); }
      }).catch(err => {
        if (alive()) { state.detail.linksError = err?.message || 'Could not load linked reports.'; paint(); }
      }),
      window.NEXTCloud.listProposalProgress(uuid).then(progress => {
        if (alive()) { state.detail.progress = progress; paint(); }
      }).catch(() => { /* progress is best-effort; links panel still shows */ })
    ]);
  }

  // ------------------------------------------------------------- filters ----
  function activeFilters() {
    return {
      q: (content.querySelector('#voiceSearch')?.value || '').trim().toLowerCase(),
      category: content.querySelector('#voiceCategory')?.value || '',
      status: content.querySelector('#voiceStatus')?.value || '',
      state: content.querySelector('#voiceState')?.value || '',
      lga: content.querySelector('#voiceLga')?.value || '',
      community: content.querySelector('#voiceCommunity')?.value || ''
    };
  }
  function filtered() {
    const f = activeFilters();
    return (state.proposals || []).filter(p =>
      (!f.q || `${p.title} ${p.description} ${p.community} ${p.lga} ${p.referenceCode}`.toLowerCase().includes(f.q)) &&
      (!f.category || p.category === f.category) &&
      (!f.status || p.status === f.status) &&
      (!f.state || p.state === f.state) &&
      (!f.lga || p.lga === f.lga) &&
      (!f.community || p.community === f.community)
    );
  }
  function distinct(key, pool) { return [...new Set((pool || []).map(p => p[key]).filter(Boolean))].sort(); }

  // ------------------------------------------------------------ rendering ---
  function voteBar(p) {
    const total = p.voteCount || 0;
    const sup = total ? Math.round((p.supportCount / total) * 100) : 0;
    const opp = total ? 100 - sup : 0;
    return `<div class="voice-vote-bar" role="img" aria-label="${sup}% support, ${opp}% oppose">
      <span class="voice-vote-support" style="width:${sup}%"></span><span class="voice-vote-oppose" style="width:${opp}%"></span>
    </div>
    <div class="voice-vote-counts"><span class="voice-sup">▲ ${p.supportCount} support</span><span class="voice-opp">▼ ${p.opposeCount} oppose</span><span>${total} vote${total === 1 ? '' : 's'}</span></div>`;
  }

  function proposalCard(p) {
    return `<article class="panel voice-card" data-ref="${esc(p.referenceCode)}">
      <div class="voice-card-head">
        <span class="voice-ref">${esc(p.referenceCode)}</span>
        ${statusPill(p.status)}
      </div>
      <h3 class="voice-card-title">${esc(p.title)}</h3>
      <p class="voice-card-desc">${esc(p.description.length > 180 ? p.description.slice(0, 180) + '…' : p.description)}</p>
      <div class="voice-card-meta">
        <span class="tag">${esc(p.category)}</span>
        <span class="tag">${esc(p.area)}</span>
        <span class="tag">${p.isAnonymous ? 'Anonymous' : 'Community member'}</span>
        <span class="tag">${esc(fmtDate(p.createdAt))}</span>
      </div>
      ${voteBar(p)}
      <div class="voice-card-actions">
        <button class="btn ghost" type="button" data-voice-action="open" data-ref="${esc(p.referenceCode)}">Open proposal</button>
        <button class="btn ${p.followed ? 'secondary' : 'ghost'} ${pending.has('follow:' + p.uuid) ? 'is-pending' : ''}" type="button" data-voice-action="follow" data-uuid="${esc(p.uuid)}" data-followed="${p.followed}" ${pending.has('follow:' + p.uuid) ? 'disabled' : ''}>${p.followed ? 'Following ✓' : 'Follow'}</button>
        <span class="field-help" style="margin:0">${p.commentCount} comment${p.commentCount === 1 ? '' : 's'}</span>
      </div>
    </article>`;
  }

  function filterSelect(id, label, values, current) {
    return `<select class="select" id="${id}" aria-label="${esc(label)}"><option value="">${esc(label)}: all</option>${values.map(v => `<option value="${esc(v)}" ${current === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`;
  }

  function renderList() {
    if (!state.cloudReady) {
      return `<div class="panel"><h2>Community Voice</h2><div class="notice">The NEXT cloud connection is not active in this browser, so Community Voice cannot load. Check the Supabase SDK diagnostics (<code>window.NEXT_CLOUD_SDK_ERROR</code> / <code>window.NEXT_CLOUD_BOOT_ERROR</code>) and your internet connection, then reload.</div></div>`;
    }
    // rev F: the page shell (header + stats + panel) renders immediately. Only the
    // list body waits for data — never the whole page, and never a sign-in screen
    // before the session has definitively resolved.
    const shell = body => `
    <div class="welcome"><div><h2>Community Voice</h2><p class="section-sub">Propose, discuss and vote on what your community needs first. Votes show community priorities — they are not official government decisions.</p></div><span class="tag">${window.NEXTCloud?.enabled ? 'SHARED CLOUD' : 'LOCAL DEMO'}</span></div>
    ${body}`;
    if (state.signedIn === false) {
      // Definitively signed out (session resolved, no user) — the only case where
      // the sign-in panel is allowed to appear.
      return shell(`<div class="panel" style="max-width:560px"><p class="section-sub">Propose, discuss and vote on what your community needs first. Sign in with your NEXT account to take part.</p><div class="notice">Community proposals, votes and discussions are stored in the shared NEXT cloud and are visible to other active members. A community vote shows a community priority — it is not an official government decision.</div><button class="btn primary" type="button" data-voice-action="signin">Sign in to participate</button></div>`);
    }
    const proposals = state.proposals || [];
    const open = proposals.filter(p => VOTABLE.includes(p.status)).length;
    const myVotes = proposals.filter(p => p.myVote !== null && p.myVote !== undefined).length;
    const followed = proposals.filter(p => p.followed).length;
    const statVal = v => state.proposals ? v : '–';
    const statsHtml = `
    <div class="grid stats">
      <div class="stat"><span class="stat-icon">🗳</span><div class="stat-label">Proposals</div><div class="stat-value">${statVal(proposals.length)}</div><div class="stat-foot">visible to you</div></div>
      <div class="stat"><span class="stat-icon">🗂</span><div class="stat-label">Open for voting</div><div class="stat-value">${statVal(open)}</div><div class="stat-foot">community signal</div></div>
      <div class="stat"><span class="stat-icon">✓</span><div class="stat-label">My votes cast</div><div class="stat-value">${statVal(myVotes)}</div><div class="stat-foot">one vote per proposal</div></div>
      <div class="stat"><span class="stat-icon">◷</span><div class="stat-label">Followed</div><div class="stat-value">${statVal(followed)}</div><div class="stat-foot">you get updates</div></div>
    </div>`;
    let body;
    if (state.signedIn === null) {
      // Session restoration still in progress: lightweight inline loading state
      // inside the already-rendered shell (never the sign-in panel, never blank).
      body = `<div class="panel"><div class="panel-head"><h3>Discover proposals</h3></div><div class="voice-comments-loading">Checking your NEXT session…</div></div>`;
    } else if (state.error) {
      body = `<div class="panel"><div class="notice">${esc(state.error)}</div><button class="btn" type="button" data-voice-action="retry">Try again</button></div>`;
    } else if (state.loading && !state.proposals) {
      body = `<div class="panel"><div class="panel-head"><h3>Discover proposals</h3></div><div class="voice-comments-loading">Loading proposals from the NEXT cloud…</div></div>`;
    } else {
      const f = activeFilters();
      const states = distinct('state', proposals);
      const lgas = distinct('lga', proposals.filter(p => !f.state || p.state === f.state));
      const communities = distinct('community', proposals.filter(p => (!f.state || p.state === f.state) && (!f.lga || p.lga === f.lga)));
      const list = filtered();
      body = `
    <div class="panel">
      <div class="panel-head"><h3>Discover proposals</h3><button class="btn primary" type="button" data-open-dialog="voiceProposalDialog">＋ New proposal</button></div>
      <div class="toolbar">
        <input class="input" id="voiceSearch" type="search" placeholder="Search title, description or area…" value="${esc(f.q)}" aria-label="Search proposals">
        ${filterSelect('voiceCategory', 'Category', CATEGORIES, f.category)}
        ${filterSelect('voiceStatus', 'Status', STATUSES.map(s => s), f.status)}
        ${filterSelect('voiceState', 'State', states, f.state)}
        ${filterSelect('voiceLga', 'LGA', lgas, f.lga)}
        ${filterSelect('voiceCommunity', 'Community', communities, f.community)}
      </div>
      ${list.length ? `<div class="voice-grid">${list.map(proposalCard).join('')}</div>` : `<div class="empty">${proposals.length ? 'No proposals match these filters. Clear the search or filters to see more.' : 'No community proposals yet. Be the first to raise a community priority.'}</div>`}
    </div>
    <dialog class="next-action-dialog" id="voiceProposalDialog" aria-labelledby="voiceProposalTitle">
      <div class="next-dialog-head"><div><span class="eyebrow">COMMUNITY VOICE</span><h3 id="voiceProposalTitle">Create a proposal</h3><p>Suggest a project or improvement for your community. Others can discuss and vote on it.</p></div><button class="next-dialog-close" type="button" data-close-dialog aria-label="Close">×</button></div>
      <form id="voiceProposalForm" class="report-form">
        <label class="wide">Proposal title<input class="input" name="title" required minlength="4" maxlength="160" placeholder="e.g. Repair the drainage on Adeola Street"></label>
        <label>Category<select class="select" name="category" required>${CATEGORIES.map(c => `<option>${c}</option>`).join('')}</select></label>
        <label>State<input class="input" name="state" required minlength="2" maxlength="100" value="Lagos"></label>
        <label>LGA<input class="input" name="lga" required minlength="2" maxlength="100" placeholder="e.g. Ojo"></label>
        <label>Community / neighbourhood<input class="input" name="community" required minlength="2" maxlength="120" placeholder="e.g. Alaba, Ojo"></label>
        <label class="wide">Description<textarea class="input" name="description" required minlength="20" maxlength="5000" rows="4" placeholder="What should change, why does it matter, and who is affected?"></textarea></label>
        <label class="wide voice-anon"><input type="checkbox" name="anonymous"> Publish anonymously <small class="field-help">Your account still owns the proposal for moderation; other members only see “Anonymous”.</small></label>
        <div class="wide"><button class="btn" type="submit">Submit proposal</button><span id="voiceProposalFeedback" class="field-help" aria-live="polite"></span></div>
      </form>
    </dialog>`;
    }
    return shell(statsHtml + body);
  }

  function renderDetail() {
    const ref = state.viewRef;
    if (state.detailLoading && !state.detail) {
      return `<button class="btn ghost" type="button" data-voice-action="back">← Back to proposals</button><div class="panel" style="margin-top:14px"><div class="empty">Loading proposal…</div></div>`;
    }
    if (state.detailError) {
      return `<button class="btn ghost" type="button" data-voice-action="back">← Back to proposals</button><div class="panel" style="margin-top:14px"><div class="notice">${esc(state.detailError)}</div><button class="btn" type="button" data-voice-action="reload-detail" data-ref="${esc(ref)}">Try again</button></div>`;
    }
    const d = state.detail;
    if (!d) return '';
    const p = d.proposal;
    const votable = VOTABLE.includes(p.status);
    const myVote = p.myVote;
    return `
    <button class="btn ghost" type="button" data-voice-action="back">← Back to proposals</button>
    <div class="panel" style="margin-top:14px">
      <div class="voice-card-head"><span class="voice-ref">${esc(p.referenceCode)}</span>${statusPill(p.status)}${p.isAnonymous ? '<span class="tag">Anonymous</span>' : ''}</div>
      <h2 class="section-title" style="margin-top:10px">${esc(p.title)}</h2>
      <div class="voice-card-meta"><span class="tag">${esc(p.category)}</span><span class="tag">${esc(p.area)}</span><span class="tag">${esc(fmtDate(p.createdAt))}</span>${p.relatedReportId ? `<span class="tag">Linked report</span>` : ''}</div>
      <p class="voice-detail-desc">${esc(p.description)}</p>
      <p class="field-help">Community proposals and vote totals are community signals. They are not official government decisions, and NEXT does not claim any institutional endorsement unless a verified institutional response is recorded by an authorised administrator.</p>
      <div class="voice-vote-panel">
        <div class="panel-head"><h3>Community votes</h3><span class="tag">one vote per account</span></div>
        ${voteBar(p)}
        <div class="voice-vote-actions">
          <button class="btn ${myVote === true ? 'primary' : 'ghost'} ${votable && !pending.has('vote:' + p.uuid) ? '' : 'is-pending'}" type="button" data-voice-action="vote" data-uuid="${esc(p.uuid)}" data-support="true" ${votable && !pending.has('vote:' + p.uuid) ? '' : 'disabled'}>▲ Support</button>
          <button class="btn ${myVote === false ? 'primary' : 'ghost'} ${votable && !pending.has('vote:' + p.uuid) ? '' : 'is-pending'}" type="button" data-voice-action="vote" data-uuid="${esc(p.uuid)}" data-support="false" ${votable && !pending.has('vote:' + p.uuid) ? '' : 'disabled'}>▼ Oppose</button>
          ${myVote !== null && myVote !== undefined ? `<button class="btn ghost ${pending.has('vote:' + p.uuid) ? 'is-pending' : ''}" type="button" data-voice-action="remove-vote" data-uuid="${esc(p.uuid)}" ${pending.has('vote:' + p.uuid) ? 'disabled' : ''}>Remove my vote</button>` : ''}
          <button class="btn ${p.followed ? 'secondary' : 'ghost'} ${pending.has('follow:' + p.uuid) ? 'is-pending' : ''}" type="button" data-voice-action="follow" data-uuid="${esc(p.uuid)}" data-followed="${p.followed}" ${pending.has('follow:' + p.uuid) ? 'disabled' : ''}>${p.followed ? 'Following ✓' : 'Follow'}</button>
        </div>
        <span class="field-help" id="voiceVoteFeedback" aria-live="polite">${votable ? (myVote === null || myVote === undefined ? 'You have not voted on this proposal yet.' : (myVote ? 'You support this proposal. You can change your vote while voting is open.' : 'You oppose this proposal. You can change your vote while voting is open.')) : 'Voting is closed for this proposal because it has moved past the voting stage.'}</span>
      </div>
    </div>
    ${isAdmin() ? `
    <div class="panel voice-admin-panel">
      <div class="panel-head"><h3>Administrator status update</h3><span class="tag">RLS-enforced</span></div>
      <p class="field-help">Only active NEXT administrators can change a proposal status; the database records who made the change in the status history. “Community priority” is a community signal, not a government decision. Use accepted/rejected/completed only where a real institutional response exists.</p>
      <div class="toolbar">
        <select class="select" id="voiceAdminStatus" aria-label="New status">${STATUSES.map(s => `<option value="${s}" ${p.status === s ? 'selected' : ''}>${esc(STATUS_LABELS[s])}</option>`).join('')}</select>
        <button class="btn" type="button" data-voice-action="admin-status" data-uuid="${esc(p.uuid)}">Update status</button>
        <span class="field-help" id="voiceAdminFeedback" aria-live="polite"></span>
      </div>
    </div>` : ''}
    <div class="panel">
      <div class="panel-head"><h3>Linked community reports</h3><span>${d.links ? `${d.links.length} linked` : '…'}</span></div>
      <p class="field-help">Connect this proposal to related community reports. Evidence images are contributed on the linked report itself through the existing evidence workflow. Linking never exposes private-location reports to other members.</p>
      ${d.links === null
        ? (d.linksError
          ? `<div class="notice">${esc(d.linksError)}</div><button class="btn ghost" type="button" data-voice-action="retry-links" data-uuid="${esc(p.uuid)}">Retry</button>`
          : '<div class="voice-comments-loading">Loading linked reports…</div>')
        : (d.links.length ? `<div class="voice-comments">${d.links.map(l => `<article class="voice-comment"><div class="voice-comment-head"><strong>${esc(l.referenceCode)}</strong><span class="status ${l.status === 'resolved' ? 'green' : ''}">${esc(l.status)}</span>${l.verificationStatus && l.verificationStatus !== 'unverified' ? `<span class="tag">${esc(l.verificationStatus)}</span>` : ''}</div><p>${esc(l.title)}</p><small>${esc(l.category)} · ${esc(l.area)} · linked ${esc(fmtDate(l.linkedAt))}</small><div class="toolbar" style="margin-top:6px"><button class="btn ghost" type="button" data-voice-action="open-report" data-ref="${esc(l.referenceCode)}">Open report</button>${l.canUnlink ? `<button class="btn ghost" type="button" data-voice-action="unlink-report" data-uuid="${esc(p.uuid)}" data-report-id="${esc(l.reportId)}">Unlink</button>` : ''}</div></article>`).join('')}</div>` : '<div class="empty">No community reports linked yet.</div>')}
      ${state.signedIn === true ? `<form class="voice-comment-form" data-uuid="${esc(p.uuid)}" id="voiceLinkForm" style="margin-top:10px">
        <label class="wide">Link a report by reference<input class="input" id="voiceLinkRef" name="ref" required maxlength="40" placeholder="e.g. 7KQ2M9RT (8 chars; legacy NX-… also works)"></label>
        <button class="btn secondary" type="submit">Link report</button>
        <span class="field-help" id="voiceLinkFeedback" aria-live="polite"></span>
      </form>` : ''}
    </div>
    <div class="panel voice-evidence-panel">
      <div class="panel-head"><h3>Proposal evidence</h3><span>${d.evidence ? `${d.evidence.length} image${d.evidence.length === 1 ? '' : 's'}` : '…'}</span></div>
      <p class="field-help">Photos that support this proposal. They are stored in the secure NEXT evidence store and shown to signed-in NEXT members through short-lived secure links (up to 3 images, 5 MB each, JPG/PNG/WebP). Avoid faces, number plates and sensitive information.</p>
      ${state.signedIn !== true
        ? '<p class="field-help">Sign in with your NEXT account to view evidence attachments.</p>'
        : (d.evidence === null
          ? (d.evidenceError
            ? `<div class="notice">${esc(d.evidenceError)}</div><button class="btn ghost" type="button" data-voice-action="retry-evidence" data-uuid="${esc(p.uuid)}">Retry loading evidence</button>`
            : '<div class="voice-comments-loading">Loading evidence…</div>')
          : (d.evidence.length
            ? `<div class="voice-evidence-grid">${d.evidence.map((ev, i) => `<div class="evidence-item-wrap"><button type="button" class="evidence-thumb" data-voice-action="open-evidence" data-uuid="${esc(p.uuid)}" data-index="${i}" aria-label="Open evidence image ${i + 1} of ${d.evidence.length}"><img src="${esc(safeMediaUrl(ev.url))}" alt="${esc(ev.caption || 'Proposal evidence image ' + (i + 1))}" loading="lazy"></button>${d.canManageEvidence ? `<button class="btn ghost evidence-remove" type="button" data-voice-action="remove-evidence" data-uuid="${esc(p.uuid)}" data-evidence-id="${esc(ev.id)}"${pending.has('evidence:' + ev.id) ? ' disabled' : ''}>Remove</button>` : ''}</div>`).join('')}</div>`
            : '<div class="empty">No evidence attached yet.</div>'))}
      ${state.signedIn === true && d.canManageEvidence && !d.evidenceReady && d.evidenceError ? `<div class="notice">Evidence uploads are temporarily unavailable until the proposal-evidence database setup is applied and verified. No upload has been attempted.</div>` : ''}
      ${state.signedIn === true && d.canManageEvidence && d.evidenceReady ? `<form id="voiceEvidenceForm" class="voice-comment-form" data-uuid="${esc(p.uuid)}" style="margin-top:10px">
        <label class="wide">Attach evidence photos (up to 3)<input class="input" type="file" name="files" accept="image/jpeg,image/png,image/webp" multiple required></label>
        <label class="wide">Caption (optional, shown with the images)<input class="input" name="caption" maxlength="500" placeholder="e.g. Flooding after the last rain"></label>
        <button class="btn secondary" type="submit">Upload evidence</button>
        <span class="field-help" id="voiceEvidenceFeedback" aria-live="polite"></span>
      </form>` : ''}
    </div>
    <div class="panel">
      <div class="panel-head"><h3>Progress &amp; outcomes</h3><span>chronological</span></div>
      <p class="field-help">Votes are a <strong>community signal</strong>, not a government decision. Status changes are recorded by authorised NEXT administrators, and report updates are published through the existing report workflow. Nothing here claims an institutional response or a completed project unless a verified record exists.</p>
      ${d.progress === null
        ? '<div class="voice-comments-loading">Loading progress…</div>'
        : (d.progress.entries.length ? `<ol class="voice-timeline">${d.progress.entries.map(e => `<li><span class="voice-timeline-dot"></span><div><strong>${esc(e.text)}</strong> <span class="tag">${esc(e.source)}</span><small>${esc(fmtDate(e.at))}${e.note ? ' · ' + esc(e.note) : ''}</small></div></li>`).join('')}</ol>` : '<div class="empty">No progress recorded yet. Verified status changes and published report updates will appear here in chronological order.</div>')}
    </div>
    <div class="panel">
      <div class="panel-head"><h3>Discussion</h3><span>${d.comments ? `${d.comments.length} comment${d.comments.length === 1 ? '' : 's'}` : '…'}</span></div>
      ${d.comments === null
        ? (d.commentsError
          ? `<div class="notice">${esc(d.commentsError)}</div><button class="btn ghost" type="button" data-voice-action="retry-comments" data-uuid="${esc(p.uuid)}">Retry loading comments</button>`
          : '<div class="voice-comments-loading">Loading comments…</div>')
        : (d.comments.length ? `<div class="voice-comments">${d.comments.map(c => `<article class="voice-comment"><div class="voice-comment-head"><strong>${c.isAnonymous ? 'Anonymous' : 'Community member'}</strong><small>${esc(fmtDate(c.createdAt))}${c.editedAt ? ' · edited' : ''}</small></div><p>${esc(c.message)}</p></article>`).join('')}</div>` : '<div class="empty">No comments yet. Start the discussion.</div>')}
      ${state.signedIn === true ? `<form id="voiceCommentForm" class="voice-comment-form" data-uuid="${esc(p.uuid)}">
        <label class="wide">Add a comment<textarea class="input" name="message" required minlength="1" maxlength="2000" rows="3" placeholder="Share evidence, ideas or questions…"></textarea></label>
        <label class="voice-anon"><input type="checkbox" name="anonymous"> Comment anonymously</label>
        <button class="btn secondary" type="submit">Post comment</button>
        <span class="field-help" id="voiceCommentFeedback" aria-live="polite"></span>
      </form>` : '<p class="field-help">Sign in with your NEXT account to join the discussion.</p>'}
    </div>
    <div class="panel">
      <div class="panel-head"><h3>Status history</h3><span>append-only, recorded by the database</span></div>
      ${d.history === null ? '<div class="voice-comments-loading">Loading status history…</div>' : (d.history.length ? `<ol class="voice-timeline">${d.history.map(h => `<li><span class="voice-timeline-dot"></span><div><strong>${esc(STATUS_LABELS[h.old_status] || h.old_status)} → ${esc(STATUS_LABELS[h.new_status] || h.new_status)}</strong><small>${esc(fmtDate(h.created_at))}${h.note ? ' · ' + esc(h.note) : ''}</small></div></li>`).join('')}</ol>` : '<div class="empty">No status changes recorded yet.</div>')}
    </div>`;
  }

  window.NEXT_VOICE_PAGE = function () {
    if (!state.booted) { state.booted = true; loadList(); }
    return state.mode === 'detail' ? renderDetail() : renderList();
  };

  // -------------------------------------------------------------- actions ---
  // Cheap sign-in gate (rev F): currentUser() is served from the restored
  // session cache after the one-shot ready signal — no extra network round trip.
  async function guard() {
    if (!window.NEXTCloud?.enabled) throw new Error('NEXT cloud is not connected in this browser.');
    const user = await window.NEXTCloud.currentUser();
    if (!user) {
      window.NEXT_OPEN_AUTH?.('Sign in to your NEXT account to use Community Voice.');
      throw new Error('Sign in required. Your action was not saved.');
    }
  }

  // rev F: optimistic actions. The UI updates immediately from local state, the
  // database operation runs in the background, the server result is applied on
  // success (so the interface matches the real DB state) and the previous state is
  // restored on failure. `pending` blocks duplicate and conflicting operations.
  function findProposal(uuid) {
    if (state.mode === 'detail' && state.detail?.proposal?.uuid === uuid) return state.detail.proposal;
    return (state.proposals || []).find(p => p.uuid === uuid) || null;
  }
  async function runOptimistic(key, uuid, applyOptimistic, cloudCall, messages) {
    if (pending.has(key)) return null;               // duplicate submission blocked
    const p = findProposal(uuid);
    if (!p) return null;
    await guard();
    if (pending.has(key)) return null;               // guard may have taken time
    pending.add(key);
    const snapshot = { myVote: p.myVote, voteCount: p.voteCount, supportCount: p.supportCount, opposeCount: p.opposeCount, followed: p.followed };
    applyOptimistic(p);                               // immediate UI update
    paint();
    try {
      const result = await cloudCall();
      // Server-confirmed result wins: apply the returned vote totals so the
      // interface stays consistent with the actual database state.
      if (result && typeof result === 'object' && 'voteCount' in result) {
        p.voteCount = result.voteCount; p.supportCount = result.supportCount; p.opposeCount = result.opposeCount;
      }
      pending.delete(key);
      paint();
      window.NEXTToast?.(messages.ok, 'success');
      return result;
    } catch (err) {
      Object.assign(p, snapshot);                    // rollback
      pending.delete(key);
      paint();
      window.NEXTToast?.(messages.err, 'error');
      return null;
    }
  }
  const shiftVote = (p, from, to) => {
    if (from === true) p.supportCount = Math.max(0, (p.supportCount || 0) - 1);
    else if (from === false) p.opposeCount = Math.max(0, (p.opposeCount || 0) - 1);
    if (from !== null && from !== undefined) p.voteCount = Math.max(0, (p.voteCount || 0) - 1);
    if (to === true) p.supportCount = (p.supportCount || 0) + 1;
    else if (to === false) p.opposeCount = (p.opposeCount || 0) + 1;
    if (to !== null && to !== undefined) p.voteCount = (p.voteCount || 0) + 1;
    p.myVote = to;
  };

  async function onAction(action, el) {
    // Optimistic, non-blocking actions (rev F): vote / remove-vote / follow update
    // the UI instantly and never queue behind each other or behind state.busy.
    if (action === 'vote' || action === 'remove-vote' || action === 'follow') {
      if (action === 'follow') {
        const uuid = el.dataset.uuid, was = el.dataset.followed === 'true';
        await runOptimistic('follow:' + uuid, uuid, p => { p.followed = !was; },
          () => (was ? window.NEXTCloud.unfollowProposal(uuid) : window.NEXTCloud.followProposal(uuid)),
          { ok: was ? 'You\'ve unfollowed this proposal.' : 'You\'re now following this proposal.',
            err: was ? 'Unfollowing failed. Please check your connection and retry.' : 'Following failed. Please check your connection and retry.' });
        return;
      }
      const uuid = el.dataset.uuid;
      if (action === 'vote') {
        const support = el.dataset.support === 'true';
        const p0 = findProposal(uuid);
        if (p0 && p0.myVote === support) { window.NEXTToast?.('Your vote is already recorded.', 'info'); return; }
        await runOptimistic('vote:' + uuid, uuid, p => shiftVote(p, p.myVote, support),
          () => window.NEXTCloud.voteProposal(uuid, support),
          { ok: support ? 'Your support has been recorded.' : 'Your opposition has been recorded.',
            err: 'We couldn\'t save your vote. Please try again.' });
        return;
      }
      // remove-vote
      await runOptimistic('vote:' + uuid, uuid, p => shiftVote(p, p.myVote, null),
        () => window.NEXTCloud.removeVote(uuid),
        { ok: 'Your vote has been removed.', err: 'We couldn\'t remove your vote. Please try again.' });
      return;
    }
    if (state.busy) return;
    try {
      state.busy = true;
      if (action === 'retry') { await loadList(); return; }
      if (action === 'signin') { window.NEXT_OPEN_AUTH?.('Sign in to your NEXT account to use Community Voice.'); return; }
      if (action === 'back') { state.mode = 'list'; state.viewRef = null; state.detail = null; paint(); return; }
      if (action === 'open') { state.mode = 'detail'; state.viewRef = el.dataset.ref; await loadDetail(state.viewRef); return; }
      if (action === 'reload-detail') { await loadDetail(el.dataset.ref); return; }
      if (action === 'retry-links') { await loadLinksAndProgress(el.dataset.uuid); return; }
      if (action === 'open-report') {
        // Navigate to the existing report tracking page and load the reference there.
        const ref = el.dataset.ref || '';
        location.hash = 'tracking';
        setTimeout(() => {
          const input = document.querySelector('#trackingRef');
          if (input) { input.value = ref; document.querySelector('#trackingForm')?.requestSubmit?.(); }
        }, 0);
        return;
      }
      if (action === 'unlink-report') {
        const uuid = el.dataset.uuid, reportId = el.dataset.reportId;
        if (pending.has('link:' + uuid)) return;
        pending.add('link:' + uuid);
        try {
          await window.NEXTCloud.unlinkReportFromProposal(uuid, reportId);
          window.NEXTToast?.('Report unlinked from this proposal.', 'success');
        } catch (err) {
          window.NEXTToast?.(err?.message || 'Could not unlink the report. Please try again.', 'error');
        } finally {
          pending.delete('link:' + uuid);
        }
        await loadLinksAndProgress(uuid);
        return;
      }
      if (action === 'retry-comments') {
        const uuid = el.dataset.uuid;
        commentCache.delete(uuid); // force a fresh fetch
        try {
          const comments = await loadComments(uuid);
          if (state.detail && state.detail.proposal.uuid === uuid) { state.detail.comments = comments; state.detail.commentsError = null; paint(); }
        } catch (err) {
          if (state.detail && state.detail.proposal.uuid === uuid) { state.detail.commentsError = err?.message || 'Could not load comments.'; paint(); }
        }
        return;
      }
      if (action === 'retry-evidence') { await loadProposalEvidencePanel(el.dataset.uuid); return; }
      if (action === 'open-evidence') {
        // v14.39.0: open the shared lightbox (app.js evidence viewer) on the
        // proposal evidence; public bucket URLs are filtered out beforehand.
        const idx = Number(el.dataset.index || 0);
        const items = (state.detail && Array.isArray(state.detail.evidence) ? state.detail.evidence : [])
          .map(ev => ({ src: safeMediaUrl(ev.url), caption: ev.caption || '' }))
          .filter(x => x.src);
        const viewer = window.NEXT_OPEN_MEDIA_VIEWER || (typeof openMediaViewer === 'function' ? openMediaViewer : null);
        if (viewer && items.length) viewer(items, idx);
        return;
      }
      if (action === 'remove-evidence') {
        const uuid = el.dataset.uuid, evidenceId = el.dataset.evidenceId;
        if (pending.has('evidence:' + evidenceId)) return;
        pending.add('evidence:' + evidenceId);
        try {
          await guard();
          await window.NEXTCloud.deleteProposalEvidence(evidenceId);
          window.NEXTToast?.('Evidence image removed.', 'success');
        } catch (err) {
          window.NEXTToast?.(err?.message || 'Could not remove the evidence image. Please try again.', 'error');
        } finally {
          pending.delete('evidence:' + evidenceId);
        }
        await loadProposalEvidencePanel(uuid);
        return;
      }
      await guard();
      if (action === 'admin-status') {
        const uuid = el.dataset.uuid;
        const select = content.querySelector('#voiceAdminStatus');
        const status = select?.value;
        const fb = content.querySelector('#voiceAdminFeedback');
        try {
          await window.NEXTCloud.updateProposalStatus(uuid, status);
          if (fb) fb.textContent = 'Status updated and recorded in the status history.';
          window.NEXTToast?.('Proposal status updated.', 'success');
          await refreshDetailTotals(uuid);
        } catch (err) {
          if (fb) fb.textContent = err?.message || 'Status update failed.';
          window.NEXTToast?.(err?.message || 'Status update failed.', 'error');
        }
        return;
      }
    } catch (err) {
      window.NEXTToast?.(err?.message || 'Action failed. Nothing was saved.', 'error');
    } finally {
      state.busy = false;
    }
  }

  content.addEventListener('click', ev => {
    if (!isVoicePage()) return;
    const el = ev.target.closest('[data-voice-action]');
    if (el && content.contains(el)) { ev.preventDefault(); onAction(el.dataset.voiceAction, el); }
  });

  // v14.34.0 — AI Community Response Network: when arriving from a related-report
  // cluster, prefill the proposal form once (suggestion only; nothing is submitted
  // or merged automatically, and the user reviews/edits before submitting).
  content.addEventListener('click', ev => {
    if (!isVoicePage()) return;
    const opener = ev.target.closest('[data-open-dialog="voiceProposalDialog"]');
    if (!opener) return;
    try {
      const raw = sessionStorage.getItem('nextVoicePrefill');
      if (!raw) return;
      const p = JSON.parse(raw);
      sessionStorage.removeItem('nextVoicePrefill');
      const form = document.getElementById('voiceProposalForm');
      if (!form) return;
      const set = (name, val) => { const f = form.querySelector('[name="' + name + '"]'); if (f && val) f.value = val; };
      set('title', p.title); set('description', p.description); set('category', p.category);
      set('state', p.state); set('lga', p.lga); set('community', p.community);
      window.NEXTToast?.('Proposal prefilled from related reports ' + (p.refs || '') + '. Review before submitting.');
    } catch (_) { /* prefill is best-effort */ }
  });

  content.addEventListener('submit', async ev => {
    if (!isVoicePage()) return;
    const form = ev.target;
    if (form.id === 'voiceProposalForm') {
      ev.preventDefault();
      const fb = content.querySelector('#voiceProposalFeedback');
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        await guard();
        const d = new FormData(form);
        const created = await window.NEXTCloud.createProposal({
          title: d.get('title'), description: d.get('description'), category: d.get('category'),
          state: d.get('state'), lga: d.get('lga'), community: d.get('community'),
          isAnonymous: d.get('anonymous') === 'on'
        });
        if (fb) fb.textContent = 'Proposal submitted to the shared NEXT cloud.';
        window.NEXTToast?.(`Proposal ${created.referenceCode} created.`);
        form.closest('dialog')?.close();
        form.reset();
        await loadList();
        state.mode = 'detail'; state.viewRef = created.referenceCode;
        await loadDetail(created.referenceCode);
      } catch (err) {
        if (fb) fb.textContent = err?.message || 'Could not create the proposal. Nothing was saved.';
      } finally { btn.disabled = false; }
    }
    if (form.id === 'voiceLinkForm') {
      ev.preventDefault();
      const fb = content.querySelector('#voiceLinkFeedback');
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      const uuid = form.dataset.uuid;
      try {
        await guard();
        const d = new FormData(form);
        const ref = String(d.get('ref') || '').trim();
        const result = await window.NEXTCloud.linkReportToProposal(uuid, ref);
        if (fb) fb.textContent = result.alreadyLinked ? 'That report is already linked to this proposal.' : 'Report linked to this proposal.';
        window.NEXTToast?.(result.alreadyLinked ? 'That report is already linked to this proposal.' : 'Report linked — supporting evidence lives on the linked report.', 'success');
        form.reset();
        await loadLinksAndProgress(uuid);
      } catch (err) {
        if (fb) fb.textContent = err?.message || 'Could not link that report. Nothing was changed.';
        window.NEXTToast?.(err?.message || 'Could not link that report. Please check the reference and try again.', 'error');
      } finally { btn.disabled = false; }
    }
    if (form.id === 'voiceCommentForm') {
      ev.preventDefault();
      const fb = content.querySelector('#voiceCommentFeedback');
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        await guard();
        const d = new FormData(form);
        await window.NEXTCloud.addProposalComment(form.dataset.uuid, d.get('message'), d.get('anonymous') === 'on');
        if (fb) fb.textContent = 'Comment posted.';
        window.NEXTToast?.('Comment posted.', 'success');
        form.reset();
        // rev F: invalidate the comment cache and refetch once, then repaint —
        // no full detail reload (proposal/history are unchanged).
        commentCache.delete(form.dataset.uuid);
        try {
          const comments = await loadComments(form.dataset.uuid);
          if (state.detail && state.detail.proposal.uuid === form.dataset.uuid) {
            state.detail.comments = comments;
            state.detail.proposal.commentCount = comments.length;
            paint();
          }
        } catch { /* comment list keeps its previous state; the post succeeded */ }
      } catch (err) {
        if (fb) fb.textContent = err?.message || 'Could not post the comment. Nothing was saved.';
      } finally { btn.disabled = false; }
    }
    if (form.id === 'voiceEvidenceForm') {
      // v14.39.0: proposal evidence upload (owner only; RLS enforces it too).
      ev.preventDefault();
      const fb = content.querySelector('#voiceEvidenceFeedback');
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      const uuid = form.dataset.uuid;
      try {
        await guard();
        const d = new FormData(form);
        const files = Array.from(form.querySelector('input[type="file"]')?.files || []);
        const items = await window.NEXTCloud.uploadProposalEvidence(uuid, files, d.get('caption'));
        if (fb) fb.textContent = `${items.length} evidence image${items.length === 1 ? '' : 's'} attached.`;
        window.NEXTToast?.('Evidence attached to the proposal.', 'success');
        form.reset();
        if (state.detail && state.detail.proposal.uuid === uuid) {
          state.detail.evidence = items; state.detail.evidenceError = null; paint();
        }
      } catch (err) {
        if (fb) fb.textContent = err?.message || 'Could not upload the evidence. Nothing was saved.';
        window.NEXTToast?.(err?.message || 'Evidence upload failed.', 'error');
      } finally { btn.disabled = false; }
    }
  });

  // Filter changes re-render the (cached) list without a network round-trip.
  content.addEventListener('input', ev => {
    if (!isVoicePage()) return;
    if (ev.target.matches('#voiceSearch')) paint();
  });
  content.addEventListener('change', ev => {
    if (!isVoicePage()) return;
    if (ev.target.matches('#voiceCategory,#voiceStatus,#voiceState,#voiceLga,#voiceCommunity')) paint();
  });

  // -------------------------------------------------------------- realtime ---
  function ensureRealtime() {
    if (channel || !window.NEXTCloud?.enabled || !window.NEXTCloud.subscribeProposalChanges) return;
    channel = window.NEXTCloud.subscribeProposalChanges(() => {
      if (!isVoicePage()) return;
      clearTimeout(rtTimer);
      rtTimer = setTimeout(() => {
        if (state.mode === 'detail' && state.viewRef) loadDetail(state.viewRef);
        else loadList();
      }, 400);
    });
  }
  ensureRealtime();
  window.addEventListener('next:cloud-modules-ready', ensureRealtime);
  window.addEventListener('next-auth-changed', () => { if (isVoicePage()) { state.booted = true; loadList(); } });
  window.addEventListener('next-cloud-refresh', () => { if (isVoicePage()) loadList(); });
})();
