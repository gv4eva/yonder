import { join } from "node:path";
import { claudeStream, type Cli, HOME, type Limit, read, run } from "./common";

// The weekly (or monthly) allowance of a Grok sign-in, the same numbers as /usage in Grok.
// GET /v1/billing?format=credits gives creditUsagePercent as 0 to 100. A value under 1 is a fraction.
// The bridge asks at most every 2 minutes, and waits 5 minutes after an error. A throw is the error in plain words.
const GROK_HOME = process.env.GROK_HOME || join(HOME, ".grok");
const grokPercent = (n: unknown) => {
  if (typeof n !== "number" || !Number.isFinite(n)) return;
  const value = n > 0 && n < 1 ? n * 100 : n;
  return Math.round(Math.min(100, Math.max(0, value)));
};
let grokCache: { at: number; limits?: Limit[]; error?: string } | undefined;
function grokFail(error: string): never {
  grokCache = { at: Date.now(), error };
  throw new Error(error);
}
export async function grokLimits(fresh = false): Promise<Limit[]> {
  const wait = grokCache?.error ? 300_000 : fresh ? 30_000 : 120_000;
  if (grokCache && Date.now() - grokCache.at < wait) {
    if (grokCache.error) throw new Error(grokCache.error);
    return grokCache.limits ?? [];
  }
  try {
    const auth = JSON.parse(read(join(GROK_HOME, "auth.json")) || "{}");
    const token = Object.values(auth).find((v: any) => typeof v?.key === "string") as { key: string } | undefined;
    if (!token) grokFail("Grok is not signed in. Run grok, then log in.");
    const res = await fetch("https://cli-chat-proxy.grok.com/v1/billing?format=credits", {
      headers: { authorization: `Bearer ${token.key}`, "x-grok-client-version": "1.0.67" },
    });
    if (res.status === 401 || res.status === 403) grokFail("The sign-in of Grok expired. Run grok, then log in.");
    if (!res.ok) grokFail("Grok did not give the usage. Yonder tries again in 5 minutes.");
    const config = ((await res.json()) as { config?: Record<string, any> }).config ?? {};
    const period = config.currentPeriod ?? {};
    const type = String(period.type ?? "");
    const percent = grokPercent(config.creditUsagePercent);
    if (percent === undefined && !type) grokFail("Grok gave no usage numbers.");
    const name = type.includes("MONTHLY") ? "Month" : "Week";
    const limits = [{ name, percent: percent ?? 0, resets_at: period.end ?? config.billingPeriodEnd ?? null }];
    grokCache = { at: Date.now(), limits };
    return limits;
  } catch (e) {
    if (grokCache?.error) throw e;
    grokFail("Yonder could not reach Grok for the usage. It tries again in 5 minutes.");
  }
}

// Grok, the coding CLI of xAI. The community grok-cli also installs `grok`, but its --version gives only a
// number. Grok writes the session ID only at the end, so the bridge picks it (-s) for a new session. Without
// --always-approve, a headless run cancels each request for a permission, so Full access adds it to
// --permission-mode bypassPermissions. The other modes use only --permission-mode. In a folder that it
// does not trust, a headless run skips AGENTS.md, so the agent trusts its folder, as Claude Code agents do.
export const grok: Cli = {
  id: "grok",
  name: "Grok",
  bins: ["grok"],
  version: /^grok \S+ \([0-9a-f]+\)/,
  install: "curl -fsSL https://x.ai/cli/install.sh | bash",
  login: ["login"],
  // "open this URL in your browser: https://accounts.x.ai/oauth2/device?user_code=…", then the code on its own line.
  signIn: { args: ["login", "--device-auth"], url: /(https:\/\/accounts\.x\.ai\/oauth2\/device\S*)/, code: /\n\s*([A-Z0-9]{4}-[A-Z0-9]{4})\s*\n/ },
  // The first line of `grok models` says how it signs in. It makes no model call.
  async account(bin) {
    const first = (await run([bin, "models"], 15_000)).out.split("\n")[0];
    if (/logged in with grok\.com/i.test(first)) return "Grok plan";
    if (/XAI_API_KEY|API key|deployment key/i.test(first)) return "xAI API key, pays per token";
    return undefined;
  },
  modes: {
    bypassPermissions: { name: "Full access", args: ["--permission-mode", "bypassPermissions", "--always-approve"] },
    auto: { name: "Auto", args: ["--permission-mode", "auto"] },
    acceptEdits: { name: "Accept edits", args: ["--permission-mode", "acceptEdits"] },
    plan: { name: "Plan", args: ["--permission-mode", "plan"] },
  },
  efforts: { low: "low", medium: "medium", high: "high", xhigh: "xhigh", max: "max" },
  async models(bin) {
    return [...(await run([bin, "models"], 15_000)).out.matchAll(/^\s+[*-]\s+(\S+)/gm)].map((m) => m[1]);
  },
  preset: true,
  spoken: true,
  mcpRun: false,
  args: (t) => [
    "-p", t.prompt, "--output-format", "streaming-messages-json", t.fresh ? "-s" : "-r", t.session!, "--cwd", t.cwd, "--trust", "--no-auto-update",
    "--rules", t.spoken,
    ...grok.modes[t.mode]!.args,
    ...(t.model ? ["-m", t.model] : []),
    ...(t.effort && grok.efforts![t.effort] ? ["--effort", grok.efforts![t.effort]!] : []),
  ],
  parse: claudeStream,
  terminal: (session) => ["--resume", session],
  mcp: {
    add: async (bin, url) => void (await run([bin, "mcp", "add", "--transport", "http", "yonder", url], 20_000)),
    remove: async (bin) => void (await run([bin, "mcp", "remove", "yonder"])),
    has: async (bin) => JSON.parse((await run([bin, "mcp", "list", "--json"])).out || "[]").some((s: any) => s.name === "yonder"),
  },
  usage: () => grokLimits(),
};
