import { existsSync } from "node:fs";
import { join } from "node:path";
import { type Cli, HOME, read, run, type Step, steps } from "./common";

// The Antigravity CLI of Google (`agy`), which took the place of Gemini CLI for personal accounts. The
// Antigravity IDE also links an `agy` that opens the IDE, and its --version gives three lines, so only a bare version
// counts. `agy -p --output-format stream-json` writes init (the conversation ID), step_update (the steps, with the text
// in pieces) and result (the whole answer). It has no sign-in command: the first `agy` in a terminal signs in. Without
// --add-dir a headless run writes into a scratch folder. It has no flag for a system prompt or for an MCP server of one
// run. Its plan mode does not stop at the plan in a headless run, so Yonder does not offer it.
export const antigravity: Cli = {
  id: "antigravity",
  name: "Antigravity",
  bins: ["agy"],
  version: /^\d+\.\d+\.\d+$/,
  install: "curl -fsSL https://antigravity.google/cli/install.sh | bash",
  login: [],
  // The sign-in is in the Keychain (or a file without a keyring), or the CLI uses a Gemini API key.
  async account() {
    if (process.env.GEMINI_API_KEY && /"modelProvider"\s*:\s*"gemini"/.test(read(join(HOME, ".gemini/antigravity-cli/settings.json")))) return "Gemini API key, pays per token";
    if (existsSync(join(HOME, ".gemini/antigravity-cli/antigravity-oauth-token"))) return "Google account";
    if (process.platform !== "darwin") return undefined;
    return (await run(["/usr/bin/security", "find-generic-password", "-s", "gemini", "-a", "antigravity"])).code === 0 ? "Google account" : undefined;
  },
  modes: {
    bypassPermissions: { name: "Full access", args: ["--dangerously-skip-permissions"] },
    auto: { name: "Sandbox", args: ["--dangerously-skip-permissions", "--sandbox"] },
  },
  // No efforts: not each model of the CLI takes each effort, and a wrong one fails the turn.
  async models(bin) {
    const r = await run([bin, "--output-format", "json", "models"], 15_000);
    return JSON.parse(r.out || "{}").command?.data?.models?.map((m: any) => m.id) ?? [];
  },
  spoken: false,
  mcpRun: false,
  // A long --print-timeout: the default was 5 minutes before 1.2.6.
  args: (t) => [
    "-p", t.prompt, "--output-format", "stream-json", "--print-timeout", "12h", "--add-dir", t.cwd, "--disable-slash-commands",
    ...antigravity.modes[t.mode]!.args,
    ...(t.model ? ["--model", t.model] : []),
    ...(t.session ? ["--conversation", t.session] : []),
  ],
  parse(e) {
    const session = e.conversation_id ?? e.step_update?.conversation_id ?? e.result?.conversation_id;
    const out: Step[] = session ? [{ session }] : [];
    const step = e.step_update;
    if (step?.step_type === "tool") {
      const p = step.tool_info?.parameters ?? {};
      out.push({ id: `step-${step.step_index}`, tool: { name: step.tool_name ?? step.tool_info?.name ?? "tool", input: { command: p.CommandLine, file_path: p.TargetFile ?? p.AbsolutePath, query: p.Query, url: p.Url } } });
    }
    if (step?.state === "ERROR" && step.tool_info?.error?.message) out.push({ error: step.tool_info.error.message });
    const result = e.result;
    if (e.event === "result" && result) {
      if (result.response?.trim()) out.push({ text: result.response });
      out.push(result.status === "SUCCESS" ? { done: true } : { error: result.error || `The turn ended with ${String(result.status).toLowerCase()}.` });
    }
    if (e.init?.model) out.push({ model: e.init.model });
    return out;
  },
  terminal: (session) => ["--conversation", session],
  mcp: {
    add: async (bin, url) => void (await run([bin, "mcp", "add", "--type", "http", "yonder", url], 20_000)),
    remove: async (bin) => void (await run([bin, "mcp", "remove", "yonder"])),
    has: async (bin) => /^yonder\s/m.test((await run([bin, "mcp", "list"])).out),
  },
};
