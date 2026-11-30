import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { claudeStream, type Cli, HOME, read, run } from "./common";

// The Cursor CLI (`cursor-agent`, also linked as `agent`). `-p --output-format stream-json` writes the stream JSON of
// Claude Code, but its tool calls are tool_call lines with one `…ToolCall` key, such as shellToolCall or editToolCall.
// A failure writes no JSON: the error goes to stderr. Without --force, a headless run does not run commands or write
// files. Each run updates the CLI after 2 seconds unless --disable-auto-update. It has no flag for a system prompt or
// for an MCP server of one run, and no command to add one: its MCP servers are in ~/.cursor/mcp.json.
const CURSOR_MCP = join(HOME, ".cursor/mcp.json");
export const cursor: Cli = {
  id: "cursor",
  name: "Cursor",
  bins: ["cursor-agent", "agent"],
  version: /^\d{4}\.\d{2}\.\d{2}-[0-9a-f]+$/,
  install: "curl https://cursor.com/install -fsS | bash",
  login: ["login"],
  // "If your browser didn't open, use this link: https://cursor.com/loginDeepControl?…". It asks the server until the
  // user signs in on that page.
  signIn: { args: ["login"], url: /(https:\/\/cursor\.com\/loginDeepControl\S+)/ },
  // `status --format json` on a new build, the words on an old one.
  async account(bin) {
    const r = await run([bin, "status", "--format", "json"]);
    try {
      return JSON.parse(r.out).isAuthenticated ? "Cursor plan" : undefined;
    } catch {
      return /logged in as/i.test(`${r.out}\n${r.err}`) && !/not logged in/i.test(`${r.out}\n${r.err}`) ? "Cursor plan" : undefined;
    }
  },
  modes: {
    bypassPermissions: { name: "Full access", args: ["--force"] },
    plan: { name: "Plan", args: ["--mode", "plan"] },
  },
  async models(bin) {
    return [...(await run([bin, "models"], 20_000)).out.matchAll(/^(\S+) - /gm)].map((m) => m[1]);
  },
  spoken: false,
  mcpRun: false,
  args: (t) => [
    "-p", "--output-format", "stream-json", "--trust", "--approve-mcps", "--disable-auto-update",
    ...cursor.modes[t.mode]!.args,
    ...(t.model ? ["--model", t.model] : []),
    ...(t.session ? ["--resume", t.session] : []),
    t.prompt,
  ],
  parse(e) {
    if (e.type !== "tool_call") return claudeStream(e);
    const call = e.tool_call ?? {};
    const key = Object.keys(call).find((k) => k.endsWith("ToolCall")) ?? "";
    const args = call[key]?.args ?? {};
    const kind = key.replace(/ToolCall$/, "");
    const name = kind === "mcp" ? `${args.providerIdentifier ?? "mcp"}.${args.toolName ?? args.name}` : ({ shell: "Bash", edit: "Edit", read: "Read", write: "Write", grep: "Grep", glob: "Glob" }[kind] ?? kind);
    return [{ session: e.session_id }, { id: e.call_id, tool: { name, input: { command: args.command, file_path: args.path, pattern: args.pattern } } }];
  },
  terminal: (session) => ["--resume", session],
  // The file that the Cursor editor shares. The merge keeps the other servers, and a file that is not JSON stays as it is.
  mcp: {
    async add(_, url) {
      const config = existsSync(CURSOR_MCP) ? JSON.parse(read(CURSOR_MCP)) : {};
      config.mcpServers = { ...config.mcpServers, yonder: { url } };
      mkdirSync(join(HOME, ".cursor"), { recursive: true });
      writeFileSync(CURSOR_MCP, `${JSON.stringify(config, null, 2)}\n`);
    },
    async remove() {
      if (!existsSync(CURSOR_MCP)) return;
      const config = JSON.parse(read(CURSOR_MCP));
      if (!config.mcpServers?.yonder) return;
      delete config.mcpServers.yonder;
      writeFileSync(CURSOR_MCP, `${JSON.stringify(config, null, 2)}\n`);
    },
    has: async () => !!JSON.parse(read(CURSOR_MCP) || "{}").mcpServers?.yonder,
  },
};
