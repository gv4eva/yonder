import { join } from "node:path";
import { type Cli, HOME, read, run } from "./common";

// The GitHub Copilot CLI. --session-id starts a session with that ID or continues it, so the bridge picks the ID. Each
// line is a session event: assistant.message (the text and the tool requests), tool.execution_start, session.error,
// and result at the end. A sub-agent's events carry parentToolCallId. Only COPILOT_ALLOW_ALL=true trusts the folder, so
// that a headless run reads its AGENTS.md and MCP servers. It has no flag for a system prompt.
export const copilot: Cli = {
  id: "copilot",
  name: "Copilot",
  bins: ["copilot"],
  version: /GitHub Copilot CLI/,
  install: "npm install -g @github/copilot@latest",
  login: ["login"],
  // "To authenticate, visit https://github.com/login/device and enter code 1234-5678" (the docs of GitHub; not run here,
  // because this Mac has no Copilot). It waits for the approval, and no key goes in, so it opens no browser.
  signIn: { args: ["login", "--device-code"], url: /(https:\/\/github\.com\/login\/device)/, code: /enter code ([A-Z0-9]{4}-[A-Z0-9]{4})/ },
  // It has no status command. It takes a token from the environment, its own sign-in, or the sign-in of the gh CLI.
  async account() {
    if (process.env.COPILOT_GITHUB_TOKEN || process.env.GH_TOKEN || process.env.GITHUB_TOKEN) return "GitHub token, Copilot plan";
    if (/"loggedInUsers"\s*:\s*\[\s*\{/.test(read(join(HOME, ".copilot/config.json")))) return "Copilot plan";
    const gh = Bun.which("gh");
    return gh && (await run([gh, "auth", "status"])).code === 0 ? "Copilot plan, gh sign-in" : undefined;
  },
  modes: { bypassPermissions: { name: "Full access", args: ["--yolo", "--no-ask-user"] } },
  efforts: { low: "low", medium: "medium", high: "high", xhigh: "xhigh", max: "max" },
  // The model IDs that the CLI takes, offline. They are not all open to each account.
  async models(bin) {
    const help = (await run([bin, "help", "config"])).out;
    const block = help.slice(help.search(/^\s*`?model`?:/m));
    return [...block.matchAll(/^\s+- "([^"]+)"/gm)].map((m) => m[1]);
  },
  preset: true,
  spoken: false,
  mcpRun: true,
  args: (t) => [
    "-p", t.prompt, "--output-format", "json", "--session-id", t.session!, "--no-auto-update",
    "--additional-mcp-config", JSON.stringify({ mcpServers: { yonder: { type: "http", url: t.mcp, tools: ["*"] } } }),
    ...copilot.modes[t.mode]!.args,
    ...(t.model ? ["--model", t.model] : []),
    ...(t.effort && copilot.efforts![t.effort] ? ["--reasoning-effort", copilot.efforts![t.effort]!] : []),
  ],
  env: () => ({ COPILOT_ALLOW_ALL: "true" }),
  parse(e) {
    const d = e.data ?? {};
    if (d.parentToolCallId) return [];
    if (e.type === "session.start") return [{ session: d.sessionId }];
    if (e.type === "assistant.message") return d.content?.trim() ? [{ text: d.content }] : [];
    if (e.type === "tool.execution_start") return [{ id: d.toolCallId, tool: { name: d.toolName, input: { ...d.arguments, file_path: d.arguments?.path } } }];
    if (e.type === "session.error") return [{ error: d.message ?? "Error." }];
    if (e.type === "result") return [{ session: e.sessionId }, e.exitCode === 0 ? { done: true } : { error: "The turn failed." }];
    return [];
  },
  terminal: (session) => [`--resume=${session}`],
  mcp: {
    add: async (bin, url) => void (await run([bin, "mcp", "add", "--transport", "http", "yonder", url], 20_000)),
    remove: async (bin) => void (await run([bin, "mcp", "remove", "yonder"])),
    has: async (bin) => (await run([bin, "mcp", "get", "yonder", "--json"])).code === 0,
  },
};
