// Structural regression checks for NEXT AI layout v16.2.7.
const fs = require("fs");
const s = fs.readFileSync(require("path").join(__dirname, "..", "src", "next-ai.js"), "utf8");
const checks = [
  ["recent chats are inside the settings drawer", /id="nextAiSettingsDrawer"[\s\S]*?class="next-ai-history-preview"/.test(s) && !/<section class="next-ai-history-preview"[\s\S]*?id="nextAiSettingsDrawer"/.test(s)],
  ["workspace context is inside settings", /id="nextAiSettingsDrawer"[\s\S]*?id="nextAiWorkspaceContext"/.test(s)],
  ["learning panel is collapsed by default", /id="nextAiSideToggle" aria-expanded="false"/.test(s) && /id="nextAiSideBody" hidden/.test(s)],
  ["conversation and composer remain outside settings", /<div class="next-ai-settings-drawer"[\s\S]*?<\/div>\s*<div class="next-ai-messages"/.test(s) && /<form class="next-ai-form"/.test(s)]
];
let failed = 0;
for (const [name, ok] of checks) { console.log(`${ok ? "PASS" : "FAIL"} ${name}`); if (!ok) failed++; }
if (failed) process.exit(1);
