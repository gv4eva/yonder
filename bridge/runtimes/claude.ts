// Claude Code: the parts of its connection that need no state of the bridge. The binary, the install and the sign-in,
// the list of its sessions, stop and remove, the stored login, and the usage of the plan. Its workers (`claude --bg`)
// and their state stay in main.ts. "Workers" in docs/wiki/workers.md tells how it works.
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { SignIn } from "./logins";

const HOME = homedir();
const WINDOWS = process.platform === "win32";
const MAC = process.platform === "darwin";

export const CLAUDE = Bun.which("claude") ?? join(HOME, WINDOWS ? ".local/bin/claude.exe" : ".local/bin/claude");

export const CLAUDE_INSTALL = WINDOWS
  ? ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", "irm https://claude.ai/install.ps1 | iex"]
  : ["bash", "-c", "curl -fsSL https://claude.ai/install.sh | bash"];

// The sign-in of Claude Code. `claude auth login` prints a link, and reads the code (`<code>#<state>`) that the page of
// the link shows after the approval. It has no device sign-in. The page of a profile with its own folder signs in that
// folder, as "claude:<id>".
// Claude Code prints the link on the next line: "visit:\nhttps://…", inside a terminal link.
export const CLAUDE_SIGN_IN: SignIn = { args: ["auth", "login"], url: /visit:\s*(https:\S+)/, paste: true };

// The words of a turn that failed for its sign-in. Claude Code ends such a turn with one line that ends with "Please
// run /login", so an answer that only names that line does not count.
// `claude auth status` still says "loggedIn": true when the token expired, so these words are the sign of an expired login.
export const SIGNED_OUT_CLAUDE =
  /(^|\n)((API Error: 40[13]|Invalid API key|OAuth token (has expired|has been revoked|revoked)|Login expired|Not logged in|Invalid bearer token)[^\n]*Please run \/login|Failed to authenticate: OAuth session expired[^\n]*)\s*$/i;

// The flags that Yonder sets itself to start and follow an agent.
export const OWN_FLAGS = /^(-p|--print|--bg|--background|-r|--resume|-c|--continue|--session-id|-n|--name|--output-format|--fork-session)(=|$)/;

// One session in `claude agents --json --all`. `state` is set for background
// sessions: working, blocked (it waits on the user) or done. A session without
// a pid has ended.
// `dir` is the config folder that lists it (claudeDirs in main.ts).
// `waitingFor` names what a waiting session waits on, such as "permission prompt".
export type Agent = { id: string; sessionId: string; cwd: string; kind: string; pid?: number; name?: string; status?: string; waitingFor?: string; state?: string; startedAt?: number; dir?: string };

// The sessions of one config folder. The first folder (`i` 0) is the default one, and its error goes to the caller. The
// folder of a profile that never ran gives none.
export async function sessionsIn(dir: string, i: number, env: Record<string, string | undefined>): Promise<Agent[]> {
  // A computer with only Hermes or another CLI has no Claude Code, and so no sessions. Else the log got an error each 2 seconds.
  if (!existsSync(CLAUDE)) return [];
  // The list of the phone waits for this read, and a phone with no answer in 10 seconds shows Disconnected. So a Claude
  // Code that does not answer stops after 5 seconds, also on a computer whose agents run on Hermes.
  const text = await new Response(Bun.spawn([CLAUDE, "agents", "--json", "--all"], { env: i ? { ...env, CLAUDE_CONFIG_DIR: dir } : env, stdin: "ignore", stdout: "pipe", stderr: "ignore", timeout: 5000 }).stdout).text();
  try {
    return (JSON.parse(text) as Agent[]).map((a) => ({ ...a, dir }));
  } catch (e) {
    if (!i) throw e;
    return [];
  }
}

// `claude stop` or `claude rm` of a background session. They take the short ID, the first 8 characters of the session
// ID. A session of a profile with its own folder needs the environment of that profile.
export const control = (command: "stop" | "rm", sessionId: string, env: Record<string, string | undefined>) =>
  Bun.spawn([CLAUDE, command, sessionId.slice(0, 8)], { env, stdout: "ignore", stderr: "ignore" }).exited;

