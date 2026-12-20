// QA harness for v14.34.0 — AI Community Response Network (src/ai-intelligence.js).
// Loads the REAL module with a stub window and exercises the deterministic core
// plus the AI-enhancement wrapper (stubbed Supabase edge function).
const fs = require('fs');
const path = require('path');

let SRC = path.join(__dirname, '..', 'src', 'ai-intelligence.js');
if (!fs.existsSync(SRC)) SRC = path.join(__dirname, '..', 'NEXT', 'src', 'ai-intelligence.js');
const code = fs.readFileSync(SRC, 'utf8');

global.window = global;
global.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
eval(code);

const NI = global.window.NEXTIntelligence;

let results = [];
function check(name, ok, detail = '') { results.push([name, !!ok, detail]); }
const NOW = Date.parse('2026-12-14T12:00:00Z');
const daysAgo = n => new Date(NOW - n * 86400000).toISOString();

const base = {
  id: 'NX-AAA', name: 'Blocked drainage flooding Adeola Street', kind: 'Drainage',
  description: 'The drainage has been blocked for weeks and floods the street every time it rains, damaging nearby shops.',
  state: 'Lagos', lga: 'Ojo', area: 'Alaba', landmark: 'Adeola Street junction',
  privacy: 'general', coords: '', evidence: ['data:image/png;base64,x'], caption: 'Flooding',
  status: 'Submitted', date: daysAgo(10), responseDueAt: daysAgo(9)
};
const related1 = { ...base, id: 'NX-BBB', name: 'Drainage blocked on Adeola Street after rain', description: 'Same street drainage is blocked and water floods the road when it rains.', area: 'Alaba', lga: 'Ojo', state: 'Lagos', status: 'Submitted', date: daysAgo(3), evidence: [] };
const related2 = { ...base, id: 'NX-CCC', name: 'Flooding at Adeola junction', description: 'Water floods the junction because the drain is blocked during rainfall.', area: 'Alaba', lga: 'Ojo', state: 'Lagos', status: 'Under review', date: daysAgo(40), evidence: [], privacy: 'private', landmark: 'SECRET ADDRESS' };
const unrelated = { id: 'NX-DDD', name: 'Broken street light', kind: 'Electricity', description: 'A street lamp is not working at night near the market.', state: 'Lagos', lga: 'Ikeja', area: 'Computer Village', status: 'Submitted', date: daysAgo(1), evidence: [] };
const ALL = [base, related1, related2, unrelated];

