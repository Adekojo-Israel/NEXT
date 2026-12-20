/* NEXT v14.30.0 — administrator provider-response review. */
(() => {
  const content=document.querySelector('#content');
  const button=[...document.querySelectorAll('.nav-item')].find(x=>x.dataset.page==='providerResponses');
  if(!content||!button||!window.NEXTCloud)return;
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let rows=[];
  const labels={accepted:'Accepted',declined:'Declined',more_information:'More information requested'};
  async function load(){
    content.innerHTML='<div class="panel"><h2>Provider responses</h2><p>Loading securely from NEXT cloud…</p></div>';
    try{
      const user=await window.NEXTCloud.currentUser();
      if(!user){content.innerHTML='<div class="panel"><h2>Sign in required</h2><p>Sign in with an approved NEXT Administrator account to review provider responses.</p><button class="btn" id="provider-response-login">Sign in</button></div>';content.querySelector('#provider-response-login')?.addEventListener('click',()=>document.querySelector('.auth-open')?.click());return;}
      rows=await window.NEXTCloud.listProviderReferralResponsesForAdmin(); render();
    }catch(e){content.innerHTML=`<div class="panel"><h2>Provider responses unavailable</h2><p class="notice">${esc(e?.message||'Could not load provider responses.')}</p><button class="btn" id="provider-response-retry">Try again</button></div>`;content.querySelector('#provider-response-retry')?.addEventListener('click',load);}
  }
  function render(){
    content.innerHTML=`<div class="welcome"><div><h2>Provider responses</h2><p>Review immutable responses submitted by providers to assigned referrals.</p></div><span class="tag">${rows.length} responses</span></div><div class="panel"><div class="toolbar"><button class="btn" id="provider-response-refresh">Refresh</button></div>${rows.length?rows.map(r=>`<article class="report-row"><div class="toolbar"><strong>${esc(r.notification?.service_label||'Service referral')}</strong><span class="tag">${esc(labels[r.response]||r.response)}</span></div><p>Referral: ${esc(r.notification?.referral_code||'Unavailable')}</p><p>${esc(r.message||'No additional message supplied.')}</p><small>Provider account: ${esc(r.provider_user_id)} · ${esc(r.created_at?new Date(r.created_at).toLocaleString():'Date unavailable')}</small></article>`).join(''):'<div class="empty">No provider responses have been submitted yet.</div>'}</div>`;
    content.querySelector('#provider-response-refresh').addEventListener('click',load);
  }
  button.addEventListener('click',load);
  window.addEventListener('next-cloud-refresh',()=>{if(document.querySelector('.nav-item.active')?.dataset.page==='providerResponses')load();});
})();
