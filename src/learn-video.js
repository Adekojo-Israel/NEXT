/* NEXT video learning (v15.8.0) — curated, VERIFIED YouTube catalogue only.
   Every entry was verified before inclusion: watch page is Public, the video
   answers YouTube oEmbed with HTTP 200 (exists + embedding permitted), and the
   segment timestamps come from the creator's own chapter list in the video
   description (or the full video length where the creator gave no chapters).
   Embedding uses the documented YouTube IFrame API + start/end parameters on
   youtube-nocookie. No transcripts are scraped, no video IDs are invented.
   AI segment selection goes through the EXISTING authenticated next-ai Edge
   Function with strict validation; on any failure a clearly-labelled
   deterministic recommendation from this catalogue is used instead. */
(() => {
  // Verified 2026-12-18: oEmbed 200 + public watch page + creator chapters.
  const CATALOGUE = [
    {
      id: '3TklZi6MeJ4', subject: 'Mathematics', title: 'Fractions (basic introduction with visuals)',
      author: 'The Organic Chemistry Tutor', durationSec: 359, watchUrl: 'https://www.youtube.com/watch?v=3TklZi6MeJ4',
      topics: ['fraction', 'fractions', 'equivalent fractions', 'fractions to percentages', 'percent'],
      segments: [{ label: 'Whole video: what a fraction is, with visual examples (0:00–5:59)', start: 0, end: 359 }],
      verified: 'oEmbed HTTP 200; watch page Public; creator description + transcript fetched 2026-12-18'
    },
    {
      id: 'Be-dJqMXUUk', subject: 'Mathematics', title: 'Percent of a Number — how to calculate percents',
      author: 'Miacademy & MiaPrep Learning Channel (K-12)', durationSec: 405, watchUrl: 'https://www.youtube.com/watch?v=Be-dJqMXUUk',
      topics: ['percent', 'percentage', 'percentages of quantities', 'fractions to percentages', 'money', 'discount'],
      segments: [{ label: 'Whole video: calculating a percentage of a number (0:00–6:45)', start: 0, end: 405 }],
      verified: 'oEmbed HTTP 200; watch page Public; creator description + transcript fetched 2026-12-18'
    },
    {
      id: 'kHgZb_IKwlM', subject: 'English', title: 'PARTS OF SPEECH — simple definitions with examples',
      author: 'English Learning Hub', durationSec: 283, watchUrl: 'https://www.youtube.com/watch?v=kHgZb_IKwlM',
      topics: ['parts of speech', 'noun', 'nouns', 'verb', 'verbs', 'adjective', 'grammar', 'sentence', 'punctuation'],
      segments: [
        { label: 'What parts of speech are (0:19–0:31)', start: 19, end: 31 },
        { label: 'Nouns (0:31–1:05)', start: 31, end: 65 },
        { label: 'Verbs (1:28–1:51)', start: 88, end: 111 },
        { label: 'Full overview of all 8 parts of speech (4:43 video)', start: 0, end: 283 }
      ],
      verified: 'oEmbed HTTP 200; watch page Public; CREATOR CHAPTERS in description (00:19 definition, 00:31 Noun, 01:28 Verb …) fetched 2026-12-18'
    },
    {
      id: 'sQK3Yr4Sc_k', subject: 'Basic Science', title: 'Photosynthesis: Crash Course Biology #8',
      author: 'CrashCourse (CC-licensed)', durationSec: 795, watchUrl: 'https://www.youtube.com/watch?v=sQK3Yr4Sc_k',
      topics: ['photosynthesis', 'plants', 'chloroplasts', 'energy', 'food chains', 'ecosystems', 'water cycle'],
      segments: [
        { label: 'Intro + what photosynthesis needs: water, CO₂, sunlight, chloroplasts (0:00–2:37)', start: 0, end: 157 },
        { label: 'The light-dependent reactions (2:42–7:55)', start: 162, end: 475 }
      ],
      verified: 'oEmbed HTTP 200; watch page Public; CREATOR CHAPTERS in description (1:16 Water, 1:32 Carbon Dioxide, 1:43 Sunlight, 1:57 Chloroplasts, 2:42 Light Reaction …) fetched 2026-12-18'
    }
  ];

  function norm(s) { return String(s || '').toLowerCase(); }
  function matchVideo(subject, topic) {
    const t = norm(topic);
    const subj = norm(subject);
    const byTopic = CATALOGUE.filter(v => v.topics.some(k => t.includes(k) || k.includes(t)));
    const pool = byTopic.length ? byTopic : CATALOGUE.filter(v => norm(v.subject).includes(subj) || subj.includes(norm(v.subject)));
    return (pool.length ? pool : CATALOGUE)[0];
  }

  // AI segment selection via the EXISTING authenticated edge function; strict
  // validation; deterministic labelled fallback on any failure.
  async function aiPickSegment(subject, topic, level) {
    const cand = matchVideo(subject, topic);
    const list = cand.segments.map((s, i) => ({ index: i, label: s.label, start: s.start, end: s.end }));
    const prompt = [
      'You are choosing ONE video segment for a NEXT Learn learner.',
      'Subject: ' + subject + '. Topic: ' + (topic || 'general') + '. Learner level: ' + (level || 'unspecified') + '.',
      'Video: "' + cand.title + '" by ' + cand.author + ' (YouTube ID ' + cand.id + ', length ' + cand.durationSec + 's, verified embeddable).',
      'Verified segments (creator-provided chapters): ' + JSON.stringify(list),
      'Pick the single most relevant segment index for this topic and level. Reply ONLY JSON: {"index":0,"why":"one sentence"}'
    ].join('\n');
    const fallback = (reason) => ({ source: 'deterministic', reason, entry: cand, segment: cand.segments[0] });
    try {
      const client = window.NEXT_SUPABASE_CLIENT;
      if (!client || !client.functions) return fallback('NEXT AI not available in this session');
      let user = null;
      try { user = window.NEXT_CURRENT_USER !== undefined ? window.NEXT_CURRENT_USER : await client.auth.getSession().then(r => r.data && r.data.session && r.data.session.user).catch(() => null); } catch (_) {}
      if (!user) return fallback('signed out — using the deterministic verified recommendation');
      const { data, error } = await client.functions.invoke('next-ai', { body: { message: prompt, history: [], memoryEnabled: false, personalisationEnabled: false } });
      if (error) return fallback('NEXT AI could not be reached');
      let obj = null; const txt = String((data && data.reply) || '');
      const s = txt.indexOf('{'), e = txt.lastIndexOf('}');
      if (s >= 0 && e > s) { try { obj = JSON.parse(txt.slice(s, e + 1)); } catch (_) {} }
      if (!obj || !Number.isInteger(obj.index) || obj.index < 0 || obj.index >= list.length || typeof obj.why !== 'string' || !obj.why.trim()) return fallback('AI response failed validation');
      const seg = cand.segments[obj.index];
      return { source: 'ai', reason: obj.why.slice(0, 200), entry: cand, segment: seg };
    } catch (err) { return fallback(err && err.message ? err.message : 'AI selection failed'); }
  }

  function embedUrl(id, start, end) {
    let u = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id) + '?rel=0&modestbranding=1&start=' + Math.max(0, Math.floor(start || 0));
    if (end && end > start) u += '&end=' + Math.floor(end);
    return u;
  }

  // Mounts a player with segment-end detection via the YT IFrame API when
  // available; otherwise a plain iframe with an explicit "segment ends at …"
  // note. Returns a handle with stop().
  function mountPlayer(container, entry, segment, opts = {}) {
    const box = document.createElement('div');
    box.className = 'next-video-player';
    const end = segment && segment.end ? segment.end : entry.durationSec;
    const start = segment && segment.start ? segment.start : 0;
    const url = embedUrl(entry.id, start, end);
    box.innerHTML = `
      <div class="next-video-head">
        <div><strong>${escapeHtml(entry.title)}</strong><small>${escapeHtml(entry.author)} · verified embeddable YouTube video</small></div>
        <button type="button" class="btn ghost next-video-close" aria-label="Close video">✕</button>
      </div>
      <p class="field-help">Segment: ${escapeHtml((segment && segment.label) || 'whole video')} · starts at ${fmt(start)}${end ? ' · segment ends at ' + fmt(end) : ''}. ${opts.reason ? 'Why: ' + escapeHtml(opts.reason) + '. ' : ''}${opts.source === 'ai' ? 'Chosen by NEXT AI.' : 'Deterministic verified recommendation (AI unavailable/failed) — not AI-chosen.'}</p>
      <div class="next-video-frame-wrap"><iframe class="next-video-frame" src="${url}" title="${escapeHtml(entry.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; allowfullscreen" allowfullscreen></iframe></div>
      <div class="toolbar next-video-controls">
        <button type="button" class="btn ghost" data-act="open-yt">Open on YouTube ↗</button>
        <button type="button" class="btn ghost" data-act="back">← Back to lesson</button>
        <span class="field-help" role="status">${opts.segmentNote || ''}</span>
      </div>`;
    container.innerHTML = ''; container.appendChild(box);
    let player = null; let poll = null; let ended = false;
    const statusEl = box.querySelector('[role=status]');
    function setStatus(t) { if (statusEl) statusEl.textContent = t; }
    function onState(ev) {
      // YT.PlayerState.ENDED === 0; also pause when we reach segment end
      if (ev.data === 0) { ended = true; setStatus('Segment finished — great watching! You can replay or go back to the lesson.'); }
    }
    function tick() {
      try {
        if (!player || typeof player.getCurrentTime !== 'function') return;
        const t = player.getCurrentTime();
        if (end && t >= end - 0.4 && player.getPlayerState && player.getPlayerState() === 1) {
          player.pauseVideo(); ended = true;
          setStatus('Reached the end of the relevant segment (' + fmt(end) + '). Continue on YouTube if you like, or go back to the lesson.');
        }
      } catch (_) {}
    }
    if (window.YT && window.YT.Player) {
      try {
        player = new window.YT.Player(box.querySelector('iframe'), { events: { onStateChange: onState, onReady: () => { setStatus('Playing from ' + fmt(start) + (end ? ' to ' + fmt(end) : '') + '.'); poll = setInterval(tick, 500); } } });
      } catch (_) { player = null; }
    } else if (window.YT && window.YT.IframeAPIReady === undefined) {
      // load the API once
      const tag = document.createElement('script'); tag.src = 'https://www.youtube.com/iframe_api';
      window.onYouTubeIframeAPIReady = window.onYouTubeIframeAPIReady || function () {};
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = function () { try { prev(); } catch (_) {} try { player = new window.YT.Player(box.querySelector('iframe'), { events: { onStateChange: onState, onReady: () => { setStatus('Playing from ' + fmt(start) + '.'); poll = setInterval(tick, 500); } } }); } catch (_) {} };
      tag.onerror = () => setStatus('Video API blocked — using the plain embedded player. The segment still starts at ' + fmt(start) + ' via the start parameter.');
      document.head.appendChild(tag);
      setStatus('Loading player… segment will start at ' + fmt(start) + (end ? ' and the segment ends at ' + fmt(end) : '') + '.');
    }
    if (!player) setStatus('Embedded player in use; the URL start parameter begins playback at ' + fmt(start) + (end ? '. Segment ends at ' + fmt(end) : '') + '.');
    box.querySelector('[data-act=open-yt]').addEventListener('click', () => window.open(entry.watchUrl + (start ? '&t=' + Math.floor(start) + 's' : ''), '_blank', 'noopener'));
    box.querySelector('[data-act=back]').addEventListener('click', () => { if (opts.onBack) opts.onBack(); });
    box.querySelector('.next-video-close').addEventListener('click', () => { handle.stop(); if (opts.onBack) opts.onBack(); });
    const handle = { stop() { try { if (poll) clearInterval(poll); } catch (_) {} try { if (player && player.stopVideo) player.stopVideo(); } catch (_) {} try { box.remove(); } catch (_) {} }, entry, segment };
    return handle;
  }
  function fmt(s) { s = Math.floor(s || 0); const m = Math.floor(s / 60), r = s % 60; return m + ':' + String(r).padStart(2, '0'); }
  function escapeHtml(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  window.NEXT_VIDEO = { CATALOGUE, matchVideo, aiPickSegment, mountPlayer, embedUrl, fmt };
})();
