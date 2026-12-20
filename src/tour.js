/* NEXT v16.2.6 — first-visit guided product tour.
   Frontend-only, keyboard accessible, replayable and device-local. It explains
   the real purpose of each module without claiming unavailable integrations are live. */
(() => {
  const KEY = 'next.guidedTour.v1';
  const steps = [
    { page: 'overview', eyebrow: 'WELCOME TO NEXT', title: 'One space. More ways forward.', body: 'NEXT brings community action, learning, health access and opportunities into one place. This short tour shows you where to begin.', tip: 'You can replay this tour any time from the Take a tour button.' },
    { page: 'community', eyebrow: '01 · COMMUNITY', title: 'Make local issues visible.', body: 'Share community updates, report local challenges and follow activity. Reports should be accurate, respectful and safe to share.', tip: 'Avoid posting private details, faces or sensitive personal information.' },
    { page: 'voice', eyebrow: '02 · COMMUNITY VOICE', title: 'Turn shared concerns into priorities.', body: 'Create proposals, discuss ideas, vote and follow progress. Community votes are a signal of public interest—not a government decision.', tip: 'Proposal evidence uploads require the proposal-evidence database setup to be applied.' },
    { page: 'projects', eyebrow: '03 · PUBLIC PROJECTS', title: 'Follow projects with clearer information.', body: 'Review available project records, references and reported progress. Missing official details are not invented.', tip: 'Check the source and date of any project information before relying on it.' },
    { page: 'learning', eyebrow: '04 · NEXT LEARN', title: 'Learn, practise and track progress.', body: 'Use guided learning activities, diagnostics and revision tools. Your device-local progress is clearly distinguished from shared cloud records.', tip: 'AI-generated explanations are learning support, not official examination answers.' },
    { page: 'health', eyebrow: '05 · HEALTH ACCESS', title: 'Explore health access information.', body: 'Find available health and pharmacy information and prepare enquiries. Sample listings may be fictional and must be confirmed directly with providers.', tip: 'NEXT does not replace professional medical advice or emergency services.' },
    { page: 'workforce', eyebrow: '06 · NEXT WORKFORCE', title: 'Explore skills and project opportunities.', body: 'Review project opportunities, build a professional profile and understand application stages. A demonstration or local record is not proof of a real job or payment.', tip: 'Cloud workflows depend on the deployed database and account permissions.' },
    { page: 'economy', eyebrow: '07 · NEXT ECONOMY', title: 'Discover ways to create value.', body: 'Explore opportunity information and practical pathways from skills to income. Demonstration opportunities are labelled and are not verified offers.', tip: 'Always verify an opportunity and its provider before sharing personal information.' },
    { page: 'profile', eyebrow: '08 · YOUR PROFILE', title: 'Keep your progress together.', body: 'Review your professional profile and available evidence of skills. Keep information accurate and share only what you are comfortable making available.', tip: 'You are in control of the information you choose to provide.' }
  ];
  window.NEXT_TOUR_STEPS = steps;
  let index = 0, overlay = null, lastFocus = null;
  const safeText = (value) => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  function ensureOverlay() {
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'nextGuidedTour';
    overlay.className = 'next-tour-backdrop';
    overlay.hidden = true;
    overlay.innerHTML = `<section class="next-tour-card" role="dialog" aria-modal="true" aria-labelledby="nextTourTitle" aria-describedby="nextTourBody"><div class="next-tour-top"><span class="next-tour-brand"><i>N</i> NEXT TOUR</span><button type="button" class="next-tour-close" data-tour="close" aria-label="Close tour">×</button></div><div class="next-tour-progress"><span id="nextTourProgressBar"></span></div><div class="next-tour-meta" id="nextTourEyebrow"></div><h2 id="nextTourTitle"></h2><p id="nextTourBody"></p><div class="next-tour-tip" id="nextTourTip"></div><div class="next-tour-footer"><span id="nextTourCount"></span><div><button type="button" class="btn ghost" data-tour="skip">Skip tour</button><button type="button" class="btn secondary" data-tour="back">Back</button><button type="button" class="btn primary" data-tour="next">Next</button></div></div></section>`;
    document.body.appendChild(overlay);
    overlay.addEventListener('click', event => {
      if (event.target === overlay) closeTour(false);
      const button = event.target.closest('[data-tour]');
      if (!button) return;
      const action = button.dataset.tour;
      if (action === 'close' || action === 'skip') closeTour(false);
      if (action === 'back') move(-1);
      if (action === 'next') move(1);
    });
    return overlay;
  }

  function render() {
    const step = steps[index];
    const root = ensureOverlay();
    root.querySelector('#nextTourEyebrow').textContent = step.eyebrow;
    root.querySelector('#nextTourTitle').textContent = step.title;
    root.querySelector('#nextTourBody').textContent = step.body;
    root.querySelector('#nextTourTip').textContent = step.tip;
    root.querySelector('#nextTourCount').textContent = `STEP ${index + 1} OF ${steps.length}`;
    root.querySelector('#nextTourProgressBar').style.width = `${((index + 1) / steps.length) * 100}%`;
    const back = root.querySelector('[data-tour="back"]');
    const next = root.querySelector('[data-tour="next"]');
    back.disabled = index === 0;
    next.textContent = index === steps.length - 1 ? 'Finish tour' : 'Next';
    if (typeof window.setPage === 'function') window.setPage(step.page);
    else location.hash = step.page;
  }

  function startTour() {
    lastFocus = document.activeElement;
    index = 0;
    const root = ensureOverlay();
    root.hidden = false;
    document.body.classList.add('next-tour-open');
    render();
    root.querySelector('[data-tour="next"]').focus();
  }
  function move(delta) {
    if (delta > 0 && index === steps.length - 1) { closeTour(true); return; }
    index = Math.max(0, Math.min(steps.length - 1, index + delta));
    render();
  }
  function closeTour(completed) {
    if (!overlay || overlay.hidden) return;
    overlay.hidden = true;
    document.body.classList.remove('next-tour-open');
    try { localStorage.setItem(KEY, completed ? 'completed' : 'dismissed'); } catch (_) {}
    if (lastFocus?.focus) lastFocus.focus();
  }
  window.NEXTStartTour = startTour;
  document.addEventListener('click', event => {
    if (event.target.closest('#nextTourLaunch,[data-start-tour]')) { event.preventDefault(); startTour(); }
  });
  document.addEventListener('keydown', event => {
    if (!overlay || overlay.hidden) return;
    if (event.key === 'Escape') { event.preventDefault(); closeTour(false); }
    if (event.key === 'ArrowRight') { event.preventDefault(); move(1); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); move(-1); }
    if (event.key === 'Tab') {
      const focusable = [...overlay.querySelectorAll('button:not([disabled])')];
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });
  const autoStart = () => {
    let seen = false;
    try { seen = !!localStorage.getItem(KEY); } catch (_) { seen = true; }
    if (!seen) setTimeout(startTour, 1100);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autoStart, { once: true });
  else autoStart();
})();