// The login of Claude Code in a folder (`claudeAiOauth`). Linux and Windows keep it in a file, with the same JSON as the
// Keychain item of the Mac. A profile with its own folder keeps its login in that folder: on the Mac its Keychain item has
// the first 8 hex digits of the SHA-256 of the folder at the end of the name.
export function storedLogin(dir?: string): { accessToken?: string; expiresAt?: number } | undefined {
  const root = dir ?? process.env.CLAUDE_CONFIG_DIR ?? join(HOME, ".claude");
  const file = join(root, ".credentials.json");
  const service = dir ? `Claude Code-credentials-${new Bun.CryptoHasher("sha256").update(dir).digest("hex").slice(0, 8)}` : "Claude Code-credentials";
  const keychain = MAC ? Bun.spawnSync(["security", "find-generic-password", "-s", service, "-w"]) : undefined;
  const login = keychain ? (keychain.exitCode === 0 ? keychain.stdout.toString() : "") : existsSync(file) ? readFileSync(file, "utf8") : "";
  return login ? JSON.parse(login).claudeAiOauth : undefined;
}

// The meters of the plan, from the usage endpoint of Anthropic. `refresh` starts the refresh of the login of an own
// folder (refreshLogin in main.ts), because Claude Code refreshes a login only when it runs.
export async function fetchUsage(dir: string | undefined, refresh: (dir: string) => void): Promise<{ limits: unknown[] } | { error: string }> {
  try {
    // A profile with its own folder reads its own login, so the Usage section does not show another account.
    const oauth = storedLogin(dir);
    const token = oauth?.accessToken;
    if (!token) return { error: dir ? "This profile is not signed in." : "Claude Code is not signed in. Run claude, then /login." };
    if (dir && (oauth?.expiresAt ?? Infinity) < Date.now()) {
      refresh(dir);
      return { error: "The sign-in of this profile expired. Yonder refreshes it now." };
    }
    const res = await fetch("https://api.anthropic.com/api/oauth/usage", {
      headers: { authorization: `Bearer ${token}`, "anthropic-beta": "oauth-2025-04-20" },
    });
    if (res.status === 429) return { error: "Anthropic limits how often Yonder can read the usage. Yonder tries again in 5 minutes." };
    if (res.status === 401 || res.status === 403) {
      if (dir) refresh(dir);
      return { error: "The sign-in of Claude Code expired. Run claude, then /login." };
    }
    if (!res.ok) {
      const message = await res.json().then((j) => j?.error?.message, () => undefined);
      return { error: `Anthropic did not give the usage (${message ?? `error ${res.status}`}). Yonder tries again in 5 minutes.` };
    }
    const data = await res.json();
    const names: Record<string, string> = { session: "Current session", weekly_all: "Week, all models" };
    return {
      limits: (data.limits ?? []).map((l: { kind: string; percent: number; resets_at: string | null; scope?: { model?: { display_name?: string } } }) => ({
        name: names[l.kind] ?? `Week, ${l.scope?.model?.display_name ?? l.kind}`,
        percent: l.percent,
        resets_at: l.resets_at,
      })),
    };
  } catch {
    return { error: "Yonder could not reach Anthropic for the usage. It tries again in 5 minutes." };
  }
}

// "claude-fable-6" is 6.0, and a date such as "-20250514" is no version.
const version = (id: string) => [Number(id.split("-")[2]), Number(id.split("-")[3] ?? 0)];
export const newerModel = (a: string, b?: string) => !b || version(a)[0] > version(b)[0] || (version(a)[0] === version(b)[0] && version(a)[1] > version(b)[1]);

// The newest model of each family that a Claude Code binary knows, above the ids of `known`. An id such as
// "claude-fable-5-2" counts only when the binary also has its name, "Fable 5.2", which only a model of its model menu has.
// The binary can glue a name to the next word, as "Claude Sonnet 5.6VERTEX_REGION", so a name needs no word end.
// Claude Code updates itself, so a new model reaches Yonder with no release of Yonder.
export async function newestModels(binary: string, known: Record<string, string>) {
  const ids = new Set<string>();
  const names = new Set<string>();
  let tail = "";
  for await (const chunk of Bun.file(binary).stream()) {
    const text = tail + Buffer.from(chunk).toString("latin1");
    for (const m of text.matchAll(/claude-(opus|fable|sonnet|haiku)-(\d+)(-\d{1,2})?(?![\d-])/g)) ids.add(m[0]);
    for (const m of text.matchAll(/\b(Opus|Fable|Sonnet|Haiku) (\d+)(\.\d{1,2})?(?!\d)/g)) names.add(m[0].toLowerCase());
    tail = text.slice(-40);
  }
  const out = { ...known };
  for (const id of ids) {
    const [, family, major, minor] = id.split("-");
    if (family in out && names.has(minor ? `${family} ${major}.${minor}` : `${family} ${major}`) && newerModel(id, out[family])) out[family] = id;
  }
  return out;
}

