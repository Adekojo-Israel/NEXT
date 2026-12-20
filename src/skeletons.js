/* NEXT v16.1.0 — skeleton loading helper (window.NEXTSkel).
   Skeletons resemble the final layout, animate subtly (disabled under
   prefers-reduced-motion), are always removed when content is ready, and are
   never a substitute for real data: callers replace them with content, an
   empty state, or an error+retry state. */
window.NEXTSkel = (() => {
  const kinds = {
    list: n => Array.from({ length: n }, () =>
      '<div class="skel skel-row"><span class="skel skel-avatar" aria-hidden="true"></span><div class="skel-lines"><span class="skel skel-line w-35"></span><span class="skel skel-line w-80"></span><span class="skel skel-line w-55"></span></div></div>').join(''),
    cards: n => Array.from({ length: n }, () =>
      '<div class="skel skel-card"><span class="skel skel-line w-60"></span><span class="skel skel-line w-90"></span><span class="skel skel-line w-40"></span><span class="skel skel-btn"></span></div>').join(''),
    table: n => Array.from({ length: n }, () =>
      '<div class="skel skel-row"><div class="skel-lines"><span class="skel skel-line w-25"></span><span class="skel skel-line w-70"></span><span class="skel skel-line w-45"></span></div><span class="skel skel-chip"></span></div>').join(''),
    text: n => Array.from({ length: n }, (_, i) =>
      `<span class="skel skel-line ${['w-90', 'w-80', 'w-95', 'w-60', 'w-70', 'w-50'][i % 6]}"></span>`).join('')
  };

  function el(target) { return typeof target === 'string' ? document.querySelector(target) : target; }

  // Replaces the element's content with a skeleton; returns the element.
  function show(target, kind, n) {
    const node = el(target);
    if (!node) return null;
    node.setAttribute('aria-busy', 'true');
    node.innerHTML = `<div class="skel-wrap" role="status" aria-label="Loading content">${(kinds[kind] || kinds.list)(n || 4)}</div>`;
    return node;
  }

  // Puts real content in place of the skeleton (or restores nothing if none).
  function done(target, html) {
    const node = el(target);
    if (!node) return;
    node.removeAttribute('aria-busy');
    if (html != null) node.innerHTML = html;
  }

  // Error + retry state — skeletons must never spin forever on failure.
  function fail(target, message, onRetry) {
    const node = el(target);
    if (!node) return;
    node.removeAttribute('aria-busy');
    node.innerHTML = `<div class="skel-error" role="alert"><p>${String(message || 'Could not load this content.').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</p>${onRetry ? '<button class="btn secondary" type="button" data-skel-retry>Try again</button>' : ''}</div>`;
    if (onRetry) node.querySelector('[data-skel-retry]')?.addEventListener('click', onRetry);
  }

  return { kinds, show, done, fail };
})();
