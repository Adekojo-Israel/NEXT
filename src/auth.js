(() => {
  const cfg = window.NEXT_BACKEND_CONFIG || {};
  const configured = Boolean(cfg.supabaseUrl && cfg.supabaseAnonKey);
  let client = null;
  if (configured && window.supabase?.createClient) {
    client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
  }
  window.NEXT_SUPABASE_CLIENT = client;
  window.NEXT_AUTH_READY = true;
  // One-shot signal that resolves when the FIRST session restoration has
  // completed (signed in OR signed out). Modules must await this before
  // treating "no user" as a definitive signed-out state; without it, a fresh
  // page load briefly observes null before Supabase restores the persisted
  // session. Resolves exactly once; no timers involved.
  let resolveFirstSession = null;
  let firstSessionResolved = false;
  window.NEXT_AUTH_SESSION_READY = new Promise(resolve => { resolveFirstSession = resolve; });
  function markFirstSessionResolved() {
    if (firstSessionResolved) return;
    firstSessionResolved = true;
    resolveFirstSession?.();
    window.dispatchEvent(new CustomEvent("next-auth-initialized"));
  }

  const roles = [
    ["community_member", "Community member"], ["community_leader", "Community leader"],
    ["student", "Student"], ["teacher", "Teacher"],
    ["health_professional", "Health professional / pharmacy"]
  ];
  const escape = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const top = document.querySelector(".top-actions");
  if (!top) return;

  const button = document.createElement("button");
  button.className = "btn auth-open";
  button.textContent = "Account";
  button.type = "button";
  button.setAttribute("aria-haspopup", "dialog");
  top.prepend(button);
  const pill = document.querySelector(".demo-pill");
  if (pill) pill.textContent = configured && window.supabase?.createClient ? "CLOUD READY" : "LOCAL DEMO";

  const modal = document.createElement("div");
  modal.className = "auth-backdrop";
  modal.hidden = true;
  modal.innerHTML = `<section class="auth-modal" role="dialog" aria-modal="true" aria-labelledby="authTitle" aria-describedby="authDescription">
    <button type="button" class="auth-close" aria-label="Close account dialog">×</button>
    <div class="eyebrow">NEXT ACCOUNT</div><h2 id="authTitle">Your NEXT account</h2>
    <p class="auth-description" id="authDescription">Create an account or sign in to continue.</p>
    <div class="auth-tabs" role="tablist" aria-label="Account action"><button type="button" data-mode="signin" class="active" role="tab" aria-selected="true">Sign in</button><button type="button" data-mode="signup" role="tab" aria-selected="false">Create account</button></div>
    <form id="authForm" novalidate>
      <label class="auth-field">Email<input class="input" type="email" id="authEmail" required autocomplete="email" inputmode="email" maxlength="254"></label>
      <label class="auth-field" id="nameWrap" hidden>Full name<input class="input" type="text" id="authName" autocomplete="name" maxlength="100"></label>
      <label class="auth-field" id="roleWrap" hidden>Account type requested<select class="input" id="authRole">${roles.map(r=>`<option value="${r[0]}">${r[1]}</option>`).join("")}</select><small>Some account types may require administrator approval.</small></label>
      <label class="auth-field" id="passwordWrap">Password<span class="auth-password-row"><input class="input" type="password" id="authPassword" required minlength="8" autocomplete="current-password"><button type="button" class="auth-password-toggle" id="toggleAuthPassword" aria-label="Show password" aria-pressed="false">Show</button></span></label>
      <button class="btn" id="authSubmit" type="submit">Sign in</button>
    </form>
    <div class="auth-secondary-actions"><button type="button" id="forgotPassword" class="auth-text-button">Forgot password?</button><button type="button" id="backToSignIn" class="auth-text-button" hidden>Back to sign in</button></div>
    <div class="auth-message" id="authMessage" role="status" aria-live="polite"></div>
    <div class="auth-session" id="authSession" aria-live="polite"></div>
    <p class="auth-footnote" id="authFootnote">Cloud accounts require the dedicated NEXT backend. Never share your password with anyone.</p>
  </section>`;
  document.body.append(modal);

  let mode = "signin";
  let busy = false;
  let lastFocus = null;
  let sessionSubscription = null;
  const $ = selector => modal.querySelector(selector);
  const setBusy = (value, label) => {
    busy = value;
    const submit = $("#authSubmit");
    submit.disabled = value;
    submit.textContent = value ? (label || "Please wait…") : submit.dataset.defaultLabel || "Continue";
    modal.setAttribute("aria-busy", String(value));
  };
  function message(text, error = false) {
    const box = $("#authMessage");
    box.textContent = String(text || "");
    box.classList.toggle("error", Boolean(error));
  }
  function setMode(next) {
    mode = next;
    const isSignup = mode === "signup";
    const isRecovery = mode === "recovery";
    modal.querySelectorAll("[data-mode]").forEach(tab => {
      const active = tab.dataset.mode === mode;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
    });
    $(".auth-tabs").hidden = isRecovery;
    $("#nameWrap").hidden = !isSignup;
    $("#roleWrap").hidden = !isSignup;
    $("#authName").required = isSignup;
    $("#passwordWrap").hidden = false;
    $("#authPassword").required = true;
    $("#authPassword").minLength = isRecovery ? 8 : 8;
    $("#authPassword").autocomplete = isSignup || isRecovery ? "new-password" : "current-password";
    $("#authTitle").textContent = isSignup ? "Create your NEXT account" : isRecovery ? "Choose a new password" : "Welcome back";
    $("#authDescription").textContent = isSignup ? "Create your account to access authenticated NEXT services." : isRecovery ? "Enter a new password for your NEXT account." : "Sign in securely to continue to your NEXT account.";
    $("#authSubmit").dataset.defaultLabel = isSignup ? "Create account" : isRecovery ? "Update password" : "Sign in";
    $("#authSubmit").textContent = $("#authSubmit").dataset.defaultLabel;
    $("#forgotPassword").hidden = isSignup || isRecovery;
    $("#backToSignIn").hidden = !isRecovery;
    $("#toggleAuthPassword").textContent = "Show";
    $("#toggleAuthPassword").setAttribute("aria-label", "Show password");
    $("#toggleAuthPassword").setAttribute("aria-pressed", "false");
    $("#authPassword").type = "password";
    message("");
  }
  function show() {
    lastFocus = document.activeElement;
    // v15.0.0 hotfix: idempotent. If the modal is already open, do NOT run another
    // refreshSession(): each pass dispatched next-auth-changed, which re-rendered the app
    // and (from cloud render paths) re-opened this modal — an infinite auth/render storm.
    if (!modal.hidden) { window.setTimeout(() => $("#authEmail")?.focus(), 0); return; }
    modal.hidden = false;
    refreshSession();
    window.setTimeout(() => $("#authEmail").focus(), 0);
  }
  // Shared entry point for protected actions throughout NEXT.
  window.NEXT_OPEN_AUTH = function (reason = "Sign in to your NEXT account to continue.") {
    show();
    setMode("signin");
    const description = $("#authDescription");
    if (description) description.textContent = String(reason);
    return false;
  };
  window.NEXT_REQUIRE_SIGN_IN = async function (reason) {
    if (!client) {
      window.NEXT_OPEN_AUTH("NEXT accounts are not connected yet. Configure the dedicated NEXT cloud backend to continue.");
      return false;
    }
    try {
      const { data, error } = await client.auth.getUser();
      if (error) throw error;
      if (data?.user) return true;
    } catch (error) {
      console.warn("NEXT sign-in check failed", error);
    }
    window.NEXT_OPEN_AUTH(reason || "Please sign in to your NEXT account before continuing.");
    return false;
  };
  function hide() {
    if (busy) return;
    modal.hidden = true;
    if (lastFocus?.focus) lastFocus.focus();
  }
  button.addEventListener("click", show);
  $(".auth-close").addEventListener("click", hide);
  modal.addEventListener("click", event => { if (event.target === modal) hide(); });
  modal.addEventListener("keydown", event => {
    if (event.key === "Escape") { event.preventDefault(); hide(); return; }
    if (event.key !== "Tab") return;
    const focusable = [...modal.querySelectorAll('button:not([disabled]):not([hidden]), input:not([disabled]):not([hidden]), select:not([disabled]):not([hidden]), a[href]')].filter(el => el.offsetParent !== null);
    if (!focusable.length) return;
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  modal.querySelectorAll("[data-mode]").forEach(tab => tab.addEventListener("click", () => setMode(tab.dataset.mode)));
  $("#backToSignIn").addEventListener("click", () => setMode("signin"));
  $("#toggleAuthPassword").addEventListener("click", () => {
    const input = $("#authPassword"), reveal = input.type === "password";
    input.type = reveal ? "text" : "password";
    $("#toggleAuthPassword").textContent = reveal ? "Hide" : "Show";
    $("#toggleAuthPassword").setAttribute("aria-label", reveal ? "Hide password" : "Show password");
    $("#toggleAuthPassword").setAttribute("aria-pressed", String(reveal));
  });

  let refreshInFlight = null;
  function refreshSession() {
    // Dedupe concurrent refreshes (initial call + INITIAL_SESSION event):
    // they share one in-flight pass instead of duplicating getSession + profile reads.
    if (refreshInFlight) return refreshInFlight;
    refreshInFlight = doRefreshSession().finally(() => { refreshInFlight = null; });
    return refreshInFlight;
  }
  async function doRefreshSession() {
    if (!client) {
      window.NEXT_CURRENT_USER = null;
      $("#authSession").textContent = "Local prototype mode. Configure the dedicated NEXT Supabase project to enable real accounts.";
      markFirstSessionResolved();
      return;
    }
    try {
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      const user = data.session?.user || null;
      window.NEXT_CURRENT_USER = user;
      // The session is now definitive (restored or absent): release the
      // one-shot ready signal immediately so pages do not wait for the optional
      // profile decoration below (rev F — removes a serial round trip at boot).
      markFirstSessionResolved();
      button.textContent = user ? "Account" : "Sign in";
      button.setAttribute("aria-label", user ? "Open account menu" : "Sign in or create account");
      $(".auth-description").textContent = user ? "Manage your signed-in NEXT account." : "Sign in securely to continue to your NEXT account.";
      $(".auth-tabs").hidden = Boolean(user);
      $("#authForm").hidden = Boolean(user);
      $(".auth-secondary-actions").hidden = Boolean(user);
      $("#authFootnote").hidden = Boolean(user);
      window.dispatchEvent(new CustomEvent("next-auth-changed", { detail: { user } }));
      const miniName = document.querySelector('.profile-mini strong');
      const miniMeta = document.querySelector('.profile-mini small');
      const miniAvatar = document.querySelector('.profile-mini .avatar');
      let displayName = user?.user_metadata?.full_name || user?.email || 'NEXT Demo';
      let accountRole = user ? 'Signed in' : 'Prototype profile · not signed in';
      if (user) {
        try {
          const { data: profile, error: profileError } = await client.from('profiles').select('full_name,role,role_status').eq('id', user.id).maybeSingle();
          if (!profileError && profile?.full_name) displayName = profile.full_name;
          if (!profileError && profile?.role) accountRole = String(profile.role).replaceAll('_', ' ');
        } catch { /* Profile metadata is optional; authentication remains valid. */ }
      }
      if (miniName) miniName.textContent = displayName;
      if (miniMeta) miniMeta.textContent = accountRole;
      const initials = (displayName.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('') || 'N').toUpperCase();
      if (miniAvatar) miniAvatar.textContent = initials;
      const topAvatar = document.querySelector('.top-avatar');
      if (topAvatar) topAvatar.textContent = initials;
      $("#authSession").replaceChildren();
      if (user) {
        const label = document.createElement("span");
        label.textContent = `Signed in as ${user.email || 'NEXT account'}`;
        const signOut = document.createElement("button");
        signOut.type = "button"; signOut.className = "btn ghost"; signOut.id = "signOut"; signOut.textContent = "Sign out";
        signOut.addEventListener("click", async () => {
          if (busy) return;
          setBusy(true, "Signing out…");
          try { const { error: signOutError } = await client.auth.signOut({ scope: "local" }); if (signOutError) throw signOutError;
            // Clear account-scoped browser data so the next visitor cannot see the previous session's details.
            ["next-prototype-v10","next-prototype-v06","next-prototype-v03","next-prototype-v02","next_ai_conversation_memory_v1","next_ai_saved_conversations_v1","next_ai_personalisation_v1"].forEach(key=>localStorage.removeItem(key));
            Object.keys(localStorage).filter(key=>/^next_ai_(chat|memory|saved|personal)/i.test(key)).forEach(key=>localStorage.removeItem(key));
            message("You have signed out. Account-specific information has been cleared from this browser.");
            window.setTimeout(()=>window.location.reload(),250); }
          catch (err) { message(err.message || "Sign out failed. Try again.", true); }
          finally { setBusy(false); }
        });
        $("#authSession").append(label, document.createElement("br"), signOut);
      } else {
        $("#authSession").textContent = "Not signed in on this browser.";
      }
    } catch (err) {
      message(err.message || "Could not check the current account session.", true);
    } finally {
      // Always resolve the one-shot ready signal, even on error, so callers
      // never hang waiting for session restoration.
      markFirstSessionResolved();
    }
  }

  $("#forgotPassword").addEventListener("click", async () => {
    if (!client) { message("Password recovery is unavailable in local demo mode.", true); return; }
    const email = $("#authEmail").value.trim();
    if (!email) { message("Enter your account email first, then select Forgot password.", true); $("#authEmail").focus(); return; }
    if (!$("#authEmail").checkValidity()) { message("Enter a valid email address.", true); $("#authEmail").focus(); return; }
    setBusy(true, "Sending email…");
    try {
      const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname + location.search + "#account-recovery" });
      if (error) throw error;
      message("If an account exists for that address, a password-reset email has been requested. Check your inbox and spam folder.");
    } catch (err) { message(err.message || "Password recovery could not be requested.", true); }
    finally { setBusy(false); }
  });

  $("#authForm").addEventListener("submit", async event => {
    event.preventDefault();
    if (busy) return;
    if (!client) { message("Real account access is not active. Configure the dedicated NEXT Supabase backend first.", true); return; }
    const email = $("#authEmail").value.trim();
    const password = $("#authPassword").value;
    if (!$("#authEmail").checkValidity()) { message("Enter a valid email address.", true); $("#authEmail").focus(); return; }
    if (password.length < 8) { message("Your password must contain at least 8 characters.", true); $("#authPassword").focus(); return; }
    setBusy(true, mode === "signup" ? "Creating account…" : mode === "recovery" ? "Updating password…" : "Signing in…");
    try {
      if (mode === "signup") {
        const fullName = $("#authName").value.trim();
        if (!fullName) throw new Error("Enter your full name.");
        const requestedRole = $("#authRole").value;
        const { data, error } = await client.auth.signUp({ email, password, options: { data: { full_name: fullName, requested_role: requestedRole } } });
        if (error) throw error;
        message(data.session ? "Account created. Your role request may require approval." : "Account request received. Check your email to confirm your address before signing in.");
        if (data.session) await refreshSession();
      } else if (mode === "recovery") {
        const { error } = await client.auth.updateUser({ password });
        if (error) throw error;
        message("Your password has been updated. You can now continue using NEXT.");
        setMode("signin");
        await refreshSession();
      } else {
        const { error } = await client.auth.signInWithPassword({ email, password });
        if (error) throw error;
        message("Signed in successfully.");
        await refreshSession();
        window.NEXTToast?.("Signed in successfully.");
        window.setTimeout(() => { if (!modal.hidden) hide(); }, 350);
      }
    } catch (err) {
      const raw = String(err?.message || "");
      const friendly = /invalid login credentials/i.test(raw) ? "Email or password is incorrect. Check your details and try again." : /email not confirmed/i.test(raw) ? "Please confirm your email address using the link we sent before signing in." : /user already registered/i.test(raw) ? "An account may already exist for this email. Try signing in or use Forgot password." : raw || "Authentication failed. Please try again.";
      message(friendly, true);
    } finally { setBusy(false); }
  });

  if (client) {
    const { data } = client.auth.onAuthStateChange((event, session) => {
      // Keep the callback synchronous; perform profile/session reads after Supabase releases its auth lock.
      window.NEXT_CURRENT_USER = session?.user || null;
      if (event === "INITIAL_SESSION" && window.NEXT_CURRENT_USER?.id) {
        // The initial refreshSession() already restored this session; skip the
        // duplicate getSession + profile pass (rev F boot-latency fix).
        markFirstSessionResolved();
        return;
      }
      if (event === "PASSWORD_RECOVERY") {
        setMode("recovery");
        modal.hidden = false;
        message("Password reset link verified. Choose a new password.");
        window.setTimeout(() => $("#authPassword").focus(), 0);
      }
      window.setTimeout(() => { refreshSession(); }, 0);
    });
    sessionSubscription = data?.subscription || null;
    refreshSession();
  } else {
    $("#authFootnote").textContent = "Local demo mode: account creation, sign-in and password recovery are inactive until the dedicated NEXT Supabase backend is configured.";
    window.NEXT_CURRENT_USER = null;
    markFirstSessionResolved();
  }
  window.addEventListener("pagehide", () => sessionSubscription?.unsubscribe?.(), { once: true });
  setMode("signin");
})();
