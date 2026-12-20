// QA harness for v15.0.1 — community experience release (10 tasks).
// Static + sandboxed checks against the REAL src/app.js, src/cloud.js and
// src/project-tracking.js. No test here claims real-browser or live-Supabase
// results; those live in QA-REPORT-v15.0.1.md after the Chromium matrix.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let ROOT = path.join(__dirname, '..');
if (!fs.existsSync(path.join(ROOT, 'src', 'app.js'))) ROOT = path.join(__dirname, '..', 'NEXT');
const app = fs.readFileSync(path.join(ROOT, 'src', 'app.js'), 'utf8');
const cloud = fs.readFileSync(path.join(ROOT, 'src', 'cloud.js'), 'utf8');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'src', 'styles.css'), 'utf8');
const proj = fs.readFileSync(path.join(ROOT, 'src', 'project-tracking.js'), 'utf8');

const results = [];
function check(name, ok, detail = '') { results.push([name, !!ok, String(detail).slice(0, 300)]); }

// ---------- T1: adaptive coloured-post tiers (50/280), evaluated in a sandbox ----------
(function t1() {
  const m = app.match(/const postStyleNames=[\s\S]*?postPhotoInput\?\.addEventListener\('change',[\s\S]*?\}\);/);
  check('T1: composer style block present (swatches + counter + notice + photo rule)', !!m, m ? 'bytes ' + m[0].length : 'not found');
  if (!m) return;
  const g = {
    console, JSON, Object, Array, String, Number, Math, Date, RegExp, Error,
    document: { querySelector: () => null, querySelectorAll: () => [] },
    content: { querySelectorAll: () => [] },
  };
  g.window = g;
  const sandbox = vm.createContext(g);
  // Provide the DOM stubs the block expects
  const els = {
    '#communityPostForm [name=backgroundStyle]': { value: 'sunset' },
    '#communityPostPreview': { dataset: {}, innerHTML: '' },
    '#communityPostText': { value: '', addEventListener() {} },
    '#communityPostCounter': { textContent: '' },
    '#communityPostStyleNotice': { hidden: true, textContent: '' },
    '#communityPostPhotos': { files: [], addEventListener() {} },
  };
  g.document.querySelector = sel => els[sel] || null;
  g.$ = sel => els[sel] || null;
  g.escapeHtml = s => String(s);
  vm.runInContext(m[0], sandbox);
  const text = els['#communityPostText'], style = els['#communityPostForm [name=backgroundStyle]'];
  const notice = els['#communityPostStyleNotice'], counter = els['#communityPostCounter'];
  // exactly 50 chars: stays coloured at medium size
  text.value = 'x'.repeat(50);
  vm.runInContext('updateTextPostPreview()', sandbox);
  check('T1: exactly 50 chars keeps the coloured background', style.value === 'sunset', 'style=' + style.value);
  check('T1: counter shows 50 / 600 characters', counter.textContent === '50 / 600 characters', counter.textContent);
  check('T1: 50 chars shows medium-length guidance', /Medium-length post \(50 characters\)/.test(notice.textContent), notice.textContent);
  // 280 chars: auto-switch to plain, full text kept (never truncated)
  text.value = 'y'.repeat(280);
  vm.runInContext('updateTextPostPreview()', sandbox);
  check('T1: 280 chars auto-switches background to plain', style.value === 'plain', 'style=' + style.value);
  check('T1: 280-char notice clearly says the post becomes plain text and nothing is removed', /plain text/.test(notice.textContent) && /nothing is removed/i.test(notice.textContent), notice.textContent);
  check('T1: text is never truncated (textarea value untouched, maxlength stays 600)', text.value.length === 280 && /maxlength="600"/.test(app));
  // editing back under 50 with plain selected stays plain (user choice), coloured selectable again
  text.value = 'z'.repeat(40);
  vm.runInContext('updateTextPostPreview()', sandbox);
  check('T1: back under 50 the style stays plain (user-controlled) with an accurate counter', style.value === 'plain' && counter.textContent === '40 / 600 characters', counter.textContent);
})();