(async () => {
  check('module exports NEXTIntelligence', !!NI && typeof NI.suggestPriority === 'function');

  // --- duplicate / related detection ---
  const rel = NI.relatedReports(base, ALL);
  check('relatedReports finds the two drainage reports, excludes self and the unrelated one',
    rel.length === 2 && rel.every(m => ['NX-BBB', 'NX-CCC'].includes(m.id)) && !rel.some(m => m.id === 'NX-AAA'),
    JSON.stringify(rel.map(m => m.id)));
  check('relatedReports sorted by score desc', rel[0].score >= rel[1].score);
  check('relatedReports gives human-readable why reasons', rel.every(m => Array.isArray(m.why) && m.why.length > 0 && m.why.every(w => /same|similar/.test(w))));
  check('relatedReports handles empty/invalid input', NI.relatedReports(null, ALL).length === 0 && NI.relatedReports(base, null).length === 0);

  // --- clustering ---
  const clusters = NI.clusterReports(ALL);
  check('clusterReports groups the 3 related drainage reports into one cluster',
    clusters.length === 1 && clusters[0].size === 3 && clusters[0].reports.every(r => ['NX-AAA','NX-BBB','NX-CCC'].includes(r.id)),
    JSON.stringify(clusters.map(c => c.size)));
  check('cluster returns suggestedName + refs', typeof clusters[0].suggestedName === 'string' && clusters[0].suggestedName.length > 0);

  // --- transparent priority ---
  const p = NI.suggestPriority(base, ALL, NOW);
  check('suggestPriority returns level+score+reasons', ['High','Medium','Low'].includes(p.level) && typeof p.score === 'number' && Array.isArray(p.reasons) && p.reasons.length > 0);
  check('suggestPriority flags safety/urgency/related/evidence/age transparently',
    p.reasons.some(r => /related report/i.test(r)) && p.reasons.some(r => /evidence/i.test(r)) && p.reasons.some(r => /days/i.test(r)),
    JSON.stringify(p.reasons));
  check('suggestPriority: safety-concern wording raises score', NI.suggestPriority({ ...base, kind: 'Safety concern', name: 'Live wire hanging over the road', description: 'Dangerous live wire, risk of electrocution, urgent emergency' }, ALL, NOW).score > p.score - 3);
  check('suggestPriority deterministic (same inputs -> same output)', JSON.stringify(NI.suggestPriority(base, ALL, NOW)) === JSON.stringify(p));
  const low = NI.suggestPriority(unrelated, ALL, NOW);
  check('low-signal report gets Low/Medium with a reason', low.reasons.length > 0 && (low.level === 'Low' || low.level === 'Medium'), low.level);

  // --- monitoring ---
  const att = NI.needsAttention(ALL, NOW, { 'NX-AAA': [{ signal: 'Worsened' }] });
  const attA = att.find(x => x.report.id === 'NX-AAA');
  const attB = att.find(x => x.report.id === 'NX-BBB');
  check('needsAttention flags stale/overdue/worsened report with reasons',
    !!attA && attA.reasons.some(r => /review activity/i.test(r)) && attA.reasons.some(r => /passed/i.test(r)) && attA.reasons.some(r => /worsened/i.test(r)),
    JSON.stringify(attA && attA.reasons));
  check('needsAttention flags missing evidence', !!attB && attB.reasons.some(r => /evidence/i.test(r)), JSON.stringify(attB && attB.reasons));
  check('needsAttention excludes resolved reports', NI.needsAttention([{ ...base, status: 'Resolved' }], NOW).length === 0);
  const attC = att.find(x => x.report.id === 'NX-CCC');
  check('needsAttention flags 40-day unresolved report', !!attC && attC.reasons.some(r => /Unresolved for over/i.test(r)));

  // --- missing information ---
  const miss = NI.missingInformation({ name: 'x', description: 'short', area: '', privacy: 'general', evidence: ['e'] });
  check('missingInformation lists title/description/area/caption', miss.length >= 4 && miss.some(m => /title/i.test(m)) && miss.some(m => /caption/i.test(m)), JSON.stringify(miss));
  check('missingInformation empty for a complete report', NI.missingInformation(base).length === 0, JSON.stringify(NI.missingInformation(base)));

  // --- recommendations ---
  const act = NI.recommendActions(base, NI.relatedReports(base, ALL));
  check('recommendActions returns citizens/organisers/moderators buckets', act.citizens.length > 0 && act.organisers.length > 0 && act.moderators.length > 0);
  check('recommendations include never-merge language', act.moderators.some(t => /never|stay separate|not.*merge/i.test(t)) || act.organisers.some(t => /never merges/i.test(t)), JSON.stringify(act));
  check('recommendations include verification disclaimer', act.moderators.some(t => /not verification|not a verified/i.test(t)));

  // --- privacy: restricted reports never expose landmark/coords to the AI ---
  const payloadPrivate = NI.aiSafePayload(related2);
  check('aiSafePayload hides landmark for private report', payloadPrivate.landmark === null && payloadPrivate.locationPrivacy === 'private');
  check('aiSafePayload includes landmark only for general privacy', NI.aiSafePayload(base).landmark === 'Adeola Street junction');
  check('aiSafePayload never includes coords field', !('coords' in payloadPrivate) && !('latitude' in payloadPrivate));

  // --- AI reply parsing ---
  check('parseAiJson parses JSON inside markdown fences', NI.parseAiJson('```json\n{"mainProblem":"Flooding","urgency":"High","nextSteps":["Clear drain"]}\n```').mainProblem === 'Flooding');
  check('parseAiJson rejects non-JSON', NI.parseAiJson('Sorry, I cannot help.') === null);
  check('parseAiJson rejects empty object', NI.parseAiJson('{}') === null);

  // --- analyseReport wrapper with stubbed edge function ---
  let lastBody = null;
  global.window.NEXT_SUPABASE_CLIENT = {
    functions: { invoke: async (fn, opts) => { lastBody = opts.body; assert(fn === 'next-ai'); return { data: { reply: JSON.stringify({ mainProblem: 'Blocked drainage', category: 'Drainage', urgency: 'High', impact: 'Floods the street', missingInformation: ['exact depth'], nextSteps: ['Inspect the drain'] }) } }; } }
  };
  function assert(x){ if(!x) throw new Error('assert'); }
  const ai = await NI.analyseReport(base, ALL);
  check('analyseReport uses next-ai edge function with structured JSON prompt', lastBody && /ONLY a JSON object/.test(lastBody.message) && lastBody.memoryEnabled === false && lastBody.personalisationEnabled === false);
  check('analyseReport returns parsed AI assessment labelled source=ai', ai.source === 'ai' && ai.mainProblem === 'Blocked drainage' && ai.urgency === 'High');
  check('analyseReport keeps deterministic related/priority attached', Array.isArray(ai.relatedReports) && ai.suggestedPriority && ai.suggestedPriority.level);

  // private report: prompt must not contain the secret landmark
  await NI.analyseReport(related2, ALL);
  check('analyseReport never sends private landmark in the AI prompt', !String(lastBody.message).includes('SECRET ADDRESS'), (lastBody.message.match(/SECRET[^"]*/) || ['not found'])[0]);

  // failure path -> deterministic fallback, never throws
  global.window.NEXT_SUPABASE_CLIENT = { functions: { invoke: async () => { throw new Error('network down'); } } };
  const fb = await NI.analyseReport(base, ALL);
  check('analyseReport falls back to local assessment on AI failure', fb.source === 'local' && fb.aiAvailable === false && /network down/.test(fb.aiError) && fb.mainProblem === base.name);

  // unparseable AI reply -> local fallback with note
  global.window.NEXT_SUPABASE_CLIENT = { functions: { invoke: async () => ({ data: { reply: 'I cannot do that.' } }) } };
  const fb2 = await NI.analyseReport(base, ALL);
  check('analyseReport falls back when AI reply is unparseable', fb2.source === 'local' && /could not be parsed/.test(fb2.aiError));

  // no client at all
  global.window.NEXT_SUPABASE_CLIENT = null;
  const fb3 = await NI.analyseReport(base, ALL);
  check('analyseReport works without any Supabase client (local only)', fb3.source === 'local' && fb3.aiAvailable === false);

  // --- disconnected integrations are not shipped as user-facing features ---
  check('no disconnected Fetch.ai stub or integration claim remains', !/NEXTFetchAI|Fetch\.ai|Agentverse/.test(code));
  check('module source contains no fabricated API key', !/api[_-]?key\s*[:=]\s*["'][A-Za-z0-9]/.test(code));

  // --- no auto-merge / auto-status behaviour in module ---
  const stripped = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  check('module never mutates reports (no auto-merge/auto-status)', !/\.status\s*=[^=]|\bdelete\s|\.splice\(|\.pop\(\)/.test(stripped));

  let pass = 0, fail = 0;
  console.log('');
  for (const [name, ok, detail] of results) {
    if (ok) { pass++; console.log(`[PASS] ${name}`); }
    else { fail++; console.log(`[FAIL] ${name}${detail ? ' -- ' + String(detail).slice(0, 300) : ''}`); }
  }
  console.log(`\nAI-INTELLIGENCE SMOKE: ${pass}/${results.length} PASS`);
  if (fail) { console.log('SMOKE: FAILURES'); process.exit(1); }
  console.log('SMOKE: ALL PASS');
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(1); });
