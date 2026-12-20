/* NEXT v14.28.0 — secure provider referral inbox UI. */
(() => {
  const content = document.querySelector('#content');
  const nav = [...document.querySelectorAll('.nav-item')];
  const button = nav.find(x => x.dataset.page === 'providerInbox');
  if (!content || !button || !window.NEXTCloud) return;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let rows = [], responses = [], busy = false, filter = 'all';
  function panel() {
    content.innerHTML = `<div class="welcome"><div><h2>Provider inbox</h2><p>Private referral notifications sent to your signed-in provider account.</p></div><span class="tag">${rows.filter(x=>!x.read_at).length} unread</span></div>
      <div class="panel"><div class="toolbar"><button class="btn" id="provider-inbox-refresh">Refresh inbox</button><button class="btn ghost" data-filter="all">All</button><button class="btn ghost" data-filter="unread">Unread</button><span id="provider-inbox-status" class="field-help">Cloud inbox</span></div>
      <div id="provider-inbox-list">${renderRows()}</div></div>`;
    content.querySelector('#provider-inbox-refresh').addEventListener('click', load);
    content.querySelectorAll('[data-filter]').forEach(b=>b.addEventListener('click',()=>{filter=b.dataset.filter;content.querySelector('#provider-inbox-list').innerHTML=renderRows();bindRead()}));
    bindRead(); bindResponses();
  }
  function renderRows() {
    const list = rows.filter(x=>filter==='all'||!x.read_at);
    if (!list.length) return '<div class="empty">No referral notifications to display.</div>';
    return list.map(x=>`<article class="report-row" style="display:flex;justify-content:space-between;gap:16px;align-items:flex-start"><div><strong>${esc(x.service_label)}</strong><small>Referral: ${esc(x.referral_code)}</small><p>${esc(x.message||'A referral has been sent to your provider account. Sign in to NEXT to review it.')}</p><small>${esc(x.created_at?new Date(x.created_at).toLocaleString():'Date unavailable')} · ${x.read_at?'Read':'Unread'}</small></div>${x.read_at?'':'<button class="btn ghost" data-provider-read="'+esc(x.id)+'">Mark read</button>'}<div class="provider-response" data-response-box="${esc(x.id)}"><label><span>Response</span><select class="select" data-response-choice><option value="accepted">Accept referral</option><option value="declined">Decline referral</option><option value="more_information">Request more information</option></select></label><label><span>Message (optional)</span><textarea class="input" data-response-message maxlength="1000" placeholder="Add a brief response"></textarea></label><button class="btn primary" data-send-response="${esc(x.id)}" ${responses.some(r=>r.notification_id===x.id)?'disabled':''}>${responses.some(r=>r.notification_id===x.id)?'Response submitted':'Submit response'}</button></div></article>`).join('');
  }
  function bindRead() {
    content.querySelectorAll('[data-provider-read]').forEach(b=>b.addEventListener('click',async()=>{
      b.disabled=true;
      try { await window.NEXTCloud.markProviderNotificationRead(b.dataset.providerRead); await load(); }
      catch(e) { const s=content.querySelector('#provider-inbox-status'); if(s)s.textContent=e.message||'Could not update notification'; b.disabled=false; }
    }));
  }
  function bindResponses() {
    content.querySelectorAll('[data-send-response]').forEach(b=>b.addEventListener('click',async()=>{
      const box=b.closest('[data-response-box]'), choice=box.querySelector('[data-response-choice]').value, message=box.querySelector('[data-response-message]').value;
      b.disabled=true; const status=content.querySelector('#provider-inbox-status'); if(status)status.textContent='Submitting response securely…';
      try { const saved=await window.NEXTCloud.submitProviderReferralResponse({notificationId:b.dataset.sendResponse,response:choice,message}); responses.unshift(saved); panel(); const note=content.querySelector('#provider-inbox-status'); if(note)note.textContent='Your response was saved to NEXT cloud.'; }
      catch(e) { if(status)status.textContent=e.message||'Response could not be saved.'; b.disabled=false; }
    }));
  }
  async function load() {
    if (busy) return; busy=true;
    const status=content.querySelector('#provider-inbox-status');
    if(status)status.textContent='Loading from NEXT cloud…';
    try {
      const user=await window.NEXTCloud.currentUser();
      if(!user) {
        content.innerHTML='<div class="panel"><h2>Sign in required</h2><p>Sign in to the provider account linked by NEXT to view referral notifications.</p><button class="btn" id="provider-inbox-login">Sign in</button></div>';
        content.querySelector('#provider-inbox-login')?.addEventListener('click',()=>document.querySelector('.auth-open')?.click());
        return;
      }
      rows=await window.NEXTCloud.listMyProviderNotifications();
      responses=await window.NEXTCloud.listMyProviderReferralResponses();
      panel();
    } catch(e) {
      content.innerHTML=`<div class="panel"><h2>Provider inbox unavailable</h2><p class="notice">${esc(e?.message||'Could not load provider notifications from the cloud.')}</p><button class="btn" id="provider-inbox-retry">Try again</button></div>`;
      content.querySelector('#provider-inbox-retry')?.addEventListener('click',load);
    } finally {busy=false;}
  }
  button.addEventListener('click',load);
  window.addEventListener('next-cloud-refresh',()=>{if(document.querySelector('.nav-item.active')?.dataset.page==='providerInbox')load();});
})();
