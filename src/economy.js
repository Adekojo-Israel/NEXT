/* NEXT Economy — v16.1.0. Connects Learn → profile → Workforce → Civic needs.
   Local-first, demo-labelled, no fake payments or placement claims.
   Reads the shared NEXT_WORKFORCE store; never writes another module's data. */
(() => {
  const esc = s => (window.escapeHtml ? escapeHtml(s) : String(s));
  const PATHWAYS = [
    { skill: 'Digital literacy', roles: 'Data entry, virtual assistance, small-business online sales', note: 'Guidance only — not a guarantee of income or placement.' },
    { skill: 'Bookkeeping & basic accounting', roles: 'Bookkeeping for small shops, market associations, cooperatives', note: 'Guidance only — real engagements are arranged directly between the parties.' },
    { skill: 'Graphic design', roles: 'Posters, logos and social-media graphics for local businesses', note: 'Guidance only.' },
    { skill: 'Social media management', roles: 'Managing pages for local traders and community groups', note: 'Guidance only.' },
    { skill: 'Teaching / tutoring', roles: 'Paid tutoring, homework help, exam preparation', note: 'Guidance only.' },
    { skill: 'First aid', roles: 'Community health outreach volunteering and workplace first-aid cover (with real certification)', note: 'Regulated clinical roles require real qualifications and verification — never self-declared.' },
    { skill: 'Waste collection & sorting', roles: 'Paid community sanitation projects', note: 'Guidance only.' },
    { skill: 'Farming & crop handling', roles: 'Paid farm work, cooperative harvesting', note: 'Guidance only.' },
    { skill: 'Basic programming', roles: 'Freelance small websites and tools for local businesses', note: 'Guidance only.' }
  ];
  const DEMO_NEEDS = [
    { id: 'need-demo-1', title: 'School classrooms need cleaning before the new term', area: 'Ikorodu, Lagos', category: 'Education', demo: true },
    { id: 'need-demo-2', title: 'Community needs a drainage de-silting crew for the rainy season', area: 'Alimosho, Lagos', category: 'Environmental sanitation', demo: true },
    { id: 'need-demo-3', title: 'Clinic wants trained outreach volunteers for malaria awareness', area: 'Lagos mainland', category: 'Healthcare outreach', demo: true }
  ];
  const DEMO_PROVIDERS = [
    { id: 'sp-demo-1', name: 'Sample community pharmacy (demo)', area: 'Ikorodu', services: 'Approved medicine listings, stock checks', demo: true },
    { id: 'sp-demo-2', name: 'Sample agro-input supplier (demo)', area: 'Epe', services: 'Seeds, tools, fertiliser supply', demo: true }
  ];

  function wf() { return window.NEXT_WORKFORCE ? window.NEXT_WORKFORCE.getState() : null; }
  function page() {
    const st = wf();
    const open = st ? window.NEXT_WORKFORCE.publishedProjects() : [];
    const paid = open.filter(p => p.paid), vol = open.filter(p => !p.paid);
    const skills = st ? (st.workerProfile.skills || []).map(s => s.name) : [];
    return `
  <div class="wf-shell">
    <div class="wf-hero">
      <div><span class="eyebrow">NEXT ECONOMY · v16.2.4</span><h2>Economic opportunities</h2>
      <p>Connect learning, work and local services to economic participation. NEXT does <strong>not</strong> process payments and does not claim any job, contract or sale has happened unless the people involved record it themselves.</p></div>
      <div class="wf-hero-actions"><button class="btn primary" data-go="workforce">💼 Browse opportunities</button><button class="btn secondary" data-go="profile">👤 My profile</button><button class="btn ghost" data-go="learning">🎓 Learn skills</button></div>
    </div>

    <div class="grid cards" style="margin-bottom:16px">
      <article class="module-card"><h3>🎓 1 · Learn</h3><p>Build skills in NEXT Learn; add results to your professional profile as demonstrated evidence.</p><button class="btn secondary" data-go="learning">Open NEXT Learn</button></article>
      <article class="module-card"><h3>👤 2 · Profile</h3><p>One shared profile with honest evidence labels for skills, education and experience.</p><button class="btn secondary" data-go="profile">Open my profile</button></article>
      <article class="module-card"><h3>💼 3 · Work</h3><p>Find paid work, contracts, apprenticeships or volunteering — or publish your own project.</p><button class="btn secondary" data-go="workforce">Open NEXT Workforce</button></article>
      <article class="module-card"><h3>🏙 4 · Civic needs</h3><p>Community problems become documented projects that need real people.</p><button class="btn secondary" data-econ="scroll-needs">See community needs</button></article>
      <article class="module-card"><h3>✚ 5 · Health services</h3><p>Find published health-service listings and submit private health-access requests.</p><button class="btn secondary" data-go="health">Open Health access</button></article>
      <article class="module-card"><h3>✉ 6 · NEXT Service</h3><p>Your in-app inbox: application statuses, offers, milestones and report updates in one place.</p><button class="btn secondary" data-go="serviceCentre">Open NEXT Service</button></article>
    </div>

    <section class="panel">
      <div class="panel-head"><h3>Open opportunities right now</h3><span>${open.length} published · ${paid.length} paid · ${vol.length} volunteering</span></div>
      ${open.length ? open.map(p => `
        <article class="wf-card ${p.demo ? 'is-demo' : ''}">
          ${p.demo ? '<span class="wf-demo-badge">DEMO listing — not a real offer</span>' : ''}
          <div class="wf-card-head"><h4>${esc(p.title)}</h4><span class="wf-status ${p.paid ? 'paid' : 'vol'}">${p.paid ? 'PAID' : 'VOLUNTEER'}</span></div>
          <p class="wf-meta">Ref <strong>${esc(p.ref || p.id)}</strong> · ${esc(p.category)} · ${esc(p.location)} · ${esc(p.arrangement)} · ${esc(p.employmentType)} · ${p.openings} needed</p>
          <p class="wf-comp">${p.paid ? 'Compensation: <strong>' + esc(p.compensation.amount || '—') + ' ' + esc(p.compensation.currency || 'NGN') + '</strong> — ' + esc((p.compensation.arrangement || '').slice(0, 120)) : 'Unpaid volunteering — no payment involved'}</p>
        </article>`).join('') : '<div class="empty">No published opportunities yet — project owners can create them in NEXT Workforce.</div>'}
      <p class="field-help">Every listing shows compensation when the owner supplied it. NEXT records the arrangement as text; it never moves money.</p>
    </section>

    <section class="panel" style="margin-top:14px">
      <div class="panel-head"><h3>Skills → income pathways</h3><span>guidance, not guarantees</span></div>
      ${skills.length ? `<p>Based on the skills on your profile (${esc(skills.join(', '))}):</p>` : '<p>Add skills on your profile, then this section suggests realistic pathways.</p>'}
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Skill</th><th>Possible directions</th><th>Honest note</th></tr></thead><tbody>
      ${PATHWAYS.map(pw => `<tr><td>${esc(pw.skill)}</td><td>${esc(pw.roles)}</td><td><small>${esc(pw.note)}</small></td></tr>`).join('')}
      </tbody></table></div>
    </section>

    <section class="panel" style="margin-top:14px" id="econNeeds">
      <div class="panel-head"><h3>Community needs → projects</h3><span>sample needs are DEMO</span></div>
      ${DEMO_NEEDS.map(n => `
        <article class="wf-card is-demo">
          <span class="wf-demo-badge">DEMO need — not a verified live request</span>
          <div class="wf-card-head"><h4>${esc(n.title)}</h4><span class="wf-status">${esc(n.category)}</span></div>
          <p class="wf-meta">${esc(n.area)}</p>
          <div class="toolbar"><button class="btn primary" data-econ="need-to-project" data-title="${esc(n.title)}" data-category="${esc(n.category)}" data-area="${esc(n.area)}">Create a project for this need</button></div>
        </article>`).join('')}
    </section>

    <section class="panel" style="margin-top:14px">
      <div class="panel-head"><h3>Local service providers</h3><span>sample entries are DEMO</span></div>
      ${DEMO_PROVIDERS.map(s => `
        <article class="wf-card is-demo">
          <span class="wf-demo-badge">DEMO provider — not a verified business</span>
          <div class="wf-card-head"><h4>${esc(s.name)}</h4><span class="wf-status">${esc(s.area)}</span></div>
          <p class="wf-meta">${esc(s.services)}</p>
        </article>`).join('')}
      <p class="field-help">For real, approved health providers use the existing <button class="btn ghost" data-go="health">Health access</button> module — this list is prototype sample data only.</p>
    </section>
  </div>`;
  }

  document.addEventListener('click', ev => {
    const t = ev.target.closest('[data-econ]');
    if (!t) return;
    if (location.hash.replace('#', '') !== 'economy') return;
    if (t.dataset.econ === 'scroll-needs') { document.getElementById('econNeeds')?.scrollIntoView({ behavior: 'smooth' }); return; }
    if (t.dataset.econ === 'need-to-project') {
      window.dispatchEvent(new CustomEvent('next-workforce:new-project', { detail: {
        title: t.dataset.title, category: t.dataset.category, location: t.dataset.area,
        problem: 'Community need (demo sample): ' + t.dataset.title + ' in ' + t.dataset.area + '.',
        description: '', note: 'Prefilled from a sample community need on the Economy page — edit before publishing. Demo data.'
      } }));
      location.hash = 'workforce';
    }
  });

  window.NEXT_ECONOMY_PAGE = () => page();
})();
