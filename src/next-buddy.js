/* NEXT Buddy (v15.8.0) — an ORIGINAL articulated SVG teaching character.
   Real jointed rig (hips, knees, feet, shoulders, elbows, hands, neck, head,
   eyes, brows, mouth) driven by a requestAnimationFrame pose engine — not a
   static illustration. States: idle, speaking, pointing, thinking,
   encouraging, celebrate, correct. Browser speechSynthesis drives the mouth
   via word-boundary events where supported; unsupported browsers and
   prefers-reduced-motion are handled explicitly. No external assets, no paid
   services, no copied character designs. */
(() => {
  const SVGNS = 'http://www.w3.org/2000/svg';
  function el(name, attrs, parent) {
    const n = document.createElementNS(SVGNS, name);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }

  // Pose = joint angles (degrees) + facial params. Angles: positive rotates
  // clockwise in screen coords (SVG rotate is clockwise for positive values).
  const POSES = {
    idle:      { hipL: 4, kneeL: -6, hipR: -4, kneeR: 6, torsoLean: 0, headTilt: 0, headNod: 0, shL: { sh: 8, el: -12 }, shR: { sh: -8, el: 12 }, brow: 0, eye: 1 },
    speaking:  { hipL: 3, kneeL: -5, hipR: -3, kneeR: 5, torsoLean: 2, headTilt: -2, headNod: 0, shL: { sh: 14, el: -30 }, shR: { sh: -16, el: 26 }, brow: 2, eye: 1 },
    pointing:  { hipL: 4, kneeL: -6, hipR: -4, kneeR: 6, torsoLean: 6, headTilt: -6, headNod: 0, shL: { sh: 8, el: -10 }, shR: { sh: -150, el: -8 }, brow: 4, eye: 1 },
    thinking:  { hipL: 6, kneeL: -8, hipR: -6, kneeR: 8, torsoLean: 4, headTilt: 10, headNod: 0, shL: { sh: 10, el: -10 }, shR: { sh: -55, el: -95 }, brow: -4, eye: 0.75 },
    encouraging:{ hipL: 3, kneeL: -4, hipR: -3, kneeR: 4, torsoLean: -2, headTilt: -3, headNod: 6, shL: { sh: 35, el: -20 }, shR: { sh: -35, el: 20 }, brow: 5, eye: 1 },
    celebrate: { hipL: -14, kneeL: -20, hipR: 14, kneeR: 20, torsoLean: -3, headTilt: -6, headNod: 8, shL: { sh: 120, el: -30 }, shR: { sh: -120, el: 30 }, brow: 6, eye: 1.15 },
    correct:   { hipL: 3, kneeL: -5, hipR: -3, kneeR: 5, torsoLean: 0, headTilt: 0, headNod: 10, shL: { sh: 8, el: -12 }, shR: { sh: -20, el: -60 }, brow: 4, eye: 1 } // right hand to chin/thumbs-up-ish
  };

  class Buddy {
    constructor(container) {
      this.container = container;
      this.state = 'idle';
      this.cur = JSON.parse(JSON.stringify(POSES.idle));
      this.mouthOpen = 0; this.mouthTarget = 0;
      this.t = 0; this.raf = null; this.speaking = false;
      this.motionScale = (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) ? 0.25 : 1;
      this.utterance = null; this.muted = false; this.speechSupported = ('speechSynthesis' in window) && ('SpeechSynthesisUtterance' in window);
      this.build();
      this.loop = this.loop.bind(this);
      this.raf = requestAnimationFrame(this.loop);
      if (window.matchMedia) matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', e => { this.motionScale = e.matches ? 0.25 : 1; });
    }
    build() {
      const svg = el('svg', { viewBox: '0 0 220 300', class: 'buddy-svg', role: 'img', 'aria-label': 'NEXT Buddy, the animated NEXT teaching assistant' }, this.container);
      this.svg = svg;
      // soft shadow
      el('ellipse', { cx: 110, cy: 288, rx: 52, ry: 8, fill: 'rgba(15,23,42,.12)' }, svg);
      this.root = el('g', { class: 'buddy-root' }, svg);          // jump/bob translate
      // legs (behind torso)
      this.legL = el('g', { transform: 'translate(98 190)' }, this.root);
      el('rect', { x: -8, y: -4, width: 16, height: 44, rx: 8, fill: '#2f6fed' }, this.legL);            // thigh
      this.kneeL = el('g', { transform: 'translate(0 40)' }, this.legL);
      el('rect', { x: -7, y: 0, width: 14, height: 38, rx: 7, fill: '#2456c4' }, this.kneeL);           // shin
      el('rect', { x: -10, y: 34, width: 24, height: 10, rx: 5, fill: '#1e293b' }, this.kneeL);           // foot
      this.legR = el('g', { transform: 'translate(122 190)' }, this.root);
      el('rect', { x: -8, y: -4, width: 16, height: 44, rx: 8, fill: '#2f6fed' }, this.legR);
      this.kneeR = el('g', { transform: 'translate(0 40)' }, this.legR);
      el('rect', { x: -7, y: 0, width: 14, height: 38, rx: 7, fill: '#2456c4' }, this.kneeR);
      el('rect', { x: -14, y: 34, width: 24, height: 10, rx: 5, fill: '#1e293b' }, this.kneeR);
      // torso
      this.torso = el('g', { transform: 'translate(110 128)' }, this.root);
      el('rect', { x: -26, y: -12, width: 52, height: 66, rx: 18, fill: '#38bdf8' }, this.torso);
      el('circle', { cx: 0, cy: 18, r: 7, fill: '#fff' }, this.torso); // chest mark
      // arms
      this.armL = el('g', { transform: 'translate(-24 0)' }, this.torso);
      el('rect', { x: -6, y: -4, width: 12, height: 34, rx: 6, fill: '#38bdf8' }, this.armL);
      this.elL = el('g', { transform: 'translate(0 30)' }, this.armL);
      el('rect', { x: -5, y: 0, width: 10, height: 30, rx: 5, fill: '#7dd3fc' }, this.elL);
      this.handL = el('circle', { cx: 0, cy: 34, r: 7, fill: '#fcd9b8' }, this.elL);
      this.armR = el('g', { transform: 'translate(24 0)' }, this.torso);
      el('rect', { x: -6, y: -4, width: 12, height: 34, rx: 6, fill: '#38bdf8' }, this.armR);
      this.elR = el('g', { transform: 'translate(0 30)' }, this.armR);
      el('rect', { x: -5, y: 0, width: 10, height: 30, rx: 5, fill: '#7dd3fc' }, this.elR);
      this.handR = el('circle', { cx: 0, cy: 34, r: 7, fill: '#fcd9b8' }, this.elR);
      // head
      this.head = el('g', { transform: 'translate(0 -34)' }, this.torso);
      el('circle', { cx: 0, cy: -14, r: 26, fill: '#fcd9b8' }, this.head);
      el('path', { d: 'M -26 -20 A 26 26 0 0 1 26 -20 L 26 -26 A 30 20 0 0 0 -26 -26 Z', fill: '#1e293b' }, this.head); // hair
      this.eyeL = el('circle', { cx: -9, cy: -16, r: 3.4, fill: '#0f172a' }, this.head);
      this.eyeR = el('circle', { cx: 9, cy: -16, r: 3.4, fill: '#0f172a' }, this.head);
      this.browL = el('rect', { x: -14, y: -25, width: 10, height: 2.6, rx: 1.3, fill: '#0f172a' }, this.head);
      this.browR = el('rect', { x: 4, y: -25, width: 10, height: 2.6, rx: 1.3, fill: '#0f172a' }, this.head);
      this.mouth = el('path', { d: 'M -8 -6 Q 0 0 8 -6', stroke: '#0f172a', 'stroke-width': 2.6, fill: 'none', 'stroke-linecap': 'round' }, this.head);
      el('circle', { cx: -16, cy: -8, r: 3, fill: 'rgba(244,114,182,.45)' }, this.head);
      el('circle', { cx: 16, cy: -8, r: 3, fill: 'rgba(244,114,182,.45)' }, this.head);
    }
    setState(s) { if (POSES[s]) this.state = s; }
    getState() { return this.state; }
    loop(ts) {
      this.t = (ts || 0) / 1000;
      const target = POSES[this.state] || POSES.idle;
      const k = 0.12; // smoothing
      const c = this.cur, ms = this.motionScale;
      const wob = Math.sin(this.t * 2.2) * 2 * ms;
      const bob = (this.state === 'idle' || this.state === 'speaking' || this.state === 'encouraging') ? wob : 0;
      const jump = this.state === 'celebrate' ? Math.abs(Math.sin(this.t * 5)) * 14 * ms : 0;
      const nod = (this.state === 'correct' || this.state === 'encouraging') ? Math.sin(this.t * 4) * 4 * ms : 0;
      const gesture = (this.state === 'speaking') ? Math.sin(this.t * 7) * 6 * ms : 0;
      const think = this.state === 'thinking' ? Math.sin(this.t * 1.6) * 3 * ms : 0;
      // lerp scalar fields
      const lerp = (a, b) => a + (b - a) * k;
      c.hipL = lerp(c.hipL, target.hipL + bob * 0.4); c.kneeL = lerp(c.kneeL, target.kneeL);
      c.hipR = lerp(c.hipR, target.hipR - bob * 0.4); c.kneeR = lerp(c.kneeR, target.kneeR);
      c.torsoLean = lerp(c.torsoLean, target.torsoLean + bob * 0.6);
      c.headTilt = lerp(c.headTilt, target.headTilt + nod * 0.5 + think);
      c.headNod = lerp(c.headNod, target.headNod + nod);
      c.shL.sh = lerp(c.shL.sh, target.shL.sh + gesture); c.shL.el = lerp(c.shL.el, target.shL.el);
      c.shR.sh = lerp(c.shR.sh, target.shR.sh - gesture); c.shR.el = lerp(c.shR.el, target.shR.el);
      c.brow = lerp(c.brow, target.brow); c.eye = lerp(c.eye, target.eye);
      // mouth: speech-driven target overrides; otherwise state-based
      if (this.speaking) { this.mouthTarget = 0.35 + 0.65 * Math.abs(Math.sin(this.t * 9)) * ms; }
      else this.mouthTarget = (this.state === 'speaking' || this.state === 'encouraging') ? 0.25 : 0;
      this.mouthOpen += (this.mouthTarget - this.mouthOpen) * 0.5;
      this.apply(bob, jump);
      this.raf = requestAnimationFrame(this.loop);
    }
    apply(bob, jump) {
      const c = this.cur;
      this.root.setAttribute('transform', `translate(0 ${-jump + bob * 0.5})`);
      this.legL.setAttribute('transform', `translate(98 190) rotate(${c.hipL})`);
      this.kneeL.setAttribute('transform', `translate(0 40) rotate(${c.kneeL})`);
      this.legR.setAttribute('transform', `translate(122 190) rotate(${c.hipR})`);
      this.kneeR.setAttribute('transform', `translate(0 40) rotate(${c.kneeR})`);
      this.torso.setAttribute('transform', `translate(110 128) rotate(${c.torsoLean})`);
      this.armL.setAttribute('transform', `translate(-24 0) rotate(${c.shL.sh})`);
      this.elL.setAttribute('transform', `translate(0 30) rotate(${c.shL.el})`);
      this.armR.setAttribute('transform', `translate(24 0) rotate(${c.shR.sh})`);
      this.elR.setAttribute('transform', `translate(0 30) rotate(${c.shR.el})`);
      this.head.setAttribute('transform', `translate(0 -34) rotate(${c.headTilt}) translate(0 ${c.headNod * 0.4})`);
      const eo = c.eye; this.eyeL.setAttribute('r', 3.4 * eo); this.eyeR.setAttribute('r', 3.4 * eo);
      this.browL.setAttribute('transform', `translate(0 ${-c.brow})`); this.browR.setAttribute('transform', `translate(0 ${-c.brow})`);
      // mouth: open amount morphs the smile path into an open mouth
      const o = Math.max(0, Math.min(1, this.mouthOpen));
      this.mouth.setAttribute('d', `M -8 -6 Q 0 ${-2 + o * 14} 8 -6`);
      if (o > 0.25) { this.mouth.setAttribute('fill', 'rgba(15,23,42,.85)'); } else { this.mouth.setAttribute('fill', 'none'); }
    }
    // ---- speech (browser TTS, no keys, no paid service) ----
    speak(text, opts = {}) {
      if (!this.speechSupported) return { supported: false, reason: 'Speech synthesis is not supported in this browser.' };
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(String(text || ''));
        u.rate = opts.rate || 0.95; u.pitch = opts.pitch || 1; u.volume = this.muted ? 0 : 1;
        u.onboundary = (ev) => { if (ev && ev.name === 'word') { this.mouthOpen = Math.min(1, this.mouthOpen + 0.5); } };
        u.onstart = () => { this.speaking = true; if (this.state === 'idle') this.setState('speaking'); };
        u.onend = () => { this.speaking = false; this.utterance = null; if (this.state === 'speaking') this.setState('idle'); if (opts.onend) opts.onend(); };
        u.onerror = () => { this.speaking = false; this.utterance = null; if (opts.onerror) opts.onerror(); };
        this.utterance = u;
        window.speechSynthesis.speak(u);
        return { supported: true };
      } catch (e) { return { supported: false, reason: String(e && e.message || e) }; }
    }
    pauseSpeech() { try { if (this.speechSupported) window.speechSynthesis.pause(); } catch (_) {} }
    resumeSpeech() { try { if (this.speechSupported) window.speechSynthesis.resume(); } catch (_) {} }
    stopSpeech() { try { if (this.speechSupported) window.speechSynthesis.cancel(); } catch (_) {} this.speaking = false; this.utterance = null; }
    setMuted(m) { this.muted = !!m; if (this.utterance) this.utterance.volume = this.muted ? 0 : 1; }
    destroy() { try { cancelAnimationFrame(this.raf); } catch (_) {} this.stopSpeech(); }
  }

  const instances = new Map();
  window.NEXT_BUDDY = {
    speechSupported: ('speechSynthesis' in window) && ('SpeechSynthesisUtterance' in window),
    mount(container) {
      if (!container) return null;
      if (instances.has(container)) return instances.get(container);
      const b = new Buddy(container);
      instances.set(container, b);
      return b;
    },
    POSES
  };
})();
