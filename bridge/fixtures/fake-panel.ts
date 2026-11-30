// A stand-in for the screen of `claude attach`, for panel-e2e.ts: the prompt box, and the /mcp panel with a list and
// the page of one server, drawn as Claude Code 2.1.333 draws them. It writes each key that it gets into FAKE_KEYS, and
// "ESC AT THE PROMPT" for an Esc with no panel open: in Claude Code that Esc stops the turn of the agent.
import { appendFileSync } from "node:fs";

const SERVERS = ["✔ claude.ai GitHub        47 tools", "⚠ plugin:stripe:stripe    needs sign-in"];
const ACTIONS = ["View tools", "Reconnect", "Disable in this project", "Back"];
let page: "box" | "list" | "server" = "box";
let typed = "";
let on = 0;
let server = 0;
let note = "";
const log = (key: string) => process.env.FAKE_KEYS && appendFileSync(process.env.FAKE_KEYS, `${key}\n`);
const pick = (items: string[]) => items.map((item, i) => `  ${i === on ? "❯" : " "} ${item}`);
function draw() {
  const lines =
    page === "box"
      ? ["❯ Make the hero say Talk to your agents.", "", "─".repeat(100), `❯ ${typed}`, "─".repeat(100), "  ⏵⏵ auto mode on (shift+tab to cycle) · ← for agents"]
      : page === "list"
        ? ["▔".repeat(100), "  MCP servers", "  2 servers", "", "    claude.ai", ...pick(SERVERS), "", "  Learn more: https://code.claude.com/docs/en/mcp", "", "  ↑/↓ to navigate · Enter to view · Esc to close"]
        : ["▔".repeat(100), `  ${SERVERS[server].split(/\s{2,}/)[0].slice(2)}`, "  MCP server", "", `  Status:           ${note || "✔ connected"}`, "  URL:              https://api.githubcopilot.com", "", ...pick(ACTIONS), "", "  ↑/↓ to navigate · Enter to select · Esc to go back"];
  process.stdout.write(`\x1b[2J\x1b[H${lines.join("\r\n")}`);
}
function key(k: string) {
  log(JSON.stringify(k));
  if (page === "box") {
    if (k === "\x1b") log("ESC AT THE PROMPT");
    else if (k === "\r") (page = typed.trim() === "/mcp" ? "list" : "box"), (typed = ""), (on = 0);
    else typed += k;
  } else if (k === "\x1b[A" || k === "\x1b[B") on = Math.max(0, Math.min((page === "list" ? SERVERS : ACTIONS).length - 1, on + (k === "\x1b[B" ? 1 : -1)));
  else if (k === "\x1b") (page = page === "server" ? "list" : "box"), (on = page === "list" ? server : 0), (note = "");
  else if (k === "\r" && page === "list") (server = on), (page = "server"), (on = 0);
  else if (k === "\r" && ACTIONS[on] === "Back") (page = "list"), (on = server);
  else if (k === "\r" && ACTIONS[on] === "Reconnect") note = "✔ connected again";
  draw();
}
process.stdin.setRawMode(true);
// One read can hold more than one key: an arrow is three bytes, and each other key is one.
process.stdin.on("data", (d) => String(d).match(/\x1b\[[A-D]|[\s\S]/g)?.forEach(key));
draw();
