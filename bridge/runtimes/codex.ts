import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { acpParse, type Cli, HOME, hours, newest, read, run, steps, tail, type Turn } from "./common";

// OpenAI Codex, through its ACP adapter (codex-acp of the ACP project), which runs the app server of Codex. The adapter
// is installed next to `codex`, else npx gets it. CODEX_PATH makes it run the Codex of the user, and CODEX_CONFIG gives
// the model, the effort and the spoken prompt (`developer_instructions`). A change of one of them starts the adapter
// again, and it resumes the session. A skill or a command of Codex, such as /review, runs as `/name` in the prompt.
export const codex: Cli = {
  id: "codex",
  name: "Codex",
  bins: ["codex"],
  version: /codex/i,
  install: "npm install -g @openai/codex@latest @agentclientprotocol/codex-acp@latest",
  login: ["login"],
  // "1. Open this link … https://auth.openai.com/codex/device", then "2. Enter this one-time code (expires in 15 minutes)".
  // A personal ChatGPT account turns device codes on first, in Settings, Security.
  signIn: {
    args: ["login", "--device-auth"], url: /(https:\/\/auth\.openai\.com\/codex\/device\S*)/, code: /one-time code[^\n]*\n\s*([A-Z0-9]{4,}-[A-Z0-9]{4,})/,
    help: [/device code (login|auth\w*) is not enabled/i, "Turn on device code sign-in for Codex in ChatGPT: Settings, Security. Then try again."],
  },
  async account(bin) {
    const r = await run([bin, "login", "status"]);
    const text = `${r.out}\n${r.err}`;
    if (r.code !== 0 || /not logged in/i.test(text)) return undefined;
    return /api key/i.test(text) ? "OpenAI API key, pays per token" : "ChatGPT plan";
  },
  modes: {
    bypassPermissions: { name: "Full access", args: [] },
    auto: { name: "Auto review", args: [] },
    plan: { name: "Read only", args: [] },
  },
  efforts: { low: "low", medium: "medium", high: "high", xhigh: "xhigh", max: "xhigh" },
  // The models that Codex lists for the account, in its order: `debug models` reads its cache or the network.
  async models(bin) {
    const list = JSON.parse((await run([bin, "debug", "models"], 20_000)).out || "{}");
    return (list.models ?? [])
      .filter((m: any) => m.visibility === "list")
      .sort((a: any, b: any) => (a.priority ?? 0) - (b.priority ?? 0))
      .map((m: any) => m.slug);
  },
  spoken: true,
  mcpRun: true,
  acp: {
    // Auto review: the reviewer of Codex approves the safe steps, and asks only for the others.
    modes: { bypassPermissions: "agent-full-access", auto: "agent", plan: "read-only" },
    start(bin, t) {
      const adapter = join(dirname(bin), "codex-acp");
      const effort = t.effort && codex.efforts![t.effort];
      const config = { developer_instructions: t.spoken, ...(t.model && { model: t.model }), ...(effort && { model_reasoning_effort: effort }) };
      return { argv: existsSync(adapter) ? [adapter] : ["npx", "-y", "@agentclientprotocol/codex-acp@2"], env: { CODEX_PATH: bin, CODEX_CONFIG: JSON.stringify(config) } };
    },
  },
  // The skill roots of Codex 0.161, from the <skills_instructions> of a session: its own, the shared ones of
  // ~/.agents, and its system skills. The project has its skills in .agents or .codex.
  skills: (cwd) => [join(cwd, ".agents/skills"), join(cwd, ".codex/skills"), join(HOME, ".codex/skills"), join(HOME, ".agents/skills"), join(HOME, ".codex/skills/.system")],
  parse: acpParse,
  terminal: (session) => ["resume", session],
  mcp: {
    add: async (bin, url) => void (await run([bin, "mcp", "add", "yonder", "--url", url], 20_000)),
    remove: async (bin) => void (await run([bin, "mcp", "remove", "yonder"])),
    has: async (bin) => (await run([bin, "mcp", "get", "yonder"])).code === 0,
  },
  // The limits of the plan, from the newest token_count event of the newest session files. A window that reset since
  // then does not show.
  async usage() {
    const root = join(HOME, ".codex/sessions");
    let files = 0;
    for (const y of newest(root))
      for (const m of newest(join(root, y)))
        for (const d of newest(join(root, y, m)))
          for (const f of newest(join(root, y, m, d)).filter((n) => n.endsWith(".jsonl"))) {
            if (++files > 5) return undefined;
            for (const line of tail(join(root, y, m, d, f), 512_000).split("\n").reverse()) {
              if (!line.includes('"rate_limits"')) continue;
              try {
                const limits = JSON.parse(line).payload?.rate_limits;
                if (!limits?.primary) continue;
                const windows = [limits.primary, limits.secondary].filter((w) => w && w.resets_at * 1000 > Date.now());
                return windows.length
                  ? windows.map((w) => ({ name: hours(w.window_minutes), percent: Math.round(w.used_percent), resets_at: new Date(w.resets_at * 1000).toISOString() }))
                  : undefined;
              } catch {}
            }
          }
    return undefined;
  },
};
