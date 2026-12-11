// Check how the bridge reads a panel of Claude Code from a screen (read in panel.ts): `bun run check-panel`. It uses no
// session and no credits. The rows are from real screens of Claude Code 2.1.333.
import { promptBox, read } from "./panel";
const ok = (c: unknown, what: string) => { if (!c) throw new Error(`FAIL: ${what}`); console.log(`ok: ${what}`); };
const rule = (c: string) => c.repeat(100);

// The prompt box: no panel, also with a command in it and while an agent runs.
const box = ["❯ /plan", "  ⎿  Turned on plan mode", "", "● full  $0.00  0s", rule("─"), "❯ /mcp  [reconnect (<server>|all)|enable|disable [<server>|all]]", rule("─"), "  Opus 5.5 | xhigh", "  ⏵⏵ auto mode on (shift+tab to cycle) · esc to interrupt"];
ok(!read(box).open, "the prompt box is not a panel");
ok(!read(["", " ▐▛███▛█   Claude Code v2.1.333", ""]).open, "a screen with no rule is not a panel");

// The list of /mcp.
const list = read(["❯ /plan", "  ⎿  Turned on plan mode", "", rule("▔"), "  MCP servers", "  14 servers", "", "    claude.ai", "  ❯ ✔ claude.ai Figma             50 tools", "    ⚠ plugin:stripe:stripe        needs sign-in", "", "  Learn more: https://code.claude.com/docs/en/mcp", "", "  ↑/↓ to navigate · Enter to view · Esc to close", "", ""]);
ok(list.open && list.lines[0].text === "MCP servers", "the first line under the rule is the title");
ok(list.lines.filter((l) => l.on).map((l) => l.text).join() === "✔ claude.ai Figma             50 tools", "the line with ❯ is the chosen one, without the mark");
ok(list.lines.at(-1)!.text.startsWith("Learn more"), "the line of the keys is not a line of the panel");
ok(list.hints.map((h) => h.label).join() === "↑,↓,View,Close", "each key of the last line is a button");
ok(list.hints[1].keys === "\x1b[B" && list.hints[2].keys === "\r" && list.hints[3].keys === "\x1b", "each button has the code of its key");
ok(!list.input, "a list takes no text");

// The rule of the classic renderer has the name of the session in it, and a second rule under it.
ok(read([`${"─".repeat(80)} For yonder we ─`, rule("─"), "  MCP servers", "  ↑/↓ to navigate · Enter to view · Esc to close"]).lines.length === 1, "a rule with a name in it is a rule");

// Other panels: keys of one letter, a pair of arrows, a key with no code, and no line of keys.
const model = read([rule("▔"), "  Select model", "  ❯ 5.  Haiku 5.5 ✔            Fastest for quick answers", "  s to use this session only · Enter to save · Esc to cancel"]);
ok(model.hints.map((h) => `${h.label}=${JSON.stringify(h.keys)}`).join() === 'Use this session only="s",Save="\\r",Cancel="\\u001b"', "a key of one letter sends the letter");
const tabs = read([rule("▔"), "  Help", "  ←/→ to switch · Ctrl+R to rename · Type to search · Esc to close"]);
ok(tabs.hints.map((h) => h.label).join() === "←,→,Rename,Close" && tabs.hints[2].keys === "\x12", "Ctrl with a letter is one code, and Type gets no button");
ok(tabs.input, "a panel that says Type takes text");
const tasks = read([rule("▔"), "  Background", "  No tasks currently running"]);
ok(tasks.lines.length === 2 && tasks.hints.map((h) => h.label).join() === "Close", "a panel that names no key closes with Esc");
const box2 = read([rule("▔"), "  Directory path", "  ╭──────────╮", "  │ ../other │", "  ╰──────────╯", "  Enter to add · Esc to cancel"]);
ok(box2.input, "a box takes text");
ok(box2.lines.map((l) => l.text).join("|") === "Directory path|../other", "the frame of a box goes, and its text stays as a line");
const config = read([rule("▔"), "  Settings  Status   Config", "  ❯ Auto-compact      on", "  ↓ to navigate · ↑ to switch tabs · Esc to go back"]);
ok(config.hints.map((h) => h.label).join() === "↓,↑,Go back" && config.hints[0].keys === "\x1b[B", "one arrow is its own label");
// /mcp › Authenticate: the address of the sign-in page wraps over full rows, and joins into one line.
const parts = ["https://example.com/oauth/authorize?response_type=code&client_id=clientid0123456789&code_challenge=", "challenge0123456789abcdefghijklmnopqrstuvw&code_challenge_method=S256&redirect_uri=http%3A%2F%2Floc", "alhost%3A63431%2Fcallback&state=abcd"];
const auth = read([rule("▔"), "  Authenticate with example", "  · Waiting for you to sign in with your browser…", "  Browser didn't open? Use the URL below to sign in (c to copy)", ...parts, "  If the redirect page shows a connection error, paste the URL from your browser's address bar", "  >", "  Enter to submit · Esc to go back"]);
ok(auth.lines.map((l) => l.text).includes(parts.join("")), "a wrapped address is one line");
ok(auth.lines.at(-1)!.text === ">", "the line after a short last part of an address stays its own line");

// The prompt box, for a typed message (typeIn in main.ts): the line under it changes with the number of other agents.
const idle = (under: string) => ["❯ Reply with the single word: ok", "⏺ ok", "✻ Cooked for 4s · done 9:20 AM", `${"─".repeat(100)} Bench 0 ─`, "❯ ", rule("─"), "  Haiku 5.5 | low", under];
ok(promptBox(idle("  ⏵⏵ bypass permissions on (shift+tab to cycle) · ← for agents")), "the prompt box shows with no other agent");
ok(promptBox(idle("  ⏵⏵ bypass permissions on (shift+tab to cycle) · ← 5 agents")), "the prompt box shows with five other agents");
ok(promptBox(idle("  ⏵⏵ auto mode on (shift+tab to cycle) · ← 1 agent · esc to interrupt")), "the prompt box shows while the agent runs");
ok(!promptBox([rule("▔"), "  MCP servers", "  ❯ ✔ claude.ai Figma   50 tools", "  ↑/↓ to navigate · Enter to view · Esc to close"]), "a panel is not the prompt box");
console.log("panel-check passed");