// ---------- T1/T2: submit path caps background but keeps the whole message ----------
(function t1submit() {
  check('T1 submit: 280+ switches background_style to plain while message is sent whole',
    /backgroundStyle!=='plain'&&message\.length>=LONG_AT\)\{backgroundStyle='plain'/.test(app) && /createCommunityPost\(\{message,/.test(app));
  check('T2: feedCard renders coloured art only for text-only posts; image posts get a plain caption',
    /bg!=="plain"&&!media\.length/.test(app) && /media\.length&&message\?`<div class="feed-text feed-caption/.test(app));
  check('T2: caption keeps line breaks (CSS pre-wrap on .feed-caption)', /\.feed-caption\{[^}]*white-space:pre-wrap/.test(css));
})();

// ---------- T3/T4: auth-first join + RSVP ----------
(function t34() {
  const join = app.match(/async function performGroupToggle\(groupId\)\{[\s\S]*?\n\}/);
  check('T3: performGroupToggle exists and checks currentUser before opening auth', !!join && join[0].indexOf('currentUser()') < join[0].indexOf('NEXT_OPEN_AUTH'), join ? '' : 'missing');
  check('T3: signed-out path stores __nextPendingGroup and replays after next-auth-changed',
    /__nextPendingGroup=groupId/.test(app) && /window\.addEventListener\("next-auth-changed",async event=>\{[\s\S]*?__nextPendingGroup/.test(app));
  check('T3: toggle handler disables the button while saving and re-renders immediately (no reload)',
    /b\.disabled=true;b\.textContent='Saving…'/.test(app) && /const result=await performGroupToggle\(id\);[\s\S]*?render\(\);/.test(app));
  const rsvp = app.match(/async function performRsvp\(eventId,response\)\{[\s\S]*?\n\}/);
  check('T4: performRsvp exists, auth-first, upsert via setCommunityRsvp', !!rsvp && /currentUser\(\)/.test(rsvp[0]) && /setCommunityRsvp\(eventId,response\)/.test(rsvp[0]));
  check('T4: cloud setCommunityRsvp upserts on (event_id,user_id) — no duplicate RSVP rows', /upsert\(\{ event_id: eventId, user_id: user\.id, response \}, \{ onConflict: 'event_id,user_id' \}\)/.test(cloud));
  check('T4: RSVP select shows a saving indicator, disables during save, rolls back on error, event page stays',
    /label\.textContent='Saving your response…'/.test(app) && /el\.disabled=true/.test(app) && /el\.value=prev/.test(app));
  check('T4: sample events keep demo disclaimers', /Event details are illustrative only\. NEXT has not verified organisers, venues or attendance\./.test(app) && /A sample event card/.test(app));
})();

// ---------- T5: page/scroll persistence ----------
(function t5() {
  check('T5: per-page scroll map + passive scroll listener + pagehide sessionStorage snapshot + restore in render',
    ['window.__nextScrollPositions', 'window.addEventListener("scroll"', 'sessionStorage.setItem("next.scroll"', 'window.addEventListener("pagehide"', 'window.__nextScrollPositions[state.page]=window.scrollY'].every(s => app.includes(s)));
})();

// ---------- T6: upload progress ----------
(function t6() {
  check('T6: both upload paths (report evidence + post media) pass onUploadProgress', (cloud.match(/onUploadProgress:/g) || []).length === 2);
  check('T6: progress callback computes percent only when total is known (honest indeterminate otherwise)',
    /evt && evt\.total \? Math\.round\(\(evt\.loaded \/ evt\.total\) \* 100\) : null/.test(cloud));
  check('T6: composer blocks duplicate submits, shows uploading state, success only after backend returns',
    /if\(submitBtn&&submitBtn\.disabled\)return;/.test(app) && /Uploading photos…/.test(app) && /form\.reset\(\)/.test(app));
  check('T6: failure keeps the post, offers a no-reload retry button', /data-retry-upload/.test(app) && /__nextRetryBound/.test(app));
  check('T6: report form shows upload progress on the submit button and never reloads', /Uploading evidence…/.test(app) && /submitButton\.textContent=`Uploading evidence…/.test(app));
})();

// ---------- T7: comments ----------
(function t7() {
  check('T7: Discussion heading + count + card list + full-width labelled textarea with required placeholder',
    ['<h4>Discussion</h4>', 'feed-comments-count', 'feed-comment-input', 'feed-comment-label', 'Share evidence, ideas or questions...'].every(s => app.includes(s)));
  check('T7: async submit with busy-flag dedupe, loading state, error keeps the draft (no re-render on error)',
    /f\.dataset\.busy/.test(app) && /btn\.textContent="Posting…"/.test(app) && /Your comment was not cleared/.test(app));
  check('T7: anonymous option present but disabled with an honest accountability note (0024 has no is_anonymous column)',
    /feed-comment-anon/.test(app) && /name="anonymous" disabled/.test(app) && /Comments always store an author for accountability/.test(app));
  check('T7: 0025 column-level UPDATE restriction intact (editPostComment updates only body + updated_at)',
    /\.update\(\{ body: clean, updated_at: new Date\(\)\.toISOString\(\) \}\)/.test(cloud));
})();

// ---------- T8: projects ----------
(function t8() {
  check('T8: projectCard uses a dl meta grid (location/reference/updates/last updated) + progress only when recorded',
    /<dl class="proj-meta">/.test(proj) && /hasProgress/.test(proj) && /No progress percentage recorded yet/.test(proj));
  check('T8: detail page shows category/status/dates/source honestly and refuses to invent org/budget',
    /Responsible organisation, budget and official timelines are shown only when a verified source supplies them/.test(proj));
  check('T8: status pill retained (visually distinct) and responsive CSS present',
    /statusPill\(p\.status\)/.test(proj) && /@media \(max-width:640px\)/.test(css));
})();

// ---------- T9: incidents nav removed, everything else kept ----------
(function t9() {
  check('T9: no Incidents nav button in the shell', !/data-page="incidents"/.test(html));
  check('T9: role access lists no longer include the incidents page', !/\["overview"[^\]]*"incidents"/.test(app));
  check('T9 v16.2.5: migration-0028 incidents module not loaded; legacy map + report tracking nav retained',
    !html.includes("'./src/incidents.js'") && /data-page="map"/.test(html) && /data-page="tracking"/.test(html));
  check('T9: migration 0028 file still present and pinned (no DB/table change)',
    fs.existsSync(path.join(ROOT, 'supabase', 'migrations', '0028_next_incidents.sql')));
})();

// ---------- T10: interactive map ----------
(function t10() {
  check('T10: Leaflet loader + #nextMap + OSM tiles + tileerror status + geolocation button with denied fallback',
    ['function loadLeaflet()', 'id="nextMap"', "tile.openstreetmap.org/{z}/{x}/{y}.png", "'tileerror'", 'navigator.geolocation.getCurrentPosition', 'Location unavailable'].every(s => app.includes(s)));
  check('T10: static OSM fallback when the library/tiles cannot load (no fabricated markers)', /function nextMapFallback\(\)/.test(app) && /export\/embed\.html\?bbox=2\.85/.test(app));
  check('T10: markers only for privacy==="exact" reports with valid coords (private/approximate never plotted)',
    /r\.privacy!=='exact'||!r\.coords/.test(app) && /Math\.abs\(lat\)>90/.test(app));
  check('T10: marker popup links to report details (delegated handler for dynamically-created popup DOM)',
    /\.leaflet-popup \[data-open-report\]/.test(app));
  check('T10: keyboard/ARIA support on the map container', /role="application"/.test(app) && /aria-label="Interactive map/.test(app));
})();

// ---------- v15.0.1 regression fixes found during browser testing ----------
(function fixes() {
  check('fix: delegated feed click handler registered ONCE (comment-section toggle no longer parity-dependent)',
    /if\(!window\.__nextFeedDelegated\)\{window\.__nextFeedDelegated=true;document\.addEventListener\("click"/.test(app));
  check('v16.2.5: unavailable linked-incident lookup is removed while report tracking remains',
    !app.includes('trackingIncidentLink') && !app.includes('fillTrackingIncidentLink') && /data-page="tracking"/.test(html));
  check('fix: marker popup opens report details via delegated .leaflet-popup handler with retry-safe fill',
    /\.leaflet-popup \[data-open-report\]/.test(app) && /setPage\('tracking'\)/.test(app));
})();

// ---------- standing pins ----------
(function pins() {
  const sha = f => require('crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  check('pins: backend-config.js sha256 unchanged', sha(path.join(ROOT, 'src', 'backend-config.js')) === '97989ea5966b5810b15c6ae63f3a5bd2e0af7a22bf02532296ccbe56534946d1');
  check('pins: migration 0028 sha256 unchanged', sha(path.join(ROOT, 'supabase', 'migrations', '0028_next_incidents.sql')) === '6e41072b1cf33aa1da4c0213d531e0d8659b96667c15286197cad2015d9d05a8');
  const migs = fs.readdirSync(path.join(ROOT, 'supabase', 'migrations')).filter(f => f.endsWith('.sql'));
  const nums = new Set(migs.map(m => parseInt(m.slice(0, 4), 10)));
  const missing = [...Array(29)].map((_, i) => i + 1).filter(n => !nums.has(n));
  check('pins: migration files cover 0001–0030 (31 files: 0010/0014 have two parts each; 0012 is diagnostics, not a migration)', migs.length === 31 && Math.min(...nums) === 1 && Math.max(...nums) === 30 && missing.join(',') === '12' && fs.existsSync(path.join(ROOT, 'supabase', 'diagnostics', '0012_read_only_rls_audit.sql')), migs.length + ' files, missing numbers: ' + (missing.join(',') || 'none'));
})();

function finish() {
  const pass = results.filter(r => r[1]).length;
  console.log(`V15.0.1 COMMUNITY SMOKE: ${pass}/${results.length} PASS`);
  for (const [n, ok, d] of results) if (!ok) console.log('FAIL:', n, '—', d);
  process.exitCode = pass === results.length ? 0 : 1;
}
finish();
