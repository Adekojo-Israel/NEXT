/* NEXT Learn — v15.0.2 learning platform module.
   Loaded after app.js; reuses the existing global state, question banks,
   tutorial catalogue, cloud learning methods (learning_records, migration 0014)
   and the authenticated next-ai Edge Function. The legacy learning/tutorials
   pages remain in app.js as fallbacks (legacyLearning / legacyTutorialsPage).
   Everything shown is computed from real state; local vs cloud storage is
   always labelled. No new tables, no new migrations, no SQL. */
(() => {
  const PROFILE_KEY = 'next-learn-profile-v1';
  const NOTES_KEY = 'next-learn-notes-v1';
  const SUBJECTS = ['Mathematics', 'English', 'Basic Science'];
  const SUBJECT_META = {
    Mathematics: { icon: '∑', tone: 'math', blurb: 'Numbers, problem-solving and logical thinking.' },
    English: { icon: 'Aa', tone: 'english', blurb: 'Reading, grammar, vocabulary and writing.' },
    'Basic Science': { icon: '⚗', tone: 'science', blurb: 'Scientific concepts, everyday observations and experiments.' }
  };
  function dateKey(d) { d = d || new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
  const LEVELS = ['Primary 1–3', 'Primary 4–6', 'Junior Secondary (JSS 1–3)', 'Senior Secondary (SS 1–3)', 'University', 'Adult / lifelong learner'];
  const AGE_RANGES = ['Under 10', '10–12', '13–15', '16–18', '18+', 'Prefer not to say'];
  const LANGUAGES = ['English', 'English + Nigerian language support', 'Nigerian language first'];

  // Extra deterministic questions with Nigerian everyday contexts (fallback
  // content stays available offline; hard-tagged questions feed the "Hard" mode).
  const EXTRA = {
    Mathematics: [
      { id: 'ngn-price', objective: 'Money and prices (naira)', difficulty: 'mixed', question: 'A notebook costs ₦450 and a pen costs ₦250. How much do they cost together?', options: [['₦600', '600'], ['₦700', '700'], ['₦850', '850'], ['₦900', '900']], answer: '700', explanation: 'Add the two prices: 450 + 250 = ₦700.' },
      { id: 'ngn-change', objective: 'Money and change', difficulty: 'mixed', question: 'You pay for a ₦300 snack with a ₦500 note. How much change do you get?', options: [['₦100', '100'], ['₦150', '150'], ['₦200', '200'], ['₦250', '250']], answer: '200', explanation: 'Change = 500 − 300 = ₦200.' },
      { id: 'ngn-market', objective: 'Multiplication in markets', difficulty: 'mixed', question: 'A trader sells 4 baskets of tomatoes at ₦1,250 each. What is the total sale?', options: [['₦4,000', '4000'], ['₦5,000', '5000'], ['₦5,500', '5500'], ['₦6,000', '6000']], answer: '5000', explanation: '4 × 1,250 = ₦5,000.' },
      { id: 'ngn-fare', objective: 'Transport fares and totals', difficulty: 'hard', question: 'A danfo bus fare is ₦350 per trip. Ada makes 2 trips a day for 5 school days. How much does she spend on fares in a week?', options: [['₦1,750', '1750'], ['₦2,450', '2450'], ['₦3,500', '3500'], ['₦7,000', '7000']], answer: '3500', explanation: 'Trips = 2 × 5 = 10; cost = 10 × 350 = ₦3,500.' },
      { id: 'ngn-share', objective: 'Sharing and division', difficulty: 'hard', question: '₦2,400 is shared equally among 6 pupils. How much does each pupil get?', options: [['₦300', '300'], ['₦400', '400'], ['₦450', '450'], ['₦600', '600']], answer: '400', explanation: '2,400 ÷ 6 = ₦400 per pupil.' },
      { id: 'ngn-discount', objective: 'Discounts and percentages', difficulty: 'hard', question: 'A phone priced at ₦80,000 is sold at a 10% discount. What is the selling price?', options: [['₦70,000', '70000'], ['₦72,000', '72000'], ['₦76,000', '76000'], ['₦78,000', '78000']], answer: '72000', explanation: 'Discount = 10% of 80,000 = 8,000; price = 80,000 − 8,000 = ₦72,000.' }
    ],
    English: [
      { id: 'eng-market-sentence', objective: 'Sentence construction', difficulty: 'mixed', question: 'Choose the correct sentence about a market day.', options: [['The market is very busy today.', 'a'], ['The market are very busy today.', 'b'], ['The market is very busy yesterday.', 'c'], ['The market be very busy today.', 'd']], answer: 'a', explanation: '“Market” is singular, so we use “is”, and “today” needs present tense.' },
      { id: 'eng-vocab-food', objective: 'Vocabulary', difficulty: 'mixed', question: 'Which word describes food that is cooked in hot oil until crisp?', options: [['Boiled', 'boiled'], ['Fried', 'fried'], ['Steamed', 'steamed'], ['Raw', 'raw']], answer: 'fried', explanation: 'Fried food, such as fried plantain, is cooked in hot oil.' },
      { id: 'eng-reading', objective: 'Reading comprehension', difficulty: 'hard', question: 'A short note says: “School resumes on Monday. Bring your ID card.” What is the main instruction?', options: [['Come on Monday with your ID card', 'a'], ['Buy a new ID card', 'b'], ['School is cancelled', 'c'], ['Come only on Sunday', 'd']], answer: 'a', explanation: 'The note gives two linked facts: the day (Monday) and what to bring (ID card).' },
      { id: 'eng-grammar', objective: 'Subject–verb agreement', difficulty: 'hard', question: 'Choose the correct sentence.', options: [['The pupils was in class.', 'a'], ['The pupils were in class.', 'b'], ['The pupils is in class.', 'c'], ['The pupils be in class.', 'd']], answer: 'b', explanation: '“Pupils” is plural, so it takes “were”.' }
    ],
    'Basic Science': [
      { id: 'sci-water-ng', objective: 'Water treatment', difficulty: 'mixed', question: 'Which of these is a common way to make drinking water safer in Nigerian homes?', options: [['Boiling it', 'boiling'], ['Adding sand only', 'sand'], ['Leaving it in the sun uncovered', 'sun'], ['Mixing it with petrol', 'petrol']], answer: 'boiling', explanation: 'Boiling kills many germs. Water should also be stored in a clean covered container.' },
      { id: 'sci-food-preserve', objective: 'Food preservation', difficulty: 'mixed', question: 'Which method is commonly used to preserve fish in Nigeria?', options: [['Smoking or drying', 'smoking'], ['Freezing in hot sun', 'sun'], ['Soaking in petrol', 'petrol'], ['Leaving it open', 'open']], answer: 'smoking', explanation: 'Smoking and drying fish remove moisture and slow spoilage.' },
      { id: 'sci-weather', objective: 'Weather and seasons', difficulty: 'hard', question: 'The harmattan season in Nigeria is mainly characterised by…', options: [['Dry, dusty air and poor visibility', 'a'], ['Heavy daily rainfall', 'b'], ['Snowfall', 'c'], ['Very high humidity', 'd']], answer: 'a', explanation: 'Harmattan brings dry, dusty north-easterly winds, especially between December and February.' },
      { id: 'sci-generator', objective: 'Energy sources', difficulty: 'hard', question: 'Many Nigerian homes and shops use petrol generators when public power is off. What energy conversion happens in a generator?', options: [['Chemical energy in petrol → electrical energy', 'a'], ['Electrical energy → petrol', 'b'], ['Light energy → petrol', 'c'], ['Sound energy → electricity', 'd']], answer: 'a', explanation: 'The engine burns petrol (chemical energy) and the alternator produces electricity.' }
    ]
  };
  let banksExtended = false;
  function extendBanks() {
    if (banksExtended) return; banksExtended = true;
    for (const s of SUBJECTS) {
      const bank = (typeof diagnosticBanks!=='undefined' && diagnosticBanks[s]) || null;
      if (!bank) continue;
      for (const q of (EXTRA[s] || [])) if (!bank.some(x => x.id === q.id)) bank.push(q);
    }
  }

  // ---------- persistence helpers ----------
  async function currentCloudUser() {
    // auth.js keeps window.NEXT_CURRENT_USER fresh; only fall back to the
    // SDK check (which may cost one network round trip) when it is not set yet.
    if (window.NEXT_CURRENT_USER !== undefined) return window.NEXT_CURRENT_USER || null;
    try { return await window.NEXTCloud.currentUser(); } catch (_) { return null; }
  }
  function loadJSON(key, fallback) { try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v == null ? fallback : v; } catch (_) { return fallback; } }
  function saveJSON(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (_) { return false; } }

  function getProfile() {
    return Object.assign({
      displayName: '', ageRange: '', language: 'English', level: LEVELS[2],
      goals: '', interests: ['Mathematics'], dailyTarget: 30, studyDays: ['Monday', 'Wednesday', 'Friday'],
      cloudSavedAt: null
    }, loadJSON(PROFILE_KEY, {}));
  }
  async function saveProfile(p, opts = {}) {
    const prev = getProfile();
    const next = Object.assign({}, prev, p, { updatedAt: new Date().toISOString() });
    const localOk = saveJSON(PROFILE_KEY, next);
    let cloudNote = 'Saved on this device only.';
    if (window.NEXTCloud?.enabled && window.NEXTCloud.saveMyLearningRecord) {
      try {
        const user = await currentCloudUser();
        if (user) {
          await window.NEXTCloud.saveMyLearningRecord('learning_plan', 'profile', {
            displayName: String(next.displayName || '').slice(0, 80), ageRange: next.ageRange, language: next.language,
            level: next.level, goals: String(next.goals || '').slice(0, 300),
            interests: (next.interests || []).slice(0, 6), dailyTarget: Number(next.dailyTarget) || 30,
            studyDays: (next.studyDays || []).slice(0, 7), savedAt: new Date().toISOString()
          });
          next.cloudSavedAt = new Date().toISOString(); saveJSON(PROFILE_KEY, next);
          cloudNote = 'Saved to your NEXT account and this device.';
        } else if (!opts.silent) {
          cloudNote = 'Saved on this device only — sign in to sync to your NEXT account.';
        }
      } catch (err) {
        cloudNote = 'Saved on this device only — cloud save failed: ' + (err && err.message ? err.message : 'unknown error') + '.';
      }
    }
    if (!opts.silent) window.NEXTToast?.(cloudNote, cloudNote.indexOf('failed') >= 0 ? 'error' : 'success');
    return { localOk, cloudNote };
  }

  function getNotes() { const n = loadJSON(NOTES_KEY, []); return Array.isArray(n) ? n : []; }
  function saveNotes(n) { return saveJSON(NOTES_KEY, n); }

  // ---------- analytics from REAL state ----------
  function history() { return Array.isArray(state.learningHistory) ? state.learningHistory : []; }
  function subjectStats(subject) {
    const rows = history().filter(x => x.subject === subject);
    if (!rows.length) return null;
    const scores = rows.map(x => (x.total ? x.score / x.total : 0));
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
    const gaps = {};
    rows.forEach(x => (x.gaps || []).forEach(g => { gaps[g] = (gaps[g] || 0) + 1; }));
    return { attempts: rows.length, avg, best: Math.max(...scores), last: scores[scores.length - 1], lastAt: rows[rows.length - 1].completedAt, gaps };
  }
  function allStats() { return SUBJECTS.map(s => ({ subject: s, stats: subjectStats(s) })); }
  function overallProgress() {
    const rows = history();
    if (!rows.length) return null;
    return rows.reduce((a, x) => a + (x.total ? x.score / x.total : 0), 0) / rows.length;
  }
  function weakTopics(limit = 5) {
    const agg = {};
    history().forEach(x => (x.gaps || []).forEach(g => { agg[g] = (agg[g] || 0) + 1; }));
    return Object.entries(agg).sort((a, b) => b[1] - a[1]).slice(0, limit).map(([topic, count]) => ({ topic, count }));
  }
  function streak() {
    const sched = state.studySchedule || {};
    let days = 0; const d = new Date(); d.setHours(0, 0, 0, 0);
    if (!sched[dateKey(d)]) d.setDate(d.getDate() - 1); // allow streak to start yesterday
    while (sched[dateKey(d)]) { days++; d.setDate(d.getDate() - 1); }
    return days;
  }
  function tutorialDone() { return Object.values(state.tutorialProgress || {}).filter(x => x && x.completed).length; }
  function achievements() {
    const rows = history(); const out = [];
    if (rows.length >= 1) out.push({ icon: '🎯', name: 'First check-in', desc: 'Completed your first diagnostic.' });
    if (rows.some(x => x.total && x.score === x.total)) out.push({ icon: '🏆', name: 'Perfect score', desc: 'Answered every question correctly in one session.' });
    if (rows.length >= 5) out.push({ icon: '🔁', name: 'Regular practice', desc: '5 practice sessions recorded on this device.' });
    if (streak() >= 3) out.push({ icon: '🔥', name: '3-day study streak', desc: 'Studied 3 days in a row.' });
    if (tutorialDone() >= 1) out.push({ icon: '📖', name: 'First lesson done', desc: 'Completed a tutorial lesson.' });
    if (tutorialDone() >= 5) out.push({ icon: '🎓', name: 'Lesson collector', desc: 'Completed 5 lessons.' });
    return out;
  }
  function dailyChallenge() {
    extendBanks();
    const all = SUBJECTS.flatMap(s => diagnosticBanks[s] || []);
    const day = Math.floor(Date.now() / 86400000);
    return all[day % all.length];
  }
  function recommendedLesson() {
    const weak = weakTopics(1)[0];
    const weakSubject = weak ? guessSubjectForObjective(weak.topic) : null;
    const list = (typeof tutorials!=='undefined'?tutorials:[]);
    const progress = state.tutorialProgress || {};
    const open = list.map((t, i) => ({ t, i })).filter(x => !(progress[x.i] && progress[x.i].completed));
    if (!open.length) return null;
    const pick = weakSubject ? (open.find(x => x.t.subject === weakSubject) || open[0]) : open[0];
    return pick;
  }
  function guessSubjectForObjective(objective) {
    const o = String(objective || '').toLowerCase();
    if (/fraction|percent|decimal|algebra|equation|ratio|perimeter|area|money|naira|₦|average|mean|measurement|discount|division|multiplication|price|fare/.test(o)) return 'Mathematics';
    if (/sentence|grammar|vocab|reading|comprehension|punctuation|noun|verb|adjective|antonym|synonym|agreement/.test(o)) return 'English';
    return 'Basic Science';
  }
  function continueLearning() {
    const progress = state.tutorialProgress || {};
    const list = (typeof tutorials!=='undefined'?tutorials:[]);
    const started = list.map((t, i) => ({ t, i })).filter(x => progress[x.i] && !progress[x.i].completed);
    if (started.length) return { kind: 'lesson', index: started[started.length - 1].i, label: 'Continue: ' + started[started.length - 1].t.title };
    const last = history()[0];
    if (last) return { kind: 'practice', subject: last.subject, label: 'Practise again: ' + last.subject };
    return null;
  }

  // ---------- complete-journey integration (v15.5.0) — all flags from REAL recorded state ----------
  function weakestSubject() {
    const withStats = allStats().filter(x => x.stats);
    if (!withStats.length) return (getProfile().interests || [])[0] || 'Mathematics';
    return withStats.sort((a, b) => a.stats.avg - b.stats.avg)[0].subject;
  }
  function journeySteps() {
    const hist = history();
    const weak = weakTopics(1);
    const gapsSeen = hist.some(x => (x.gaps || []).length > 0);
    const explained = loadExplained().length > 0;
    return [
      { id: 'assess', label: 'Assess what you know', done: hist.length > 0,
        detail: hist.length ? hist.length + ' recorded session(s)' : 'no diagnostic or quiz yet',
        act: 'diagnose-subject', subject: weakestSubject(), btn: 'Take a diagnostic' },
      { id: 'identify', label: 'Identify your weak topics', done: hist.length > 0 && (weak.length > 0 || !gapsSeen),
        detail: weak.length ? 'Top gap: ' + weak[0].topic : (hist.length ? 'no gaps found — nice!' : 'after your first diagnostic'),
        act: 'diagnose-subject', subject: weakestSubject(), btn: 'See my gaps' },
      { id: 'learn', label: 'Learn the concept', done: tutorialDone() > 0,
        detail: tutorialDone() + ' lesson(s) completed',
        act: 'open-lesson', index: (recommendedLesson() || {}).i, btn: 'Open a lesson' },
      { id: 'practise', label: 'Practise', done: hist.some(x => x.kind !== 'diagnostic'),
        detail: hist.filter(x => x.kind !== 'diagnostic').length + ' practice/AI-quiz session(s)',
        act: 'practice-subject', subject: weakestSubject(), btn: 'Practise' },
      { id: 'explain', label: 'Get mistakes explained', done: explained || gapsSeen,
        detail: explained ? loadExplained().length + ' explanation(s) viewed' : (gapsSeen ? 'explanations available on your results' : 'after a wrong answer'),
        act: weak.length ? 'targeted-practice' : 'start-ai-quiz', topic: weak[0] ? weak[0].topic : '', subject: weakestSubject(), btn: weak.length ? 'Explain & practise the top gap' : 'Start an AI quiz' },
      { id: 'revise', label: 'Revise with a plan', done: hist.some(x => x.kind === 'targeted') || getNotes().length > 0 || Object.keys(state.studySchedule || {}).length > 0,
        detail: revisionPlan(1).length ? 'Plan: ' + revisionPlan(1)[0].topic : 'your revision plan appears here',
        act: weak.length ? 'targeted-practice' : 'open-planner', topic: weak[0] ? weak[0].topic : '', subject: weakestSubject(), btn: weak.length ? 'Targeted practice' : 'Open planner' },
      { id: 'measure', label: 'Measure improvement', done: allStats().some(s => s.stats && s.stats.attempts >= 2),
        detail: (() => { const s = allStats().filter(x => x.stats).sort((a, b) => b.stats.attempts - a.stats.attempts)[0]; return s ? s.subject + ': ' + s.stats.attempts + ' sessions recorded' : 'needs 2+ sessions in one subject'; })(),
        act: 'practice-subject', subject: weakestSubject(), btn: 'Another session to compare' }
    ];
  }
  function nextStep() {
    const steps = journeySteps();
    const first = steps.find(s => !s.done) || null;
    if (!first) return { label: 'Keep the momentum — take a fresh AI quiz in ' + weakestSubject(), act: 'start-ai-quiz', subject: weakestSubject(), btn: '✦ New AI quiz' };
    return first;
  }
  function recentActivity(limit = 6) {
    const items = [];
    history().forEach(x => items.push({ at: x.completedAt || '', icon: x.kind === 'ai-quiz' ? '✦' : x.kind === 'targeted' ? '🎯' : '📝', text: (x.kind === 'ai-quiz' ? (x.quizSource === 'ai' ? 'AI quiz' : 'AI quiz (built-in questions)') : x.kind === 'targeted' ? 'Targeted practice' : x.kind || 'practice') + ' · ' + (x.subject || '') + ' · ' + x.score + '/' + x.total + (x.source === 'cloud' ? ' · ☁ from your account' : ' · this device') }));
    const list = (typeof tutorials !== 'undefined' ? tutorials : []);
    Object.entries(state.tutorialProgress || {}).forEach(([i, v]) => { if (v && v.completed) items.push({ at: v.at || '', icon: '▷', text: 'Lesson completed: ' + (list[Number(i)] ? list[Number(i)].title : 'lesson ' + i) + (v.source === 'cloud' ? ' · ☁ from your account' : ' · this device') }); });
    loadExplained().forEach(x => items.push({ at: x.at || '', icon: '🔍', text: 'Mistake explained (' + (x.source === 'ai' ? 'NEXT AI' : 'built-in') + '): ' + (x.objective || '') + ' · this device' }));
    return items.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, limit);
  }

  // ---------- question pool / difficulty ----------
  function poolFor(subject, difficulty) {
    extendBanks();
    const bank = (diagnosticBanks[subject] || diagnosticBanks.Mathematics || []).slice();
    const hard = bank.filter(q => q.difficulty === 'hard');
    const normal = bank.filter(q => !q.difficulty || q.difficulty === 'mixed');
    if (difficulty === 'easy') return normal;
    if (difficulty === 'hard') return hard.concat(normal);
    return bank;
  }
  function pickQuestions(subject, topic, count, difficulty) {
    let pool = poolFor(subject, difficulty);
    const t = String(topic || '').trim().toLowerCase();
    if (t) {
      const matches = pool.filter(q => (q.objective + ' ' + q.question).toLowerCase().includes(t));
      if (matches.length) pool = matches;
    }
    const shuffled = (typeof shuffleQuestions==='function' ? shuffleQuestions(pool) : pool.slice());
    let chosen = shuffled.slice(0, count);
    if (chosen.length < count) { // top up with re-shuffled extras, ids de-duplicated
      const rest = shuffled.slice(count);
      chosen = chosen.concat(rest.slice(0, count - chosen.length).map((q, i) => Object.assign({}, q, { id: q.id + '-x' + i })));
    }
    return chosen;
  }

  // ---------- AI quiz generation (v15.2.0) ----------
  // Uses the EXISTING authenticated NEXT AI Edge Function via the shared client
  // (window.NEXT_SUPABASE_CLIENT). Any failure, timeout or invalid response falls
  // back to the deterministic bank and is always labelled as built-in — never
  // presented as AI-generated.
  const AI_QUIZ_COUNT = 5;
  function aiQuizTimeoutMs() {
    const v = Number(window.NEXT_LEARN_AI_QUIZ_TIMEOUT_MS);
    return Number.isFinite(v) && v >= 500 && v <= 120000 ? v : 20000;
  }
  function buildAiQuizPrompt(subject, level, topic, difficulty, count) {
    const n = Math.max(3, Math.min(5, Number(count) || AI_QUIZ_COUNT));
    const weak = weakTopics(4).map(w => w.topic).filter(Boolean).join(', ');
    return [
      'You are generating a short practice quiz for NEXT Learn, a study app used by Nigerian students.',
      'Subject: ' + subject + '. Class/level: ' + level + '. Topic focus: ' + (topic || 'any topic in this subject') + '. Difficulty: ' + difficulty + '.',
      weak ? ('The learner\'s recorded weak topics on this device are: ' + weak + '. Prefer objectives related to these where natural.') : '',
      'Generate EXACTLY ' + n + ' original multiple-choice questions about the subject' + (topic ? ' and especially the topic "' + topic + '"' : '') + '.',
      'Rules:',
      '- Each question tests one clear learning objective (state it in the "objective" field, e.g. "Fractions to percentages").',
      '- Exactly 4 answer options per question; exactly one is correct (given by "answerIndex", 0-based).',
      '- Options must be plausible, similar in length, and must NOT include "all of the above" or "none of the above".',
      '- Use simple, clear English suitable for a JSS student. Where natural, use a Nigerian everyday example (naira and prices, markets, danfo/bus fares, school life, food, harmattan/weather).',
      '- "explanation" (1-3 sentences) must say why the correct answer is right and briefly why the wrong options are wrong.',
      '- Do NOT copy official exam questions; these are original practice questions, not past questions.',
      'Reply with ONLY a JSON object — no markdown fences, no commentary before or after:',
      '{"questions":[{"objective":"...","question":"...","options":["option A text","option B text","option C text","option D text"],"answerIndex":0,"explanation":"..."}]}'
    ].filter(Boolean).join('\n');
  }
  // Strict validation of the AI reply before anything is shown to the learner.
  // Returns internal question objects, or null when the reply is unusable.
  function parseAiQuiz(text, count) {
    const want = Math.max(3, Math.min(5, Number(count) || AI_QUIZ_COUNT));
    if (typeof text !== 'string' || !text.trim()) return null;
    let obj = null;
    const start = text.indexOf('{'); const end = text.lastIndexOf('}');
    if (start >= 0 && end > start) { try { obj = JSON.parse(text.slice(start, end + 1)); } catch (_) { obj = null; } }
    if (!obj) { try { obj = JSON.parse(text); } catch (_) { return null; } }
    if (!obj || !Array.isArray(obj.questions)) return null;
    const qs = obj.questions;
    if (qs.length < 3 || qs.length > 8) return null;
    const out = [];
    for (const q of qs.slice(0, want)) {
      if (!q || typeof q !== 'object') return null;
      const objective = String(q.objective || '').trim();
      const question = String(q.question || '').trim();
      const options = Array.isArray(q.options) ? q.options.map(o => String(o == null ? '' : o).trim()) : [];
      const answerIndex = Number(q.answerIndex);
      const explanation = String(q.explanation || '').trim();
      if (objective.length < 3 || objective.length > 90) return null;
      if (question.length < 10 || question.length > 400) return null;
      if (options.length !== 4 || options.some(o => o.length < 1 || o.length > 140)) return null;
      if (new Set(options.map(o => o.toLowerCase())).size !== 4) return null;
      if (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex > 3) return null;
      if (explanation.length < 10 || explanation.length > 600) return null;
      out.push({
        id: 'aiq-' + out.length + '-' + Date.now().toString(36),
        objective, question,
        options: options.map((label, i) => [label, 'abcd'[i]]),
        answer: 'abcd'[answerIndex], explanation
      });
    }
    return out.length >= Math.min(3, want) ? out : null;
  }
  // Returns { questions, source: 'ai' | 'fallback', reason } — never throws, never hangs.
  async function generateAiQuiz(opts) {
    const subject = opts.subject, level = opts.level, topic = opts.topic || '', difficulty = opts.difficulty || 'mixed';
    const count = Math.max(3, Math.min(5, Number(opts.count) || AI_QUIZ_COUNT));
    const fallback = (reason) => ({
      questions: pickQuestions(subject, topic, count, difficulty),
      source: 'fallback', reason: String(reason || 'NEXT AI unavailable')
    });
    const client = window.NEXT_SUPABASE_CLIENT;
    if (!client || !client.functions || typeof client.functions.invoke !== 'function') {
      return fallback('NEXT AI is not available in this browser session');
    }
    let user = null;
    try { user = await currentCloudUser(); } catch (_) { user = null; }
    if (!user) return fallback('signed out — sign in to generate quizzes with NEXT AI');
    const prompt = buildAiQuizPrompt(subject, level, topic, difficulty, count);
    if (prompt.length > 5800) return fallback('quiz request too large');
    let timer = null;
    try {
      const invokeP = client.functions.invoke('next-ai', {
        body: {
          message: prompt, history: [], memoryEnabled: false, personalisationEnabled: false,
          learningContext: (typeof buildLearningContext === 'function' ? buildLearningContext() : null),
          tutorialContext: (typeof buildTutorialContext === 'function' ? buildTutorialContext() : null)
        }
      });
      const timeoutP = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('timeout')), aiQuizTimeoutMs()); });
      const { data, error } = await Promise.race([invokeP, timeoutP]);
      if (error) return fallback('NEXT AI could not be reached: ' + (error.message || 'error'));
      const parsed = parseAiQuiz(data && data.reply, count);
      if (!parsed) return fallback('NEXT AI returned a response that failed validation');
      return { questions: parsed, source: 'ai', reason: null };
    } catch (err) {
      return fallback(err && err.message === 'timeout' ? 'NEXT AI timed out' : (err && err.message ? err.message : 'AI quiz generation failed'));
    } finally { if (timer) clearTimeout(timer); }
  }

  // ---------- "Explain my mistake" AI teacher (v15.4.0) ----------
  // Uses the EXISTING authenticated next-ai Edge Function. Strict JSON validation;
  // any failure/timeout/invalid/signed-out falls back to the question bank's own
  // explanation + a bank follow-up question, clearly labelled as NOT AI-generated.
  // Follow-up checks are NEVER recorded as quiz/diagnostic results.
  const EXPLAINED_KEY = 'next-learn-explained-v1'; // device-local only, never uploaded
  function renderAiText(s) {
    let h = esc(String(s || ''));
    h = h.replace(/\*\*([^\n*]+)\*\*/g, '<strong>$1</strong>');
    h = h.replace(/\n{2,}/g, '</p><p>').replace(/\n/g, '<br>');
    return '<p>' + h + '</p>';
  }
  function buildExplainPrompt(ctx) {
    const p = getProfile();
    const weak = weakTopics(5).map(w => w.topic).filter(Boolean).join(', ');
    return [
      'You are NEXT AI, a patient teacher inside NEXT Learn for a Nigerian student.',
      'Subject: ' + ctx.subject + '. Learner level: ' + (ctx.level || p.level) + '. Topic/objective: ' + ctx.objective + '.',
      'The question was: ' + ctx.question,
      'The answer options were: ' + ctx.options.map((o, i) => 'ABCD'[i] + ') ' + o).join(' | '),
      'The learner chose: ' + (ctx.myAnswer != null ? 'ABCD'[ctx.myAnswer] + ') ' + ctx.options[ctx.myAnswer] : 'nothing'),
      'The correct answer is: ' + 'ABCD'[ctx.correctIndex] + ') ' + ctx.options[ctx.correctIndex] + '.',
      weak ? ("The learner's recorded weak topics on this device: " + weak + '.') : '',
      'Explain the mistake in simple English adapted to the learner level. Cover: (1) the concept being tested; (2) why the learner\'s answer is incorrect; (3) why the correct answer is correct; (4) the steps to solve it; (5) one relatable Nigerian example (naira/prices, markets, danfo/bus fares, school life, food, weather).',
      'Use plain text only (no HTML); you may use **bold** for key words and short bullet lines starting with "- ". Keep it encouraging and 3-8 short paragraphs/bullets.',
      'Then create ONE new short follow-up multiple-choice question (different from the original) that checks whether the learner now understands the same concept.',
      'Reply with ONLY a JSON object, no markdown fences, no extra text:',
      '{"explanation":"...","followUp":{"question":"...","options":["A text","B text","C text","D text"],"answerIndex":0,"explanation":"why this follow-up answer is right (1-2 sentences)"}}'
    ].filter(Boolean).join('\n');
  }
  function parseAiExplanation(text) {
    if (typeof text !== 'string' || !text.trim()) return null;
    let obj = null;
    const s = text.indexOf('{'), e = text.lastIndexOf('}');
    if (s >= 0 && e > s) { try { obj = JSON.parse(text.slice(s, e + 1)); } catch (_) { obj = null; } }
    if (!obj) { try { obj = JSON.parse(text); } catch (_) { return null; } }
    if (!obj || typeof obj !== 'object') return null;
    const explanation = String(obj.explanation || '').trim();
    if (explanation.length < 50 || explanation.length > 3000) return null;
    if (/[<>]/.test(explanation)) return null; // plain text only; renderer escapes anyway
    const f = obj.followUp;
    if (!f || typeof f !== 'object') return null;
    const question = String(f.question || '').trim();
    const options = Array.isArray(f.options) ? f.options.map(o => String(o == null ? '' : o).trim()) : [];
    const answerIndex = Number(f.answerIndex);
    const fexp = String(f.explanation || '').trim();
    if (question.length < 10 || question.length > 300) return null;
    if (options.length !== 4 || options.some(o => !o || o.length > 140)) return null;
    if (new Set(options.map(o => o.toLowerCase())).size !== 4) return null;
    if (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex > 3) return null;
    if (fexp.length < 10 || fexp.length > 600) return null;
    return {
      explanation,
      followUp: { question, options: options.map((label, i) => [label, 'abcd'[i]]), answer: 'abcd'[answerIndex], explanation: fexp }
    };
  }
  // ctx: {subject, level, objective, question, options:[labels], myAnswer, correctIndex, questionId}
  async function generateExplanation(ctx) {
    const fallback = (reason) => {
      const bankQ = { objective: ctx.objective, question: ctx.question, options: ctx.options.map((l, i) => [l, 'abcd'[i]]), answer: 'abcd'[ctx.correctIndex], explanation: ctx.bankExplanation || 'No stored explanation for this question.' };
      let followUp = null;
      try {
        const cands = pickQuestions(ctx.subject, ctx.objective, 3, 'mixed').filter(q => q.id !== ctx.questionId);
        if (cands.length) followUp = cands[0];
      } catch (_) {}
      return {
        source: 'fallback', reason: String(reason || 'NEXT AI unavailable'),
        explanation: 'Here is the built-in explanation for this question (not AI-generated):\n\n' + (ctx.bankExplanation || 'No stored explanation for this question.'),
        followUp
      };
    };
    const client = window.NEXT_SUPABASE_CLIENT;
    if (!client || !client.functions || typeof client.functions.invoke !== 'function') return fallback('NEXT AI is not available in this browser session');
    let user = null;
    try { user = await currentCloudUser(); } catch (_) { user = null; }
    if (!user) return fallback('signed out — sign in for an AI explanation');
    const prompt = buildExplainPrompt(ctx);
    if (prompt.length > 5800) return fallback('explanation request too large');
    let timer = null;
    try {
      const invokeP = client.functions.invoke('next-ai', {
        body: {
          message: prompt, history: [], memoryEnabled: false, personalisationEnabled: false,
          learningContext: (typeof buildLearningContext === 'function' ? buildLearningContext() : null),
          tutorialContext: (typeof buildTutorialContext === 'function' ? buildTutorialContext() : null)
        }
      });
      const timeoutP = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('timeout')), aiQuizTimeoutMs()); });
      const { data, error } = await Promise.race([invokeP, timeoutP]);
      if (error) return fallback('NEXT AI could not be reached: ' + (error.message || 'error'));
      const parsed = parseAiExplanation(data && data.reply);
      if (!parsed) return fallback('NEXT AI returned a response that failed validation');
      return { source: 'ai', reason: null, explanation: parsed.explanation, followUp: parsed.followUp };
    } catch (err) {
      return fallback(err && err.message === 'timeout' ? 'NEXT AI timed out' : (err && err.message ? err.message : 'explanation failed'));
    } finally { if (timer) clearTimeout(timer); }
  }
  function loadExplained() { const v = loadJSON(EXPLAINED_KEY, []); return Array.isArray(v) ? v : []; }
  function saveExplained(rows) { return saveJSON(EXPLAINED_KEY, rows); }

  // ---------- personalisation helpers (v15.3.0) — actual recorded data only ----------
  function subjectScores(subject) {
    return history().filter(x => x.subject === subject)
      .slice().sort((a, b) => String(a.completedAt).localeCompare(String(b.completedAt)))
      .map(x => (x.total ? x.score / x.total : 0));
  }
  // Adaptive difficulty from real past performance in this subject.
  function suggestDifficulty(subject) {
    const s = subjectScores(subject);
    if (!s.length) return 'mixed';
    const avg = s.reduce((a, b) => a + b, 0) / s.length;
    if (avg < 0.5) return 'easy';
    if (avg < 0.8) return 'mixed';
    return 'hard';
  }
  // Most relevant existing tutorial for an objective, from the real catalogue.
  function recommendLesson(objective, subject) {
    const tuts = (typeof tutorials !== 'undefined' ? tutorials : []);
    const obj = String(objective || '').toLowerCase();
    const inSubject = tuts.map((t, i) => ({ t, i })).filter(x => !subject || x.t.subject === subject);
    if (obj) {
      const hit = inSubject.find(x => (x.t.title + ' ' + x.t.topic + ' ' + (x.t.keywords || '')).toLowerCase().includes(obj) || obj.includes(String(x.t.topic || '').toLowerCase()));
      if (hit) return hit.i;
      const wordHit = inSubject.find(x => obj.split(/[^a-z0-9]+/).some(w => w.length > 3 && (x.t.title + ' ' + x.t.topic).toLowerCase().includes(w)));
      if (wordHit) return wordHit.i;
    }
    const incomplete = inSubject.find(x => !(state.tutorialProgress || {})[x.i]?.completed);
    return (incomplete || inSubject[0] || { i: 0 }).i;
  }
  // Revision plan aggregated from recorded diagnostics/quizzes/practice + lesson completion.
  function revisionPlan(limit = 4) {
    const agg = {};
    history().forEach(x => (x.gaps || []).forEach(g => {
      const k = (x.subject || 'General') + '::' + g;
      agg[k] = agg[k] || { subject: x.subject || 'General', topic: g, count: 0 };
      agg[k].count++;
    }));
    return Object.values(agg).sort((a, b) => b.count - a.count).slice(0, limit);
  }
  // Objectives that were gaps before but are answered correctly now (same subject).
  function improvingTopics(entry, questions, answers) {
    const prevGaps = new Set();
    history().forEach(x => { if (x.subject === entry.subject) (x.gaps || []).forEach(g => prevGaps.add(g)); });
    const out = [];
    questions.forEach((q, i) => {
      const ci = q.options.findIndex(o => String(o[1]) === String(q.answer));
      if (answers[i] === ci && prevGaps.has(q.objective) && !out.includes(q.objective)) out.push(q.objective);
    });
    return out;
  }

  // ---------- live teaching session (v15.8.0) — interactive, character-led ----
  // Session level is separate from the profile class level: it adapts vocabulary,
  // examples and depth for primary, secondary, university and adult learners.
  const SESSION_LEVELS = ['Primary (ages 5–11)', 'Junior secondary (JSS)', 'Senior secondary (SSS)', 'University', 'Adult / lifelong learner'];
  const LEVEL_EXAMPLES = {
    0: 'Imagine you have 4 Gala biscuits and you share them equally between 2 friends. Each friend gets 2 biscuits — that is one half, written 1/2.',
    1: 'A danfo bus fare in Lagos is ₦300. If the fare increases by 10%, the new fare is ₦300 + ₦30 = ₦330. Percentages are just parts out of 100.',
    2: 'If a market seller gives a 25% discount on a ₦800 shirt, you save 0.25 × 800 = ₦200, so you pay ₦600. A percentage is a fraction with denominator 100.',
    3: 'A ratio a:b can be written as the rational number a/b. Converting between fractions, decimals and percentages is a change of representation, not a change of value.',
    4: 'If you budget ₦50,000 monthly and food costs 30%, you spend 0.30 × 50,000 = ₦15,000 on food. The same arithmetic drives loans, interest and inflation.'
  };
  function levelIdxOf(levelLabel) { const i = SESSION_LEVELS.indexOf(levelLabel); return i < 0 ? 1 : i; }
  function objectivesFor(subject) {
    extendBanks();
    const bank = (typeof diagnosticBanks !== 'undefined' && diagnosticBanks[subject]) || [];
    return [...new Set(bank.map(q => q.objective))];
  }
  function levelIntro(concept, subject, li) {
    const ex = LEVEL_EXAMPLES[li] || LEVEL_EXAMPLES[1];
    const openers = [
      'a simple, everyday idea',
      'a tool you already use without noticing',
      'a way to compare and calculate precisely',
      'a formal idea we can build on rigorously',
      'a practical skill for real decisions'
    ];
    return { hook: 'Today we are learning about ' + concept + ' in ' + subject + ' — ' + (openers[li] || openers[1]) + '.', example: ex };
  }
  // difficulty also adapts to the chosen learning level
  const DIFFICULTY_BY_LEVEL = ['easy', 'mixed', 'mixed', 'hard', 'hard'];
  function buildSessionPlan(subject, topic, levelLabel) {
    const li = levelIdxOf(levelLabel);
    const concept = (topic || '').trim() || objectivesFor(subject)[0] || 'core concepts';
    const qs = pickQuestions(subject, concept, 5, DIFFICULTY_BY_LEVEL[li] || 'mixed');
    const intro = levelIntro(concept, subject, li);
    const q0 = qs[0] || null;
    const explanation = (q0 && q0.explanation) || 'Break the idea into small parts and check each part.';
    const steps = [
      { kind: 'text', title: '🎯 What you will learn', body: intro.hook + ' By the end you should be able to explain ' + concept + ' in your own words and answer a short question about it.', buddy: 'encouraging' },
      q0 ? { kind: 'question', q: q0, label: 'Check-in question 1' } : null,
      { kind: 'text', title: '💡 The idea, step by step', body: 'Here is the key explanation: ' + explanation + '\n\nEveryday example (chosen for your level): ' + intro.example, buddy: 'pointing' },
      qs[1] ? { kind: 'question', q: qs[1], label: 'Check-in question 2' } : null,
      { kind: 'text', title: '🧮 Worked example', body: 'Watch how we use ' + concept + ': ' + (qs[2] ? qs[2].question + ' — the correct answer is ' + (qs[2].options.find(o => String(o[1]) === String(qs[2].answer)) || ['', ''])[0] + '. ' + (qs[2].explanation || '') : explanation), buddy: 'speaking' },
      ...qs.slice(2, 5).map((q, i) => ({ kind: 'question', q, label: 'Mastery check ' + (i + 1) }))
    ].filter(Boolean);
    return { subject, topic: concept, level: levelLabel, levelIdx: li, steps, answers: [], firstTry: [], gaps: [], remediations: [] };
  }
  // Adaptive remediation after a wrong answer: NEXT AI (existing edge fn) when
  // signed in, strict JSON validation; otherwise a clearly-labelled built-in
  // remediation built from the bank explanation. Never claims AI when fallback.
  async function aiRemediation(subject, level, concept, q, myLabel, correctLabel) {
    const fallback = { source: 'fallback', text: 'Let us look again. ' + (q.explanation || '') + ' Tip for your level: ' + (LEVEL_EXAMPLES[levelIdxOf(level)] || LEVEL_EXAMPLES[1]) };
    try {
      const client = window.NEXT_SUPABASE_CLIENT;
      if (!client || !client.functions) return fallback;
      let user = null;
      try { user = window.NEXT_CURRENT_USER !== undefined ? window.NEXT_CURRENT_USER : await client.auth.getSession().then(r => r.data && r.data.session && r.data.session.user).catch(() => null); } catch (_) {}
      if (!user) return fallback;
      const prompt = 'You are a patient tutor in NEXT Learn. Subject: ' + subject + '. Learner level: ' + level + '. Concept: ' + concept + '.\nQuestion: ' + q.question + '\nOptions: ' + q.options.map((o, i) => 'ABCD'[i] + ') ' + o[0]).join(' | ') + '\nThe learner answered: ' + myLabel + '. The correct answer is: ' + correctLabel + '.\nExplain the misconception kindly in 2-4 short sentences, then give one hint (not the answer). Adapt the language to the learner level. Reply ONLY JSON: {"explanation":"...","hint":"..."}';
      const { data, error } = await client.functions.invoke('next-ai', { body: { message: prompt, history: [], memoryEnabled: false, personalisationEnabled: false } });
      if (error) return fallback;
      let obj = null; const txt = String((data && data.reply) || '');
      const s = txt.indexOf('{'), e = txt.lastIndexOf('}');
      if (s >= 0 && e > s) { try { obj = JSON.parse(txt.slice(s, e + 1)); } catch (_) {} }
      const ex = obj && typeof obj.explanation === 'string' ? obj.explanation.trim() : '';
      const hint = obj && typeof obj.hint === 'string' ? obj.hint.trim() : '';
      if (ex.length < 20 || ex.length > 1200) return fallback;
      return { source: 'ai', text: ex + (hint ? '\n\nHint: ' + hint : '') };
    } catch (_) { return fallback; }
  }

  // ---------- view state ----------
  const view = { name: 'dashboard', setup: null, run: null, result: null, lesson: null };
  function go(name, extra) { Object.assign(view, { name }, extra || {}); render(); setTimeout(postRender, 0); }
  let buddy = null, buddyBox = null;
  function setBuddyState(s) { if (buddy) buddy.setState(s); if (view.session) view.session.buddyState = s; }
  function speakStep(st) {
    if (!buddy || !window.NEXT_BUDDY.speechSupported) return;
    setBuddyState(st.buddy === 'pointing' ? 'speaking' : (st.buddy || 'speaking'));
    buddy.speak(st.title + '. ' + st.body.replace(/\n/g, ' '), { onend: () => setBuddyState('idle') });
  }
  function postRender() {
    if (view.name !== 'session') { if (buddy) { try { buddy.destroy(); } catch (_) {} buddy = null; buddyBox = null; } closeSessionVideo(); return; }
    const box = document.getElementById('learnBuddyMount');
    if (!box) return;
    if (buddyBox !== box) {
      if (buddy) { try { buddy.destroy(); } catch (_) {} }
      buddy = window.NEXT_BUDDY ? window.NEXT_BUDDY.mount(box) : null;
      buddyBox = box;
      if (buddy) buddy.setState((view.session && view.session.buddyState) || 'idle');
    }
  }
  // video overlay for the session (state preserved; overlay only)
  let sessionVideoHandle = null;
  async function openSessionVideo(s) {
    const ov = document.getElementById('learnSessionVideo');
    if (!ov) return;
    ov.hidden = false;
    const mount = document.getElementById('learnSessionVideoMount');
    mount.innerHTML = '<p class="field-help">Choosing the relevant verified segment…</p>';
    const pick = await window.NEXT_VIDEO.aiPickSegment(s.subject, s.topic, s.level);
    if (sessionVideoHandle) { try { sessionVideoHandle.stop(); } catch (_) {} }
    sessionVideoHandle = window.NEXT_VIDEO.mountPlayer(mount, pick.entry, pick.segment, {
      source: pick.source, reason: pick.reason,
      segmentNote: pick.source === 'ai' ? 'Segment chosen by NEXT AI from the verified catalogue.' : 'Deterministic verified recommendation (AI unavailable/failed — NOT AI-chosen).',
      onBack: closeSessionVideo
    });
  }
  function closeSessionVideo() {
    if (sessionVideoHandle) { try { sessionVideoHandle.stop(); } catch (_) {} sessionVideoHandle = null; }
    const ov = document.getElementById('learnSessionVideo'); if (ov) ov.hidden = true;
  }


  function esc(s) { return (window.escapeHtml ? escapeHtml(s) : String(s)); }

  // ---------- cloud profile restoration (learning_plan/profile) ----------
  const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  function validateCloudProfile(payload) {
    // Strict validation of the expected profile record only. If ANY present
    // field is invalid (wrong type / out of range / unknown enum value), the
    // whole record is rejected so a corrupt record can never replace a good
    // local profile. Valid fields are bounded before use.
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
    const out = {};
    if (payload.displayName !== undefined && payload.displayName !== '') {
      if (typeof payload.displayName !== 'string') return null;
      out.displayName = payload.displayName.slice(0, 80);
    }
    if (payload.ageRange !== undefined && payload.ageRange !== '') {
      if (typeof payload.ageRange !== 'string' || !AGE_RANGES.includes(payload.ageRange)) return null;
      out.ageRange = payload.ageRange;
    }
    if (payload.level !== undefined && payload.level !== '') {
      if (typeof payload.level !== 'string' || !LEVELS.includes(payload.level)) return null;
      out.level = payload.level;
    }
    if (payload.language !== undefined && payload.language !== '') {
      if (typeof payload.language !== 'string' || !LANGUAGES.includes(payload.language)) return null;
      out.language = payload.language;
    }
    if (payload.goals !== undefined && payload.goals !== '') {
      if (typeof payload.goals !== 'string') return null;
      out.goals = payload.goals.slice(0, 300);
    }
    if (payload.interests !== undefined) {
      if (!Array.isArray(payload.interests) || payload.interests.some(s => !SUBJECTS.includes(s))) return null;
      out.interests = payload.interests.slice(0, 6);
    }
    if (payload.dailyTarget !== undefined) {
      const n = Number(payload.dailyTarget);
      if (!Number.isFinite(n) || n < 10 || n > 240) return null;
      out.dailyTarget = n;
    }
    if (payload.studyDays !== undefined) {
      if (!Array.isArray(payload.studyDays) || payload.studyDays.some(d => !WEEKDAYS.includes(d))) return null;
      out.studyDays = payload.studyDays.slice(0, 7);
    }
    if (payload.savedAt !== undefined) {
      if (typeof payload.savedAt !== 'string') return null;
      out.savedAt = payload.savedAt.slice(0, 40);
    }
    return out;
  }
  function restoreCloudProfile(rows) {
    // Deterministic conflict rule (documented, no silent replacement):
    //  1. cloud retrieval failure  -> keep local untouched (handled by caller catch)
    //  2. local profile never saved (no updatedAt) -> adopt cloud profile
    //  3. local synced before (cloudSavedAt set) -> newer timestamp wins; tie keeps local
    //  4. local edited but never synced -> local wins (never overwrite unsynced local edits)
    //  5. anything else -> keep local
    // Only records already scoped to the authenticated user (RLS + user_id filter in
    // listMyLearningRecords) are read; no other user's records can enter this browser.
    try {
      const rec = (rows || []).find(r => r && r.record_type === 'learning_plan' && r.record_key === 'profile');
      if (!rec || !rec.payload) return false;
      const cloud = validateCloudProfile(rec.payload);
      if (!cloud || !Object.keys(cloud).length) return false;
      const local = getProfile();
      const cloudTime = Date.parse(rec.updated_at || cloud.savedAt || '') || 0;
      const localTime = Date.parse(local.updatedAt || '') || 0;
      const localSynced = !!local.cloudSavedAt;
      let adopt = false;
      if (!local.updatedAt) adopt = true;                       // fresh device: restore
      else if (localSynced && cloudTime > localTime) adopt = true; // cloud strictly newer
      // else: keep local (rule 4/5) — never overwrite newer/unsynced local edits with older cloud data
      if (!adopt) return false;
      const next = Object.assign({}, local, cloud, {
        updatedAt: new Date(Math.max(cloudTime, localTime) || Date.now()).toISOString(),
        cloudSavedAt: rec.updated_at || cloud.savedAt || new Date().toISOString(),
        restoredFromCloud: true,
        restoredAt: new Date().toISOString()
      });
      saveJSON(PROFILE_KEY, next);
      if (state.page === 'learning' || state.page === 'tutorials') render();
      return true;
    } catch (err) {
      console.warn('NEXT Learn cloud profile restore failed; local profile preserved', err);
      return false;
    }
  }

  // ---------- bounded context builders (single source of truth for NEXT AI) ----------
  // Reads ONLY the actual storage sources: app state (next-prototype-v10) for
  // history/tutorial progress/goals/schedule, next-learn-profile-v1 for the
  // profile. Records restored from the signed-in user's learning_records are
  // marked origin:'cloud'; everything else is origin:'device'. Notes content is
  // never included. No community/health data is ever included.
  function buildLearningContext() {
    const rows = history();
    const recent = rows.slice(0, 5).map(x => ({
      subject: String(x.subject || 'Not specified').slice(0, 50),
      level: String(x.level || 'Not specified').slice(0, 50),
      score: Math.max(0, Math.min(100, Number(x.score) || 0)),
      total: Math.max(0, Math.min(100, Number(x.total) || 0)),
      completedAt: String(x.completedAt || '').slice(0, 40),
      reviewObjectives: Array.isArray(x.gaps) ? x.gaps.slice(0, 8).map(g => String(g).slice(0, 100)) : [],
      origin: x.source === 'cloud' ? 'cloud' : 'device'
    }));
    const p = getProfile();
    const goals = state.learningGoals || {};
    const sched = state.studySchedule || {};
    const prog = state.tutorialProgress || {};
    return {
      source: 'NEXT Learn records supplied from this browser. Entries with origin "cloud" were restored from this signed-in user\'s own learning_records (per-user RLS); all other learning entries, plus goals/schedule/notes, are device-local only.',
      signedIn: !!window.NEXT_CURRENT_USER,
      cloudRestored: {
        diagnostics: rows.filter(x => x.source === 'cloud').length,
        lessons: Object.values(prog).filter(v => v && v.source === 'cloud').length
      },
      recentPractice: recent,
      weakTopics: weakTopics(5).map(w => ({ topic: String(w.topic).slice(0, 100), misses: Math.max(1, Math.min(99, w.count)) })),
      weeklyGoalDays: Math.max(1, Math.min(7, Number(goals.daysPerWeek) || 4)),
      dailyStudyTargetMinutes: Math.max(10, Math.min(240, Number(goals.minutes) || 30)),
      recordedStudyDays: Math.max(0, Math.min(366, Object.values(sched).filter(Boolean).length)),
      learnerLevel: String(p.level || '').slice(0, 60),
      learnerGoal: String(p.goals || '').slice(0, 200),
      learnerInterests: Array.isArray(p.interests) ? p.interests.slice(0, 4).map(x => String(x).slice(0, 40)) : [],
      note: 'These are the user\'s own self-practice records, not school-verified grades. Device-local entries were never uploaded; cloud entries came from this user\'s own learning_records. Planner goals/schedule and notes stay on this device. Do not identify or infer a learner, school, teacher, or formal grade. Never include or request original notes content.'
    };
  }
  function buildTutorialContext() {
    const list = (typeof tutorials !== 'undefined' ? tutorials : []);
    const progress = state.tutorialProgress || {};
    const playlist = Array.isArray(state.tutorialPlaylist) ? state.tutorialPlaylist : [];
    const packs = Array.isArray(state.tutorialPacks) ? state.tutorialPacks : [];
    const catalogue = list.map((row, id) => {
      const pr = progress[id];
      return {
        id, title: String(row.title).slice(0, 100), subject: String(row.subject).slice(0, 50),
        level: String(row.level).slice(0, 40), duration: String(row.duration).slice(0, 20),
        topic: String(row.topic).slice(0, 180),
        status: pr && pr.completed ? 'completed' : (pr ? 'in progress' : 'not started'),
        attempts: Math.max(0, Math.min(100, Number(pr && pr.attempts) || 0)),
        origin: pr && pr.source === 'cloud' ? 'cloud' : 'device'
      };
    });
    return {
      source: 'Built-in NEXT tutorial catalogue plus progress from this browser; entries with origin "cloud" were restored from this signed-in user\'s own learning_records (tutorial_progress), the rest are device-local.',
      cloudRestoredLessons: Object.values(progress).filter(v => v && v.source === 'cloud').length,
      catalogue: catalogue.slice(0, 16),
      playlist: playlist.slice(0, 16).map(id => Number.isInteger(Number(id)) && list[Number(id)] ? String(list[Number(id)].title).slice(0, 100) : null).filter(Boolean),
      savedRevisionPacks: packs.slice(0, 10).map(pk => ({ title: String(pk && pk.title || 'Untitled pack').slice(0, 100), subject: String(pk && pk.subject || 'Not specified').slice(0, 50), pointCount: Array.isArray(pk && pk.summary) ? Math.min(pk.summary.length, 14) : 0, questionCount: Array.isArray(pk && pk.questions) ? Math.min(pk.questions.length, 8) : 0 })),
      note: 'Progress and pack metadata only — original notes, revision-pack source text and answer keys are never supplied. Do not claim to open lessons, change playlists or create packs for the user.'
    };
  }

  // ---------- cloud merge (signed-in) ----------
  async function mergeCloudRecords() {
    if (!window.NEXTCloud?.enabled || !window.NEXTCloud.listMyLearningRecords) return;
    const user = await currentCloudUser();
    if (!user) return;
    try {
      const rows = await window.NEXTCloud.listMyLearningRecords();
      if (!Array.isArray(rows)) return;
      let changed = false;
      const localKeys = new Set(history().map(x => x.id));
      restoreCloudProfile(rows); // deterministic conflict rule; never touches local on failure
      for (const r of rows) {
        if (r.record_type === 'diagnostic' && r.payload && r.payload.id && !localKeys.has(r.payload.id)) {
          state.learningHistory.unshift(Object.assign({ source: 'cloud' }, r.payload));
          changed = true;
        }
        if (r.record_type === 'tutorial_progress' && r.payload && typeof r.record_key === 'string' && r.record_key.startsWith('lesson:')) {
          const idx = Number(r.record_key.slice(7));
          if (Number.isInteger(idx) && ((typeof tutorials!=='undefined'?tutorials:[]))[idx] && !(state.tutorialProgress || {})[idx]?.completed) {
            state.tutorialProgress = state.tutorialProgress || {};
            state.tutorialProgress[idx] = { completed: !!r.payload.completed, at: r.payload.at || r.updated_at, source: 'cloud' };
            changed = true;
          }
        }
      }
      if (changed) { saveState(); if (state.page === 'learning' || state.page === 'tutorials') render(); }
    } catch (err) {
      console.warn('NEXT Learn cloud merge failed', err);
    }
  }

  // ---------- save helpers ----------
  async function recordDiagnosticResult(entry) {
    state.learningHistory.unshift(entry);
    if (state.learningHistory.length > 60) state.learningHistory.length = 60;
    saveState();
    if (window.NEXTCloud?.enabled && window.NEXTCloud.saveMyLearningRecord) {
      try {
        const user = await currentCloudUser();
        if (user) {
          await window.NEXTCloud.saveMyLearningRecord('diagnostic', 'diag:' + entry.id, entry);
          window.NEXTToast?.('Result saved to your NEXT account and this device.', 'success');
          return;
        }
      } catch (err) {
        window.NEXTToast?.('Saved on this device only — cloud save failed: ' + (err && err.message ? err.message : 'unknown error'), 'error');
        return;
      }
    }
    window.NEXTToast?.('Result saved on this device. Sign in to sync it to your NEXT account.', 'success');
  }
  async function recordTutorialComplete(index) {
    state.tutorialProgress = state.tutorialProgress || {};
    state.tutorialProgress[index] = { completed: true, at: new Date().toISOString() };
    saveState();
    const t = ((typeof tutorials!=='undefined'?tutorials:[]))[index];
    if (window.NEXTCloud?.enabled && window.NEXTCloud.saveMyLearningRecord && t) {
      try {
        const user = await currentCloudUser();
        if (user) {
          await window.NEXTCloud.saveMyLearningRecord('tutorial_progress', 'lesson:' + index, { completed: true, at: new Date().toISOString(), title: t.title, subject: t.subject });
          window.NEXTToast?.('Lesson progress saved to your NEXT account and this device.', 'success');
          return;
        }
      } catch (err) {
        window.NEXTToast?.('Saved on this device only — cloud save failed: ' + (err && err.message ? err.message : 'unknown error'), 'error');
        return;
      }
    }
    window.NEXTToast?.('Lesson progress saved on this device. Sign in to sync it to your NEXT account.', 'success');
  }

  // ---------- AI tutor bridge ----------
  const TUTOR_MODES = [
    { id: 'explain', label: 'Explain a topic', hint: 'Explain this topic step by step in simple language, with a Nigerian everyday example.' },
    { id: 'solve', label: 'Solve with me', hint: 'Solve this problem with me step by step, but do not give the final answer until I try.' },
    { id: 'hint', label: 'Give me a hint', hint: 'Give me a hint for this question without revealing the answer.' },
    { id: 'test', label: 'Test my understanding', hint: 'Ask me 3 short questions to test my understanding of this topic, then check my answers.' },
    { id: 'mistake', label: 'Explain my mistake', hint: 'I got this wrong. Explain my mistake and show the correct reasoning.' },
    { id: 'revise', label: 'Help me revise', hint: 'Give me a short revision plan for this topic based on my recent practice.' }
  ];
  function askAI(prefill, autoSend) {
    window.dispatchEvent(new CustomEvent('next-ai:open-with', { detail: { prefill: String(prefill || ''), autoSend: !!autoSend } }));
  }
  function tutorPrefill(mode, ctx) {
    const m = TUTOR_MODES.find(x => x.id === mode) || TUTOR_MODES[0];
    const subject = ctx && ctx.subject ? ctx.subject : 'the topic';
    const topic = ctx && ctx.topic ? ctx.topic : '';
    const q = ctx && ctx.question ? '\n\nQuestion: ' + ctx.question : '';
    const weak = weakTopics(3).map(w => w.topic).join(', ');
    return `NEXT LEARN TUTOR MODE — ${m.label}\n${m.hint}\nSubject: ${subject}${topic ? '\nTopic: ' + topic : ''}${q}` +
      (weak ? `\n\nMy recorded weak topics on this device: ${weak}.` : '') +
      '\n\nPlease teach me step by step, use simple language and a familiar Nigerian example where helpful. Admit when you are unsure, and do not present AI-generated content as an official curriculum or exam question.';
  }

  // ================= RENDERERS =================
  function pct(x) { return Math.round((x || 0) * 100); }
  function bar(frac, label) {
    return `<div class="learn-bar" role="progressbar" aria-label="${esc(label || 'progress')}" aria-valuenow="${pct(frac)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${Math.max(0, Math.min(100, pct(frac)))}%"></i></div>`;
  }
  function cloudBadge() {
    const u = window.NEXT_CURRENT_USER;
    return u ? '<span class="learn-badge cloud">☁ Your saves also sync to your NEXT account</span>'
              : '<span class="learn-badge local">💾 Saved on this device — sign in to sync</span>';
  }

  function sessionSetupView() {
    const objs = objectivesFor('Mathematics').concat(objectivesFor('English'), objectivesFor('Basic Science'));
    const uniq = [...new Set(objs)].slice(0, 14);
    return `
  <div class="learn-shell">
    <button class="btn ghost" type="button" data-learn="back-dash">← Back</button>
    <section class="panel" style="margin-top:10px">
      <div class="panel-head"><h3>🎓 Live teaching session</h3><span>NEXT Buddy + NEXT AI</span></div>
      <p class="field-help">An animated NEXT character will teach you step by step, ask questions along the way, react to your answers, adapt when something is unclear, and finish with a mastery check. Your genuine progress is recorded in NEXT Learn. Choose your subject, topic and level — the vocabulary, examples, explanation depth and question difficulty all adapt (primary, secondary, university or adult).</p>
      <form id="learnSessionForm" class="stack">
        <label>Subject
          <select name="subject">
            ${SUBJECTS.map(s => `<option>${esc(s)}</option>`).join('')}
          </select>
        </label>
        <label>Topic (optional — leave blank for a recommended one)
          <select name="topic"><option value="">Recommended for my level…</option>${uniq.map(o => `<option>${esc(o)}</option>`).join('')}</select>
        </label>
        <label>Your learning level (teaching adapts to this)
          <select name="level">${SESSION_LEVELS.map(l => `<option>${esc(l)}</option>`).join('')}</select>
        </label>
        <button class="btn primary" type="submit">Start session with NEXT Buddy</button>
      </form>
    </section>
  </div>`;
  }
  function sessionView() {
    const s = view.session || view.sessionDone;
    if (view.sessionDone && !view.session) {
      const d = view.sessionDone, e = d.entry;
      const pct = e.total ? Math.round(100 * e.score / e.total) : 0;
      const mastery = e.total && e.score / e.total >= 0.8;
      return `
  <div class="learn-shell">
    <button class="btn ghost" type="button" data-learn="back-dash">← Back to NEXT Learn</button>
    <section class="panel" style="margin-top:10px">
      <div class="panel-head"><h3>${mastery ? '🎉 Well done — mastery check passed' : '📊 Session complete'}</h3><span>${esc(e.subject)} · ${esc(e.level)}</span></div>
      <p>You answered <strong>${e.score} of ${e.total}</strong> check questions correctly (${pct}%). ${mastery ? 'That meets the mastery bar (80%+) — your progress was recorded in NEXT Learn.' : 'Mastery needs 80%+ on the checks, so your result was recorded as practice — no mastery is claimed from finishing alone. Revisit the gaps below and try again.'}</p>
      ${e.gaps && e.gaps.length ? `<p><strong>Still to practise:</strong> ${e.gaps.map(g => esc(g)).join(', ')}</p>` : '<p><strong>No gaps detected</strong> on the questions you answered.</p>'}
      <div class="toolbar"><button class="btn primary" type="button" data-learn="start-session">↻ Teach me again</button><button class="btn secondary" type="button" data-learn="start-diagnostic">Full diagnostic</button><button class="btn secondary" type="button" data-learn="add-to-profile" title="Records this result on your shared professional profile (NEXT Workforce) as demonstrated evidence, saved on this device">👤 Add to my professional profile</button></div>
    </section>
  </div>`;
    }
    if (!s) return dashboard();
    const st = s.steps[s.idx];
    if (!st) return dashboard();
    const qCount = s.steps.filter(x => x.kind === 'question').length;
    const answered = s.steps.filter((x, i) => x.kind === 'question' && s.answers[i] != null).length;
    const fb = s.feedback;
    let body = '';
    if (st.kind === 'text') {
      body = `
      <div class="panel-head"><h3>${esc(st.title)}</h3><span>step ${s.idx + 1}/${s.steps.length}</span></div>
      <div class="learn-session-text">${st.body.split('\n').map(par => `<p>${esc(par)}</p>`).join('')}</div>
      <div class="toolbar">
        <button class="btn primary" type="button" data-learn="session-next">Continue →</button>
        <button class="btn secondary" type="button" data-learn="session-video">▶ Watch a verified video segment</button>
      </div>`;
    } else {
      const q = st.q, ci = q.options.findIndex(o => String(o[1]) === String(q.answer));
      if (s.phase === 'question') {
        body = `
      <div class="panel-head"><h3>❓ ${esc(st.label)}</h3><span>${esc(s.topic)} · ${esc(s.level)}</span></div>
      <p class="learn-session-q">${esc(q.question)}</p>
      <div class="stack">${q.options.map((o, i) => `<button class="btn secondary" type="button" data-learn="session-pick" data-i="${i}">${'ABCD'[i]}. ${esc(o[0])}</button>`).join('')}</div>
      <p class="field-help">Questions come throughout the session, not only at the end. Answer honestly — a wrong answer just means we explain it kindly and adapt.</p>
      <div class="toolbar"><button class="btn secondary" type="button" data-learn="session-video">▶ Watch a verified video segment first</button></div>`;
      } else {
        const ok = fb.ok;
        const rem = fb.remediation;
        body = `
      <div class="panel-head"><h3>${ok ? '✅ Correct — well done!' : 'Not quite — let us fix that together'}</h3><span>${esc(st.label)}</span></div>
      <p class="learn-session-q">${esc(q.question)}</p>
      <div class="stack">${q.options.map((o, i) => `<button class="btn ghost" type="button" disabled style="${i === ci ? 'border-color:var(--ok);color:var(--ok)' : (i === fb.picked ? 'border-color:var(--bad);color:var(--bad)' : '')}">${'ABCD'[i]}. ${esc(o[0])}${i === ci ? ' ✓ correct' : (i === fb.picked ? ' — your answer' : '')}</button>`).join('')}</div>
      ${ok ? '<p>Great! NEXT Buddy is celebrating with you. 🎉</p>' : (fb.loading ? '<p class="field-help">Preparing a kind, level-appropriate explanation of the mistake…</p>' : rem ? `<div class="learn-remediation ${rem.source}">${rem.source === 'ai' ? '<p class="learn-badge ai">✦ Explanation from NEXT AI</p>' : '<p class="learn-badge fallback">Built-in explanation (NEXT AI unavailable) — NOT AI-generated</p>'}<div class="learn-session-text">${rem.text.split('\n').map(par => `<p>${esc(par)}</p>`).join('')}</div></div>` : '<p>Let us look at the explanation in the bank: ' + esc(q.explanation || '') + '</p>')}
      <div class="toolbar">
        ${ok ? '' : '<button class="btn secondary" type="button" data-learn="session-retry">↻ Try this one again</button>'}
        <button class="btn primary" type="button" data-learn="session-next">${s.idx + 1 >= s.steps.length ? 'Finish & record progress' : 'Next →'}</button>
        <button class="btn secondary" type="button" data-learn="session-video">▶ Video segment</button>
      </div>`;
      }
    }
    return `
  <div class="learn-shell">
    <div class="learn-buddy-row">
      <div id="learnBuddyMount" class="learn-buddy-mount" aria-label="NEXT Buddy, your animated teaching character"></div>
      <div style="flex:1;min-width:0">
        <button class="btn ghost" type="button" data-learn="back-dash">← Exit session</button>
        <button class="btn ghost" type="button" id="learnBuddyVoice" data-learn="session-voice" data-mode="${esc(s.voiceMode || 'play')}">${({ play: '🔊 Voice', pause: '⏸ Pause', resume: '▶ Resume', mute: '🔇 Mute', stop: '⏹ Stop', unsupported: '🔇 Voice off' })[s.voiceMode || 'play']}</button>
        ${s.voiceMode === 'unsupported' && s.voiceNote ? `<small class="field-help" style="display:block;margin-top:6px">${esc(s.voiceNote)}</small>` : ''}
      </div>
    </div>
    <section class="panel" style="margin-top:10px">
      <div class="learn-progress"><div style="width:${Math.round(100 * s.idx / s.steps.length)}%"></div></div>
      <p class="field-help">Session progress: step ${s.idx + 1}/${s.steps.length} · check questions answered ${answered}/${qCount}${s.gaps.length ? ' · gaps so far: ' + s.gaps.map(g => esc(g)).join(', ') : ''}</p>
      ${body}
    </section>
    <div class="learn-video-overlay" id="learnSessionVideo" hidden>
      <div class="learn-video-overlay-card">
        <div class="panel-head"><h3>▶ Verified video segment</h3><button class="btn ghost" type="button" data-learn="session-close-video">✕ Close (session state kept)</button></div>
        <div id="learnSessionVideoMount"></div>
      </div>
    </div>
  </div>`;
  }
  function dashboard() {
    const p = getProfile();
    const stats = allStats();
    const overall = overallProgress();
    const weak = weakTopics(5);
    const rec = recommendedLesson();
    const cont = continueLearning();
    const rows = history().slice(0, 5);
    const act = recentActivity(6);
    const challenge = dailyChallenge();
    const ach = achievements();
    const goal = state.learningGoals || {};
    const sched = state.studySchedule || {};
    const todayKey = dateKey();
    const weekDone = Object.keys(sched).filter(k => sched[k] && k >= weekStartKey()).length;
    const name = (p.displayName || (window.NEXT_CURRENT_USER && (window.NEXT_CURRENT_USER.user_metadata?.full_name || window.NEXT_CURRENT_USER.email)) || 'Learner').toString().split(' ')[0];
    const hour = new Date().getHours();
    const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const isNew = !rows.length && !tutorialDone();

    return `
  <div class="learn-shell">
    <section class="learn-hero">
      <div class="learn-hero-copy">
        <span class="learn-eyebrow">NEXT LEARN · YOUR AI LEARNING COMPANION</span>
        <h2 class="section-title">${esc(greet)}, ${esc(name)} 👋</h2>
        <p class="section-sub">Assess what you know, find your gaps, learn, practise and track your improvement — in Mathematics, English and Basic Science.</p>
        <div class="learn-hero-actions">
          ${isNew ? '<button class="btn primary" type="button" data-learn="start-diagnostic">🎯 Start your first diagnostic</button>'
                  : (cont ? `<button class="btn primary" type="button" data-learn="continue">▶ ${esc(cont.label)}</button>` : '<button class="btn primary" type="button" data-learn="start-diagnostic">Start a diagnostic</button>')}
          <button class="btn secondary" type="button" data-learn="open-practice">✏️ Quick practice</button>
          <button class="btn secondary" type="button" data-learn="start-ai-quiz" title="NEXT AI writes 5 original questions for you (falls back to built-in questions when unavailable)">✦ AI quiz · 5 questions</button>
          <button class="btn secondary" type="button" data-learn="start-session" title="An animated NEXT character teaches you a topic live, asks questions along the way and checks your understanding">🎓 Live teaching session</button>
          <button class="btn ghost" type="button" data-learn="open-tutorials">▷ Tutorials</button>
          <button class="btn ghost" type="button" data-learn="ask-ai">✦ Ask NEXT AI</button>
        </div>
        <div class="learn-hero-meta">${cloudBadge()} <span class="learn-badge">${p.level ? esc(p.level) : 'Level not set'}</span></div>
      </div>
      <div class="learn-hero-stats">
        <div class="learn-stat"><strong>${overall == null ? '—' : pct(overall) + '%'}</strong><small>overall practice score</small></div>
        <div class="learn-stat"><strong>${rows.length}</strong><small>practice sessions</small></div>
        <div class="learn-stat"><strong>${streak()}</strong><small>day study streak</small></div>
        <div class="learn-stat"><strong>${tutorialDone()}/${((typeof tutorials!=='undefined'?tutorials:[])).length}</strong><small>lessons done</small></div>
      </div>
    </section>

    ${(() => {
      const ns = nextStep();
      const steps = journeySteps();
      const doneCount = steps.filter(s => s.done).length;
      const btnAttrs = (s) => [s.act && 'data-learn="' + s.act + '"', s.subject && 'data-subject="' + esc(s.subject) + '"', s.topic && 'data-topic="' + esc(s.topic) + '"', s.index != null && 'data-index="' + s.index + '"'].filter(Boolean).join(' ');
      return `
    <section class="panel learn-nextstep">
      <div class="panel-head"><h3>▶ Your next step</h3><span>based on your recorded progress</span></div>
      <p class="learn-nextstep-label">${esc(ns.label || ns.btn)}</p>
      <div class="toolbar" style="flex-wrap:wrap;gap:8px">
        <button class="btn primary" type="button" ${btnAttrs(ns)}>${esc(ns.btn || 'Continue')}</button>
        ${cont ? `<button class="btn ghost" type="button" data-learn="continue">Continue: ${esc(cont.label.replace(/^(Continue: |Practise again: )/, ''))}</button>` : ''}
      </div>
    </section>
    <section class="panel learn-journey">
      <div class="panel-head"><h3>Your learning journey</h3><span>${doneCount}/${steps.length} steps done · from real records only</span></div>
      <ol class="learn-journey-steps">
        ${steps.map((s, i) => `<li class="${s.done ? 'done' : (i === doneCount ? 'current' : '')}">
          <span class="learn-journey-mark">${s.done ? '✓' : (i + 1)}</span>
          <div><strong>${esc(s.label)}</strong><small>${esc(s.detail)}</small></div>
        </li>`).join('')}
      </ol>
    </section>`;
    })()}

    ${isNew ? `
    <section class="panel learn-onboarding">
      <div class="panel-head"><h3>Welcome to NEXT Learn 👋</h3><span>Step 1 of 3</span></div>
      <ol class="learn-steps">
        <li><strong>Take a 5-question diagnostic</strong> in Mathematics, English or Basic Science.</li>
        <li><strong>See your gaps</strong> — the objectives you missed — with explanations.</li>
        <li><strong>Learn and practise</strong> with tutorials, practice sets and NEXT AI, then watch your dashboard update.</li>
      </ol>
      <button class="btn primary" type="button" data-learn="start-diagnostic">Start my first diagnostic →</button>
    </section>` : ''}

    <div class="learn-grid">
      <section class="panel learn-continue">
        <div class="panel-head"><h3>Continue learning</h3><span>pick up where you left off</span></div>
        ${cont ? `<p class="learn-continue-label">${esc(cont.label)}</p>
          <button class="btn primary" type="button" data-learn="continue">Continue →</button>`
        : '<p class="field-help">Nothing in progress yet — start a diagnostic or open a tutorial.</p>'}
        ${rec ? `<hr class="learn-hr"><p class="field-help">Recommended lesson</p>
          <div class="learn-rec"><strong>${esc(rec.t.title)}</strong><small>${esc(rec.t.subject)} · ${esc(rec.t.level)} · ${esc(rec.t.duration)}</small>
          <button class="btn secondary" type="button" data-learn="open-lesson" data-index="${rec.i}">Open lesson →</button></div>` : ''}
      </section>

      <section class="panel learn-challenge">
        <div class="panel-head"><h3>Daily challenge</h3><span>${new Date().toLocaleDateString('en-NG', { weekday: 'long' })}</span></div>
        <p class="learn-challenge-q">${esc(challenge.question)}</p>
        <button class="btn secondary" type="button" data-learn="challenge" data-id="${esc(challenge.id)}">Answer in practice →</button>
      </section>
    </div>

    <section class="panel">
      <div class="panel-head"><h3>Subject progress</h3><span>from your recorded practice on this device</span></div>
      <div class="learn-subjects">
        ${stats.map(({ subject, stats: st }) => `
        <article class="learn-subject tone-${SUBJECT_META[subject].tone}">
          <div class="learn-subject-head"><span class="learn-subject-icon">${SUBJECT_META[subject].icon}</span>
            <div><strong>${esc(subject)}</strong><small>${esc(SUBJECT_META[subject].blurb)}</small></div>
            <span class="learn-subject-score">${st ? pct(st.avg) + '%' : '—'}</span></div>
          ${st ? bar(st.avg, subject + ' average') : '<p class="field-help">No practice yet in ' + esc(subject) + '.</p>'}
          ${st ? `<div class="learn-subject-meta"><span>${st.attempts} session(s)</span><span>best ${pct(st.best)}%</span><span>last ${pct(st.last)}%</span>
            ${(() => { const s = subjectScores(subject); if (s.length < 2) return '<span>not enough sessions to compare yet</span>';
              const first = s[0], last = s[s.length - 1];
              const seq = s.slice(-5).map(x => pct(x) + '%').join(' → ');
              return last > first ? `<span class="trend-up">▲ improving: ${seq} (over ${s.length} recorded session${s.length > 1 ? 's' : ''})</span>`
                                 : `<span>attempts: ${seq} (over ${s.length} recorded session${s.length > 1 ? 's' : ''})</span>`; })()}
          </div>` : ''}
          <div class="learn-subject-actions">
            <button class="btn ghost" type="button" data-learn="practice-subject" data-subject="${esc(subject)}">Practise</button>
            <button class="btn ghost" type="button" data-learn="diagnose-subject" data-subject="${esc(subject)}">Diagnostic</button>
            <button class="btn ghost" type="button" data-learn="tutorials-subject" data-subject="${esc(subject)}">Lessons</button>
          </div>
        </article>`).join('')}
      </div>
    </section>

    <div class="learn-grid">
      <section class="panel">
        <div class="panel-head"><h3>Weak topics & revision path</h3><span>objectives you missed most</span></div>
        ${weak.length ? `<ul class="learn-weak">${weak.map(w => `<li><span>${esc(w.topic)}</span><small>missed ${w.count}×</small>
          <button class="btn ghost" type="button" data-learn="practice-topic" data-topic="${esc(w.topic)}">Practise</button>
          <button class="btn ghost" type="button" data-learn="targeted-practice" data-topic="${esc(w.topic)}" data-subject="${esc(guessSubjectForObjective(w.topic))}">✦ AI practice</button>
          <button class="btn ghost" type="button" data-learn="ask-weak" data-topic="${esc(w.topic)}">✦ Ask AI</button></li>`).join('')}</ul>`
        : '<p class="field-help">No gaps recorded yet — complete a diagnostic and this list appears automatically. More practice is needed before weaknesses can be identified.</p>'}
      </section>

      <section class="panel">
        <div class="panel-head"><h3>Your revision plan</h3><span>built from recorded results & lessons</span></div>
        ${(() => {
          const plan = revisionPlan(4);
          if (!plan.length) return '<p class="field-help">Complete a diagnostic, quiz or practice session and your personalised revision plan appears here — based only on what you actually missed.</p>';
          return `<ul class="learn-weak">${plan.map(w => { const li = recommendLesson(w.topic, w.subject); const lt = ((typeof tutorials!=='undefined'?tutorials:[]))[li]; return `<li><span>${esc(w.topic)}</span><small>${esc(w.subject)} · missed ${w.count}×</small>
            ${lt ? `<button class="btn ghost" type="button" data-learn="open-lesson" data-index="${li}">📖 ${esc(lt.title)}</button>` : ''}
            <button class="btn ghost" type="button" data-learn="targeted-practice" data-topic="${esc(w.topic)}" data-subject="${esc(w.subject)}">✦ AI practice</button>
            <button class="btn ghost" type="button" data-learn="ask-weak" data-topic="${esc(w.topic)}">✦ Revise with AI</button></li>`; }).join('')}</ul>`;
        })()}
      </section>

      <section class="panel">
        <div class="panel-head"><h3>Goals & planner</h3><span>${esc(goal.daysPerWeek || 4)} days/week · ${esc(goal.minutes || 30)} min/day</span></div>
        <p class="field-help">This week: <strong>${weekDone}</strong> of ${esc(goal.daysPerWeek || 4)} planned study day(s) completed${sched[todayKey] ? ' · today ✔' : ' · today not yet marked'}.</p>
        ${bar(weekDone / Math.max(1, Number(goal.daysPerWeek) || 4), 'weekly goal')}
        <div class="toolbar" style="margin-top:10px"><button class="btn secondary" type="button" data-learn="open-planner">Open study planner →</button></div>
      </section>
    </div>

    <div class="learn-grid">
      <section class="panel">
        <div class="panel-head"><h3>Recent learning activity</h3><span>${act.length} shown</span></div>
        ${act.length ? `<div class="learn-history">${act.map(x => `<div class="learn-history-row">
          <strong>${esc(x.icon)}</strong>
          <small>${esc(x.text)} · ${esc(new Date(x.at).toLocaleString('en-NG'))}</small>
        </div>`).join('')}</div>` : '<p class="field-help">No learning activity yet — complete a diagnostic and it appears here automatically.</p>'}
      </section>

      <section class="panel">
        <div class="panel-head"><h3>Achievements</h3><span>earned from real activity</span></div>
        ${ach.length ? `<div class="learn-ach">${ach.map(a => `<div class="learn-ach-item"><span>${a.icon}</span><div><strong>${esc(a.name)}</strong><small>${esc(a.desc)}</small></div></div>`).join('')}</div>`
        : '<p class="field-help">Achievements appear here as you complete diagnostics, lessons and study days.</p>'}
        <hr class="learn-hr"><p class="field-help">NEXT AI tutor modes — each opens NEXT AI with a ready-made instruction</p>
        <div class="learn-modes">${TUTOR_MODES.map(m => `<button class="btn ghost learn-mode" type="button" data-learn="tutor-mode" data-mode="${m.id}" title="${esc(m.hint)}">${esc(m.label)}</button>`).join('')}</div>
        <p class="field-help">Opens NEXT AI (sign-in required to send). AI-generated teaching is not an official curriculum and does not guarantee exam success.</p>
      </section>
    </div>

    <div class="learn-quick-nav">
      <button class="btn ghost" type="button" data-learn="open-profile">👤 My learner profile</button>
      <button class="btn ghost" type="button" data-learn="open-planner">🗓 Study planner</button>
      <button class="btn ghost" type="button" data-learn="open-tutorials">▷ Tutorial library</button>
      <button class="btn ghost" type="button" data-learn="open-notes">📝 My notes</button>
      <button class="btn ghost" type="button" data-learn="legacy-page">📚 Classic learning tools</button>
    </div>
  </div>`;
  }
  function weekStartKey() { const d = new Date(); const monday = new Date(d); monday.setHours(0, 0, 0, 0); monday.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return dateKey(monday); }

  // ---------- diagnostic / practice setup ----------
  function setupView(kind) {
    const subject = (view.setup && view.setup.subject) || 'Mathematics';
    const p = getProfile();
    return `
  <div class="learn-shell">
    <button class="btn ghost" type="button" data-learn="back">← Back to dashboard</button>
    <section class="panel" style="margin-top:10px">
      <div class="panel-head"><h3>${kind === 'diagnostic' ? 'Smart diagnostic' : 'Practice session'}</h3><span>deterministic question bank · AI questions optional</span></div>
      <form id="learnSetupForm" class="form-grid">
        <label>Subject<select class="select" name="subject">${SUBJECTS.map(s => `<option ${s === subject ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
        <label>Class / level<select class="select" name="level">${LEVELS.map(l => `<option ${l === p.level ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        <label>Topic filter (optional)<input class="input" name="topic" maxlength="60" placeholder="e.g. fractions, money, food chains" value="${esc((view.setup && view.setup.topic) || '')}"></label>
        <label>Difficulty<select class="select" name="difficulty">
          <option value="easy" ${(view.setup && view.setup.difficulty) === 'easy' ? 'selected' : ''}>Easy — core questions</option>
          <option value="mixed" ${!view.setup || !view.setup.difficulty || view.setup.difficulty === 'mixed' ? 'selected' : ''}>Mixed — full bank</option>
          <option value="hard" ${(view.setup && view.setup.difficulty) === 'hard' ? 'selected' : ''}>Hard — challenge questions first</option>
        </select></label>
        <label>Questions<select class="select" name="count">
          <option value="5" ${(!view.setup || !view.setup.count || Number(view.setup.count) === 5) || kind === 'diagnostic' ? 'selected' : ''}>5 — quick check</option>
          <option value="10" ${Number(view.setup && view.setup.count) === 10 || (kind === 'practice' && !(view.setup && view.setup.count)) ? 'selected' : ''}>10 — standard session</option>
          <option value="15" ${Number(view.setup && view.setup.count) === 15 ? 'selected' : ''}>15 — deep session</option>
        </select></label>
        <div class="wide toolbar">
          <button class="btn primary" type="submit">${kind === 'diagnostic' ? 'Start diagnostic →' : 'Start practice →'}</button>
          <span class="field-help">Questions come from the built-in bank and work offline. For AI-written questions, use the ✦ AI quiz button on the dashboard (sign-in required; falls back to this bank when AI is unavailable). AI questions are never presented as official exam questions.</span>
        </div>
      </form>
    </section>
  </div>`;
  }

  // ---------- AI quiz setup / loading views (v15.2.0) ----------
  let aiQuizAborted = false;
  function aiQuizSetupView() {
    const subject = (view.setup && view.setup.subject) || 'Mathematics';
    const p = getProfile();
    return `
  <div class="learn-shell">
    <button class="btn ghost" type="button" data-learn="back">← Back to dashboard</button>
    <section class="panel" style="margin-top:10px">
      <div class="panel-head"><h3>✦ AI quiz</h3><span>${AI_QUIZ_COUNT} questions · generated by NEXT AI</span></div>
      <form id="learnAiQuizForm" class="form-grid">
        <label>Subject<select class="select" name="subject">${SUBJECTS.map(s => `<option ${s === subject ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
        <label>Class / level<select class="select" name="level">${LEVELS.map(l => `<option ${l === p.level ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        <label>Topic focus (optional)<input class="input" name="topic" maxlength="60" placeholder="e.g. fractions, money, food chains" value="${esc((view.setup && view.setup.topic) || '')}"></label>
        <label>Difficulty<select class="select" name="difficulty">
          <option value="easy" ${(view.setup && view.setup.difficulty) === 'easy' ? 'selected' : ''}>Easy</option>
          <option value="mixed" ${!view.setup || !view.setup.difficulty || view.setup.difficulty === 'mixed' ? 'selected' : ''}>Mixed</option>
          <option value="hard" ${(view.setup && view.setup.difficulty) === 'hard' ? 'selected' : ''}>Hard</option>
        </select></label>
        <div class="wide toolbar">
          <button class="btn primary" type="submit">✦ Generate my AI quiz →</button>
          <span class="field-help">NEXT AI (sign-in required) writes ${AI_QUIZ_COUNT} original questions with explanations. If AI is unavailable, times out or returns something invalid, you automatically get ${AI_QUIZ_COUNT} built-in questions instead — clearly labelled, never presented as AI-made. Results are saved like any practice result: on this device, and to your NEXT account when signed in.</span>
        </div>
      </form>
    </section>
  </div>`;
  }
  function targetedSetupView() {
    const setup = view.setup || {};
    const p = getProfile();
    const subj = setup.subject || 'Mathematics';
    return `
  <div class="learn-shell">
    <button class="btn ghost" type="button" data-learn="back">← Back to dashboard</button>
    <section class="panel" style="margin-top:10px">
      <div class="panel-head"><h3>✦ Targeted practice</h3><span>3 questions on one weak topic</span></div>
      <form id="learnTargetedForm" class="form-grid">
        <label>Subject<select class="select" name="subject">${SUBJECTS.map(s => `<option ${s === subj ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
        <label>Class / level<select class="select" name="level">${LEVELS.map(l => `<option ${l === p.level ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        <label>Weak topic<input class="input" name="topic" maxlength="60" value="${esc(setup.topic || '')}" placeholder="e.g. Fractions to percentages"></label>
        <label>Difficulty (auto-suggested from your recorded scores)<select class="select" name="difficulty">
          <option value="easy" ${setup.difficulty === 'easy' ? 'selected' : ''}>Easy — rebuild confidence</option>
          <option value="mixed" ${!setup.difficulty || setup.difficulty === 'mixed' ? 'selected' : ''}>Mixed</option>
          <option value="hard" ${setup.difficulty === 'hard' ? 'selected' : ''}>Hard — stretch</option>
        </select></label>
        <div class="wide toolbar">
          <button class="btn primary" type="submit">✦ Generate targeted practice →</button>
          <span class="field-help">NEXT AI (sign-in required) writes 3 original questions on this exact topic, with immediate feedback and a second attempt if you get one wrong. If AI is unavailable, times out or returns something invalid, built-in questions on the same topic are used automatically and clearly labelled as NOT AI-generated. Difficulty is suggested from your real past scores in ${esc(subj)} — change it any time.</span>
        </div>
      </form>
    </section>
  </div>`;
  }
  function explainLoadingView() {
    const ex = view.explain || { ctx: {} };
    return `
  <div class="learn-shell">
    <section class="panel" style="margin-top:10px" id="learnExplainLoading">
      <div class="panel-head"><h3>🔍 Explaining this to you…</h3><span>NEXT AI</span></div>
      ${bar(0.5, 'explanation in progress')}
      <p class="field-help">NEXT AI is writing a personal explanation of <strong>${esc(ex.ctx.objective || 'this topic')}</strong> — why your answer was wrong, why the correct one is right, the steps, and a Nigerian example — plus one short follow-up question. If AI is unavailable or slow, the built-in explanation is shown instead, clearly labelled. You will not be stuck here.</p>
      <div class="toolbar"><button class="btn ghost" type="button" data-learn="abort-ai-quiz">Cancel</button></div>
    </section>
  </div>`;
  }
  function explainView() {
    const ex = view.explain; if (!ex || !ex.result) return dashboard();
    const ctx = ex.ctx, r = ex.result, fu = r.followUp;
    const ai = r.source === 'ai';
    const picked = ex.picked;
    const fuCi = fu ? fu.options.findIndex(o => String(o[1]) === String(fu.answer)) : -1;
    const fuOk = picked != null && fu && picked === fuCi;
    return `
  <div class="learn-shell">
    <button class="btn ghost" type="button" data-learn="explain-back">← Back</button>
    <section class="panel" style="margin-top:10px">
      <div class="panel-head"><h3>🔍 Explain my mistake</h3><span>${esc(ctx.subject)} · ${esc(ctx.objective || '')}</span></div>
      ${ai
        ? '<p class="learn-badge ai" style="display:inline-block;margin:0 0 8px">✦ Explanation generated by NEXT AI for this question</p>'
        : '<p class="learn-badge fallback" style="display:inline-block;margin:0 0 8px">Built-in explanation (NEXT AI unavailable: ' + esc(r.reason || '') + ') — NOT generated by AI</p>'}
      <details class="learn-review-item miss" open>
        <summary><span class="learn-mark">✗</span> ${esc(ctx.question)}</summary>
        <div class="learn-review-body">
          <p><strong>Your answer:</strong> ${ctx.myAnswer != null ? esc(ctx.options[ctx.myAnswer]) : '— (not answered)'} · <strong>Correct:</strong> ${esc(ctx.options[ctx.correctIndex])}</p>
        </div>
      </details>
      <div class="learn-explanation">${renderAiText(r.explanation)}</div>
      <div class="toolbar" style="margin-top:10px"><button class="btn ghost" type="button" data-learn="save-explanation">📝 Save explanation to notes</button></div>
    </section>
    ${fu ? `
    <section class="panel" style="margin-top:12px">
      <div class="panel-head"><h3>Check your understanding</h3><span>one short follow-up question (not a quiz result)</span></div>
      <div class="learn-qcard">
        <h3 class="learn-question">${esc(fu.question)}</h3>
        <div class="learn-options" role="radiogroup" aria-label="Follow-up answer options">
          ${fu.options.map((opt, i) => `
          <button class="learn-option ${picked === i ? 'selected' : ''}" type="button" data-learn="explain-pick" data-i="${i}" role="radio" aria-checked="${picked === i}" ${ex.done && fuOk ? 'disabled' : ''}>
            <b>${'ABCD'[i]}</b><span>${esc(opt[0])}</span></button>`).join('')}
        </div>
        ${ex.done ? `<div class="learn-feedback ${fuOk ? 'ok' : 'miss'}" role="status">
          <strong>${fuOk ? '✓ Well done — you understood it!' : '✗ Not quite yet.'}</strong>
          <p><strong>Correct answer:</strong> ${esc(fu.options[fuCi][0])}</p>
          <p>${esc(fu.explanation || '')}</p>
        </div>` : ''}
      </div>
      ${ex.done ? `<hr class="learn-hr">
      ${fuOk
        ? '<p class="field-help">Nice — this follow-up check is saved only as an explanation note, never as a quiz or diagnostic result.</p>'
        : `<p class="field-help">Still tricky? That's normal. This check is not counted as a quiz result.</p>
           <div class="toolbar"><button class="btn primary" type="button" data-learn="targeted-practice" data-topic="${esc(ctx.objective || '')}" data-subject="${esc(ctx.subject)}">✦ Targeted practice on ${esc(ctx.objective || 'this topic')}</button></div>`}
      <div class="toolbar" style="margin-top:8px"><button class="btn ghost" type="button" data-learn="explain-back">← Back to ${ex.from === 'result' ? 'results' : 'practice'}</button></div>` : ''}
    </section>` : '<section class="panel" style="margin-top:12px"><div class="panel-head"><h3>Check your understanding</h3><span>follow-up</span></div><p class="field-help">No extra built-in question is available for this topic, so no follow-up is shown. Review the explanation above, open a related lesson, or try targeted practice.</p><div class="toolbar"><button class="btn secondary" type="button" data-learn="targeted-practice" data-topic="' + esc(ctx.objective || '') + '" data-subject="' + esc(ctx.subject) + '">✦ Targeted practice on ' + esc(ctx.objective || 'this topic') + '</button></div></section>'}
  </div>`;
  }
  function aiQuizLoadingView() {
    return `
  <div class="learn-shell">
    <section class="panel" style="margin-top:10px" id="learnAiQuizLoading">
      <div class="panel-head"><h3>✦ Generating your AI quiz…</h3><span>NEXT AI · ${AI_QUIZ_COUNT} questions</span></div>
      ${bar(0.5, 'quiz generation in progress')}
      <p class="field-help">Asking NEXT AI for ${AI_QUIZ_COUNT} original questions about ${esc((view.aiQuizSetup && view.aiQuizSetup.subject) || 'your subject')}${view.aiQuizSetup && view.aiQuizSetup.topic ? ' — ' + esc(view.aiQuizSetup.topic) : ''}… This normally takes a few seconds. If it takes too long or fails, built-in questions are used automatically, so you are never stuck here.</p>
      <div class="toolbar"><button class="btn ghost" type="button" data-learn="abort-ai-quiz">Cancel</button></div>
    </section>
  </div>`;
  }

  // ---------- run view (one question at a time) ----------
  function runView() {
    const r = view.run; if (!r) return dashboard();
    const q = r.questions[r.index];
    const answered = r.answers.filter(a => a != null).length;
    const ci = q.options.findIndex(o => String(o[1]) === String(q.answer));
    const picked = r.answers[r.index];
    const fb = (r.kind === 'targeted' && picked != null) ? { ok: picked === ci } : null;
    return `
  <div class="learn-shell">
    <section class="panel">
      <div class="panel-head"><h3>${esc(r.kind === 'diagnostic' ? 'Diagnostic' : r.kind === 'ai-quiz' ? 'AI quiz' : r.kind === 'targeted' ? 'Targeted practice' : 'Practice')} · ${esc(r.subject)}</h3>
        <span>Question ${r.index + 1} of ${r.questions.length} · ${answered} answered</span></div>
      ${(r.kind === 'ai-quiz' || r.kind === 'targeted') ? (r.quizSource === 'ai'
        ? '<p class="learn-badge ai" style="display:inline-block;margin:0 0 8px">✦ Questions generated by NEXT AI for you — original practice questions, not official exam questions</p>'
        : '<p class="learn-badge fallback" style="display:inline-block;margin:0 0 8px">Built-in questions — NEXT AI unavailable (' + esc(r.quizReason || 'not signed in') + '). These were NOT generated by AI.</p>') : ''}
      ${bar((r.index + 1) / r.questions.length, 'assessment progress')}
      <div class="learn-qcard" data-qid="${esc(q.id)}">
        <p class="learn-qobjective">Objective: ${esc(q.objective)}</p>
        <h3 class="learn-question">${esc(q.question)}</h3>
        <div class="learn-options" role="radiogroup" aria-label="Answer options">
          ${q.options.map((opt, i) => `
          <button class="learn-option ${r.answers[r.index] === i ? 'selected' : ''}" type="button" data-learn="pick" data-i="${i}" role="radio" aria-checked="${r.answers[r.index] === i}" ${fb && fb.ok ? 'disabled' : ''}>
            <b>${'ABCD'[i]}</b><span>${esc(opt[0])}</span></button>`).join('')}
        </div>
        ${fb ? `<div class="learn-feedback ${fb.ok ? 'ok' : 'miss'}" role="status">
          <strong>${fb.ok ? '✓ Correct!' : '✗ Not quite — you can try this question again.'}</strong>
          <p><strong>Correct answer:</strong> ${esc(q.options[ci][0])}</p>
          <p>${esc(q.explanation || '')}</p>
          ${fb.ok ? '' : '<button class="btn secondary" type="button" data-learn="retry-q">↻ Try this question again</button> <button class="btn secondary" type="button" data-learn="explain-mistake" data-q="' + r.index + '">🔍 Explain this to me</button>'}
        </div>` : ''}
      </div>
      <div class="toolbar" style="margin-top:14px">
        <button class="btn ghost" type="button" data-learn="prev" ${r.index === 0 ? 'disabled' : ''}>← Previous</button>
        ${r.index < r.questions.length - 1 ? '<button class="btn secondary" type="button" data-learn="next">Next →</button>' : ''}
        <button class="btn primary" type="button" data-learn="submit-run">${r.index === r.questions.length - 1 ? 'Submit answers' : 'Submit early…'}</button>
        <button class="btn ghost" type="button" data-learn="abort">Cancel</button>
      </div>
      <p class="field-help">Submitting early asks for confirmation. Unanswered questions count as incorrect — nothing is submitted accidentally.</p>
    </section>
  </div>`;
  }

  // ---------- result view ----------
  function resultView() {
    const res = view.result; if (!res) return dashboard();
    const { entry, questions, answers } = res;
    const pctScore = entry.total ? Math.round(entry.score / entry.total * 100) : 0;
    return `
  <div class="learn-shell">
    <section class="panel learn-result-hero tone-${res.subject === 'English' ? 'english' : res.subject === 'Basic Science' ? 'science' : 'math'}">
      <div><span class="learn-eyebrow">${esc(entry.kind === 'diagnostic' ? 'DIAGNOSTIC RESULT' : entry.kind === 'ai-quiz' ? 'AI QUIZ RESULT' : entry.kind === 'targeted' ? 'TARGETED PRACTICE RESULT' : 'PRACTICE RESULT')}</span>
        ${entry.kind === 'ai-quiz' || entry.kind === 'targeted' ? (entry.quizSource === 'ai'
          ? '<span class="learn-badge ai">✦ AI-generated quiz</span>'
          : '<span class="learn-badge fallback">Built-in questions (AI unavailable — not AI-generated)</span>') : ''}
        <h2 class="section-title">${entry.score} / ${entry.total} correct · ${pctScore}%</h2>
        <p class="section-sub">${esc(entry.subject)} · ${esc(entry.level)} · ${esc(new Date(entry.completedAt).toLocaleString('en-NG'))}</p></div>
      ${bar(entry.score / Math.max(1, entry.total), 'score')}
    </section>
    <div class="learn-grid">
      ${(entry.kind === 'ai-quiz' || entry.kind === 'targeted') ? (() => {
        const improving = improvingTopics(entry, questions, answers);
        const recIdx = recommendLesson((entry.gaps && entry.gaps[0]) || '', entry.subject);
        const recT = ((typeof tutorials!=='undefined'?tutorials:[]))[recIdx];
        return `<section class="panel learn-personal-feedback">
        <div class="panel-head"><h3>Personal feedback</h3><span>from this session's real answers</span></div>
        <p class="field-help">Attempted <strong>${entry.total}</strong> · correct <strong>${entry.score}</strong> · incorrect <strong>${entry.total - entry.score}</strong> · score <strong>${pctScore}%</strong>${entry.firstTryScore != null ? ` · correct on first try <strong>${entry.firstTryScore}/${entry.total}</strong>` : ''}.</p>
        ${improving.length ? `<p class="field-help">✅ Improving: <strong>${esc(improving.join(', '))}</strong> — these were gaps in your earlier ${esc(entry.subject)} sessions and you got them right now.</p>` : ''}
        ${entry.gaps && entry.gaps.length ? `<p class="field-help">🎯 Still need attention: <strong>${esc(entry.gaps.join(', '))}</strong>.</p>` : '<p class="field-help">🎉 No gaps this time — every objective was answered correctly.</p>'}
        <hr class="learn-hr"><p class="field-help">Recommended next:</p>
        <div class="toolbar" style="flex-wrap:wrap;gap:8px">
          ${recT ? `<button class="btn primary" type="button" data-learn="open-lesson" data-index="${recIdx}">📖 ${esc(recT.title)}</button>` : ''}
          ${entry.gaps && entry.gaps.length ? `<button class="btn secondary" type="button" data-learn="targeted-practice" data-topic="${esc(entry.gaps[0])}" data-subject="${esc(entry.subject)}">✦ Targeted AI practice on ${esc(entry.gaps[0])}</button>` : ''}
          <button class="btn secondary" type="button" data-learn="start-ai-quiz">✦ New AI quiz</button>
        </div>
      </section>`;
      })() : ''}
      <section class="panel">
        <div class="panel-head"><h3>Your answers & explanations</h3><span>mistake review</span></div>
        <div class="learn-review">
        ${questions.map((q, i) => {
          const mine = answers[i]; const correctIdx = q.options.findIndex(o => String(o[1]) === String(q.answer));
          const ok = mine === correctIdx;
          return `<details class="learn-review-item ${ok ? 'ok' : 'miss'}" ${ok ? '' : 'open'}>
            <summary><span class="learn-mark">${ok ? '✓' : '✗'}</span> ${esc(q.question)}</summary>
            <div class="learn-review-body">
              <p><strong>Your answer:</strong> ${mine == null ? '— (not answered)' : esc(q.options[mine][0])} · <strong>Correct:</strong> ${esc(q.options[correctIdx][0])}</p>
              <p><strong>Objective:</strong> ${esc(q.objective)}</p>
              <p><strong>Explanation:</strong> ${esc(q.explanation || 'No explanation recorded for this question.')}</p>
              <button class="btn ghost" type="button" data-learn="save-note" data-q="${i}">📝 Save explanation to notes</button>
              <button class="btn primary" type="button" data-learn="explain-mistake" data-q="${i}">🔍 Explain this to me</button>
              <button class="btn ghost" type="button" data-learn="ask-mistake" data-q="${i}">✦ Ask NEXT AI about this</button>
            </div></details>`;
        }).join('')}
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h3>Knowledge gaps & next steps</h3><span>from this session only</span></div>
        ${entry.gaps && entry.gaps.length ? `<p class="field-help">Objectives to review:</p><ul class="learn-weak">${entry.gaps.map(g => `<li><span>${esc(g)}</span>
          <button class="btn ghost" type="button" data-learn="practice-topic" data-topic="${esc(g)}">Practise</button>
          <button class="btn ghost" type="button" data-learn="targeted-practice" data-topic="${esc(g)}" data-subject="${esc(entry.subject)}">✦ AI practice</button>
          <button class="btn ghost" type="button" data-learn="ask-weak" data-topic="${esc(g)}">✦ Ask AI</button></li>`).join('')}</ul>`
        : '<p class="field-help">No gaps in this session — every objective was answered correctly. 🎉</p>'}
        <hr class="learn-hr">
        <p class="field-help">Recommended next:</p>
        <div class="toolbar" style="flex-wrap:wrap;gap:8px">
          <button class="btn primary" type="button" data-learn="retry">🔁 Retry fresh questions</button>
          <button class="btn secondary" type="button" data-learn="practice-subject" data-subject="${esc(entry.subject)}">More ${esc(entry.subject)} practice</button>
          <button class="btn secondary" type="button" data-learn="tutorials-subject" data-subject="${esc(entry.subject)}">Related lessons →</button>
          <button class="btn ghost" type="button" data-learn="back">Dashboard</button>
        </div>
        <p class="field-help" id="learnResultSaveNote">${esc(entry.saveNote || '')}</p>
      </section>
    </div>
  </div>`;
  }

  // ---------- profile ----------
  function profileView() {
    const p = getProfile();
    return `
  <div class="learn-shell">
    <button class="btn ghost" type="button" data-learn="back">← Back to dashboard</button>
    <section class="panel" style="margin-top:10px">
      <div class="panel-head"><h3>My learner profile</h3><span>used only to personalise NEXT Learn on this device / your account</span></div>
      <form id="learnProfileForm" class="form-grid">
        <label>Display name (optional)<input class="input" name="displayName" maxlength="40" value="${esc(p.displayName)}" placeholder="e.g. Ada"></label>
        <label>Age range<select class="select" name="ageRange"><option value="">Prefer not to say</option>${AGE_RANGES.map(a => `<option ${a === p.ageRange ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></label>
        <label>Class / level<select class="select" name="level">${LEVELS.map(l => `<option ${l === p.level ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        <label>Preferred language<select class="select" name="language">${LANGUAGES.map(l => `<option ${l === p.language ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        <label class="wide">Learning goal (optional)<textarea class="input" name="goals" rows="2" maxlength="300" placeholder="e.g. Score 80%+ in Basic Science before the term ends">${esc(p.goals)}</textarea></label>
        <label>Daily study target (minutes)<input class="input" type="number" name="dailyTarget" min="10" max="240" step="5" value="${Number(p.dailyTarget) || 30}"></label>
        <label class="wide">Subject interests<br>${SUBJECTS.map(s => `<label class="learn-check"><input type="checkbox" name="interests" value="${esc(s)}" ${(p.interests || []).includes(s) ? 'checked' : ''}> ${esc(s)}</label>`).join(' ')}</label>
        <label class="wide">Preferred study days<br>${['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'].map(d => `<label class="learn-check"><input type="checkbox" name="studyDays" value="${d}" ${(p.studyDays || []).includes(d) ? 'checked' : ''}> ${d.slice(0, 3)}</label>`).join(' ')}</label>
        <div class="wide toolbar"><button class="btn primary" type="submit">Save profile</button><span class="field-help" id="learnProfileNote">${p.restoredFromCloud ? 'Restored from your NEXT account on ' + esc(new Date(p.restoredAt || p.cloudSavedAt).toLocaleString('en-NG')) + '. ' : ''}${p.cloudSavedAt ? 'Last synced to your NEXT account: ' + esc(new Date(p.cloudSavedAt).toLocaleString('en-NG')) + '. ' : 'Not synced to your NEXT account yet — saved on this device only. '}We never assume your class, age or exam board — you choose them.</span></div>
      </form>
    </section>
  </div>`;
  }

  // ---------- planner ----------
  function plannerView() {
    const goal = state.learningGoals || {};
    const sched = state.studySchedule || {};
    const tasks = Array.isArray(state.learningTasks) ? state.learningTasks : [];
    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const today = new Date(); const monday = new Date(today); monday.setHours(0, 0, 0, 0); monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    const weekKeys = days.map((d, i) => { const dt = new Date(monday); dt.setDate(monday.getDate() + i); return { day: d, key: dateKey(dt), dateLabel: dt.toLocaleDateString('en-NG', { day: 'numeric', month: 'short' }) }; });
    const target = Math.max(1, Math.min(7, Number(goal.daysPerWeek) || 4));
    const minutes = Math.max(10, Math.min(240, Number(goal.minutes) || 30));
    const doneDays = weekKeys.filter(w => sched[w.key]).length;
    const alloc = goal.subjectMinutes || {};
    return `
  <div class="learn-shell">
    <button class="btn ghost" type="button" data-learn="back">← Back to dashboard</button>
    <div class="learn-grid" style="margin-top:10px">
      <section class="panel">
        <div class="panel-head"><h3>Weekly study planner</h3><span>${esc(goal.daysPerWeek || 4)} days · ${esc(goal.minutes || 30)} min/day</span></div>
        <form id="learnGoalForm" class="form-grid">
          <label>Study days per week<select class="select" name="daysPerWeek">${[2, 3, 4, 5, 6, 7].map(n => `<option value="${n}" ${n === target ? 'selected' : ''}>${n} day(s)</option>`).join('')}</select></label>
          <label>Minutes per day<input class="input" type="number" name="minutes" min="10" max="240" step="5" value="${minutes}"></label>
          <div class="wide toolbar"><button class="btn secondary" type="submit">Save goals</button><span class="field-help">Saved on this device${window.NEXT_CURRENT_USER ? ' and synced to your NEXT account' : ''}.</span></div>
        </form>
        <h4 class="learn-h4">This week</h4>
        <div class="learn-week">${weekKeys.map(w => `
          <button class="learn-day ${sched[w.key] ? 'done' : ''} ${w.key === dateKey(today) ? 'today' : ''}" type="button" data-learn="toggle-day" data-key="${w.key}" aria-pressed="${!!sched[w.key]}">
            <b>${w.day.slice(0, 3)}</b><small>${esc(w.dateLabel)}</small><span>${sched[w.key] ? '✔ done' : 'mark studied'}</span></button>`).join('')}</div>
        ${bar(doneDays / target, 'weekly goal')}
        <p class="field-help">${doneDays}/${target} planned day(s) completed this week · study streak: <strong>${streak()} day(s)</strong></p>
        <h4 class="learn-h4">Minutes per subject (weekly)</h4>
        <form id="learnAllocForm" class="form-grid">
          ${SUBJECTS.map(s => `<label>${esc(s)} (min/week)<input class="input" type="number" name="alloc_${esc(s)}" min="0" max="600" step="5" value="${Number(alloc[s]) || 0}"></label>`).join('')}
          <div class="wide toolbar"><button class="btn secondary" type="submit">Save allocation</button></div>
        </form>
      </section>
      <section class="panel">
        <div class="panel-head"><h3>Study tasks</h3><span>${tasks.filter(t => t.done).length}/${tasks.length} done</span></div>
        <form id="learnTaskForm" class="form-grid">
          <label>Task<input class="input" name="title" required maxlength="120" placeholder="e.g. Revise fractions to percentages"></label>
          <label>Subject<select class="select" name="subject">${SUBJECTS.map(s => `<option>${esc(s)}</option>`).join('')}</select></label>
          <div class="wide toolbar"><button class="btn secondary" type="submit">Add task</button></div>
        </form>
        <div class="learn-tasks">${tasks.length ? tasks.slice().reverse().map(t => `
          <div class="learn-task ${t.done ? 'done' : ''}">
            <label class="learn-check"><input type="checkbox" data-learn="toggle-task" data-id="${esc(t.id)}" ${t.done ? 'checked' : ''}></label>
            <div><strong>${esc(t.title)}</strong><small>${esc(t.subject)} · added ${esc(new Date(t.createdAt).toLocaleDateString('en-NG'))}</small></div>
            <button class="btn ghost" type="button" data-learn="delete-task" data-id="${esc(t.id)}" aria-label="Delete task">✕</button>
          </div>`).join('') : '<p class="field-help">No tasks yet. Add one above — it stays on this device.</p>'}</div>
        <p class="field-help">Reminders: NEXT does not access your calendar or send messages on its own. If you granted browser notification permission for study reminders, they appear as ordinary browser notifications on planned days.</p>
      </section>
    </div>
  </div>`;
  }

  // ---------- notes ----------
  function notesView() {
    const notes = getNotes();
    return `
  <div class="learn-shell">
    <button class="btn ghost" type="button" data-learn="back">← Back to dashboard</button>
    <div class="learn-grid" style="margin-top:10px">
      <section class="panel">
        <div class="panel-head"><h3>My notes & saved explanations</h3><span>saved on this device only</span></div>
        <form id="learnNoteForm" class="form-grid">
          <label>Title<input class="input" name="title" required maxlength="120" placeholder="e.g. How to convert fractions to percentages"></label>
          <label>Subject<select class="select" name="subject">${SUBJECTS.map(s => `<option>${esc(s)}</option>`).join('')}<option>General</option></select></label>
          <label class="wide">Note<textarea class="input" name="body" rows="5" required maxlength="4000" placeholder="Write or paste your revision notes…"></textarea></label>
          <div class="wide toolbar"><button class="btn secondary" type="submit">Save note</button><span class="field-help">Notes are stored in this browser only. They are not uploaded and are never sent to NEXT AI unless you paste them into a chat yourself.</span></div>
        </form>
      </section>
      <section class="panel">
        <div class="panel-head"><h3>Saved notes</h3><span>${notes.length}</span></div>
        <div class="learn-notes">${notes.length ? notes.slice().reverse().map(n => `
          <details class="learn-note"><summary><b>${esc(n.title)}</b> <small>${esc(n.subject)} · ${esc(new Date(n.createdAt).toLocaleDateString('en-NG'))}</small></summary>
            <p>${esc(n.body).replace(/\n/g, '<br>')}</p>
            <div class="toolbar"><button class="btn ghost" type="button" data-learn="delete-note" data-id="${esc(n.id)}">Delete</button>
            <button class="btn ghost" type="button" data-learn="ask-note" data-id="${esc(n.id)}">✦ Ask NEXT AI about this note</button></div>
          </details>`).join('') : '<p class="field-help">No notes yet. Explanations from your practice results can be saved here with one click.</p>'}</div>
      </section>
    </div>
  </div>`;
  }

  // ---------- tutorial library ----------
  window.NEXT_LEARN_TUTORIALS_PAGE = function () {
    if (view.name === 'lesson') return lessonView(); // lesson player lives on the tutorials page
    const list = (typeof tutorials!=='undefined'?tutorials:[]);
    const progress = state.tutorialProgress || {};
    const q = (view.libQ || '').toLowerCase();
    const subj = view.libSubject || '';
    const lvl = view.libLevel || '';
    const rows = list.map((t, i) => ({ t, i, done: !!(progress[i] && progress[i].completed), started: !!progress[i] }))
      .filter(x => (!subj || x.t.subject === subj) && (!lvl || x.t.level === lvl) && (!q || (x.t.title + ' ' + x.t.topic + ' ' + x.t.subject).toLowerCase().includes(q)));
    const rec = recommendedLesson();
    const recent = rows.filter(x => x.started && !x.done).slice(0, 3);
    const doneCount = list.filter((t, i) => progress[i] && progress[i].completed).length;
    return `
  <div class="learn-shell">
    <div class="learn-tut-head">
      <div><span class="learn-eyebrow">NEXT LEARN · TUTORIAL LIBRARY</span>
        <h2 class="section-title">Guided lessons with worked examples</h2>
        <p class="section-sub">Simple explanations, familiar Nigerian examples, knowledge checks and practice. ${doneCount}/${list.length} completed on this device.</p></div>
      ${bar(doneCount / Math.max(1, list.length), 'library progress')}
    </div>
    <div class="toolbar learn-filters">
      <input class="input" id="learnTutSearch" placeholder="Search lessons…" value="${esc(view.libQ || '')}">
      <select class="select" id="learnTutSubject"><option value="">All subjects</option>${SUBJECTS.map(s => `<option ${s === subj ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
      <select class="select" id="learnTutLevel"><option value="">All levels</option>${['Beginner', 'Intermediate', 'Advanced'].map(l => `<option ${l === lvl ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
      <button class="btn ghost" type="button" data-learn="goto-dashboard">← NEXT Learn home</button>
    </div>
    ${rec && !rec.done ? `<section class="panel learn-rec-strip"><div><span class="learn-eyebrow">RECOMMENDED FOR YOU</span>
      <strong>${esc(rec.t.title)}</strong> <small>${esc(rec.t.subject)} · ${esc(rec.t.topic)}</small></div>
      <button class="btn primary" type="button" data-learn="open-lesson" data-index="${rec.i}">Start lesson →</button></section>` : ''}
    ${recent.length ? `<section class="panel"><div class="panel-head"><h3>In progress</h3></div><div class="learn-lesson-row">
      ${recent.map(x => `<button class="btn secondary" type="button" data-learn="open-lesson" data-index="${x.i}">▶ ${esc(x.t.title)}</button>`).join(' ')}</div></section>` : ''}
    <div class="learn-lesson-grid">
      ${rows.map(x => `
      <article class="learn-lesson tone-${SUBJECT_META[x.t.subject] ? SUBJECT_META[x.t.subject].tone : 'math'} ${x.done ? 'done' : ''}">
        <div class="learn-lesson-top"><span class="learn-lesson-icon">${x.done ? '✔' : '▷'}</span>
          <span class="tag">${esc(x.t.subject)}</span><span class="tag">${esc(x.t.level)}</span><span class="tag">${esc(x.t.duration)}</span></div>
        <h4>${esc(x.t.title)}</h4>
        <p>${esc(x.t.topic)}</p>
        <div class="toolbar"><button class="btn ${x.done ? 'ghost' : 'secondary'}" type="button" data-learn="open-lesson" data-index="${x.i}">${x.done ? 'Review lesson' : 'Open lesson'} →</button>
        <button class="btn ghost" type="button" data-learn="ask-lesson" data-index="${x.i}">✦ Ask AI</button></div>
      </article>`).join('')}
    </div>
    ${!rows.length ? '<div class="empty">No lessons match your filters.</div>' : ''}
    <section class="panel" style="margin-top:14px"><div class="panel-head"><h3>Need a custom lesson?</h3></div>
      <p class="field-help">The classic Tutorials page has a lesson studio that builds a full lesson with NEXT AI from your own notes (sign-in required). AI-built lessons are labelled as AI-generated and are not official curriculum material.</p>
      <button class="btn secondary" type="button" data-learn="legacy-tutorials">Open lesson studio →</button></section>
  </div>`;
  };

  // ---------- lesson player (10-part structure) ----------
  function lessonView() {
    const li = view.lesson; const list = (typeof tutorials!=='undefined'?tutorials:[]); const t = list[li]; if (!t) return dashboard();
    const checks = (typeof tutorialChecks!=='undefined'?tutorialChecks:[]);
    const check = checks[li % checks.length] || { question: 'Explain this topic in your own words.', answer: '', hint: 'Try!' };
    const progress = state.tutorialProgress || {};
    const done = !!(progress[li] && progress[li].completed);
    const scenes = lessonScenes(t, li, check);
    const s = scenes[Math.min(view.lessonScene || 0, scenes.length - 1)];
    const nextIdx = list.findIndex((x, i) => i > li && !(progress[i] && progress[i].completed));
    return `
  <div class="learn-shell">
    <button class="btn ghost" type="button" data-learn="back-tutorials">← Tutorial library</button>
    <section class="panel learn-lesson-player" style="margin-top:10px">
      <div class="panel-head"><h3>${esc(t.title)}</h3><span>${esc(t.subject)} · ${esc(t.level)} · ${esc(t.duration)}</span></div>
      ${bar((Math.min(view.lessonScene || 0, scenes.length - 1) + 1) / scenes.length, 'lesson progress')}
      <p class="field-help">Part ${Math.min(view.lessonScene || 0, scenes.length - 1) + 1} of ${scenes.length} · ${esc(s.kicker)}</p>
      <h3 class="learn-lesson-h">${esc(s.title)}</h3>
      <div class="learn-lesson-body">${s.body}</div>
      ${s.check ? `
      <form class="learn-check-form" data-learn-form="lesson-check" data-index="${li}">
        <label><strong>${esc(check.question)}</strong><small class="field-help">Hint: ${esc(check.hint || '')}</small>
        <input class="input" name="answer" required autocomplete="off" placeholder="Type your answer"></label>
        <button class="btn secondary" type="submit">Check answer</button><span class="field-help" id="learnCheckFeedback"></span>
      </form>` : ''}
      <div class="toolbar" style="margin-top:14px">
        <button class="btn ghost" type="button" data-learn="lesson-prev" ${(view.lessonScene || 0) === 0 ? 'disabled' : ''}>← Previous</button>
        <button class="btn primary" type="button" data-learn="lesson-next">${(view.lessonScene || 0) >= scenes.length - 1 ? 'Go to completion options ↓' : 'Next part →'}</button>
      </div>
    </section>
    <section class="panel" style="margin-top:12px" id="learnLessonFinish">
      <div class="panel-head"><h3>Finish & next steps</h3><span>${done ? 'completed ✔' : 'not completed yet'}</span></div>
      <div class="toolbar" style="flex-wrap:wrap;gap:8px">
        ${done ? '<span class="learn-badge cloud">✔ Completed</span>' : '<button class="btn primary" type="button" data-learn="complete-lesson" data-index="' + li + '">Mark lesson complete</button>'}
        ${nextIdx >= 0 ? `<button class="btn secondary" type="button" data-learn="open-lesson" data-index="${nextIdx}">Next lesson: ${esc(list[nextIdx].title)} →</button>` : ''}
        <button class="btn ghost" type="button" data-learn="ask-lesson" data-index="${li}">✦ Ask NEXT AI about this lesson</button>
        <button class="btn ghost" type="button" data-learn="practice-subject" data-subject="${esc(t.subject)}">Practise ${esc(t.subject)} →</button>
      </div>
      <p class="field-help">Built-in preview lesson. Completing it is saved on this device${window.NEXT_CURRENT_USER ? ' and to your NEXT account' : ''} — it is not a school grade or certificate.</p>
    </section>
  </div>`;
  }
  function lessonScenes(t, li, check) {
    const naira = t.subject === 'Mathematics';
    const moneyEx = naira
      ? 'Worked example (Nigerian context): A market woman buys 5 baskets of tomatoes at ₦2,000 each and sells all of them for ₦12,500. Her profit is 12,500 − (5 × 2,000) = 12,500 − 10,000 = ₦2,500.'
      : t.subject === 'English'
        ? 'Worked example (Nigerian context): In the sentence “The pupils are reading their books in class”, the subject is “The pupils”, the verb is “are reading”, and “their books” tells us what is being read. Subject + verb must agree.'
        : 'Worked example (Nigerian context): If you boil drinking water for at least 1 minute and let it cool in a clean covered container, you reduce the germs that can cause stomach upset. Observe, then conclude — that is the scientific method at home.';
    return [
      { kicker: 'LESSON OBJECTIVE', title: 'What you will learn', body: `<p><strong>Objective:</strong> ${esc(t.topic)}</p><p>By the end of this lesson you should be able to explain how to ${esc(String(t.topic).replace(/\.$/, '').toLowerCase())} in your own words, and answer a short check question.</p>` },
      { kicker: 'INTRODUCTION', title: t.title, body: `<p>${esc(t.title)} belongs to <strong>${esc(t.subject)}</strong> (${esc(t.level)} level, about ${esc(t.duration)}).</p><p>You see this idea in everyday Nigerian life — at the market, in school, at home or on the road. We will connect the idea to those situations.</p>` },
      { kicker: 'EXPLANATION', title: 'The key idea, simply', body: `<p>${esc(t.topic)} means using clear steps to reach an answer or understanding — not guessing.</p><ul><li>Read the question or situation carefully.</li><li>Identify what is asked.</li><li>Apply the rule or steps.</li><li>Check your answer makes sense.</li></ul>` },
      { kicker: 'WORKED EXAMPLE 1', title: 'Step by step', body: `<p>${moneyEx}</p>` },
      { kicker: 'WORKED EXAMPLE 2', title: 'Another angle', body: `<p>Try the same idea with different numbers or words. Change one thing at a time and predict what happens before you calculate — this is how scientists and strong readers think.</p>` },
      { kicker: 'PRACTICAL EXAMPLE', title: 'In your own environment', body: `<p>Think of a time you used this at home, in school or in your neighbourhood — for example counting change in ₦50 and ₦100 notes, reading a notice at school, or observing what happens to ice in the sun. Write one sentence about it in your notes.</p>` },
      { kicker: 'KNOWLEDGE CHECK', title: 'Check yourself', body: `<p>Answer the check question below. If you are unsure, use the hint first — asking for a hint is a smart learning move.</p>`, check: true },
      { kicker: 'PRACTICE', title: 'Practise now', body: `<p>Open a 5-question practice set for <strong>${esc(t.subject)}</strong> to apply this lesson, then review any mistakes with their explanations.</p>` },
      { kicker: 'SUMMARY', title: 'Remember this', body: `<ul><li>${esc(t.title)} — ${esc(t.topic)}</li><li>Read carefully, apply the steps, check your answer.</li><li>Use everyday Nigerian examples to make it stick.</li></ul>` },
      { kicker: 'COMPLETE', title: 'Finish the lesson', body: `<p>Mark the lesson complete to update your NEXT Learn dashboard, streak and achievements. Then continue to the next recommended lesson or a practice set.</p>` }
    ];
  }

  // ================= PAGE ENTRY =================
  window.NEXT_LEARN_PAGE = function () {
    extendBanks();
    switch (view.name) {
      case 'diagnostic-setup': case 'practice-setup': return setupView(view.name === 'diagnostic-setup' ? 'diagnostic' : 'practice');
      case 'ai-quiz-setup': return aiQuizSetupView();
      case 'targeted-setup': return targetedSetupView();
      case 'explain-loading': return explainLoadingView();
      case 'explain': return explainView();
      case 'session-setup': return sessionSetupView();
      case 'session': return sessionView();
      case 'ai-quiz-loading': return aiQuizLoadingView();
      case 'run': return runView();
      case 'result': return resultView();
      case 'profile': return profileView();
      case 'planner': return plannerView();
      case 'notes': return notesView();
      case 'lesson': return lessonView();
      default: return dashboard();
    }
  };

  // ================= EVENTS (delegated on the persistent #content) =================
  const content = document.getElementById('content');
  if (content) {
    content.addEventListener('click', async ev => {
      const b = ev.target.closest('[data-learn]'); if (!b) return;
      const act = b.dataset.learn;
      const page = state.page;
      if (page !== 'learning' && page !== 'tutorials' && !['back', 'goto-dashboard', 'back-tutorials', 'open-tutorials'].includes(act)) return;
      ev.preventDefault();
      const L = (name, extra) => { if (state.page !== 'learning') { setPage('learning'); } go(name, extra); };

      if (act === 'start-diagnostic') L('diagnostic-setup', { setup: { subject: 'Mathematics', difficulty: 'mixed' } });
      else if (act === 'start-session') L('session-setup', {});
      else if (act === 'targeted-practice') {
        const subj = b.dataset.subject || guessSubjectForObjective(b.dataset.topic) || 'Mathematics';
        L('targeted-setup', { setup: { subject: subj, topic: b.dataset.topic || '', difficulty: suggestDifficulty(subj) } });
      }
      else if (act === 'start-ai-quiz') L('ai-quiz-setup', { setup: { subject: weakestSubject(), topic: (weakTopics(1)[0] || {}).topic || '', difficulty: suggestDifficulty(weakestSubject()) } });
      else if (act === 'abort-ai-quiz') { aiQuizAborted = true; view.name = 'dashboard'; view.run = null; view.explain = null; render(); }
      else if (act === 'diagnose-subject') L('diagnostic-setup', { setup: { subject: b.dataset.subject || 'Mathematics', difficulty: 'mixed' } });
      else if (act === 'open-practice') L('practice-setup', { setup: { subject: 'Mathematics', difficulty: 'mixed' } });
      else if (act === 'practice-subject') L('practice-setup', { setup: { subject: b.dataset.subject || 'Mathematics', difficulty: 'mixed', count: 5 } });
      else if (act === 'practice-topic') L('practice-setup', { setup: { subject: guessSubjectForObjective(b.dataset.topic), topic: b.dataset.topic || '', difficulty: 'mixed', count: 5 } });
      else if (act === 'challenge') {
        extendBanks();
        let subj = 'Mathematics', topic = '';
        for (const s of SUBJECTS) {
          const hit = (diagnosticBanks[s] || []).find(q => q.id === b.dataset.id);
          if (hit) { subj = s; topic = hit.objective || ''; break; }
        }
        L('practice-setup', { setup: { subject: subj, topic, difficulty: 'mixed', count: 5 } });
      }
      else if (act === 'continue') {
        const c = continueLearning();
        if (!c) { L('dashboard'); return; }
        if (c.kind === 'lesson') { if (state.page !== 'tutorials') setPage('tutorials'); view.name = 'lesson'; view.lesson = c.index; view.lessonScene = 0; render(); }
        else L('practice-setup', { setup: { subject: c.subject, difficulty: 'mixed', count: 5 } });
      }
      else if (act === 'open-tutorials' || act === 'tutorials-subject') { setPage('tutorials'); view.libSubject = b.dataset.subject || ''; view.name = 'dashboard'; render(); window.scrollTo({ top: 0 }); }
      else if (act === 'goto-dashboard') { setPage('learning'); view.name = 'dashboard'; render(); }
      else if (act === 'back') { if (state.page === 'tutorials') { setPage('learning'); } view.name = 'dashboard'; view.run = null; view.result = null; render(); }
      else if (act === 'back-tutorials') { setPage('tutorials'); view.name = 'dashboard'; render(); }
      else if (act === 'open-lesson') { if (state.page !== 'tutorials') setPage('tutorials'); view.name = 'lesson'; view.lesson = Number(b.dataset.index); view.lessonScene = 0; render(); }
      else if (act === 'open-profile') L('profile');
      else if (act === 'open-planner') L('planner');
      else if (act === 'open-notes') L('notes');
      else if (act === 'legacy-page') { window.NEXT_LEARN_PAGE = null; render(); window.NEXTToast?.('Showing the classic learning tools page for this view. Reload to return to NEXT Learn.', 'info'); }
      else if (act === 'legacy-tutorials') { window.NEXT_LEARN_TUTORIALS_PAGE = null; render(); }
      else if (act === 'ask-ai') askAI(tutorPrefill('explain', { subject: 'Mathematics' }), false);
      else if (act === 'tutor-mode') askAI(tutorPrefill(b.dataset.mode, { subject: (getProfile().interests || [])[0] || 'Mathematics' }), false);
      else if (act === 'ask-weak') askAI(tutorPrefill('revise', { subject: guessSubjectForObjective(b.dataset.topic), topic: b.dataset.topic }), false);
      else if (act === 'ask-lesson') { const t = ((typeof tutorials!=='undefined'?tutorials:[]))[Number(b.dataset.index)]; askAI(tutorPrefill('explain', { subject: t ? t.subject : '', topic: t ? t.title + ' — ' + t.topic : '' }), false); }
      else if (act === 'explain-mistake') {
        const qi = Number(b.dataset.q);
        let ctx = null, from = 'dashboard';
        if (view.result && view.result.questions[qi]) {
          const res = view.result, q = res.questions[qi];
          const ci = q.options.findIndex(o => String(o[1]) === String(q.answer));
          ctx = { subject: res.entry.subject, level: res.entry.level, objective: q.objective, question: q.question,
                  options: q.options.map(o => o[0]), myAnswer: res.answers[qi], correctIndex: ci, questionId: q.id,
                  bankExplanation: q.explanation || '' };
          from = 'result';
        } else if (view.run && view.run.questions[qi]) {
          const r = view.run, q = r.questions[qi];
          const ci = q.options.findIndex(o => String(o[1]) === String(q.answer));
          ctx = { subject: r.subject, level: r.level, objective: q.objective, question: q.question,
                  options: q.options.map(o => o[0]), myAnswer: r.answers[qi], correctIndex: ci, questionId: q.id,
                  bankExplanation: q.explanation || '' };
          from = 'run';
        }
        if (!ctx) return;
        aiQuizAborted = false;
        view.explain = { ctx, from, picked: null, done: false, result: null };
        go('explain-loading');
        generateExplanation(ctx).then(res2 => {
          if (aiQuizAborted || !view.explain || view.name !== 'explain-loading') return;
          view.explain.result = res2;
          // device-local log of explanation sessions (never uploaded, never counted as quiz results)
          try {
            const rows = loadExplained();
            rows.unshift({ id: 'ex-' + Date.now().toString(36), subject: ctx.subject, objective: ctx.objective, questionId: ctx.questionId, source: res2.source, at: new Date().toISOString() });
            saveExplained(rows.slice(0, 30));
          } catch (_) {}
          go('explain');
        });
      }
      else if (act === 'session-pick') {
        const s = view.session; if (!s || s.phase !== 'question') return;
        const step = s.steps[s.idx]; if (!step || step.kind !== 'question') return;
        const q = step.q; const ci = q.options.findIndex(o => String(o[1]) === String(q.answer));
        const picked = Number(b.dataset.i);
        if (s.answers[s.idx] != null) return; // locked after answering
        s.answers[s.idx] = picked;
        const ok = picked === ci;
        if (s.firstTry[s.idx] == null) s.firstTry[s.idx] = ok;
        if (ok) { s.score = (s.score || 0) + 1; } else if (!s.gaps.includes(q.objective)) s.gaps.push(q.objective);
        s.phase = 'feedback'; s.feedback = { ok, ci, picked, remediation: null, loading: !ok };
        render();
        if (!ok) {
          setBuddyState('correct');
          aiRemediation(s.subject, s.level, s.topic, q, q.options[picked][0], q.options[ci][0]).then(r => {
            if (view.session !== s) return;
            s.feedback.remediation = r; s.feedback.loading = false; render();
          });
        } else { setBuddyState('celebrate'); }
      }
      else if (act === 'session-retry') {
        const s = view.session; if (!s || !s.feedback) return;
        s.answers[s.idx] = null; s.phase = 'question'; s.feedback = null; render();
      }
      else if (act === 'session-next') {
        const s = view.session; if (!s) return;
        s.feedback = null; s.idx++;
        if (s.idx >= s.steps.length) { finishSession(s); return; }
        const st = s.steps[s.idx];
        s.phase = st.kind === 'question' ? 'question' : 'step';
        setBuddyState(st.buddy || (st.kind === 'question' ? 'thinking' : 'idle'));
        if (st.kind === 'text') speakStep(st);
        render();
      }
      else if (act === 'session-video') {
        const s = view.session; if (!s) return;
        openSessionVideo(s);
      }
      else if (act === 'session-close-video') { closeSessionVideo(); }
      else if (act === 'session-voice') {
        const s = view.session; if (!s) return;
        const mode = s.voiceMode || 'play';
        if (buddy && window.NEXT_BUDDY.speechSupported) {
          if (mode === 'play') { const st = s.steps[s.idx]; if (st && st.kind === 'text') speakStep(st); else { setBuddyState('speaking'); buddy.speak('Let us continue with ' + (s.topic || 'this topic') + '.', {}); } s.voiceMode = 'pause'; }
          else if (mode === 'pause') { buddy.pauseSpeech(); s.voiceMode = 'resume'; }
          else if (mode === 'resume') { buddy.resumeSpeech(); s.voiceMode = 'mute'; }
          else if (mode === 'mute') { buddy.setMuted(true); s.voiceMode = 'stop'; }
          else { buddy.stopSpeech(); buddy.setMuted(false); setBuddyState('idle'); s.voiceMode = 'play'; }
        } else {
          s.voiceMode = 'unsupported';
          s.voiceNote = 'Speech synthesis is not supported in this browser — the lesson is fully readable and the character still animates.';
        }
        render();
      }
      else if (act === 'add-to-profile') {
        const e = (view.sessionDone && view.sessionDone.entry) || (view.result && view.result.entry);
        if (e) {
          window.dispatchEvent(new CustomEvent('next-workforce:add-evidence', { detail: e }));
          window.NEXTToast?.('Result added to your professional profile (saved on this device). Open “My profile” to see it.', 'success');
        }
      }
      else if (act === 'explain-pick') {
        const ex = view.explain; if (!ex || !ex.result || !ex.result.followUp || ex.picked != null) return;
        ex.picked = Number(b.dataset.i); ex.done = true; render();
      }
      else if (act === 'explain-back') {
        const ex = view.explain;
        if (ex && ex.from === 'result' && view.result) { view.explain = null; go('result'); }
        else if (ex && ex.from === 'run' && view.run) { view.explain = null; go('run'); }
        else { view.explain = null; view.name = 'dashboard'; render(); }
      }
      else if (act === 'save-explanation') {
        const ex = view.explain; if (!ex || !ex.result) return;
        const notes = getNotes();
        notes.push({ id: 'note-' + Date.now().toString(36), title: (ex.ctx.objective || 'Explanation') + ' — explanation', subject: ex.ctx.subject,
          body: 'Question: ' + ex.ctx.question + '\nMy answer: ' + (ex.ctx.myAnswer != null ? ex.ctx.options[ex.ctx.myAnswer] : 'none') + '\nCorrect answer: ' + ex.ctx.options[ex.ctx.correctIndex] + '\n\nExplanation (' + (ex.result.source === 'ai' ? 'NEXT AI' : 'built-in, not AI-generated') + '):\n' + ex.result.explanation + (ex.result.followUp ? '\n\nFollow-up check: ' + ex.result.followUp.question + '\nCorrect: ' + ex.result.followUp.options.find(o => String(o[1]) === String(ex.result.followUp.answer))[0] + ' — ' + ex.result.followUp.explanation : ''),
          createdAt: new Date().toISOString() });
        saveNotes(notes); window.NEXTToast?.('Explanation saved to your notes (this device).', 'success');
      }
      else if (act === 'ask-mistake') {
        const res = view.result; const q = res && res.questions[Number(b.dataset.q)];
        askAI(tutorPrefill('mistake', { subject: res ? res.entry.subject : '', topic: q ? q.objective : '', question: q ? q.question + ' (my answer was: ' + (res.answers[Number(b.dataset.q)] != null ? q.options[res.answers[Number(b.dataset.q)]][0] : 'none') + ')' : '' }), true);
      }
      else if (act === 'ask-note') {
        const n = getNotes().find(x => x.id === b.dataset.id);
        if (n) askAI('Please help me revise this note I saved in NEXT Learn (subject: ' + n.subject + '):\n\n' + n.body.slice(0, 1500), false);
      }
      else if (act === 'save-note') {
        const res = view.result; const i = Number(b.dataset.q); const q = res && res.questions[i];
        if (!q) return;
        const notes = getNotes();
        notes.push({ id: 'note-' + Date.now().toString(36), title: q.objective + ' — explanation', subject: res.entry.subject, body: q.question + '\n\nCorrect answer: ' + q.options.find(o => String(o[1]) === String(q.answer))[0] + '\n\n' + (q.explanation || ''), createdAt: new Date().toISOString() });
        saveNotes(notes); window.NEXTToast?.('Explanation saved to your notes (this device).', 'success');
      }
      else if (act === 'pick') {
        const r = view.run; if (!r) return;
        r.answers[r.index] = Number(b.dataset.i);
        if (r.kind === 'targeted') {
          r.firstTry = r.firstTry || r.questions.map(() => null);
          if (r.firstTry[r.index] == null) {
            const q0 = r.questions[r.index];
            const ci0 = q0.options.findIndex(o => String(o[1]) === String(q0.answer));
            r.firstTry[r.index] = (r.answers[r.index] === ci0);
          }
        }
        render();
      }
      else if (act === 'retry-q') { const r = view.run; if (r && r.kind === 'targeted' && r.answers[r.index] != null) { r.answers[r.index] = null; render(); } }
      else if (act === 'prev') { const r = view.run; if (r && r.index > 0) { r.index--; render(); } }
      else if (act === 'next') { const r = view.run; if (r && r.index < r.questions.length - 1) { r.index++; render(); } }
      else if (act === 'abort') { if (confirm('Leave this session? Your answers so far will be discarded.')) { view.run = null; go('dashboard'); } }
      else if (act === 'submit-run') {
        const r = view.run; if (!r) return;
        const unanswered = r.answers.filter(a => a == null).length;
        if (unanswered && !confirm(unanswered + ' question(s) are unanswered and will count as incorrect. Submit anyway?')) return;
        finishRun(r);
      }
      else if (act === 'retry') { const res = view.result; if (!res) return; if (res.entry.kind === 'ai-quiz') L('ai-quiz-setup', { setup: { subject: res.entry.subject, topic: res.entry.topic || '', difficulty: res.entry.difficulty || 'mixed' } }); else if (res.entry.kind === 'targeted') L('targeted-setup', { setup: { subject: res.entry.subject, topic: res.entry.topic || '', difficulty: suggestDifficulty(res.entry.subject) } }); else L('practice-setup', { setup: { subject: res.entry.subject, topic: res.entry.topic || '', difficulty: res.entry.difficulty || 'mixed', count: res.questions.length } }); }
      else if (act === 'toggle-day') {
        const sched = state.studySchedule || {}; const k = b.dataset.key;
        sched[k] = !sched[k]; state.studySchedule = sched; saveState(); render();
      }
      else if (act === 'toggle-task') {
        const tasks = Array.isArray(state.learningTasks) ? state.learningTasks : [];
        const t = tasks.find(x => x.id === b.dataset.id); if (t) { t.done = !t.done; state.learningTasks = tasks; saveState(); render(); }
      }
      else if (act === 'delete-task') {
        state.learningTasks = (Array.isArray(state.learningTasks) ? state.learningTasks : []).filter(x => x.id !== b.dataset.id); saveState(); render();
      }
      else if (act === 'delete-note') {
        saveNotes(getNotes().filter(x => x.id !== b.dataset.id)); render();
      }
      else if (act === 'complete-lesson') {
        await recordTutorialComplete(Number(b.dataset.index));
        view.name = 'dashboard'; render();
      }
      else if (act === 'lesson-prev') { view.lessonScene = Math.max(0, (view.lessonScene || 0) - 1); render(); }
      else if (act === 'lesson-next') {
        const total = 10; const cur = view.lessonScene || 0;
        if (cur >= total - 1) {
          render();
          document.getElementById('learnLessonFinish')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else { view.lessonScene = cur + 1; render(); window.scrollTo({ top: 0 }); }
      }
    });

    content.addEventListener('submit', async ev => {
      const f = ev.target;
      if (f.id === 'learnSessionForm') {
        ev.preventDefault();
        const d = new FormData(f);
        const subject = String(d.get('subject') || 'Mathematics');
        const topic = String(d.get('topic') || '').trim();
        const level = String(d.get('level') || SESSION_LEVELS[1]);
        view.session = buildSessionPlan(subject, topic, level);
        view.session.idx = 0; view.session.phase = 'step'; view.session.score = 0;
        go('session');
        const st = view.session.steps[0];
        setBuddyState(st.buddy || 'encouraging');
        if (st.kind === 'text') speakStep(st);
      } else if (f.id === 'learnTargetedForm') {
        ev.preventDefault();
        const d = new FormData(f);
        const setup = {
          subject: String(d.get('subject') || 'Mathematics'),
          level: String(d.get('level') || LEVELS[2]),
          topic: String(d.get('topic') || '').trim(),
          difficulty: String(d.get('difficulty') || suggestDifficulty(String(d.get('subject') || 'Mathematics')))
        };
        aiQuizAborted = false;
        view.aiQuizSetup = setup;
        go('ai-quiz-loading');
        generateAiQuiz(Object.assign({}, setup, { count: 3 })).then(res => {
          if (aiQuizAborted || view.name !== 'ai-quiz-loading') return;
          view.run = {
            kind: 'targeted', subject: setup.subject, level: setup.level, topic: setup.topic,
            difficulty: setup.difficulty, questions: res.questions,
            answers: res.questions.map(() => null), firstTry: res.questions.map(() => null), index: 0,
            quizSource: res.source, quizReason: res.reason || null
          };
          go('run');
        });
      } else if (f.id === 'learnAiQuizForm') {
        ev.preventDefault();
        const d = new FormData(f);
        const setup = {
          subject: String(d.get('subject') || 'Mathematics'),
          level: String(d.get('level') || LEVELS[2]),
          topic: String(d.get('topic') || '').trim(),
          difficulty: String(d.get('difficulty') || 'mixed')
        };
        aiQuizAborted = false;
        view.aiQuizSetup = setup;
        go('ai-quiz-loading');
        // generate in the background; the loading view always resolves (AI or fallback)
        generateAiQuiz(setup).then(res => {
          if (aiQuizAborted || view.name !== 'ai-quiz-loading') return;
          view.run = {
            kind: 'ai-quiz', subject: setup.subject, level: setup.level, topic: setup.topic,
            difficulty: setup.difficulty, questions: res.questions,
            answers: res.questions.map(() => null), index: 0,
            quizSource: res.source, quizReason: res.reason || null
          };
          go('run');
        });
      } else if (f.id === 'learnSetupForm') {
        ev.preventDefault();
        const d = new FormData(f);
        const subject = String(d.get('subject') || 'Mathematics');
        const level = String(d.get('level') || LEVELS[2]);
        const topic = String(d.get('topic') || '').trim();
        const difficulty = String(d.get('difficulty') || 'mixed');
        const count = Math.max(1, Math.min(15, Number(d.get('count')) || 5));
        const kind = view.name === 'diagnostic-setup' ? 'diagnostic' : 'practice';
        const questions = pickQuestions(subject, topic, count, difficulty);
        if (!questions.length) { window.NEXTToast?.('No questions match that topic filter — try a different word.', 'error'); return; }
        view.run = { kind, subject, level, topic, difficulty, questions, answers: questions.map(() => null), index: 0 };
        go('run');
      } else if (f.id === 'learnProfileForm') {
        ev.preventDefault();
        const d = new FormData(f);
        const interests = d.getAll('interests'); const studyDays = d.getAll('studyDays');
        await saveProfile({
          displayName: String(d.get('displayName') || '').trim(),
          ageRange: String(d.get('ageRange') || ''),
          level: String(d.get('level') || LEVELS[2]),
          language: String(d.get('language') || 'English'),
          goals: String(d.get('goals') || '').trim(),
          dailyTarget: Math.max(10, Math.min(240, Number(d.get('dailyTarget')) || 30)),
          interests: interests.length ? interests : ['Mathematics'],
          studyDays: studyDays
        });
        const note = document.getElementById('learnProfileNote');
        if (note) note.textContent = 'Profile saved' + (window.NEXT_CURRENT_USER ? ' and synced to your NEXT account.' : ' on this device — sign in to sync.');
        render();
      } else if (f.id === 'learnGoalForm') {
        ev.preventDefault();
        const d = new FormData(f);
        state.learningGoals = Object.assign({}, state.learningGoals, { daysPerWeek: Number(d.get('daysPerWeek')) || 4, minutes: Math.max(10, Math.min(240, Number(d.get('minutes')) || 30)) });
        saveState(); render();
        window.NEXTToast?.('Study goals saved on this device' + (window.NEXT_CURRENT_USER ? ' and synced to your NEXT account.' : ' — sign in to sync.'), 'success');
      } else if (f.id === 'learnAllocForm') {
        ev.preventDefault();
        const d = new FormData(f); const alloc = {};
        for (const s of SUBJECTS) alloc[s] = Math.max(0, Math.min(600, Number(d.get('alloc_' + s)) || 0));
        state.learningGoals = Object.assign({}, state.learningGoals, { subjectMinutes: alloc });
        saveState(); render();
      } else if (f.id === 'learnTaskForm') {
        ev.preventDefault();
        const d = new FormData(f);
        const tasks = Array.isArray(state.learningTasks) ? state.learningTasks : [];
        tasks.push({ id: 'task-' + Date.now().toString(36), title: String(d.get('title') || '').trim(), subject: String(d.get('subject') || 'Mathematics'), done: false, createdAt: new Date().toISOString() });
        state.learningTasks = tasks; saveState(); render();
      } else if (f.id === 'learnNoteForm') {
        ev.preventDefault();
        const d = new FormData(f);
        const notes = getNotes();
        notes.push({ id: 'note-' + Date.now().toString(36), title: String(d.get('title') || '').trim(), subject: String(d.get('subject') || 'General'), body: String(d.get('body') || ''), createdAt: new Date().toISOString() });
        saveNotes(notes); render();
        window.NEXTToast?.('Note saved on this device.', 'success');
      } else if (f.dataset && f.dataset.learnForm === 'lesson-check') {
        ev.preventDefault();
        const d = new FormData(f); const ans = String(d.get('answer') || '').trim().toLowerCase();
        const checks = (typeof tutorialChecks!=='undefined'?tutorialChecks:[]); const li = Number(f.dataset.index);
        const check = checks[li % checks.length] || { answer: '' };
        const fb = document.getElementById('learnCheckFeedback');
        const ok = check.answer && ans.replace(/[^a-z0-9]/g, '') === String(check.answer).toLowerCase().replace(/[^a-z0-9]/g, '');
        if (fb) fb.textContent = ok ? '✓ Correct — well done!' : 'Not quite. Hint: ' + (check.hint || 're-read the explanation above.');
      }
    });

    content.addEventListener('input', ev => {
      if (ev.target.id === 'learnTutSearch') { view.libQ = ev.target.value; debounceLibFilter(); }
    });
    content.addEventListener('change', ev => {
      if (ev.target.id === 'learnTutSubject') { view.libSubject = ev.target.value; render(); }
      if (ev.target.id === 'learnTutLevel') { view.libLevel = ev.target.value; render(); }
    });
    let libTimer = null;
    function debounceLibFilter() { clearTimeout(libTimer); libTimer = setTimeout(() => render(), 250); }
  }

  function finishSession(s) {
    const total = s.steps.filter(x => x.kind === 'question').length || 1;
    const entry = {
      id: 'lr-' + Date.now().toString(36), kind: 'teaching-session', subject: s.subject,
      level: s.level, topic: s.topic, difficulty: 'mixed',
      score: s.score || 0, total, gaps: s.gaps, completedAt: new Date().toISOString(), source: 'local'
    };
    view.result = { entry, questions: s.steps.filter(x => x.kind === 'question').map(x => x.q), answers: s.steps.filter(x => x.kind === 'question').map(x => s.answers[s.steps.indexOf(x)] ?? null) };
    view.session = null; view.sessionDone = { entry, firstTry: s.firstTry };
    go('session');
    recordDiagnosticResult(entry); // existing local + cloud learning_records path
  }

  function finishRun(r) {
    let score = 0; const gaps = [];
    const detailed = r.questions.map((q, i) => {
      const correctIdx = q.options.findIndex(o => String(o[1]) === String(q.answer));
      const ok = r.answers[i] === correctIdx;
      if (ok) score++; else if (!gaps.includes(q.objective)) gaps.push(q.objective);
      return { q, ok };
    });
    const entry = {
      id: 'lr-' + Date.now().toString(36), kind: r.kind, subject: r.subject, level: r.level,
      topic: r.topic || '', difficulty: r.difficulty, score, total: r.questions.length,
      gaps, completedAt: new Date().toISOString(), source: 'local',
      quizSource: (r.kind === 'ai-quiz' || r.kind === 'targeted') ? (r.quizSource || 'fallback') : undefined,
      firstTryScore: r.kind === 'targeted' && Array.isArray(r.firstTry) ? r.firstTry.filter(Boolean).length : undefined
    };
    view.result = { entry, questions: r.questions, answers: r.answers };
    view.run = null;
    go('result');
    recordDiagnosticResult(entry); // local save + best-effort cloud save with visible failure
  }

  // merge cloud records when the session changes
  window.addEventListener('next-learn:open-session', () => { if (state.page !== 'learning') setPage('learning'); view.name = 'session-setup'; view.session = null; render(); setTimeout(postRender, 0); });
  window.addEventListener('next-auth-changed', () => { mergeCloudRecords(); });
  window.addEventListener('next:cloud-modules-ready', () => { mergeCloudRecords(); });
  if (window.NEXT_CURRENT_USER) mergeCloudRecords();
  window.addEventListener('next-learning-cloud-saved', () => mergeCloudRecords());

  // expose a tiny API for next-ai.js tutor deep-links
  window.NEXT_LEARN = { askAI, tutorPrefill, getProfile, weakTopics, buildLearningContext, buildTutorialContext, generateAiQuiz, parseAiQuiz, AI_QUIZ_COUNT, suggestDifficulty, recommendLesson, revisionPlan, subjectScores, improvingTopics, generateExplanation, parseAiExplanation, renderAiText, journeySteps, nextStep, recentActivity, weakestSubject, SESSION_LEVELS, version: '16.2.3' };
})();
