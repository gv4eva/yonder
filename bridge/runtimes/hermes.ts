import { Database } from "bun:sqlite";
import { join } from "node:path";
import { acpParse, type Cli, HOME, read, run } from "./common";

// The sign-ins of Hermes, from its auth.json (`providers` and `credential_pool`), by provider ID.
const HERMES_HOME = process.env.HERMES_HOME || join(HOME, ".hermes");
// The database of the sessions of Hermes. `sessions.title` holds the name that Hermes gives a session by itself: a quick
// one from the first message (`derived`), a better one from a small model (`llm`), or the name that the user gave it
// (`user`). A title names an agent better than the first words of its task, and costs the bridge no model call.
const HERMES_DB = join(HERMES_HOME, "state.db");

// The title of one session of Hermes, or undefined. The gateway of Hermes writes this database while the bridge reads it,
// so it is opened read-only, with a short wait for a lock, and no title comes out of any problem: the caller keeps the
// name that it has. A cut of the first message, such as "You are running as a chat assistant for a…", is no title, and
// neither is the name of a chat (`display_name`) or a placeholder.
// `dbFile` is a parameter for the check below, which writes a database in a temp folder.
export function titleIn(dbFile: string, session: string): string | undefined {
  if (!session) return undefined;
  let db: Database | undefined;
  try {
    db = new Database(dbFile, { readonly: true });
    db.run("PRAGMA busy_timeout = 500");
    const row = db.query("SELECT title, display_name FROM sessions WHERE id = ?").get(session) as
      | { title?: string | null; display_name?: string | null }
      | null;
    const title = String(row?.title ?? "").replace(/\s+/g, " ").trim();
    if (!title || title === row?.display_name?.trim() || /^(new (session|chat)|untitled|session)$/i.test(title) || /(…|\.\.\.)$/.test(title)) return undefined;
    return title.slice(0, 120);
  } catch {
    return undefined;
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

// The keys of .env that pay for a model. The other keys, such as FIRECRAWL_API_KEY, are for tools.
const HERMES_KEYS: Record<string, string> = { OPENROUTER: "OpenRouter", OPENAI: "OpenAI", ANTHROPIC: "Anthropic", GEMINI: "Gemini", GOOGLE: "Gemini", XAI: "xAI", DEEPSEEK: "DeepSeek", MISTRAL: "Mistral", NOUS: "Nous", GLM: "GLM", ZAI: "GLM", KIMI: "Kimi", MINIMAX: "MiniMax", NVIDIA: "NVIDIA", DEEPINFRA: "DeepInfra", FIREWORKS: "Fireworks", OLLAMA: "Ollama Cloud", XIAOMI: "Xiaomi", DASHSCOPE: "Qwen", STEPFUN: "StepFun", ARCEEAI: "Arcee" };
const HERMES_NAMES: Record<string, string> = { nous: "Nous Portal", "openai-codex": "ChatGPT plan", "xai-oauth": "SuperGrok plan", "qwen-oauth": "Qwen plan", "minimax-oauth": "MiniMax plan", copilot: "Copilot plan" };

// Hermes Agent of Nous Research, through its own ACP mode (`hermes acp`). Its session has the options model, effort
// (`reasoning_effort`) and the edit policy, and its modes default, accept_edits and dont_ask. Full access is dont_ask,
// and the ACP host allows each command once. It takes the tools of Yonder as an HTTP MCP server of the session, but
// its capabilities do not say so. It has no flag for a system prompt. Its sign-in is `hermes model`, in a terminal.
export const hermes: Cli = {
  id: "hermes",
  name: "Hermes",
  bins: ["hermes"],
  version: /^Hermes Agent v\d/,
  // The install turns off the borrowed sign-ins of Codex and Claude Code: a refresh by Hermes can sign that CLI out.
  install: "curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash -s -- --non-interactive --skip-browser && ~/.local/bin/hermes config set auth.adopt_external_logins false",
  login: ["model"],
  // The provider of config.yaml: a local server, a sign-in of auth.json, or a key of .env. With none, undefined.
  async account() {
    const model = read(join(HERMES_HOME, "config.yaml")).match(/^model:\n((?:[ \t]+.*\n|[ \t]*\n)*)/m)?.[1] ?? "";
    const provider = model.match(/^[ \t]+provider:[ \t]*"?([\w-]+)/m)?.[1] ?? "auto";
    const url = model.match(/^[ \t]+base_url:[ \t]*"?([^"\s]+)/m)?.[1] ?? "";
    if (/^(custom|ollama|vllm|llamacpp|lmstudio)$/.test(provider)) return provider === "lmstudio" || /localhost|127\.0\.0\.1/.test(url) ? "Local model" : "Own endpoint";
    let auth: Record<string, any> = {};
    try {
      auth = JSON.parse(read(join(HERMES_HOME, "auth.json")) || "{}");
    } catch {}
    const pool = Object.entries(auth.credential_pool ?? {}).filter(([, v]) => Array.isArray(v) && v.length).map(([k]) => k);
    const logins = [...new Set([...Object.keys(auth.providers ?? {}), ...pool])].map((id) => HERMES_NAMES[id] ?? id);
    const keys = [...read(join(HERMES_HOME, ".env")).matchAll(/^([A-Z]+)_API_KEY=\S/gm)].filter((m) => HERMES_KEYS[m[1]]).map((m) => `${HERMES_KEYS[m[1]]} key, pays per token`);
    const all = [...logins, ...keys];
    return all.length ? all.slice(0, 2).join(", ") : undefined;
  },
  modes: { bypassPermissions: { name: "Full access", args: [] } },
  efforts: { low: "low", medium: "medium", high: "high", xhigh: "xhigh", max: "max" },
  spoken: false,
  mcpRun: true,
  acp: {
    modes: { bypassPermissions: "dont_ask" },
    start: (bin, t) => ({ argv: [bin, "acp"], model: t.model, effort: t.effort && hermes.efforts![t.effort], http: true }),
  },
  parse: acpParse,
  terminal: (session) => ["--resume", session],
  // `-z` prints only the answer, and exits with 2 when the model fails. It allows each tool with no question, so the
  // run gets only the toolset `todo`, which reaches no file, no shell and no network, and no rules, memory or skills.
  // The model has the form of the ACP option, such as `custom:llama3.2-64k`. Checked on Hermes 0.23.2.
  ask: (prompt, model) => ["-z", prompt, ...(model ? ["-m", model] : []), "--ignore-rules", "-t", "todo"],
  // Hermes titles each of its sessions, so a new agent of Yonder takes that title: no model call for its name.
  sessionTitle: (session) => titleIn(HERMES_DB, session),
};

// The check of titleIn: `bun bridge/runtimes/hermes.ts`. It writes a state.db in a temp folder, never the one of Hermes.
if (import.meta.main) {
  const { mkdtempSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { dirname } = await import("node:path");
  const dir = mkdtempSync(join(tmpdir(), "hermes-title-"));
  const file = join(dir, "state.db");
  const db = new Database(file);
  db.run("CREATE TABLE sessions (id TEXT PRIMARY KEY, title TEXT, title_source TEXT, display_name TEXT)");
  const add = db.query("INSERT INTO sessions (id, title, title_source, display_name) VALUES (?, ?, ?, ?)");
  add.run("local-good", "Confirm the test message arrives", "llm", null);
  add.run("local-short", "Fix the login of the app", "derived", null);
  add.run("local-cut", "You are running as a chat assistant for a…", "derived", null);
  add.run("local-named", "My chat", "user", "My chat");
  add.run("local-blank", "  ", "derived", null);
  db.close();
  const check = (got: unknown, want: unknown, what: string) => {
    if (got !== want) throw new Error(`FAIL: ${what}: ${JSON.stringify(got)}`);
    console.log(`ok: ${what}`);
  };
  check(titleIn(file, "local-good"), "Confirm the test message arrives", "the title of a session");
  check(titleIn(file, "local-short"), "Fix the login of the app", "a short title from the first message");
  check(titleIn(file, "local-cut"), undefined, "no cut of the first message");
  check(titleIn(file, "local-named"), undefined, "no title that is the name of the chat");
  check(titleIn(file, "local-blank"), undefined, "no blank title");
  check(titleIn(file, "local-missing"), undefined, "no title for an unknown session");
  check(titleIn(join(dirname(file), "none.db"), "local-good"), undefined, "no title without a database");
  writeFileSync(join(dir, "text.db"), "not a database");
  check(titleIn(join(dir, "text.db"), "local-good"), undefined, "no title from a file that is no database");
}
