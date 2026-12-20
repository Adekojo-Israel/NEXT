/* NEXT AI Community Response Network (v14.34.0).
   Turns community reports into organised, actionable intelligence:
   report understanding, duplicate/related detection, transparent suggested
   priority, action recommendations, coordination clusters and a needs-attention
   monitor.

   RULES ENFORCED HERE:
   - Every AI/deterministic output is a SUGGESTION, never a verified fact, and is
     labelled as such in the UI.
   - Reports are NEVER auto-merged, auto-recategorised or auto-reprioritised. Users
     and authorised moderators review suggestions manually.
   - Private/exact-location details (landmark, coordinates) are NEVER sent to the
     AI edge function; only the general community area is included for
     privacy != 'general' reports.
   - No new database tables/columns: everything is computed on the fly and shown in
     the browser. No migration is required for this milestone.
   - The optional AI enhancement uses the EXISTING authenticated `next-ai` Supabase
     Edge Function (same project, same key). If it is unreachable or the user is
     signed out, a deterministic local assessment is shown instead — never an error
     the user cannot recover from.
 */
(() => {
  "use strict";

  const VERSION = "14.34.0";

  // ---------- deterministic text helpers (mirrors app.js duplicate scoring) ----------
  const norm = v => String(v || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  const wordsOf = v => new Set(String(v || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(w => w.length > 2));
  function similarity(a, b) {
    const A = wordsOf(a), B = wordsOf(b);
    if (!A.size || !B.size) return 0;
    let common = 0;
    A.forEach(w => { if (B.has(w)) common++; });
    return common / (A.size + B.size - common);
  }

  // ---------- 2. duplicate / related report detection (suggestions only) ----------
  // Same transparent scoring as the submit-time duplicate check in app.js:
  // same category +0.25, same area (area+lga+state) +0.45, text similarity * 0.30.
  function relatedReports(report, all, threshold = 0.48) {
    if (!report || !Array.isArray(all)) return [];
    return all
      .filter(r => r && r.id !== report.id)
      .map(r => {
        const sameCategory = norm(r.kind) === norm(report.kind);
        const sameArea = norm(r.area) === norm(report.area) && norm(r.lga) === norm(report.lga) && norm(r.state) === norm(report.state);
        const textScore = similarity(`${r.name || ""} ${r.description || ""}`, `${report.name || ""} ${report.description || ""}`);
        const score = (sameCategory ? 0.25 : 0) + (sameArea ? 0.45 : 0) + textScore * 0.30;
        return { report: r, score, sameCategory, sameArea, textScore };
      })
      .filter(x => x.score >= threshold)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map(x => ({ id: x.report.id, name: x.report.name, kind: x.report.kind, area: x.report.area, status: x.report.status, score: Math.round(x.score * 100) / 100, why: [
        x.sameCategory ? "same category" : null,
        x.sameArea ? "same community/LGA/state" : null,
        x.textScore >= 0.2 ? `similar wording (${Math.round(x.textScore * 100)}%)` : null
      ].filter(Boolean) }));
  }

  // ---------- 5. community coordination: cluster related reports (union-find) ----------
  function clusterReports(reports) {
    if (!Array.isArray(reports) || !reports.length) return [];
    const parent = new Map(reports.map(r => [r.id, r.id]));
    const find = x => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
    const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); };
    for (let i = 0; i < reports.length; i++) {
      for (let j = i + 1; j < reports.length; j++) {
        const m = relatedReports(reports[i], [reports[j]], 0.55);
        if (m.length) union(reports[i].id, reports[j].id);
      }
    }
    const groups = new Map();
    reports.forEach(r => { const root = find(r.id); if (!groups.has(root)) groups.set(root, []); groups.get(root).push(r); });
    return [...groups.values()]
      .filter(g => g.length >= 2)
      .map(g => {
        const kinds = [...new Set(g.map(r => r.kind).filter(Boolean))];
        const areas = [...new Set(g.map(r => [r.area, r.lga, r.state].filter(Boolean).join(", ")))];
        return { reports: g, size: g.length, kinds, areas, suggestedName: `${kinds[0] || "Community"} issue in ${areas[0] || "your community"} (${g.length} related reports)` };
      })
      .sort((a, b) => b.size - a.size)
      .slice(0, 6);
  }

  // ---------- 3. transparent prioritisation ----------
  const SAFETY_WORDS = ["danger","dangerous","collapse","collapsed","collapsing","injury","injured","injuries","death","fatal","fire","explosion","live wire","electrocution","electrocuted","flood","flooding","drown","drowning","open manhole","uncovered drain","sharp","gun","attack","violence","threat","emergency","accident","crash","sewage","contaminated","contamination","outbreak","impassable","blocked road","blocked access","trapped"];
  const URGENCY_WORDS = ["urgent","urgently","immediately","emergency","right now","today","blocked","overflowing","spilling","hazard","risk","risky","accident","hospital","ambulance","school children","children at risk"];

  function reportAgeDays(report, now = Date.now()) {
    const t = Date.parse(report.createdAt || report.created_at || report.date || "");
    if (!Number.isFinite(t)) return null;
    return Math.max(0, (now - t) / 86400000);
  }

  // Returns { level, score, reasons[] } — every contribution is listed so the
  // suggestion is explainable. Deterministic: same inputs → same output.
  function suggestPriority(report, all = [], now = Date.now()) {
    const reasons = [];
    let score = 0;
    const text = `${report.name || ""} ${report.description || ""}`.toLowerCase();
    if (norm(report.kind) === "safety concern") { score += 3; reasons.push("Category is a safety concern (+3)"); }
    const safetyHits = SAFETY_WORDS.filter(w => text.includes(w));
    if (safetyHits.length) { const pts = Math.min(4, safetyHits.length); score += pts; reasons.push(`Safety-related wording detected (${safetyHits.slice(0, 4).join(", ")}) (+${pts})`); }
    const urgencyHits = URGENCY_WORDS.filter(w => text.includes(w));
    if (urgencyHits.length) { const pts = Math.min(2, urgencyHits.length); score += pts; reasons.push(`Urgency wording detected (${urgencyHits.slice(0, 3).join(", ")}) (+${pts})`); }
    const related = relatedReports(report, all);
    if (related.length) { const pts = Math.min(4, related.length); score += pts; reasons.push(`${related.length} related report(s) detected in the same area/topic (+${pts})`); }
    const evidenceCount = Array.isArray(report.evidence) ? report.evidence.length : 0;
    if (evidenceCount > 0) { score += 1; reasons.push(`${evidenceCount} supporting evidence item(s) attached (+1)`); }
    const age = reportAgeDays(report, now);
    if (age !== null && age >= 14 && !["Resolved"].includes(report.status)) { score += 2; reasons.push(`Unresolved for ${Math.floor(age)} days (+2)`); }
    else if (age !== null && age >= 7 && !["Resolved"].includes(report.status)) { score += 1; reasons.push(`No resolution after ${Math.floor(age)} days (+1)`); }
    if (!reasons.length) reasons.push("No risk signals detected — routine review suggested");
    const level = score >= 7 ? "High" : score >= 3 ? "Medium" : "Low";
    return { level, score, reasons, relatedCount: related.length, evidenceCount, ageDays: age };
  }

  // ---------- 1/6. missing information + monitoring ----------
  function missingInformation(report) {
    const missing = [];
    if (!report.name || String(report.name).trim().length < 8) missing.push("A clearer title (at least 8 characters)");
    if (!report.description || String(report.description).trim().length < 30) missing.push("A fuller description (what, since when, who is affected)");
    if (!report.area) missing.push("Community / neighbourhood name");
    if (!report.landmark && report.privacy !== "private") missing.push("Street / landmark reference (optional but helpful)");
    if (!(report.evidence || []).length) missing.push("Photo evidence (optional; avoid faces, number plates and sensitive details)");
    if ((report.evidence || []).length && !report.caption) missing.push("A caption explaining what the evidence shows");
    return missing;
  }

  // Monitoring: reports with no recent progress / unresolved / lacking evidence.
  function needsAttention(reports, now = Date.now(), feedbackByReport = {}) {
    if (!Array.isArray(reports)) return [];
    return reports
      .filter(r => r && r.status !== "Resolved")
      .map(r => {
        const reasons = [];
        const age = reportAgeDays(r, now);
        if (age !== null) {
          if (r.status === "Submitted" && age > 7) reasons.push(`No review activity for ${Math.floor(age)} days (still "Submitted")`);
          if (r.status === "Under review" && age > 14) reasons.push(`Under review for ${Math.floor(age)} days without acknowledgement`);
          if (age > 30) reasons.push(`Unresolved for over ${Math.floor(age)} days`);
        }
        if (!(r.evidence || []).length) reasons.push("No supporting evidence attached");
        if (r.responseDueAt && Date.parse(r.responseDueAt) < now) reasons.push("Acknowledgement target date has passed");
        const fb = feedbackByReport[r.id] || [];
        if (fb.some(x => x.signal === "Worsened")) reasons.push('Community feedback says the situation has "worsened"');
        if (fb.length >= 3 && !fb.some(x => x.signal === "Resolved")) reasons.push(`${fb.length} community feedback entries, none reporting resolution`);
        return { report: r, reasons, ageDays: age };
      })
      .filter(x => x.reasons.length)
      .sort((a, b) => (b.ageDays ?? -1) - (a.ageDays ?? -1))
      .slice(0, 10);
  }

  // ---------- 4. action recommendations (rule-based, labelled as suggestions) ----------
  function recommendActions(report, related = []) {
    const citizens = [];
    const organisers = [];
    const moderators = [];
    const kind = norm(report.kind);
    const pr = suggestPriority(report, Array.isArray(related) && related.length ? related.map(x => x.report || x) : []);
    citizens.push("Share the report reference (" + (report.id || "NX-…") + ") with neighbours so they can follow its progress in Track a report.");
    if (!(report.evidence || []).length) citizens.push("Add photo evidence if it is safe to do so — avoid faces, number plates and private details.");
    if (report.privacy === "private") citizens.push("This report's exact location is private; keep sharing the general community area instead.");
    citizens.push("Use the community feedback form on the report to record whether the situation is still happening, improving or resolved.");
    if (related.length) organisers.push(`Organise around the ${related.length} related report(s): invite residents to a community meeting in ${report.area || "the affected community"} and agree one shared priority.`);
    organisers.push("Create a Community Voice proposal for this issue and link the related reports to it so progress is tracked in one place (linking never merges or deletes reports).");
    if (pr.level === "High") organisers.push("Because the suggested priority is High, consider a time-bound action (e.g. a clean-up date or an inspection request) rather than discussion only.");
    if (kind === "safety concern") moderators.push("Treat as a potential safety risk: verify promptly and consider escalating to the relevant local authority through official channels — do not publish unverified claims.");
    moderators.push("Review the suggested matches before any action; reports must stay separate unless a moderator explicitly links them via a Community Voice proposal.");
    if (missingInformation(report).length) moderators.push("Ask the reporter for the missing information: " + missingInformation(report).join("; ") + ".");
    moderators.push("Record a verification decision with method and findings so the community can see what was checked — AI suggestions are not verification.");
    return { citizens, organisers, moderators, priority: pr.level };
  }

  // ---------- 1. deterministic local assessment (fallback + baseline) ----------
  function localAssessment(report, all = []) {
    const related = relatedReports(report, all);
    const pr = suggestPriority(report, all);
    const missing = missingInformation(report);
    const text = `${report.name || ""} ${report.description || ""}`.toLowerCase();
    const urgency = SAFETY_WORDS.some(w => text.includes(w)) || URGENCY_WORDS.some(w => text.includes(w)) ? "High" : (pr.score >= 3 ? "Medium" : "Low");
    return {
      source: "local",
      mainProblem: report.name || "Untitled report",
      category: report.kind || "Other",
      community: [report.area, report.lga, report.state].filter(Boolean).join(", ") || "Not supplied",
      urgency,
      impact: related.length
        ? `Potentially affects the wider ${report.area || "community"} area — ${related.length} related report(s) detected.`
        : `Likely affects ${report.area || "the reported community"} and nearby residents.`,
      missingInformation: missing,
      nextSteps: recommendActions(report, related).citizens.concat(recommendActions(report, related).moderators).slice(0, 5),
      relatedReports: related,
      suggestedPriority: { level: pr.level, score: pr.score, reasons: pr.reasons }
    };
  }

  // ---------- 1. AI report understanding via the EXISTING next-ai edge function ----------
  function aiSafePayload(report) {
    // Privacy: never send landmark/coordinates for exact/private reports.
    const restricted = report.privacy && report.privacy !== "general";
    return {
      reference: report.id,
      title: report.name,
      category: report.kind,
      description: report.description,
      state: report.state,
      lga: report.lga,
      community: report.area,
      landmark: restricted ? null : (report.landmark || null),
      locationPrivacy: report.privacy || "general",
      status: report.status,
      evidenceCount: (report.evidence || []).length,
      submitted: report.createdAt || report.created_at || report.date || null
    };
  }

  function parseAiJson(reply) {
    if (!reply || typeof reply !== "string") return null;
    const m = reply.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try {
      const obj = JSON.parse(m[0]);
      if (!obj || typeof obj !== "object") return null;
      const clean = {
        mainProblem: String(obj.mainProblem || obj.main_problem || "").slice(0, 300),
        category: String(obj.category || "").slice(0, 80),
        urgency: ["Low", "Medium", "High"].includes(obj.urgency) ? obj.urgency : "Medium",
        impact: String(obj.impact || "").slice(0, 500),
        missingInformation: Array.isArray(obj.missingInformation) ? obj.missingInformation.map(String).slice(0, 8) : (Array.isArray(obj.missing_information) ? obj.missing_information.map(String).slice(0, 8) : []),
        nextSteps: Array.isArray(obj.nextSteps) ? obj.nextSteps.map(String).slice(0, 8) : (Array.isArray(obj.next_steps) ? obj.next_steps.map(String).slice(0, 8) : [])
      };
      if (!clean.mainProblem && !clean.impact && !clean.nextSteps.length) return null;
      return clean;
    } catch (_) { return null; }
  }

  async function analyseReport(report, all = []) {
    const local = localAssessment(report, all);
    const client = window.NEXT_SUPABASE_CLIENT;
    if (!client || !client.functions || typeof client.functions.invoke !== "function") {
      return { ...local, aiAvailable: false, aiError: "NEXT AI is not configured in this browser." };
    }
    const prompt = [
      "You are the NEXT Community Response Network assistant for a Nigerian civic platform.",
      "Analyse this community report and respond with ONLY a JSON object (no markdown, no commentary) with exactly these keys:",
      '"mainProblem" (string), "category" (string), "urgency" ("Low"|"Medium"|"High"), "impact" (string),',
      '"missingInformation" (array of strings), "nextSteps" (array of strings, practical actions for citizens, organisers and moderators).',
      "Do NOT claim the report is verified. Do NOT invent government actions, partnerships or responses. Do NOT include any location more precise than the community name.",
      "Report: " + JSON.stringify(aiSafePayload(report))
    ].join("\n");
    try {
      const { data, error } = await client.functions.invoke("next-ai", {
        body: { message: prompt, history: [], memoryEnabled: false, personalisationEnabled: false }
      });
      if (error) throw error;
      const parsed = parseAiJson(data && data.reply);
      if (!parsed) return { ...local, aiAvailable: true, aiError: "The AI reply could not be parsed; showing the local assessment instead." };
      return { ...local, ...parsed, source: "ai", aiAvailable: true, relatedReports: local.relatedReports, suggestedPriority: local.suggestedPriority };
    } catch (err) {
      return { ...local, aiAvailable: false, aiError: (err && err.message) || "NEXT AI could not be reached; showing the local assessment instead." };
    }
  }



  window.NEXTIntelligence = {
    version: VERSION,
    relatedReports, clusterReports, suggestPriority, needsAttention,
    missingInformation, recommendActions, localAssessment, analyseReport,
    parseAiJson, aiSafePayload
  };
})();
