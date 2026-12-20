/* NEXT v14.20.0 — account-synced notification preferences and read markers. */
(() => {
  const content = document.querySelector('#content');
  const nav = [...document.querySelectorAll('.nav-item')];
  if (!content || !nav.some(x => x.dataset.page === 'notifications')) return;
  const kinds=['Status','Investigation','Verification','Field response','Public update'];
  const defaults={enabled:Object.fromEntries(kinds.map(k=>[k,true])),onlyUnread:false,query:''};
  let prefs={...defaults,enabled:{...defaults.enabled}},readIds=new Set(),items=[],loading=false,saving=false;
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const signedIn=async()=>!!(window.NEXTCloud?.enabled && await window.NEXTCloud.currentUser());
  function panel(){
    content.innerHTML=`<div class="welcome"><div><h2>Notifications & activity</h2><p>Your preferences and read markers sync with your NEXT account.</p></div><span class="tag" id="next-notification-count">Loading…</span></div>
    <div class="panel" style="margin-bottom:16px"><div class="panel-head"><h3>Notification preferences</h3><span>Saved to your account</span></div><div class="toolbar">${kinds.map(k=>`<label class="tag"><input type="checkbox" data-kind="${esc(k)}" ${prefs.enabled[k]?'checked':''}> ${esc(k)}</label>`).join('')}<label class="tag"><input type="checkbox" id="next-unread" ${prefs.onlyUnread?'checked':''}> Unread only</label></div><div class="toolbar"><input class="input" id="next-notification-search" placeholder="Search report, reference or activity…" value="${esc(prefs.query)}"><button class="btn" id="next-notification-refresh">Refresh cloud activity</button><button class="btn ghost" id="next-mark-all">Mark all visible as read</button></div><p class="field-help">Activity is retrieved from records available to your signed-in account. This prototype does not send SMS, email or push notifications.</p></div>
    <div class="panel"><div class="panel-head"><h3>Activity feed</h3><span id="next-feed-status">Connecting…</span></div><div id="next-notification-list"></div></div>
    <div class="panel" style="margin-top:16px"><div class="panel-head"><h3>Device-local inbox (NEXT Service)</h3><span>LOCAL · this device only</span></div><div id="next-local-inbox"></div><p class="field-help">Workforce, civic and safety events recorded on this device appear here and on the NEXT Service page. This is an in-app inbox only — NEXT sends no SMS, email, WhatsApp or push from this prototype.</p></div>`;
    window.NEXTSkel?.show('#next-notification-list','list',5);
    content.querySelectorAll('[data-kind]').forEach(el=>el.addEventListener('change',()=>{prefs.enabled[el.dataset.kind]=el.checked;persist();render()}));
    content.querySelector('#next-unread').addEventListener('change',e=>{prefs.onlyUnread=e.target.checked;persist();render()});
    content.querySelector('#next-notification-search').addEventListener('input',e=>{prefs.query=e.target.value;render()});
    content.querySelector('#next-notification-refresh').addEventListener('click',load);
    content.querySelector('#next-mark-all').addEventListener('click',async()=>{visible().forEach(x=>readIds.add(x.id));await persist();render()});
  }
  function visible(){const q=prefs.query.trim().toLowerCase();return items.filter(x=>prefs.enabled[x.kind]!==false&&(!prefs.onlyUnread||!readIds.has(x.id))&&(!q||[x.reportTitle,x.referenceCode,x.title,x.body,x.kind].join(' ').toLowerCase().includes(q)))}
  let cloudWfItems=[];
  async function refreshCloudWf(){
    const w=window.NEXT_WF_CLOUD; cloudWfItems=[];
    if(!w) return;
    try{ const p=await w.probe(); if(p.available) cloudWfItems=await w.listNotifications(); }catch(_){}
  }
  function renderLocalInbox(){
    const li=document.querySelector('#next-local-inbox'); if(!li) return;
    const items=window.NEXT_SERVICE?window.NEXT_SERVICE.list():[];
    const cloud=cloudWfItems;
    const localRows=items.length?items.slice(0,20).map(x=>`<div class="report-row" style="grid-template-columns:1fr auto"><div><strong>${esc(x.title)}</strong> <span class="tag">${esc(x.kind)}</span> <span class="tag">LOCAL</span><p>${esc(x.body)}</p><small>${esc(x.at?new Date(x.at).toLocaleString('en-NG'):'')}</small></div>${x.read?'<span class="tag">read</span>':''}</div>`).join(''):'';
    const cloudRows=cloud.length?cloud.slice(0,20).map(x=>`<div class="report-row" style="grid-template-columns:1fr auto;border-left:3px solid #20b99a"><div><strong>${esc(x.title)}</strong> <span class="tag">${esc(x.kind)}</span> <span class="tag" style="background:#20b99a;color:#04110d">LIVE · cloud</span><p>${esc(x.body)}</p><small>${esc(x.at?new Date(x.at).toLocaleString('en-NG'):'')}${x.ref?' · ref '+esc(x.ref):''}</small></div>${x.read?'<span class="tag">read</span>':''}</div>`).join(''):'';
    li.innerHTML=(localRows+cloudRows)||'<div class="empty">No updates yet — report submissions, applications, offers, milestones and completions are recorded here (device-local) and, when signed in with migration 0030 applied, as LIVE cloud notifications.</div>';
  }
  function render(){
    refreshCloudWf().then(renderLocalInbox);
    const list=document.querySelector('#next-notification-list');if(!list)return;
    const shown=visible(),unread=items.filter(x=>!readIds.has(x.id)).length;
    document.querySelector('#next-notification-count').textContent=`${items.length} activities · ${unread} unread`;
    document.querySelector('#next-feed-status').textContent=saving?'Saving to cloud…':`Showing ${shown.length}`;
    list.innerHTML=shown.length?shown.map(x=>`<article class="report-row" style="grid-template-columns:12px 1fr auto;gap:12px"><span aria-label="${readIds.has(x.id)?'Read':'Unread'}" style="width:9px;height:9px;border-radius:50%;background:${readIds.has(x.id)?'#cbd5e1':'#20b99a'};margin:4px"></span><div><strong>${esc(x.title)} · ${esc(x.kind)}</strong><small>${esc(x.reportTitle)} · ${esc(x.referenceCode)}</small><small>${esc(x.body)}</small><small>${esc(x.at?new Date(x.at).toLocaleString():'Date unavailable')}</small></div><button class="btn ghost" data-read="${esc(x.id)}">${readIds.has(x.id)?'Read':'Mark read'}</button></article>`).join(''):'<div class="empty">No activity matches these preferences. Follow a community report to see its activity here.</div>';
    list.querySelectorAll('[data-read]').forEach(b=>b.addEventListener('click',async()=>{readIds.add(b.dataset.read);await persist();render()}));
  }
  async function persist(){
    if(!window.NEXTCloud?.enabled)throw new Error('NEXT cloud is unavailable. Your changes have not been saved.');
    saving=true;const status=document.querySelector('#next-feed-status');if(status)status.textContent='Saving to cloud…';
    try{await window.NEXTCloud.saveNotificationState([...readIds],prefs);if(status)status.textContent='Saved to your account'}
    catch(e){if(status)status.textContent='Cloud save failed';showError(e);throw e}
    finally{saving=false}
  }
  function showError(e){const list=document.querySelector('#next-notification-list');if(list)window.NEXTSkel?.fail('#next-notification-list',e?.message||'Could not load activity. Please try again.',()=>load());else if(window.NEXTSkel)window.NEXTSkel.fail('#content','p','x');}
  async function load(){
    if(loading)return;loading=true;
    try{
      if(!await signedIn()){content.innerHTML=`<div class="panel"><h2>Sign in required for cloud activity</h2><p>Sign in to your NEXT account to view and sync cloud notification activity across your devices.</p><button class="btn" id="next-notification-login">Sign in</button></div><div class="panel" style="margin-top:16px"><div class="panel-head"><h3>Device-local inbox (NEXT Service)</h3><span>LOCAL · visible while signed out</span></div><div id="next-local-inbox"></div><p class="field-help">Workforce, civic and safety events recorded on this device appear here and on the NEXT Service page.</p></div>`;content.querySelector('#next-notification-login')?.addEventListener('click',()=>document.querySelector('.auth-open')?.click());renderLocalInbox();return}
      const state=await window.NEXTCloud.loadNotificationState();
      prefs={...defaults,...(state.preferences||{}),enabled:{...defaults.enabled,...(state.preferences?.enabled||{})}};
      readIds=new Set(state.readIds||[]);
      items=await window.NEXTCloud.listFollowedActivity();panel();render();
      const status=document.querySelector('#next-feed-status');if(status)status.textContent='Cloud activity loaded';
    }catch(e){showError(e)}finally{loading=false}
  }
  function activate(){content.style.display='block';load()}
  nav.forEach(btn=>btn.addEventListener('click',()=>{if(btn.dataset.page==='notifications')activate();else content.style.display=''}));
  // v16.1.0: hash navigation (direct links / back-forward) must also activate the module page
  window.addEventListener('hashchange',()=>{ if(location.hash.replace('#','')==='notifications') activate(); });
  if(location.hash.replace('#','')==='notifications') activate();
  window.addEventListener('next-cloud-refresh',()=>{if(document.querySelector('.nav-item.active')?.dataset.page==='notifications')load()});
  window.addEventListener('next-auth-changed',()=>{window.NEXT_WF_CLOUD&&window.NEXT_WF_CLOUD.resetProbe();load()});
})();
