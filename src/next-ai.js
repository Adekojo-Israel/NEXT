/* NEXT AI chat client — authenticated Supabase Edge Function.
   Renders model Markdown safely and sends a short conversation window. */
(() => {
  const client = window.NEXT_SUPABASE_CLIENT;
  const AI_METRICS_KEY = "next_ai_reliability_metrics_v1";
  function recordAiMetric(outcome, ms, status) {
    try {
      const rows = JSON.parse(localStorage.getItem(AI_METRICS_KEY) || "[]");
      rows.push({ outcome, ms: Math.max(0, Math.round(ms || 0)), status: Number.isFinite(status) ? status : null, at: new Date().toISOString() });
      localStorage.setItem(AI_METRICS_KEY, JSON.stringify(rows.slice(-30)));
    } catch (_) { /* Telemetry is optional; never interrupt chat. */ }
  }
  if (!client || document.getElementById("nextAiLauncher")) return;

  const launcher = document.createElement("button");
  launcher.id = "nextAiLauncher";
  launcher.className = "next-ai-launcher";
  launcher.type = "button";
  launcher.setAttribute("aria-label", "Open NEXT AI assistant");
  launcher.setAttribute("aria-expanded", "false");
  launcher.innerHTML = '<span class="next-ai-launcher-mark" aria-hidden="true">✦</span><span>NEXT AI</span>';

  const panel = document.createElement("section");
  panel.id = "nextAiPanel";
  panel.className = "next-ai-panel";
  panel.hidden = true;
  panel.setAttribute("aria-label", "NEXT AI assistant");
  panel.innerHTML = `
    <header class="next-ai-header">
      <button type="button" class="next-ai-settings-toggle" id="nextAiSettingsToggle" aria-label="Open NEXT AI settings" aria-expanded="false" aria-controls="nextAiSettingsDrawer" title="NEXT AI settings">⚙</button>
      <div class="next-ai-heading">
        <span class="next-ai-mark" aria-hidden="true">✦</span>
        <div><strong>NEXT AI</strong><small>Community, learning, tutorials & health access assistant</small></div>
      </div>
      <button type="button" class="next-ai-expand" id="nextAiExpand" aria-label="Expand NEXT AI into a full workspace" aria-expanded="false" title="Expand workspace (Esc to restore)">⤢</button>
      <button type="button" class="next-ai-close" aria-label="Close NEXT AI">×</button>
    </header>
    <div class="next-ai-settings-drawer" id="nextAiSettingsDrawer" hidden>
    <div class="next-ai-settings-title"><div><strong>NEXT AI settings</strong><small>Manage your preferences, saved chats and privacy.</small></div><button type="button" id="nextAiSettingsDone" class="next-ai-settings-close" aria-label="Close NEXT AI settings" title="Close settings">×</button></div>
    <div class="next-ai-notice">NEXT AI can use permitted community information, learning and tutorial summaries, and health access records. Conversation memory is optional and only saved when you enable it.</div>
    <section class="next-ai-history-preview" aria-label="Recent conversations">
      <div class="next-ai-history-heading"><strong>Recent chats</strong><small>Saved automatically</small></div>
      <div id="nextAiRecentChats" class="next-ai-recent-chats"><p>Your conversations will appear here as you chat.</p></div>
    </section>
    <div class="next-ai-recommend-row"><button type="button" id="nextAiRecommend" class="next-ai-recommend">✦ Get recommendations for me</button><small>Uses available NEXT records; saved preferences are used only when enabled.</small></div>
    <div class="next-ai-chat-tools" aria-label="Conversation tools">
      <button type="button" id="nextAiClearChat">Clear this chat</button>
      <button type="button" id="nextAiExportChat">Download readable chat</button>
      <button type="button" id="nextAiRetry" disabled>Retry last question</button>
      <button type="button" id="nextAiSaveLocal">Save / rename chat</button>
      <input type="search" id="nextAiSearchChats" placeholder="Search saved chats…" aria-label="Search saved chats">
      <select id="nextAiLibrarySort" aria-label="Sort saved conversations"><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="title">Name A to Z</option><option value="pinned">Pinned first</option></select>
      <p id="nextAiLibraryOverview" class="next-ai-library-overview" role="status" aria-live="polite">Your conversations are saved automatically as you chat.</p>
      <div class="next-ai-library-capacity" aria-label="Saved conversation capacity"><div id="nextAiLibraryCapacityBar" class="next-ai-library-capacity-bar" role="progressbar" aria-label="Saved conversations" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span id="nextAiLibraryCapacityFill"></span></div><small id="nextAiLibraryCapacityText">0 saved conversations</small></div>
      <p id="nextAiBackupStatus" class="next-ai-backup-status" role="status" aria-live="polite">Backup status: checking…</p>
      <select id="nextAiCategoryFilter" aria-label="Filter saved chats by category"><option value="all">All categories</option><option>General</option><option>Community</option><option>Learning</option><option>Tutorials</option><option>Health Access</option><option>Work & Career</option><option>Personal</option></select>
      <select id="nextAiSavedChats" aria-label="Saved chats"><option value="">Saved chats on this device</option></select>
      <button type="button" id="nextAiCategoryLocal">Set category</button>
      <button type="button" id="nextAiLoadLocal">Open saved chat</button>
      <button type="button" id="nextAiPinLocal">Pin / unpin chat</button>
      <button type="button" id="nextAiRenameLocal">Rename saved chat</button>
      <button type="button" id="nextAiDeleteLocal">Delete saved chat</button>
      <button type="button" id="nextAiExportLibrary">Download library backup</button>
      <button type="button" id="nextAiImportLibrary">Restore from backup</button>
      <button type="button" id="nextAiCheckLibrary">Check saved chats</button>
      <button type="button" id="nextAiDownloadRecovery" hidden>Download recoverable chats</button>
      <p id="nextAiLibraryHealth" class="next-ai-library-health" role="status" aria-live="polite">You can check that your saved chats are readable and safely organised.</p>
      <input type="file" id="nextAiImportFile" accept=".html,.json,text/html,application/json" hidden>
      <span id="nextAiChatStatus" role="status" aria-live="polite"></span>
      <small class="next-ai-local-note">Chats are saved automatically in this browser on this device. They are not synced across devices; download a backup to move them.</small>
    </div>
    <dialog class="next-ai-library-dialog" id="nextAiLibraryDialog" aria-labelledby="nextAiLibraryDialogTitle">
      <form method="dialog" id="nextAiLibraryDialogForm">
        <h3 id="nextAiLibraryDialogTitle">Conversation details</h3>
        <label id="nextAiLibraryDialogLabel" for="nextAiLibraryDialogValue">Name</label>
        <input id="nextAiLibraryDialogValue" maxlength="60" autocomplete="off">
        <div class="next-ai-library-dialog-actions">
          <button type="button" id="nextAiLibraryDialogCancel">Cancel</button>
          <button type="submit" id="nextAiLibraryDialogSave" value="save">Save</button>
        </div>
      </form>
    </dialog>
    <dialog class="next-ai-library-dialog next-ai-restore-dialog" id="nextAiRestoreDialog" aria-labelledby="nextAiRestoreTitle">
      <div class="next-ai-restore-content">
        <h3 id="nextAiRestoreTitle">Review your backup</h3>
        <p id="nextAiRestoreSummary"></p>
        <ul id="nextAiRestoreList"></ul>
        <p class="next-ai-restore-note">Merge keeps your current chats and adds backup chats where space allows. Replace clears the current saved library and restores the backup instead.</p>
        <div class="next-ai-library-dialog-actions">
          <button type="button" id="nextAiRestoreCancel">Cancel</button>
          <button type="button" id="nextAiRestoreReplace">Replace library</button>
          <button type="button" id="nextAiRestoreMerge" value="merge">Merge chats</button>
        </div>
      </div>
    </dialog>
    <div class="next-ai-memory-controls">
      <label class="next-ai-memory-toggle"><input type="checkbox" id="nextAiMemoryToggle"><span><strong>Save conversation memory</strong><small>Keep recent chats across sessions to provide continuity. Off by default.</small></span></label>
      <button type="button" id="nextAiClearMemory" class="next-ai-clear-memory">Clear saved memory</button>
      <span id="nextAiMemoryStatus" class="next-ai-memory-status" role="status"></span>
    </div>
    <details class="next-ai-personalise" id="nextAiPersonalise">
      <summary><span><strong>Personalise NEXT AI</strong><small>Choose what matters to you. Optional and private.</small></span><b aria-hidden="true">＋</b></summary>
      <div class="next-ai-personalise-body">
        <label>My interests <small>Separate interests with commas (up to 8).</small>
          <input id="nextAiInterests" type="text" maxlength="300" placeholder="e.g. community development, technology, entrepreneurship">
        </label>
        <label>My goals <small>What would you like to achieve? (up to 4 goals).</small>
          <textarea id="nextAiGoals" rows="2" maxlength="500" placeholder="e.g. improve my digital skills and find volunteering opportunities"></textarea>
        </label>
        <label>Preferred answer style
          <select id="nextAiStyle"><option value="concise">Concise and direct</option><option value="detailed">More detailed explanations</option><option value="step_by_step">Step-by-step guidance</option></select>
        </label>
        <label class="next-ai-use-preferences"><input id="nextAiUsePreferences" type="checkbox"><span><strong>Use my saved preferences in AI chats</strong><small>Off by default. You decide when NEXT AI may use these details.</small></span></label>
        <div class="next-ai-personalise-actions"><button type="button" id="nextAiSavePreferences">Save preferences</button><button type="button" id="nextAiClearPreferences">Clear preferences</button></div>
        <span id="nextAiPreferencesStatus" class="next-ai-memory-status" role="status"></span>
      </div>
    </details>
    <section class="next-ai-settings-section" aria-label="Workspace context settings">
      <h3>Workspace context</h3>
      <p class="next-ai-settings-help">Choose whether NEXT AI can use a small, device-local summary for the current question.</p>
      <div class="next-ai-workspace-context" id="nextAiWorkspaceContext">
        <label class="next-ai-context-toggle"><input type="checkbox" id="nextAiUseWorkspaceContext"><span><strong>Use my NEXT workspace context</strong><small>Optional. Shares a small, device-local summary with NEXT AI for this question only.</small></span></label>
        <details class="next-ai-context-details"><summary>What will be shared?</summary><p id="nextAiContextPreview">Turn on workspace context to preview the summary before sending.</p><small>Only aggregate counts and progress summaries are included. No report descriptions, contact details, provider names, medicine searches, health notes or service-request content are shared. Context is not saved to chat memory.</small></details>
      </div>
    </section>
    </div>
    <div class="next-ai-messages" id="nextAiMessages" aria-live="polite" aria-relevant="additions">
      <div class="next-ai-bubble assistant"><p>Hello! I'm NEXT AI. I can help you understand NEXT, explore its features and find ways to participate in your community.</p><p>What would you like help with?</p></div>
    </div>
    <form class="next-ai-form" id="nextAiForm">
      <select id="nextAiQuestionType" class="next-ai-question-type" aria-label="Question type">
        <option value="general">General question</option>
        <option value="learning_diagnosis">Learning diagnosis</option>
      </select>
      <textarea id="nextAiInput" rows="1" maxlength="6000" placeholder="Ask NEXT AI..." aria-label="Message NEXT AI" required></textarea>
      <button type="submit" id="nextAiSend" aria-label="Send message">➤</button>
    </form>
    <div class="next-ai-footnote">AI responses can be inaccurate. Do not share passwords or sensitive personal information.</div>
    <aside class="next-ai-side" id="nextAiSide" aria-label="Learning and video workspace panel">
      <div class="next-ai-side-head">
        <strong>Learning & video</strong>
        <button type="button" class="next-ai-side-toggle" id="nextAiSideToggle" aria-expanded="false" aria-controls="nextAiSideBody" title="Show learning and video panel">▸</button>
      </div>
      <div class="next-ai-side-body" id="nextAiSideBody" hidden>
        <button type="button" class="btn secondary" id="nextAiOpenLearn">🎓 Start a live teaching session</button>
        <p class="field-help">Opens NEXT Learn's interactive session (subject, topic, level) — your conversation here is preserved.</p>
        <hr class="learn-hr">
        <strong class="next-ai-side-sub">Verified video for your current learning focus</strong>
        <div id="nextAiVideoRecs" class="next-ai-video-recs" role="status">Loading recommendation…</div>
        <div id="nextAiVideoMount" class="next-ai-video-mount"></div>
        <p class="field-help">Videos come from a small catalogue verified as publicly embeddable (oEmbed 200) with creator-provided chapter timestamps. The player starts at the relevant segment. If AI selection is unavailable, a clearly-labelled deterministic recommendation is used.</p>
      </div>
    </aside>
  `;
  document.body.append(launcher, panel);

  const messages = panel.querySelector("#nextAiMessages");
  const recentChatsContainer = panel.querySelector("#nextAiRecentChats");
  const form = panel.querySelector("#nextAiForm");
  const input = panel.querySelector("#nextAiInput");
  const send = panel.querySelector("#nextAiSend");
  const workspaceContextToggle = panel.querySelector("#nextAiUseWorkspaceContext");
  const workspaceContextPreview = panel.querySelector("#nextAiContextPreview");
  const close = panel.querySelector(".next-ai-close");
  const settingsToggle = panel.querySelector("#nextAiSettingsToggle");
  const settingsDrawer = panel.querySelector("#nextAiSettingsDrawer");
  const settingsDone = panel.querySelector("#nextAiSettingsDone");
  const recommendButton = panel.querySelector("#nextAiRecommend");
  const clearChatButton = panel.querySelector("#nextAiClearChat");
  const exportChatButton = panel.querySelector("#nextAiExportChat");
  const retryButton = panel.querySelector("#nextAiRetry");
  const saveLocalButton = panel.querySelector("#nextAiSaveLocal");
  const savedChatsSelect = panel.querySelector("#nextAiSavedChats");
  const categoryFilter = panel.querySelector("#nextAiCategoryFilter");
  const categoryLocalButton = panel.querySelector("#nextAiCategoryLocal");
  const CHAT_CATEGORIES = ["General", "Community", "Learning", "Tutorials", "Health Access", "Work & Career", "Personal"];
  const loadLocalButton = panel.querySelector("#nextAiLoadLocal");
  const searchLocalInput = panel.querySelector("#nextAiSearchChats");
  const librarySort = panel.querySelector("#nextAiLibrarySort");
  const libraryOverview = panel.querySelector("#nextAiLibraryOverview");
  const libraryCapacityBar = panel.querySelector("#nextAiLibraryCapacityBar");
  const libraryCapacityFill = panel.querySelector("#nextAiLibraryCapacityFill");
  const libraryCapacityText = panel.querySelector("#nextAiLibraryCapacityText");
  const pinLocalButton = panel.querySelector("#nextAiPinLocal");
  const renameLocalButton = panel.querySelector("#nextAiRenameLocal");
  const deleteLocalButton = panel.querySelector("#nextAiDeleteLocal");
  const exportLibraryButton = panel.querySelector("#nextAiExportLibrary");
  const importLibraryButton = panel.querySelector("#nextAiImportLibrary");
  const importLibraryFile = panel.querySelector("#nextAiImportFile");
  const checkLibraryButton = panel.querySelector("#nextAiCheckLibrary");
  const downloadRecoveryButton = panel.querySelector("#nextAiDownloadRecovery");
  const libraryHealth = panel.querySelector("#nextAiLibraryHealth");
  let recoveryBackup = null;
  const restoreDialog = panel.querySelector("#nextAiRestoreDialog");
  const restoreSummary = panel.querySelector("#nextAiRestoreSummary");
  const restoreList = panel.querySelector("#nextAiRestoreList");
  let pendingRestoreChats = null;
  const libraryDialog = panel.querySelector("#nextAiLibraryDialog");
  const libraryDialogForm = panel.querySelector("#nextAiLibraryDialogForm");
  const libraryDialogTitle = panel.querySelector("#nextAiLibraryDialogTitle");
  const libraryDialogLabel = panel.querySelector("#nextAiLibraryDialogLabel");
  let libraryDialogValue = panel.querySelector("#nextAiLibraryDialogValue");
  const libraryDialogCancel = panel.querySelector("#nextAiLibraryDialogCancel");
  let libraryDialogResolve = null;
  function askLibraryDetail({ title, label, value = "", choices = null }) {
    const returnFocus = document.activeElement;
    libraryDialogTitle.textContent = title;
    libraryDialogLabel.textContent = label;
    const field = choices ? document.createElement("select") : document.createElement("input");
    field.id = "nextAiLibraryDialogValue";
    field.setAttribute("aria-label", label);
    if (choices) choices.forEach(choice => field.add(new Option(choice, choice)));
    else { field.type = "text"; field.maxLength = 60; field.autocomplete = "off"; }
    field.value = value;
    libraryDialogValue.replaceWith(field);
    // Keep a stable reference to the currently displayed field.
    libraryDialogValue = field;
    libraryDialog.showModal();
    field.focus();
    return new Promise(resolve => { libraryDialogResolve = result => { if (returnFocus?.isConnected) returnFocus.focus(); resolve(result); }; });
  }
  libraryDialogCancel.addEventListener("click", () => libraryDialog.close("cancel"));
  libraryDialog.addEventListener("close", () => { if (libraryDialogResolve) { libraryDialogResolve(libraryDialog.returnValue === "save" ? libraryDialogValue.value : null); libraryDialogResolve = null; } });
  libraryDialogForm.addEventListener("submit", event => { event.preventDefault(); libraryDialog.close("save"); });

  const LOCAL_CHATS_KEY = "next-ai-local-chats-v1";
  const BACKUP_STATUS_KEY = "next-ai-local-library-backup-status-v1";
  const chatStatus = panel.querySelector("#nextAiChatStatus");
  const backupStatus = panel.querySelector("#nextAiBackupStatus");
  function readBackupStatus() {
    try { return JSON.parse(localStorage.getItem(BACKUP_STATUS_KEY) || "null"); } catch (_) { return null; }
  }
  function renderBackupStatus() {
    const state = readBackupStatus();
    if (!state?.date) { backupStatus.textContent = "Backup status: You haven't downloaded a library backup on this browser yet. Keep a backup somewhere safe to protect your chats."; return; }
    const when = new Date(state.date);
    const dateText = Number.isNaN(when.getTime()) ? "previously" : when.toLocaleString();
    backupStatus.textContent = state.changed
      ? `Backup status: Your last backup download started ${dateText}, but your library has changed since then. Download a fresh backup to protect your latest chats.`
      : `Backup status: Your latest library backup download started ${dateText}. Download a new one after making changes.`;
  }
  function saveLocalChats(chats) {
    localStorage.setItem(LOCAL_CHATS_KEY, JSON.stringify(chats));
    try {
      const state = readBackupStatus() || {};
      localStorage.setItem(BACKUP_STATUS_KEY, JSON.stringify({ date: state.date || null, changed: true }));
      renderBackupStatus();
    } catch (_) { backupStatus.textContent = "Your chats were saved on this device. NEXT couldn't update the backup reminder."; }
  }
  function markBackupDownloadStarted() {
    localStorage.setItem(BACKUP_STATUS_KEY, JSON.stringify({ date: new Date().toISOString(), changed: false }));
    renderBackupStatus();
  }
  let lastUserMessage = "";
  const memoryToggle = panel.querySelector("#nextAiMemoryToggle");
  const clearMemory = panel.querySelector("#nextAiClearMemory");
  const memoryStatus = panel.querySelector("#nextAiMemoryStatus");
  const interestsInput = panel.querySelector("#nextAiInterests");
  const goalsInput = panel.querySelector("#nextAiGoals");
  const styleInput = panel.querySelector("#nextAiStyle");
  const usePreferences = panel.querySelector("#nextAiUsePreferences");
  const savePreferencesButton = panel.querySelector("#nextAiSavePreferences");
  const clearPreferencesButton = panel.querySelector("#nextAiClearPreferences");
  const preferencesStatus = panel.querySelector("#nextAiPreferencesStatus");
  const history = [];
  let busy = false;
  let memoryLoaded = false;
  const MEMORY_PREF_KEY = "next-ai-memory-enabled";
  const USE_PERSONAL_PREF_KEY = "next-ai-use-personal-preferences";
  memoryToggle.checked = localStorage.getItem(MEMORY_PREF_KEY) === "true";
  usePreferences.checked = localStorage.getItem(USE_PERSONAL_PREF_KEY) === "true";
  let preferencesLoaded = false;

  function setMemoryStatus(text) { memoryStatus.textContent = text || ""; }
  function setPreferencesStatus(text) { preferencesStatus.textContent = text || ""; }

  async function loadPersonalPreferences() {
    if (preferencesLoaded) return;
    setPreferencesStatus("Loading your saved preferences…");
    try {
      const { data, error } = await client.functions.invoke("next-ai", { body: { action: "load_preferences" } });
      if (error || !data?.success) throw error || new Error("Preferences unavailable");
      const prefs = data.preferences || {};
      interestsInput.value = Array.isArray(prefs.interests) ? prefs.interests.join(", ") : "";
      goalsInput.value = Array.isArray(prefs.goals) ? prefs.goals.join("; ") : "";
      styleInput.value = ["concise", "detailed", "step_by_step"].includes(prefs.responseStyle) ? prefs.responseStyle : "concise";
      preferencesLoaded = true;
      setPreferencesStatus(data.exists ? "Your saved preferences are loaded." : "No saved preferences yet. Add only what you want NEXT AI to know.");
    } catch (_) {
      setPreferencesStatus("Could not load preferences. Check that the NEXT AI personalisation database update has been applied.");
    }
  }

  async function savePersonalPreferences() {
    const interests = interestsInput.value.split(",").map(x => x.trim()).filter(Boolean).slice(0, 8);
    const goals = goalsInput.value.split(/[;\n]/).map(x => x.trim()).filter(Boolean).slice(0, 4);
    savePreferencesButton.disabled = true;
    setPreferencesStatus("Saving your preferences…");
    try {
      const { data, error } = await client.functions.invoke("next-ai", { body: { action: "save_preferences", preferences: { interests, goals, responseStyle: styleInput.value } } });
      if (error || !data?.success) throw error || new Error("Save failed");
      preferencesLoaded = true;
      setPreferencesStatus("Preferences saved securely to your NEXT account.");
    } catch (_) {
      setPreferencesStatus("Could not save preferences. Apply the NEXT AI personalisation database update in Supabase.");
    } finally { savePreferencesButton.disabled = false; }
  }

  async function clearPersonalPreferences() {
    if (!window.confirm("Clear your saved NEXT AI personalisation preferences?")) return;
    clearPreferencesButton.disabled = true;
    try {
      const { data, error } = await client.functions.invoke("next-ai", { body: { action: "clear_preferences" } });
      if (error || !data?.success) throw error || new Error("Clear failed");
      interestsInput.value = ""; goalsInput.value = ""; styleInput.value = "concise";
      usePreferences.checked = false;
      localStorage.setItem(USE_PERSONAL_PREF_KEY, "false");
      setPreferencesStatus("Your saved preferences have been cleared.");
    } catch (_) { setPreferencesStatus("Could not clear saved preferences. Please try again."); }
    finally { clearPreferencesButton.disabled = false; }
  }

  usePreferences.addEventListener("change", () => {
    localStorage.setItem(USE_PERSONAL_PREF_KEY, String(usePreferences.checked));
    setPreferencesStatus(usePreferences.checked ? "NEXT AI may use your saved preferences in future chats." : "Personalisation is off. Your saved preferences remain stored until you clear them.");
  });
  savePreferencesButton.addEventListener("click", savePersonalPreferences);
  clearPreferencesButton.addEventListener("click", clearPersonalPreferences);

  async function loadSavedMemory() {
    if (!memoryToggle.checked || memoryLoaded) return;
    setMemoryStatus("Loading saved conversation…");
    try {
      const { data, error } = await client.functions.invoke("next-ai", { body: { action: "load_memory" } });
      if (error) throw error;
      if (data?.messages && Array.isArray(data.messages)) {
        history.splice(0, history.length, ...data.messages.slice(-12));
        // Restore a compact transcript in the chat window once per page session.
        if (!messages.querySelector("[data-restored-memory='true']")) {
          const marker = document.createElement("div");
          marker.dataset.restoredMemory = "true";
          marker.className = "next-ai-memory-divider";
          marker.textContent = "Recent saved conversation";
          messages.append(marker);
          for (const item of data.messages.slice(-12)) {
            const bubble = addBubble(item.content, item.role === "assistant" ? "assistant" : "user");
            bubble.dataset.restoredMemory = "true";
          }
        }
        setMemoryStatus(data.messages.length ? "Saved memory loaded." : "Memory is enabled. New messages will be saved.");
      } else setMemoryStatus("Memory is enabled. New messages will be saved.");
      memoryLoaded = true;
    } catch (_) {
      setMemoryStatus("Could not load memory. Apply the NEXT AI memory database update in Supabase.");
    }
  }

  function appendInline(parent, text) {
    // Escape HTML by creating text nodes; only explicitly supported Markdown is formatted.
    const pattern = /(\*\*[^*]+\*\*|__[^_]+__|(?<!\*)\*[^*\n]+\*(?!\*)|(?<!_)_[^_\n]+_(?!_)|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g;
    let last = 0, match;
    while ((match = pattern.exec(text)) !== null) {
      if (match.index > last) parent.append(document.createTextNode(text.slice(last, match.index)));
      const token = match[0];
      let node;
      if (token.startsWith("**") || token.startsWith("__")) {
        node = document.createElement("strong");
        node.textContent = token.slice(2, -2);
      } else if (token.startsWith("*") || token.startsWith("_")) {
        node = document.createElement("em");
        node.textContent = token.slice(1, -1);
      } else if (token.startsWith("`")) {
        node = document.createElement("code");
        node.textContent = token.slice(1, -1);
      } else {
        const parts = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
        node = document.createElement("a");
        node.textContent = parts[1];
        node.href = parts[2];
        node.target = "_blank";
        node.rel = "noopener noreferrer";
      }
      parent.append(node);
      last = pattern.lastIndex;
    }
    if (last < text.length) parent.append(document.createTextNode(text.slice(last)));
  }

  function renderMarkdown(raw) {
    const fragment = document.createDocumentFragment();
    // Some models emit escaped Markdown (\\*\\*); normalize that common representation.
    const source = String(raw || "")
      .replace(/\\([*_`])/g, "$1")
      .replace(/\r\n?/g, "\n")
      .trim();
    const lines = source.split("\n");
    let paragraph = [];
    let list = null;

    const flushParagraph = () => {
      if (!paragraph.length) return;
      const p = document.createElement("p");
      appendInline(p, paragraph.join(" "));
      fragment.append(p);
      paragraph = [];
    };
    const closeList = () => { list = null; };

    for (const lineRaw of lines) {
      const line = lineRaw.trim();
      if (!line) { flushParagraph(); closeList(); continue; }
      const heading = line.match(/^(#{1,3})\s+(.+)$/);
      const bullet = line.match(/^[-*•]\s+(.+)$/);
      const numbered = line.match(/^\d+[.)]\s+(.+)$/);
      if (heading) {
        flushParagraph(); closeList();
        const h = document.createElement(heading[1].length === 1 ? "h4" : "h5");
        appendInline(h, heading[2]); fragment.append(h);
      } else if (bullet || numbered) {
        flushParagraph();
        const type = bullet ? "ul" : "ol";
        if (!list || list.tagName.toLowerCase() !== type) {
          closeList(); list = document.createElement(type); fragment.append(list);
        }
        const li = document.createElement("li");
        appendInline(li, (bullet || numbered)[1]); list.append(li);
      } else {
        closeList();
        paragraph.push(line);
      }
    }
    flushParagraph();
    return fragment;
  }


  function getLearningContext() {
    // v15.0.3: prefer the NEXT Learn module's builder, which reads the ACTUAL
    // storage sources (app state under next-prototype-v10 for history/tutorial
    // progress/goals/schedule, next-learn-profile-v1 for the profile) and marks
    // which entries were restored from the signed-in user's own learning_records.
    // No community or health data is included. Notes content is never included.
    try {
      if (window.NEXT_LEARN && typeof window.NEXT_LEARN.buildLearningContext === "function") {
        return window.NEXT_LEARN.buildLearningContext();
      }
    } catch (_) { /* fall through to the direct bounded read below */ }
    // Fallback: direct bounded read of the same storage keys (used only if the
    // NEXT Learn module has not loaded). Learning history lives in the app state
    // key; the learner profile lives in next-learn-profile-v1 — never mixed.
    try {
      const saved = JSON.parse(localStorage.getItem("next-prototype-v10") || "{}");
      const learnProfile = JSON.parse(localStorage.getItem("next-learn-profile-v1") || "{}");
      const history = Array.isArray(saved.learningHistory) ? saved.learningHistory : [];
      const recent = history.slice(0, 5).map(item => ({
        subject: String(item.subject || "Mathematics").slice(0, 50),
        level: String(item.level || "Not specified").slice(0, 50),
        score: Math.max(0, Math.min(100, Number(item.score) || 0)),
        total: Math.max(0, Math.min(100, Number(item.total) || 0)),
        completedAt: String(item.completedAt || "").slice(0, 40),
        reviewObjectives: Array.isArray(item.gaps) ? item.gaps.slice(0, 8).map(x => String(x).slice(0, 100)) : []
      }));
      const goals = saved.learningGoals && typeof saved.learningGoals === "object" ? saved.learningGoals : {};
      const schedule = saved.studySchedule && typeof saved.studySchedule === "object" ? saved.studySchedule : {};
      const rows = history;
      return {
        source: "NEXT learning records from this browser; entries restored from the signed-in user's own learning_records are marked per entry, all others are device-local",
        signedIn: !!window.NEXT_CURRENT_USER,
        cloudRestored: { diagnostics: rows.filter(x => x.source === "cloud").length, lessons: 0 },
        recentPractice: recent.map(x => Object.assign({}, x, { origin: (rows.find(r => r.completedAt === x.completedAt && r.subject === x.subject) || {}).source === "cloud" ? "cloud" : "device" })),
        weakTopics: [],
        weeklyGoalDays: Math.max(1, Math.min(7, Number(goals.daysPerWeek) || 4)),
        dailyStudyTargetMinutes: Math.max(10, Math.min(240, Number(goals.minutes) || 30)),
        recordedStudyDays: Object.values(schedule).filter(Boolean).length,
        learnerLevel: String(learnProfile.level || "").slice(0, 60),
        learnerGoal: String(learnProfile.goals || "").slice(0, 200),
        learnerInterests: Array.isArray(learnProfile.interests) ? learnProfile.interests.slice(0, 4).map(x => String(x).slice(0, 40)) : [],
        note: "These are the user's own self-practice records, not school-verified. Device-local entries were never uploaded; cloud entries came from this user's own learning_records. Planner goals/schedule and notes stay on this device. Do not identify or infer a learner, school, teacher, or formal grade."
      };
    } catch (_) {
      return { source: "Learning records unavailable in this browser", recentPractice: [] };
    }
  }


  function getTutorialContext() {
    // v15.0.3: prefer the NEXT Learn builder (actual storage sources, per-entry
    // origin). Share catalogue metadata and bounded progress only — never upload
    // original notes, revision-pack source text, answer keys, or learner IDs.
    try {
      if (window.NEXT_LEARN && typeof window.NEXT_LEARN.buildTutorialContext === "function") {
        return window.NEXT_LEARN.buildTutorialContext();
      }
    } catch (_) { /* fall through to the direct bounded read below */ }
    const catalogue = [
      ["Fractions to percentages","Mathematics","Beginner","8 min","Convert fractions into percentages."],
      ["Equivalent fractions","Mathematics","Beginner","6 min","Understand fractions with the same value."],
      ["Understanding decimals","Mathematics","Beginner","7 min","Read and compare decimal numbers."],
      ["Percentage in everyday life","Mathematics","Intermediate","10 min","Apply percentages to practical examples."],
      ["Introduction to algebra","Mathematics","Beginner","9 min","Understand variables and expressions."],
      ["Solving simple equations","Mathematics","Beginner","9 min","Solve one-step linear equations."],
      ["Ratio and proportion","Mathematics","Intermediate","8 min","Compare quantities using ratios."],
      ["Area and perimeter","Mathematics","Beginner","7 min","Calculate perimeter and area."],
      ["Parts of speech","English","Beginner","8 min","Identify nouns, verbs and adjectives."],
      ["Building clear sentences","English","Beginner","7 min","Construct clear subject-verb sentences."],
      ["Reading comprehension","English","Intermediate","10 min","Find main ideas and supporting details."],
      ["Punctuation essentials","English","Beginner","6 min","Use full stops, commas and question marks."],
      ["The scientific method","Basic Science","Beginner","8 min","Ask questions, form hypotheses and test."],
      ["States of matter","Basic Science","Beginner","7 min","Compare solids, liquids and gases."],
      ["Human body systems","Basic Science","Intermediate","10 min","Explore major body systems and functions."],
      ["Energy and its forms","Basic Science","Intermediate","9 min","Recognise common forms of energy."]
    ];
    try {
      const saved = JSON.parse(localStorage.getItem("next-prototype-v10") || "{}");
      const progress = saved.tutorialProgress && typeof saved.tutorialProgress === "object" ? saved.tutorialProgress : {};
      const playlist = Array.isArray(saved.tutorialPlaylist) ? saved.tutorialPlaylist : [];
      const packs = Array.isArray(saved.tutorialPacks) ? saved.tutorialPacks : [];
      return {
        source: "Built-in NEXT tutorial catalogue plus progress from this browser; lesson completions restored from the signed-in user's own learning_records are device-marked where applicable, the rest are device-local",
        cloudRestoredLessons: Object.values(progress).filter(v => v && v.source === "cloud").length,
        catalogue: catalogue.map((row, id) => ({ id, title: row[0], subject: row[1], level: row[2], duration: row[3], topic: row[4], status: progress[id]?.completed ? "completed" : (Number(progress[id]?.attempts) > 0 ? "in progress" : "not started"), attempts: Math.max(0, Math.min(100, Number(progress[id]?.attempts) || 0)), origin: progress[id] && progress[id].source === "cloud" ? "cloud" : "device" })),
        playlist: playlist.slice(0, 16).map(id => Number.isInteger(Number(id)) && catalogue[Number(id)] ? catalogue[Number(id)][0] : null).filter(Boolean),
        savedRevisionPacks: packs.slice(0, 10).map(pack => ({ title: String(pack?.title || "Untitled pack").slice(0, 100), subject: String(pack?.subject || "Not specified").slice(0, 50), pointCount: Array.isArray(pack?.summary) ? Math.min(pack.summary.length, 14) : 0, questionCount: Array.isArray(pack?.questions) ? Math.min(pack.questions.length, 8) : 0 })),
        note: "Progress and saved pack metadata only — original notes, revision-pack source text and answer keys are never supplied. Do not claim to open lessons, change playlists, or create packs for the user."
      };
    } catch (_) {
      return { source: "Tutorial catalogue metadata unavailable", catalogue: [] };
    }
  }

  function getWorkspaceContext() {
    // Deliberately aggregate-only. Never include free-text reports, provider/contact
    // details, medicine enquiries, health notes, or individual service-request content.
    try {
      const saved = JSON.parse(localStorage.getItem("next-prototype-v10") || "{}");
      const reports = Array.isArray(saved.reports) ? saved.reports.filter(r => r && r.private !== true && String(r.visibility || "").toLowerCase() !== "private") : [];
      const countBy = (items, key) => items.reduce((out, item) => { const value = String(item?.[key] || "Not recorded").slice(0, 40); out[value] = (out[value] || 0) + 1; return out; }, {});
      const top = obj => Object.entries(obj).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([label,count])=>`${label}: ${count}`).join("; ") || "No records";
      const learning = Array.isArray(saved.learningHistory) ? saved.learningHistory : [];
      const skillPaths = saved.skillPathways && typeof saved.skillPathways === "object" ? Object.values(saved.skillPathways) : [];
      const completedSkillSteps = skillPaths.reduce((n,path)=>n + (path && typeof path === "object" ? Object.keys(path).filter(k=>/^\d+$/.test(k) && path[k]).length : 0),0);
      const tutorial = saved.tutorialProgress && typeof saved.tutorialProgress === "object" ? Object.values(saved.tutorialProgress) : [];
      const service = Array.isArray(saved.serviceRequests) ? saved.serviceRequests : [];
      const pharmacies = Array.isArray(saved.pharmacies) ? saved.pharmacies : [];
      const lines = [
        "NEXT WORKSPACE SUMMARY (browser-local aggregate snapshot; not independently verified):",
        `Community: ${reports.length} non-private report record(s); status breakdown: ${top(countBy(reports,"status"))}; category breakdown: ${top(countBy(reports,"kind"))}.`,
        `Learning: ${learning.length} local practice record(s). Recent subjects: ${[...new Set(learning.slice(0,5).map(x=>String(x?.subject||"Not recorded").slice(0,40)))].join(", ") || "none recorded"}.`,
        `Skills Engine: ${Object.keys(saved.skillPathways||{}).length} pathway record(s); ${completedSkillSteps} recorded completed milestone(s).`,
        `Tutorials: ${tutorial.length} local progress record(s); ${tutorial.filter(x=>x?.completed).length} marked completed.`,
        `Health Access: ${pharmacies.length} pharmacy listing record(s) available in this browser. No medicine or personal health details are included.`,
        `Service Connect: ${service.length} locally saved request(s); status breakdown: ${top(countBy(service,"status"))}. Provider names, contact details and request descriptions are excluded.`,
        `Community participation: ${(Array.isArray(saved.communityPosts)?saved.communityPosts.length:0)} local post(s); ${(Array.isArray(saved.communityMemberships)?saved.communityMemberships.length:0)} group membership record(s).`,
        "Use these counts only as limited device-local context. Do not infer causation, identity, eligibility, clinical advice, provider verification or community-wide trends. If a count is zero or unavailable, say so. Do not claim to perform actions."
      ];
      return lines.join("\n");
    } catch (_) {
      return "NEXT workspace summary unavailable in this browser. Do not infer or invent user records.";
    }
  }

  function refreshWorkspaceContextPreview() {
    workspaceContextPreview.textContent = workspaceContextToggle.checked
      ? getWorkspaceContext()
      : "Turn on workspace context to preview the summary before sending.";
  }
  workspaceContextToggle.addEventListener("change", refreshWorkspaceContextPreview);
  refreshWorkspaceContextPreview();

  function setChatStatus(text) { chatStatus.textContent = text || ""; }

  function escapeExportHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  }

  function downloadHTML(filename, title, body, embeddedBackup) {
    const backupBlock = embeddedBackup ? `<script type="application/json" id="next-library-backup">${JSON.stringify(embeddedBackup).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026")}</script>` : "";
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeExportHTML(title)}</title><style>body{font:16px/1.65 system-ui,-apple-system,Segoe UI,sans-serif;max-width:850px;margin:40px auto;padding:0 22px;color:#202733;background:#f5f7fa}header,.card{background:white;border:1px solid #e2e7ee;border-radius:14px;padding:22px;margin:16px 0}h1{margin:0 0 6px;color:#1457a6}h2{font-size:1.05rem;margin:0 0 8px}.meta{color:#657184;font-size:.9rem}.message{white-space:pre-wrap;overflow-wrap:anywhere}.role{font-weight:700;color:#1457a6}.user .role{color:#16734a}.actions{margin:18px 0}button{padding:10px 16px;border:0;border-radius:8px;background:#1457a6;color:white;font-weight:600;cursor:pointer}@media print{body{background:white;margin:0;max-width:none}.actions{display:none}.card,header{break-inside:avoid;box-shadow:none}}</style></head><body><header><h1>${escapeExportHTML(title)}</h1><div class="meta">Created ${escapeExportHTML(new Date().toLocaleString())} · NEXT Nigeria</div><div class="actions"><button onclick="window.print()">Print / Save as PDF</button></div></header>${body}${backupBlock}</body></html>`;
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a"); link.href = url; link.download = filename;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportConversation() {
    const cards = [];
    messages.querySelectorAll(".next-ai-bubble").forEach(node => {
      if (node.classList.contains("pending")) return;
      const role = node.classList.contains("user") ? "You" : node.classList.contains("assistant") ? "NEXT AI" : "Notice";
      const cleanNode = node.cloneNode(true);
      cleanNode.querySelectorAll(".next-ai-copy").forEach(button => button.remove());
      const content = cleanNode.innerText.trim();
      if (content) cards.push(`<article class="card ${role === "You" ? "user" : "assistant"}"><div class="role">${role}</div><div class="message">${escapeExportHTML(content)}</div></article>`);
    });
    if (!cards.length) { setChatStatus("There is no conversation to download yet."); return; }
    downloadHTML(`NEXT-AI-chat-${new Date().toISOString().slice(0,10)}.html`, "Your NEXT AI Conversation", cards.join(""));
    setChatStatus("Readable conversation downloaded. Open it in a browser or choose Print / Save as PDF.");
  }

  clearChatButton.addEventListener("click", () => {
    if (busy) { setChatStatus("Wait for the current response to finish before clearing the chat."); return; }
    if (!window.confirm("Clear the messages shown in this chat? Saved conversation memory will not be deleted.")) return;
    messages.replaceChildren();
    history.length = 0;
    activeConversationId = null;
    addBubble("Chat cleared. Your saved conversation memory has not been changed.", "assistant");
    retryButton.disabled = !lastUserMessage;
    setChatStatus("This chat view has been cleared.");
  });
  exportChatButton.addEventListener("click", exportConversation);

  let activeConversationId = null;
  const MAX_SAVED_CONVERSATIONS = 100;
  const MAX_SAVED_MESSAGES = 200;
  function readLocalChats() {
    try { const value = JSON.parse(localStorage.getItem(LOCAL_CHATS_KEY) || "[]"); return Array.isArray(value) ? value.slice(0, MAX_SAVED_CONVERSATIONS) : []; }
    catch (_) { return []; }
  }
  function persistActiveConversation() {
    const transcript = history.filter(item => item && ["user", "assistant"].includes(item.role) && typeof item.content === "string").slice(-MAX_SAVED_MESSAGES);
    if (!transcript.some(item => item.role === "user")) return;
    const chats = readLocalChats();
    const firstQuestion = transcript.find(item => item.role === "user")?.content || "NEXT AI conversation";
    let chat = chats.find(item => item.id === activeConversationId);
    if (!chat) {
      if (chats.length >= MAX_SAVED_CONVERSATIONS) chats.pop();
      chat = { id: `${Date.now()}-${Math.random().toString(36).slice(2,8)}`, title: firstQuestion.replace(/\s+/g, " ").slice(0, 60), category: "General", pinned: false, savedAt: new Date().toISOString(), updatedAt: new Date().toISOString(), messages: [] };
      activeConversationId = chat.id;
      chats.unshift(chat);
    }
    chat.messages = transcript.map(item => ({ role: item.role, content: item.content.slice(0, 12000) }));
    chat.updatedAt = new Date().toISOString();
    chat.savedAt = chat.savedAt || chat.updatedAt;
    saveLocalChats(chats);
    refreshLocalChats();
    if (savedChatsSelect) savedChatsSelect.value = chat.id;
    setChatStatus("Conversation saved automatically in this browser.");
  }
  function checkConversationLibrary() {
    recoveryBackup = null;
    downloadRecoveryButton.hidden = true;
    const raw = localStorage.getItem(LOCAL_CHATS_KEY);
    if (!raw) {
      libraryHealth.textContent = "Your saved-chat library is empty. There are no saved conversations to check yet.";
      return;
    }
    let parsed;
    try { parsed = JSON.parse(raw); }
    catch (_) {
      libraryHealth.textContent = "NEXT couldn't read the saved-chat file in this browser. Nothing has been changed. If you have a downloaded library backup, use Restore from backup. Do not clear this browser's site data.";
      return;
    }
    if (!Array.isArray(parsed)) {
      libraryHealth.textContent = "The saved-chat data is not in the expected format. NEXT has left it untouched. Restore a previously downloaded library backup if you have one.";
      return;
    }
    const valid = [];
    let issueCount = 0;
    for (const chat of parsed) {
      const messagesList = Array.isArray(chat?.messages) ? chat.messages : [];
      const messages = messagesList.filter(item => item && ["user", "assistant"].includes(item.role) && typeof item.content === "string")
        .slice(-MAX_SAVED_MESSAGES).map(item => ({ role: item.role, content: item.content.slice(0, 12000) }));
      const usable = chat && typeof chat.title === "string" && messages.length > 0;
      if (!usable || messages.length !== messagesList.length || parsed.length > MAX_SAVED_CONVERSATIONS) issueCount++;
      if (!usable) continue;
      valid.push({
        id: typeof chat.id === "string" && chat.id ? chat.id.slice(0, 100) : `recovered-${Date.now()}-${valid.length}`,
        title: chat.title.trim().slice(0, 60) || "Recovered conversation",
        category: CHAT_CATEGORIES.includes(chat.category) ? chat.category : "General",
        pinned: chat.pinned === true,
        savedAt: typeof chat.savedAt === "string" && !Number.isNaN(Date.parse(chat.savedAt)) ? chat.savedAt : new Date().toISOString(),
        messages
      });
    }
    const unique = [];
    const seen = new Set();
    for (const chat of valid) {
      const signature = conversationSignature(chat);
      if (seen.has(chat.id) || unique.some(item => conversationSignature(item) === signature)) { issueCount++; continue; }
      seen.add(chat.id); unique.push(chat);
    }
    const safeChats = unique.slice(0, MAX_SAVED_CONVERSATIONS);
    if (safeChats.length && issueCount) {
      recoveryBackup = { format: "next-ai-local-library", version: 1, exportedAt: new Date().toISOString(), chats: safeChats };
      downloadRecoveryButton.hidden = false;
    }
    if (!issueCount && parsed.length <= 10 && safeChats.length === parsed.length) {
      libraryHealth.textContent = `Your library looks healthy. NEXT checked ${safeChats.length} saved conversation(s); all are readable and within the saved-chat limit. No changes were made.`;
    } else {
      libraryHealth.textContent = `NEXT checked ${parsed.length} saved item(s). ${safeChats.length} readable conversation(s) can be included in a safe backup; ${Math.max(0, parsed.length - safeChats.length)} item(s) need attention or were skipped. Your original saved data has not been changed. Download the recoverable chats before making changes.`;
    }
  }
  checkLibraryButton.addEventListener("click", checkConversationLibrary);
  downloadRecoveryButton.addEventListener("click", () => {
    if (!recoveryBackup?.chats?.length) return;
    const cards = recoveryBackup.chats.map(chat => `<article class="card"><h2>${escapeExportHTML(chat.title)}</h2><p class="meta">${escapeExportHTML(chat.category)} · ${escapeExportHTML(new Date(chat.savedAt).toLocaleString())}</p>${chat.messages.map(item => `<p><strong>${item.role === "user" ? "You" : "NEXT AI"}</strong><br>${escapeExportHTML(item.content).replace(/\n/g, "<br>")}</p>`).join("")}</article>`).join("");
    downloadHTML(`NEXT-recovered-chats-${new Date().toISOString().slice(0,10)}.html`, "Your Recoverable NEXT AI Conversations", `<p class="meta">This is a safe copy of the readable conversations found by NEXT. Your original browser data was not changed.</p>${cards}`, recoveryBackup);
    setChatStatus("Your recoverable conversations have been saved in a readable backup file. Keep it somewhere safe.");
  });
  function refreshLocalChats() {
    const selected = savedChatsSelect.value;
    const query = (searchLocalInput?.value || "").trim().toLocaleLowerCase();
    const category = categoryFilter?.value || "all";
    savedChatsSelect.replaceChildren(new Option("Choose a saved conversation", ""));
    const allChats = readLocalChats();
    const visible = allChats.filter(chat => (category === "all" || (chat.category || "General") === category) && (!query || `${chat.title} ${chat.category || "General"} ${chat.messages.map(item => item.content).join(" ")}`.toLocaleLowerCase().includes(query)));
    const sortMode = librarySort?.value || "newest";
    visible.sort((a, b) => {
      if (sortMode === "title") return a.title.localeCompare(b.title);
      if (sortMode === "oldest") return Date.parse(a.savedAt) - Date.parse(b.savedAt);
      if (sortMode === "pinned") return Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || Date.parse(b.savedAt) - Date.parse(a.savedAt);
      return Date.parse(b.savedAt) - Date.parse(a.savedAt);
    }).forEach(chat => savedChatsSelect.add(new Option(`${chat.pinned ? "★ " : ""}[${chat.category || "General"}] ${chat.title} · ${new Date(chat.savedAt).toLocaleDateString()}`, chat.id)));
    if ([...savedChatsSelect.options].some(option => option.value === selected)) savedChatsSelect.value = selected;
    if (recentChatsContainer) {
      recentChatsContainer.replaceChildren();
      const recent = [...allChats].sort((a,b) => Date.parse(b.updatedAt || b.savedAt) - Date.parse(a.updatedAt || a.savedAt)).slice(0, 8);
      if (!recent.length) { const empty = document.createElement("p"); empty.textContent = "Your conversations will appear here as you chat."; recentChatsContainer.append(empty); }
      recent.forEach(chat => {
        const button = document.createElement("button"); button.type = "button"; button.className = "next-ai-recent-chat"; button.dataset.chatId = chat.id;
        const title = document.createElement("span"); title.textContent = chat.title;
        const meta = document.createElement("small"); meta.textContent = `${chat.messages.length} messages · ${new Date(chat.updatedAt || chat.savedAt).toLocaleDateString()}`;
        button.append(title, meta); recentChatsContainer.append(button);
      });
    }
    const pinnedCount = allChats.filter(chat => chat.pinned).length;
    const estimatedBytes = new Blob([JSON.stringify(allChats)]).size;
    if (libraryOverview) libraryOverview.textContent = `${allChats.length} saved · ${pinnedCount} pinned · ${Math.max(1, Math.round(estimatedBytes / 1024))} KB estimated on this device${visible.length !== allChats.length ? ` · ${visible.length} shown` : ""}. Your chats are saved automatically in this browser on this device.`;
    const capacity = Math.min(MAX_SAVED_CONVERSATIONS, allChats.length);
    if (libraryCapacityBar) { libraryCapacityBar.setAttribute("aria-valuenow", String(capacity)); libraryCapacityBar.setAttribute("aria-valuemax", String(MAX_SAVED_CONVERSATIONS)); }
    if (libraryCapacityFill) libraryCapacityFill.style.width = `${capacity / MAX_SAVED_CONVERSATIONS * 100}%`;
    if (libraryCapacityText) libraryCapacityText.textContent = capacity === MAX_SAVED_CONVERSATIONS ? "Your library is full · Download a backup before making room." : `${capacity} of ${MAX_SAVED_CONVERSATIONS} saved conversations`;
  }
  searchLocalInput.addEventListener("input", refreshLocalChats);
  categoryFilter.addEventListener("change", refreshLocalChats);
  librarySort?.addEventListener("change", refreshLocalChats);
  categoryLocalButton.addEventListener("click", async () => {
    const chats = readLocalChats();
    const chosen = chats.find(chat => chat.id === savedChatsSelect.value);
    if (!chosen) { setChatStatus("Choose a saved chat to categorise."); return; }
    const current = CHAT_CATEGORIES.includes(chosen.category) ? chosen.category : "General";
    const category = await askLibraryDetail({ title: "Choose a category", label: "Conversation category", value: current, choices: CHAT_CATEGORIES });
    if (category === null) return;
    chosen.category = category;
    try { saveLocalChats(chats); refreshLocalChats(); if (categoryFilter.value !== "all" && categoryFilter.value !== category) categoryFilter.value = "all"; savedChatsSelect.value = chosen.id; setChatStatus(`Chat filed under ${category}.`); }
    catch (_) { setChatStatus("Could not update the saved chat category."); }
  });
  pinLocalButton.addEventListener("click", () => {
    const chats = readLocalChats();
    const chosen = chats.find(chat => chat.id === savedChatsSelect.value);
    if (!chosen) { setChatStatus("Choose a saved chat to pin or unpin."); return; }
    chosen.pinned = !chosen.pinned;
    try {
      saveLocalChats(chats);
      refreshLocalChats(); savedChatsSelect.value = chosen.id;
      setChatStatus(chosen.pinned ? "Chat pinned and moved to the top of your library." : "Chat unpinned.");
    } catch (_) { setChatStatus("Could not update the saved chat."); }
  });
  saveLocalButton.addEventListener("click", async () => {
    if (busy) { setChatStatus("Wait until NEXT AI finishes before saving."); return; }
    const transcript = history.filter(item => item && ["user", "assistant"].includes(item.role) && typeof item.content === "string").slice(-MAX_SAVED_MESSAGES);
    if (!transcript.length) { setChatStatus("There are no messages to save yet."); return; }
    const suggested = transcript.find(item => item.role === "user")?.content?.slice(0, 48) || "NEXT AI conversation";
    const title = await askLibraryDetail({ title: "Save this conversation", label: "Conversation name", value: suggested });
    if (title === null) return;
    const chats = readLocalChats();
    const existing = chats.find(item => item.id === activeConversationId);
    if (existing) { existing.title = title.trim().slice(0,60) || existing.title; existing.messages = transcript; existing.updatedAt = new Date().toISOString(); try { saveLocalChats(chats); refreshLocalChats(); savedChatsSelect.value = existing.id; setChatStatus("This conversation is already saved automatically."); } catch (_) { setChatStatus("Could not update the saved conversation."); } return; }
    if (chats.length >= MAX_SAVED_CONVERSATIONS) {
      setChatStatus("Your library is full (100 of 100 conversations). Download a library backup, then delete a conversation you no longer need before saving another. Nothing has been removed.");
      return;
    }
    chats.unshift({ id: `${Date.now()}-${Math.random().toString(36).slice(2,8)}`, title: title.trim().slice(0,60) || "Saved conversation", category: "General", savedAt: new Date().toISOString(), messages: transcript });
    try { saveLocalChats(chats); refreshLocalChats(); setChatStatus("Chat saved on this device only."); }
    catch (_) { setChatStatus("Could not save locally. Your browser storage may be full or unavailable. Your existing saved chats were not changed."); }
  });
  recentChatsContainer?.addEventListener("click", event => {
    const button = event.target.closest("[data-chat-id]");
    if (!button) return;
    savedChatsSelect.value = button.dataset.chatId;
    loadLocalButton.click();
  });
  loadLocalButton.addEventListener("click", () => {
    if (busy) { setChatStatus("Wait for the current response to finish before opening a saved chat."); return; }
    const chosen = readLocalChats().find(chat => chat.id === savedChatsSelect.value);
    if (!chosen) { setChatStatus("Choose a saved chat first."); return; }
    if (!window.confirm("Open this saved chat? The current visible conversation will be replaced.")) return;
    history.splice(0, history.length, ...chosen.messages);
    activeConversationId = chosen.id;
    messages.replaceChildren();
    chosen.messages.forEach(item => addBubble(item.content, item.role));
    lastUserMessage = [...chosen.messages].reverse().find(item => item.role === "user")?.content || "";
    retryButton.disabled = !lastUserMessage;
    setChatStatus(`Opened “${chosen.title}”.`);
  });
  renameLocalButton.addEventListener("click", async () => {
    const chats = readLocalChats();
    const chosen = chats.find(chat => chat.id === savedChatsSelect.value);
    if (!chosen) { setChatStatus("Choose a saved chat to rename."); return; }
    const title = await askLibraryDetail({ title: "Rename conversation", label: "New conversation name", value: chosen.title });
    if (title === null) return;
    const cleanTitle = title.trim().slice(0, 60);
    if (!cleanTitle) { setChatStatus("A saved chat title cannot be empty."); return; }
    chosen.title = cleanTitle;
    try { saveLocalChats(chats); refreshLocalChats(); savedChatsSelect.value = chosen.id; setChatStatus("Saved chat renamed."); }
    catch (_) { setChatStatus("Could not update the saved chat in browser storage."); }
  });
  deleteLocalButton.addEventListener("click", () => {
    const chats = readLocalChats();
    const chosen = chats.find(chat => chat.id === savedChatsSelect.value);
    if (!chosen) { setChatStatus("Choose a saved chat to delete."); return; }
    if (!window.confirm(`Permanently delete “${chosen.title}” from this browser?`)) return;
    try { saveLocalChats(chats.filter(chat => chat.id !== chosen.id)); refreshLocalChats(); setChatStatus("Saved chat deleted from this device."); }
    catch (_) { setChatStatus("Could not delete the saved chat."); }
  });
  exportLibraryButton.addEventListener("click", () => {
    const chats = readLocalChats();
    if (!chats.length) { setChatStatus("There are no saved chats to back up."); return; }
    const backup = { format: "next-ai-local-library", version: 1, exportedAt: new Date().toISOString(), chats };
    const cards = chats.map(chat => `<article class="card"><h2>${escapeExportHTML(chat.title)}</h2><div class="meta">${escapeExportHTML(chat.category || "General")} · ${chat.pinned ? "Pinned · " : ""}${escapeExportHTML(new Date(chat.savedAt).toLocaleString())}</div><p>${chat.messages.length} messages</p><details><summary>View conversation</summary>${chat.messages.map(item => `<p><strong>${item.role === "user" ? "You" : "NEXT AI"}:</strong><br><span class="message">${escapeExportHTML(item.content)}</span></p>`).join("")}</details></article>`).join("");
    downloadHTML(`NEXT-library-backup-${new Date().toISOString().slice(0,10)}.html`, "Your NEXT AI Conversation Library", `<p class="meta">${chats.length} saved conversations. Keep this file to view or restore your library.</p>${cards}`, backup);
    try { markBackupDownloadStarted(); } catch (_) { backupStatus.textContent = "Backup download started, but NEXT could not save its backup reminder on this browser."; }
    setChatStatus("Readable library backup downloaded. Open it to view your chats; use this same file to restore them later.");
  });
  importLibraryButton.addEventListener("click", () => importLibraryFile.click());
  function conversationSignature(chat) {
    // A renamed copy is still the same conversation: compare the normalised
    // transcript rather than its editable title or backup-specific ID.
    return (Array.isArray(chat.messages) ? chat.messages : []).map(item =>
      `${item.role}:${String(item.content || "").trim().toLocaleLowerCase().replace(/\s+/g, " ")}`
    ).join("\n");
  }
  function finishLibraryRestore(mode) {
    if (!pendingRestoreChats) return;
    const incoming = pendingRestoreChats;
    const current = readLocalChats();
    const base = mode === "replace" ? [] : current;
    const seenIds = new Set(base.map(chat => chat.id));
    const seenContent = new Set(base.map(conversationSignature));
    const uniqueAdditions = [];
    let duplicateCount = 0;
    for (const chat of incoming) {
      const signature = conversationSignature(chat);
      if (seenIds.has(chat.id) || seenContent.has(signature)) { duplicateCount++; continue; }
      seenIds.add(chat.id);
      seenContent.add(signature);
      uniqueAdditions.push(chat);
    }
    const availableSlots = Math.max(0, MAX_SAVED_CONVERSATIONS - base.length);
    const acceptedAdditions = uniqueAdditions.slice(0, availableSlots);
    const skippedCount = uniqueAdditions.length - acceptedAdditions.length;
    const restored = [...base, ...acceptedAdditions];
    try {
      saveLocalChats(restored);
      refreshLocalChats();
      const duplicateNote = duplicateCount ? ` ${duplicateCount} duplicate conversation(s) were skipped.` : "";
      setChatStatus(mode === "replace"
        ? `Your library was replaced with ${restored.length} conversation(s).${duplicateNote}${skippedCount ? ` ${skippedCount} extra backup conversation(s) were not added because this library holds up to 100. Your backup file is unchanged.` : ""}`
        : `Added ${acceptedAdditions.length} conversation(s). Your library now has ${restored.length} of 100 saved chats.${duplicateNote}${skippedCount ? ` ${skippedCount} more could not fit; keep your backup file to restore them later.` : ""}`);
    } catch (_) { setChatStatus("Could not restore the backup. Your existing library has not been changed."); }
    pendingRestoreChats = null;
    restoreDialog.close();
  }
  panel.querySelector("#nextAiRestoreCancel").addEventListener("click", () => { pendingRestoreChats = null; restoreDialog.close(); });
  panel.querySelector("#nextAiRestoreMerge").addEventListener("click", () => finishLibraryRestore("merge"));
  panel.querySelector("#nextAiRestoreReplace").addEventListener("click", () => {
    if (window.confirm("Replace your current saved library? Your existing saved conversations will be removed from this device.")) finishLibraryRestore("replace");
  });
  restoreDialog.addEventListener("close", () => { pendingRestoreChats = null; });
  importLibraryFile.addEventListener("change", async () => {
    const file = importLibraryFile.files?.[0];
    importLibraryFile.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { setChatStatus("This backup is larger than NEXT can safely restore (5 MB). Keep the original file and choose a smaller backup."); return; }
    try {
      const fileText = await file.text();
      let parsed;
      if (file.name.toLowerCase().endsWith(".html") || fileText.trimStart().startsWith("<!doctype html")) {
        const backupDocument = new DOMParser().parseFromString(fileText, "text/html");
        const backupData = backupDocument.getElementById("next-library-backup");
        if (!backupData) throw new Error("No restore data found in this readable backup");
        parsed = JSON.parse(backupData.textContent);
      } else parsed = JSON.parse(fileText); // Older backups remain supported.
      if (parsed?.format !== "next-ai-local-library" || parsed?.version !== 1 || !Array.isArray(parsed.chats)) throw new Error("Unsupported backup format");
      const valid = parsed.chats.filter(chat => chat && typeof chat.title === "string" && Array.isArray(chat.messages))
        .map(chat => ({
          id: typeof chat.id === "string" ? chat.id.slice(0, 100) : `${Date.now()}-${Math.random().toString(36).slice(2,8)}`,
          pinned: chat.pinned === true, category: CHAT_CATEGORIES.includes(chat.category) ? chat.category : "General",
          title: chat.title.trim().slice(0,60) || "Imported conversation",
          savedAt: typeof chat.savedAt === "string" && !Number.isNaN(Date.parse(chat.savedAt)) ? chat.savedAt : new Date().toISOString(),
          messages: chat.messages.filter(item => item && ["user", "assistant"].includes(item.role) && typeof item.content === "string")
            .slice(-MAX_SAVED_MESSAGES).map(item => ({ role: item.role, content: item.content.slice(0, 12000) }))
        })).filter(chat => chat.messages.length);
      if (!valid.length) throw new Error("No valid conversations found");
      const current = readLocalChats();
      const existingIds = new Set(current.map(chat => chat.id));
      const existingContent = new Set(current.map(conversationSignature));
      const backupIds = new Set();
      const backupContent = new Set();
      let duplicateCount = 0;
      for (const chat of valid) {
        const signature = conversationSignature(chat);
        if (existingIds.has(chat.id) || existingContent.has(signature) || backupIds.has(chat.id) || backupContent.has(signature)) {
          duplicateCount++;
        } else {
          backupIds.add(chat.id);
          backupContent.add(signature);
        }
      }
      pendingRestoreChats = valid;
      const newItems = valid.length - duplicateCount;
      const freeSlots = Math.max(0, MAX_SAVED_CONVERSATIONS - current.length);
      restoreSummary.textContent = `We found ${valid.length} readable conversation(s) in “${file.name}”. Your current library contains ${current.length} of 100 conversations. ${duplicateCount} duplicate conversation(s) will be skipped, including matching chats already saved here. Merge can add up to ${freeSlots} new conversation(s); ${Math.max(0, newItems - freeSlots)} may not fit. Your backup file will not be changed.`;
      restoreList.replaceChildren(...valid.slice(0, 5).map(chat => { const li = document.createElement("li"); li.textContent = `${chat.title} · ${chat.category} · ${chat.messages.length} messages`; return li; }));
      if (valid.length > 5) { const li = document.createElement("li"); li.textContent = `And ${valid.length - 5} more…`; restoreList.append(li); }
      restoreDialog.showModal();
    } catch (_) { setChatStatus("We couldn't read that backup. Choose a NEXT Conversation Library backup file."); }
  });
  refreshLocalChats();
  renderBackupStatus();
  retryButton.addEventListener("click", () => {
    if (!lastUserMessage || busy) return;
    input.value = lastUserMessage;
    form.requestSubmit();
  });

  function addBubble(text, who) {
    const bubble = document.createElement("div");
    bubble.className = `next-ai-bubble ${who}`;
    if (who === "assistant") {
      bubble.append(renderMarkdown(text));
      if (text && !bubble.classList.contains("pending")) {
        const copy = document.createElement("button");
        copy.type = "button";
        copy.className = "next-ai-copy";
        copy.textContent = "Copy";
        copy.setAttribute("aria-label", "Copy NEXT AI response");
        copy.addEventListener("click", async () => {
          try {
            await navigator.clipboard.writeText(String(text));
            copy.textContent = "Copied";
            setTimeout(() => { copy.textContent = "Copy"; }, 1600);
          } catch (_) { setChatStatus("Copy is unavailable in this browser. You can export the conversation instead."); }
        });
        bubble.append(copy);
      }
    } else bubble.textContent = String(text || "");
    messages.append(bubble);
    messages.scrollTop = messages.scrollHeight;
    return bubble;
  }

  function setOpen(open) {
    panel.hidden = !open;
    launcher.setAttribute("aria-expanded", String(open));
    if (open) { loadPersonalPreferences(); input.focus(); }
  }
  launcher.addEventListener("click", () => setOpen(panel.hidden));
  close.addEventListener("click", () => setOpen(false));

  // ---- v15.8.0: expanded full-page workspace mode (same DOM instance; the
  // active conversation, input text, settings and scroll position are
  // preserved automatically because nothing is re-created) ----
  const expandBtn = panel.querySelector("#nextAiExpand");
  const sidePanel = panel.querySelector("#nextAiSide");
  const sideBody = panel.querySelector("#nextAiSideBody");
  const sideToggle = panel.querySelector("#nextAiSideToggle");
  const videoRecs = panel.querySelector("#nextAiVideoRecs");
  const videoMount = panel.querySelector("#nextAiVideoMount");
  let videoHandle = null;
  function setExpanded(on) {
    panel.classList.toggle("next-ai-expanded", on);
    document.body.classList.toggle("ai-workspace-open", on);
    expandBtn.setAttribute("aria-expanded", String(on));
    expandBtn.setAttribute("aria-label", on ? "Restore floating NEXT AI panel" : "Expand NEXT AI into a full workspace");
    expandBtn.textContent = on ? "🗗" : "⤢";
    expandBtn.title = on ? "Restore floating panel (Esc)" : "Expand workspace (Esc to restore)";
    if (on) { renderVideoRecommendations(); sidePanel.hidden = false; setTimeout(() => { try { input.focus(); } catch (_) {} }, 60); }
  }
  expandBtn.addEventListener("click", () => setExpanded(!panel.classList.contains("next-ai-expanded")));
  document.addEventListener("keydown", ev => {
    if (ev.key === "Escape" && panel.classList.contains("next-ai-expanded")) { setExpanded(false); try { expandBtn.focus(); } catch (_) {} }
  });
  sideToggle.addEventListener("click", () => {
    const open = sideBody.hidden;
    sideBody.hidden = !open;
    sideToggle.setAttribute("aria-expanded", String(open));
    sideToggle.textContent = open ? "▾" : "▸";
  });
  panel.querySelector("#nextAiOpenLearn").addEventListener("click", () => {
    window.dispatchEvent(new CustomEvent("next-learn:open-session"));
  });
  function currentLearningFocus() {
    try {
      if (window.NEXT_LEARN) {
        const weak = window.NEXT_LEARN.weakTopics(1)[0];
        const p = window.NEXT_LEARN.getProfile();
        return { subject: weak ? (window.NEXT_LEARN.weakTopics && guessSubj(weak.topic)) : ((p.interests || [])[0] || 'Mathematics'), topic: weak ? weak.topic : '', level: p.level || '' };
      }
    } catch (_) {}
    return { subject: 'Mathematics', topic: '', level: '' };
    function guessSubj(o) { const s = String(o || '').toLowerCase(); if (/fraction|percent|decimal|algebra|equation|ratio|money|naira|price|fare|average|area|perimeter/.test(s)) return 'Mathematics'; if (/noun|verb|adjective|grammar|sentence|punctuation|reading|comprehension|vocab/.test(s)) return 'English'; return 'Basic Science'; }
  }
  async function renderVideoRecommendations() {
    if (!window.NEXT_VIDEO) { videoRecs.textContent = 'Video catalogue not loaded.'; return; }
    const f = currentLearningFocus();
    const entry = window.NEXT_VIDEO.matchVideo(f.subject, f.topic);
    videoRecs.innerHTML = '';
    const info = document.createElement('div');
    info.className = 'next-ai-video-rec';
    info.innerHTML = `<strong>${escapeHtmlSafe(entry.title)}</strong><small>${escapeHtmlSafe(entry.author)} · ${entry.subject} · verified embeddable</small>` +
      (f.topic ? `<small>Matches your current focus: ${escapeHtmlSafe(f.topic)}</small>` : '');
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'btn secondary'; btn.textContent = '▶ Watch the relevant segment';
    btn.addEventListener('click', async () => {
      btn.disabled = true; btn.textContent = 'Choosing segment…';
      const pick = await window.NEXT_VIDEO.aiPickSegment(f.subject, f.topic, f.level);
      btn.disabled = false; btn.textContent = '▶ Watch the relevant segment';
      if (videoHandle) { try { videoHandle.stop(); } catch (_) {} }
      videoHandle = window.NEXT_VIDEO.mountPlayer(videoMount, pick.entry, pick.segment, { source: pick.source, reason: pick.reason, segmentNote: pick.source === 'ai' ? 'Segment chosen by NEXT AI from the verified catalogue.' : 'Deterministic verified recommendation — AI was unavailable or failed, so this was NOT AI-chosen.', onBack: () => {} });
      videoMount.scrollIntoView({ block: 'nearest' });
    });
    info.appendChild(btn);
    videoRecs.appendChild(info);
  }
  function escapeHtmlSafe(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  window.NEXT_AI = {
    setOpen, setExpanded,
    isExpanded: () => panel.classList.contains("next-ai-expanded"),
    renderVideoRecommendations
  };
  const setSettingsOpen = open => { settingsDrawer.hidden = !open; settingsToggle.setAttribute("aria-expanded", String(open)); settingsToggle.setAttribute("aria-label", open ? "Close NEXT AI settings" : "Open NEXT AI settings"); settingsToggle.classList.toggle("is-active", open); };
  settingsToggle.addEventListener("click", () => setSettingsOpen(settingsDrawer.hidden));
  settingsDone.addEventListener("click", () => setSettingsOpen(false));
  recommendButton.addEventListener("click", () => {
    input.value = "Give me up to three useful, ranked NEXT recommendations based strictly on the records available in my current context. Consider community groups and upcoming events, relevant built-in tutorial lessons, learning practice priorities, and health-access discovery only where relevant. Explain briefly why each recommendation matches. Recommend only actual groups, scheduled events, or lessons present in the supplied records; do not invent opportunities or claim to perform actions. For health access, only help me discover an approved pharmacy or interpret a pharmacy-reported listing; never recommend a medicine or treatment, and clearly state that stock must be confirmed directly. If there is not enough data for a category, say so instead of guessing. Do not assume preferences unless I enabled their use.";
    form.requestSubmit();
  });

  input.addEventListener("input", () => {
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 110)}px`;
  });
  input.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  memoryToggle.addEventListener("change", async () => {
    localStorage.setItem(MEMORY_PREF_KEY, String(memoryToggle.checked));
    memoryLoaded = false;
    if (memoryToggle.checked) await loadSavedMemory();
    else {
      history.length = 0;
      messages.querySelectorAll("[data-restored-memory='true']").forEach(node => node.remove());
      messages.querySelectorAll(".next-ai-memory-divider").forEach(node => node.remove());
      setMemoryStatus("Memory is off. New messages will not be saved; previously saved data remains until cleared.");
    }
  });

  clearMemory.addEventListener("click", async () => {
    if (!memoryToggle.checked) {
      setMemoryStatus("Enable conversation memory first to manage saved memory.");
      return;
    }
    if (!window.confirm("Clear your saved NEXT AI conversation memory? This cannot be undone.")) return;
    clearMemory.disabled = true;
    setMemoryStatus("Clearing saved memory…");
    try {
      const { data, error } = await client.functions.invoke("next-ai", { body: { action: "clear_memory" } });
      if (error || !data?.success) throw error || new Error("Clear failed");
      history.length = 0;
      messages.querySelectorAll(".next-ai-bubble").forEach(node => node.remove());
      messages.querySelectorAll(".next-ai-memory-divider").forEach(node => node.remove());
      addBubble("Your saved conversation memory has been cleared.", "assistant");
      memoryLoaded = true;
      setMemoryStatus("Saved memory cleared.");
    } catch (_) {
      setMemoryStatus("Could not clear saved memory. Please try again.");
    } finally { clearMemory.disabled = false; }
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const rawMessage = input.value.trim();
    const questionType = panel.querySelector("#nextAiQuestionType")?.value || "general";
    const message = questionType === "learning_diagnosis"
      ? `Learning diagnosis request: ${rawMessage}. Ask only for the subject, class range and topic if they are missing. Give age-appropriate diagnostic questions and explain the learner's gaps without labelling or judging the learner.`
      : rawMessage;
    if (!rawMessage || busy) return;

    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError || !sessionData?.session) {
      addBubble("Please sign in to your NEXT account before using NEXT AI.", "error");
      return;
    }

    addBubble(message, "user");
    lastUserMessage = message;
    retryButton.disabled = true;
    setChatStatus("");
    input.value = "";
    input.style.height = "auto";
    busy = true;
    send.disabled = true;
    send.textContent = "…";
    const pending = addBubble("Thinking…", "pending");
    const startedAt = Date.now();

    try {
      if (memoryToggle.checked && !memoryLoaded) await loadSavedMemory();
      const recentHistory = history.slice(-4).map(item => ({
        role: item.role,
        content: item.content.slice(0, 1200)
      }));
      const workspaceContext = workspaceContextToggle.checked ? getWorkspaceContext() : "";
      const requestMessage = workspaceContext
        ? `${message}\n\n---\nOptional NEXT workspace context supplied for this question only:\n${workspaceContext}\n---\nUse this context cautiously and do not treat it as independently verified.`
        : message;
      const { data, error } = await client.functions.invoke("next-ai", {
        body: { message: requestMessage, history: recentHistory, memoryEnabled: memoryToggle.checked, personalisationEnabled: usePreferences.checked, learningContext: getLearningContext(), tutorialContext: getTutorialContext() }
      });
      pending.remove();
      if (error) {
        const httpStatus = Number(error.context?.status);
        recordAiMetric("error", Date.now() - startedAt, Number.isFinite(httpStatus) ? httpStatus : null);
        let detail = error.message || "The AI service could not be reached.";
        try {
          const body = error.context && await error.context.json();
          if (body?.error) detail = body.error;
        } catch (_) {}
        if (httpStatus === 429) detail = detail || "NEXT AI is busy or has reached a temporary usage limit. Please wait a moment before trying again.";
        else if (httpStatus === 503) detail = detail || "NEXT AI is temporarily unavailable. Your message was not completed; please try again shortly.";
        else if (httpStatus >= 500) detail = detail || "NEXT AI encountered a temporary server problem. Please try again shortly.";
        addBubble(detail, "error");
      } else if (data?.reply) {
        recordAiMetric("success", Date.now() - startedAt, 200);
        addBubble(data.reply, "assistant");
        history.push({ role: "user", content: message });
        history.push({ role: "assistant", content: data.reply });
        try { persistActiveConversation(); } catch (_) { setChatStatus("NEXT could not save this conversation in browser storage. Download a chat copy to keep it safe."); }
        if (memoryToggle.checked) setMemoryStatus("Conversation saved securely to your NEXT account.");
      } else {
        recordAiMetric("empty", Date.now() - startedAt, null);
        addBubble(data?.error || "NEXT AI returned an empty response. Please try again.", "error");
      }
    } catch (_) {
      recordAiMetric("network_error", Date.now() - startedAt, null);
      pending.remove();
      addBubble("Connection problem. Check your internet connection and try again.", "error");
    } finally {
      busy = false;
      retryButton.disabled = !lastUserMessage;
      send.disabled = false;
      send.textContent = "➤";
      input.focus();
      // Prevent the UI from feeling frozen if the browser delays a paint.
      panel.dataset.lastResponseMs = String(Date.now() - startedAt);
    }
  });

  client.auth.getSession().then(({ data }) => {
    const notice = panel.querySelector(".next-ai-notice");
    notice.textContent = data?.session
      ? "Connected. NEXT AI can use permitted community information, approved pharmacy directory records and pharmacy-reported medicine listings. Learning and tutorial progress are limited browser-local summaries, not school-verified or cloud-synchronised. Pharmacy-reported availability must be confirmed directly."
      : "Sign in to your NEXT account to send messages to NEXT AI.";
    if (data?.session && memoryToggle.checked) loadSavedMemory();
  }).catch(() => {});

  // NEXT Learn tutor deep-links: prefill the composer and optionally send.
  window.addEventListener("next-ai:open-with", event => {
    const prefill = String(event.detail?.prefill || "");
    if (prefill) {
      setOpen(true);
      input.value = prefill;
      input.style.height = "auto";
      input.style.height = Math.min(160, input.scrollHeight) + "px";
      input.focus();
      if (event.detail?.autoSend && !busy) sendFromForm();
    }
  });

  function sendFromForm() { if (form) form.requestSubmit(); }

  window.addEventListener("next-auth-changed", event => {
    const signedIn = !!event.detail?.user;
    panel.querySelector(".next-ai-notice").textContent = signedIn
      ? "Connected. NEXT AI can use permitted community information, approved pharmacy directory records and pharmacy-reported medicine listings. Learning and tutorial progress are limited browser-local summaries, not school-verified or cloud-synchronised. Pharmacy-reported availability must be confirmed directly."
      : "Sign in to your NEXT account to send messages to NEXT AI.";
    if (signedIn && memoryToggle.checked) { memoryLoaded = false; loadSavedMemory(); }
    if (!signedIn) { memoryLoaded = false; history.length = 0; }
  });
})();
