# RYZE Presentation Script — NEXT Learn (v15.7.0)

*Primary focus: AI in Education. Supporting: Accessible Education; Student Wellbeing & Productivity. ~3 minutes + live demo.*

---

**1. The problem (30s)**
"Students in Nigeria often practise blindly. They do questions, get a score, and still don't know *what* they don't know. Many tools either give answers without teaching, work only online, or aren't built for our context. A student in Ikorodu with one shared phone and unstable network needs something that teaches, works offline, and respects their data."

**2. Why NEXT exists (20s)**
"NEXT is a civic-tech platform for Nigeria, and NEXT Learn is its learning companion. The promise is simple: **NEXT doesn't just give students answers — it helps them understand what they don't know, learn it, practise it, and measure their improvement.**"

**3. The AI-powered approach (45s)**
"The journey is one connected loop: **assess → identify gaps → learn → practise → get feedback → explain mistakes → check understanding → revise → measure.** You take a short diagnostic; NEXT shows exactly which objectives you missed. It recommends the right lesson, lets you practise, and when you get something wrong, **'Explain this to me'** walks through the concept, why your answer was wrong, why the correct one is right, the steps, and a real Nigerian example — then checks understanding with one follow-up question. AI quizzes and targeted practice are generated on the fly by our authenticated AI assistant, matched to your level and your actual weak topics."

**4. Personalisation & honesty (30s)**
"Everything is personalised from *your recorded performance only* — weak topics, difficulty suggestions, revision plan, progress trends. If AI is unavailable, you automatically get built-in questions, and the interface says clearly that they were **not** AI-generated. We never fabricate progress, and we never claim improvement from a single score — trends need at least two recorded sessions."

**5. Accessibility & Nigerian context (20s)**
"Mobile-first from 360px up, large touch targets, keyboard and focus support, reduced-motion respected, plain age-appropriate English, and examples students actually live — naira and market prices, danfo fares, harmattan, generators, school life. The question banks and lessons work fully offline."

**6. Technical architecture (30s)**
"A static HTML/CSS/vanilla-JS single-page app on a dedicated Supabase project. Learning records live in one owner-scoped `learning_records` table behind Row Level Security — we verified live that anonymous access is denied. AI runs through a single authenticated Edge Function with per-user rate limiting and bounded, sanitized context — no provider keys in the browser, notes never leave the device, and the AI never sees community or health data. Everything degrades gracefully offline."

**7. Limitations — said out loud (20s)**
"To be clear about evidence: we verified the live Supabase project's connectivity, that anonymous database access is rejected by RLS, and that the AI endpoint requires a signed-in user — tested live against the real project. Signed-in AI round-trips were tested against a mocked backend because this environment has no test-account credentials; in this signed-out demo you'll see the clearly-labelled built-in fallback, and signed in you'd see real AI with a ✦ badge. There is no public deployment URL yet — the app runs from the ZIP with one command. We claim no school partnerships, no measured learning outcomes, and no exam guarantees — AI-generated teaching is labelled as not curriculum-verified."

**8. Close (15s)**
"Now let's watch it work — [run the demo guide]. Every screen you see is computed from real recorded activity in this browser."