// What a running agent does now, from its transcript, newest event first: the tool call that runs, or "thinking" while
// Claude Code waits for the model. Undefined when the last thing it did is a text, or it did nothing yet.
// A step can have many calls, and they run in their order. Each result comes into the transcript when its call ends, so
// the first call with no result is the one that runs. The last call of the step often still waits for it.
export type Call = { name: string; input?: Record<string, unknown> };
export function callNow(events: Record<string, any>[]): Call | "thinking" | undefined {
  const { step, open } = lastStep(events);
  if (step.length) return open.length ? (open[0] as Call) : step.at(-1)!.type === "text" ? undefined : "thinking";
}

// The IDs of the calls that did not start yet: each call after a call that runs alone. Other calls, such as a read, a
// search or a sub-agent, run at the same time.
const ALONE = new Set(["Bash", "PowerShell", "Edit", "Write", "NotebookEdit"]);
export function callsWaiting(events: Record<string, any>[]): Set<string> {
  const { open } = lastStep(events);
  const alone = open.findIndex((b) => ALONE.has(b.name));
  return new Set(alone < 0 ? [] : open.slice(alone + 1).map((b) => b.id));
}

// The blocks of the last step of the agent, oldest first, and its calls with no result yet.
function lastStep(events: Record<string, any>[]) {
  const blocks = (e: Record<string, any>): Record<string, any>[] => (Array.isArray(e.message?.content) ? e.message.content : []);
  const last = events.find((e) => e.type === "assistant")?.message?.id;
  const step = last ? events.filter((e) => e.type === "assistant" && e.message?.id === last).reverse().flatMap(blocks) : [];
  const done = new Set(events.flatMap(blocks).map((b) => b.tool_use_id));
  return { step, open: step.filter((b) => (b.type === "tool_use" || b.type === "server_tool_use") && !done.has(b.id)) };
}

// The check of newestModels, callNow and callsWaiting: `bun bridge/runtimes/claude.ts`.
if (import.meta.main) {
  const { mkdtempSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const file = join(mkdtempSync(join(tmpdir(), "models-")), "claude");
  writeFileSync(file, '"claude-fable-5-2" "Fable 5.2" claude-fable-5-3 claude-opus-6-1 "Opus 4.5" claude-opus-4-5 claude-haiku-4-5-20251001 claude-haiku-3-55 "Haiku 3.5" claude-sonnet-6 "Sonnet 6" claude-sonnet-5-5 claude-sonnet-7-20270101 "Sonnet 7" claude-haiku-5-6 "Claude Haiku 5.6VERTEX"');
  const got = await newestModels(file, { opus: "claude-opus-5-5", fable: "claude-fable-5-1", haiku: "claude-haiku-5-5", sonnet: "claude-sonnet-5-5" });
  if (got.fable !== "claude-fable-5-2" || got.opus !== "claude-opus-5-5" || got.haiku !== "claude-haiku-5-6" || got.sonnet !== "claude-sonnet-6") throw new Error(`FAIL: newestModels ${JSON.stringify(got)}`);
  console.log("ok: newestModels takes the newest named model, and never an older or an unnamed one, also with a glued name");
  const says = (id: string, ...content: object[]) => ({ type: "assistant", message: { id, content } });
  const use = (id: string, name: string) => ({ type: "tool_use", id, name, input: {} });
  const ends = (id: string) => ({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: id }] } });
  const now = (...events: object[]) => {
    const n = callNow(events.reverse());
    return typeof n === "object" ? n.name : n;
  };
  // One event for each call, as Claude Code writes them.
  const step = [says("1", use("old", "Edit")), says("2", { type: "text" }), says("2", use("a", "Bash")), says("2", use("b", "Read"))];
  const is = (got: unknown, want: unknown, what: string) => {
    if (got !== want) throw new Error(`FAIL: ${what}: ${got}, not ${want}`);
  };
  is(now(...step), "Bash", "the first call of a step runs, and the read waits for it");
  is(now(...step, ends("a")), "Read", "the next call runs when the first one ended");
  is(now(...step, ends("a"), ends("b")), "thinking", "no call runs");
  is(now(...step, ends("a"), ends("b"), says("3", { type: "thinking" })), "thinking", "the model writes its next step");
  is(now(...step, ends("a"), ends("b"), says("3", { type: "text" })), undefined, "a text is the last thing");
  is(now({ type: "user", message: { content: "Go" } }), undefined, "nothing yet");
  const waiting = (...events: object[]) => [...callsWaiting(events.reverse())].join();
  is(waiting(...step), "b", "the read waits for the command");
  is(waiting(...step, ends("a")), "", "the read runs");
  is(waiting(says("4", use("c", "Agent")), says("4", use("d", "Agent"))), "", "sub-agents run at the same time");
  console.log("ok: callNow gives the call that runs, not the last one of the step");
}
