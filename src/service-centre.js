/* NEXT Service — v16.2.4. A unified in-app service centre / inbox.
   v16.2.0: when signed in AND migration 0030 is applied, the inbox also shows
   LIVE cloud workforce notifications (next_wf_notifications, RLS-filtered) merged
   above the LOCAL device inbox — each labelled honestly.
   - LOCAL: the inbox below is stored on this device only (localStorage
     'next-service-v1'). It is a real, working in-app inbox — but it is NOT an
     email, SMS, WhatsApp or push channel, and none is claimed.
   - Workforce / Civic / Learn modules push status events here through
     window.NEXT_SERVICE.notify(...), so users see application statuses, offers,
     milestones, report submissions and more in one place. */
(() => {
  const KEY = 'next-service-v1';
  const esc = s => (window.escapeHtml ? escapeHtml(s) : String(s));
  const MAX = 300;

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) { return []; }
  }
  let items = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(items.slice(0, MAX))); } catch (_) {} }

  function notify(kind, title, body, link) {
    const item = {
      id: 'svc-' + (crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Date.now().toString(36)),
      at: new Date().toISOString(), kind: String(kind || 'update'),
      title: String(title || 'Update').slice(0, 160),
      body: String(body || '').slice(0, 500),
      link: link || '', read: false
    };
    items.unshift(item);
    if (items.length > MAX) items.length = MAX;
    save();
    if (location.hash.replace('#', '') === 'serviceCentre') render();
    return item;
  }
  window.NEXT_SERVICE = {
    notify,
    list: () => items.slice(),
    unread: () => items.filter(x => !x.read).length,
    markRead: id => { const it = items.find(x => x.id === id); if (it) { it.read = true; save(); render(); } },
    markAllRead: () => { items.forEach(x => x.read = true); save(); render(); },
    clear: () => { if (confirm('Clear the NEXT Service inbox stored on this device?')) { items = []; save(); render(); } }
  };
  window.addEventListener('next-service:notify', ev => { const d = ev.detail || {}; notify(d.kind, d.title, d.body, d.link); });

  const LINKS = [
    ['community', '⌖', 'NEXT Civic', 'Report a community problem, follow incidents, track a report by reference'],
    ['workforce', '💼', 'NEXT Workforce', 'Your projects, applications, offers and milestones'],
    ['economy', '⛁', 'NEXT Economy', 'Opportunities, skills-to-income pathways, local needs'],
    ['learning', '🎓', 'NEXT Learn', 'Skills and lessons that feed your profile'],
    ['health', '✚', 'NEXT Health', 'Approved pharmacies and health-access requests'],
    ['profile', '👤', 'My profile', 'One shared professional profile']
  ];

  // v16.2.0: LIVE cloud notifications (migration 0030), merged into the inbox UI
  let cloudItems = [];
  let cloudLive = false;
  async function refreshCloudInbox() {
    const w = window.NEXT_WF_CLOUD;
    if (!w) { cloudLive = false; return; }
    try {
      const p = await w.probe();
      cloudLive = !!p.available;
      cloudItems = cloudLive ? await w.listNotifications() : [];
    } catch (_) { cloudLive = false; cloudItems = []; }
  }
  function resolveReport(ref) {
    const local = window.NEXTRefs ? window.NEXTRefs.resolve(ref, [window.NEXT_LOOKUP?.reports?.() || []]) : null;
    return local || null;
  }

  function page() {
    const unread = items.filter(x => !x.read).length;
    return `
  <div class="wf-shell">
    <div class="wf-hero">
      <div><span class="eyebrow">NEXT SERVICE · v16.2.4</span><h2>NEXT Service — your inbox and service centre</h2>
      <p>One place for updates about your reports, applications, projects and milestones. Your device inbox is stored locally; signed-in workforce events can also appear as LIVE cloud notifications. This prototype does not send SMS, email, WhatsApp or push messages.</p></div>
      <div class="wf-hero-actions"><button class="btn secondary" data-sc="mark-all">Mark all read</button><button class="btn ghost" data-sc="clear">Clear inbox</button></div>
    </div>

    <div class="grid cards" style="margin-bottom:16px">
      ${LINKS.map(([hash, icon, name, desc]) => `<article class="module-card"><h3>${icon} ${esc(name)}</h3><p>${esc(desc)}</p><button class="btn secondary" data-go="${hash}">Open</button></article>`).join('')}
    </div>

    <section class="panel">
      <div class="panel-head"><h3>Track a report by reference</h3><span>8-character refs · legacy NX-… refs still work</span></div>
      <form id="scTrackForm" class="inline-form">
        <label>Report reference<input class="input" id="scTrackRef" placeholder="e.g. ${window.NEXTRefs ? NEXTRefs.example() : '7KQ2M9RT'}" maxlength="40" required>
        <small class="field-help">New references are exactly 8 characters. Older references such as NX-20261214-AB12 or NX-001 remain valid.</small></label>
        <button class="btn primary" type="submit">Find report</button>
      </form>
      <div id="scTrackResult" aria-live="polite"></div>
      <p class="field-help">A reference identifies a record — it never grants access to private information. Private-location reports are only visible to their owner.</p>
    </section>

    <section class="panel" style="margin-top:14px">
      <div class="panel-head"><h3>Inbox</h3><span>${items.length + cloudItems.length} item(s) · ${unread + cloudItems.filter(x => !x.read).length} unread · ${cloudLive ? '<strong>LIVE cloud items +</strong> ' : ''}LOCAL (this device)</span></div>
      <div id="scInbox">
      ${cloudLive && cloudItems.length ? cloudItems.map(x => `
        <article class="report-row sc-item ${x.read ? '' : 'is-unread'}" style="border-left:3px solid #20b99a">
          <div><strong>${esc(x.title)}</strong> <span class="tag">${esc(x.kind)}</span> <span class="tag" style="background:#20b99a;color:#04110d">LIVE · cloud</span>
          <p>${esc(x.body)}</p>
          <small>${esc(new Date(x.at).toLocaleString('en-NG'))}${x.ref ? ' · ref ' + esc(x.ref) : ''}${x.link ? ' · ' + esc(x.link) : ''}</small></div>
          <div class="toolbar">
            ${x.link ? `<button class="btn ghost" data-sc="go" data-link="${esc(x.link)}">Open</button>` : ''}
            ${x.read ? '<span class="tag">read</span>' : `<button class="btn ghost" data-sc="read-cloud" data-id="${esc(x.id)}">Mark read</button>`}
          </div>
        </article>`).join('') : ''}
      ${items.length ? items.map(x => `
        <article class="report-row sc-item ${x.read ? '' : 'is-unread'}">
          <div><strong>${esc(x.title)}</strong> <span class="tag">${esc(x.kind)}</span>
          <p>${esc(x.body)}</p>
          <small>${esc(new Date(x.at).toLocaleString('en-NG'))}${x.link ? ' · ' + esc(x.link) : ''}</small></div>
          <div class="toolbar">
            ${x.link ? `<button class="btn ghost" data-sc="go" data-link="${esc(x.link)}">Open</button>` : ''}
            ${x.read ? '<span class="tag">read</span>' : '<button class="btn ghost" data-sc="read" data-id="' + esc(x.id) + '">Mark read</button>'}
          </div>
        </article>`).join('')
      : `<div class="empty">Your inbox is empty. ${cloudLive ? 'LIVE cloud events (applications, offers, milestones, status changes) from your NEXT account appear here too when other accounts act on your projects.' : 'When you submit a report, apply for a project, receive an offer or complete a milestone, NEXT records the update here (on this device).'}</div>`}
      </div>
    </section>

  </div>`;
  }

  function render() {
    if (location.hash.replace('#', '') !== 'serviceCentre') return;
    refreshCloudInbox().then(() => {
      const content = document.getElementById('content');
      if (content && location.hash.replace('#', '') === 'serviceCentre') content.innerHTML = page();
    });
  }
  window.NEXT_SERVICE_PAGE = () => page();

  document.addEventListener('click', ev => {
    const t = ev.target.closest('[data-sc]');
    if (!t || location.hash.replace('#', '') !== 'serviceCentre') return;
    const act = t.dataset.sc;
    if (act === 'mark-all') { window.NEXT_SERVICE.markAllRead(); return; }
    if (act === 'clear') { window.NEXT_SERVICE.clear(); return; }
    if (act === 'read') { window.NEXT_SERVICE.markRead(t.dataset.id); return; }
    if (act === 'read-cloud') { const w = window.NEXT_WF_CLOUD; if (w) w.markNotificationRead(t.dataset.id).then(() => refreshCloudInbox()).then(() => render()).catch(() => {}); return; }
    if (act === 'go' && t.dataset.link) { location.hash = t.dataset.link.replace('#', ''); return; }
  });

  window.addEventListener('next-auth-changed', () => { window.NEXT_WF_CLOUD && window.NEXT_WF_CLOUD.resetProbe(); render(); });
  window.addEventListener('hashchange', () => { if (location.hash.replace('#', '') === 'serviceCentre') render(); });
  document.addEventListener('submit', async ev => {
    if (ev.target.id !== 'scTrackForm' || location.hash.replace('#', '') !== 'serviceCentre') return;
    ev.preventDefault();
    const out = document.getElementById('scTrackResult');
    const raw = document.getElementById('scTrackRef').value;
    if (!window.NEXTRefs?.isValid(raw)) {
      out.innerHTML = '<div class="notice">That does not look like a valid reference. New references are exactly 8 characters (e.g. ' + (NEXTRefs ? NEXTRefs.example() : '7KQ2M9RT') + '); older NX-… references are also accepted.</div>';
      return;
    }
    window.NEXTSkel?.show(out, 'list', 2);
    await new Promise(r => setTimeout(r, 350)); // let the skeleton be visible; lookup itself is instant
    let rec = resolveReport(raw);
    let source = 'this device';
    if (!rec && window.NEXTCloud?.enabled) {
      try {
        const user = await window.NEXTCloud.currentUser();
        if (user) {
          const rows = await window.NEXTCloud.listReports();
          rec = (rows || []).find(r => [r.id, r.reference_code, r.reference].map(x => window.NEXTRefs.normalize(x)).includes(window.NEXTRefs.normalize(raw)));
          if (rec) source = 'your NEXT cloud account';
        }
      } catch (_) { /* cloud lookup is best-effort; local result already tried */ }
    }
    if (!rec) {
      window.NEXTSkel.done(out, '<div class="notice">No report with that reference was found in the records available to this session. Check the reference and try again — or sign in if the report is stored in your NEXT cloud account.</div>');
      return;
    }
    const priv = rec.privacy === 'private' || rec.location_privacy === 'private';
    window.NEXTSkel.done(out, `
      <div class="tracking-card">
        <span class="status">${esc(rec.status || 'Submitted')}</span>
        <h3>${esc(rec.name || rec.title || 'Community report')}</h3>
        <p><strong>${esc(rec.ref || rec.id || rec.reference_code)}</strong> · ${priv ? 'Private location — details hidden' : esc([rec.area || rec.community, rec.lga, rec.state].filter(Boolean).join(', ') || 'Location not supplied')}</p>
        <p>${esc((rec.description || '').slice(0, 300) || 'No additional description recorded.')}</p>
        <small>Found in: ${esc(source)} · Submitted: ${esc(rec.date || (rec.created_at ? new Date(rec.created_at).toLocaleString('en-NG') : 'date unavailable'))}</small>
        <div class="toolbar"><button class="btn secondary" data-sc="go" data-link="#tracking">Open in Track a report</button></div>
      </div>`);
  });
})();
