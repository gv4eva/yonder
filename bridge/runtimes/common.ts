// The shared part of the CLIs other than Claude Code: the types of a row, the search for a binary, the run of a
// command, the read of a turn log, and the parsers that more than one CLI uses. Each CLI has its own file in this
// folder, and index.ts lists them. "Agents in other CLIs" in docs/wiki/workers.md tells how it works.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import type { SignIn } from "./logins";

export const HOME = homedir();

// The permission modes of Yonder (MODES in main.ts). Each CLI maps the modes that it has to its own flags.
export type Mode = "bypassPermissions" | "auto" | "acceptEdits" | "plan";
// One turn of an agent. With no session, the turn starts a new one.
// `fresh`: the bridge picked the ID of a new session (Cli.preset).
// `spokenFile` holds `spoken`, for a CLI that reads instructions from a file.
export type Turn = { prompt: string; cwd: string; session?: string; fresh?: boolean; model?: string; effort?: string; mode: Mode; mcp: string; spoken: string; spokenFile: string };
// What one JSON line of a CLI says. One line can say more than one thing, so a parser gives a list.
export type Step = {
  session?: string;
  text?: string; // Text of the answer. The last text of a turn is its result.
  tool?: { name: string; input?: Record<string, unknown> };
  id?: string; // The ID of a tool call, when the CLI gives its start and its end: steps keeps the first.
  done?: boolean; // The turn ended.
  error?: string;
  model?: string;
  used?: number; // The tokens of the context in use, when the CLI reports it.
  window?: number; // The size of the context window.
};
// A meter of the Usage tab, as the Claude Code usage gives it.
export type Limit = { name: string; percent: number; resets_at: string | null };

export type Cli = {
  id: string;
  name: string;
  bins: string[]; // The names of the binary, the most specific first.
  // Matches the output of --version, so that another program with the same name does not count, such as the `agy` of
  // the Antigravity IDE.
  version: RegExp;
  install: string; // The install command, for a terminal.
  login: string[]; // The arguments of the sign-in, for a terminal.
  signIn?: SignIn; // The sign-in from the phone, with no terminal (logins.ts). A CLI with none signs in in a terminal.
  // How the CLI pays, such as "ChatGPT plan", when it is signed in. Undefined when it is not.
  account(bin: string): Promise<string | undefined>;
  modes: Partial<Record<Mode, { name: string; args: string[] }>>;
  efforts?: Partial<Record<string, string>>; // The effort of Yonder, and the value of the CLI.
  models?(bin: string): Promise<string[]>;
  // True when the bridge picks the ID of a new session, because the CLI writes it late or not at all.
  preset?: boolean;
  args?(t: Turn): string[]; // The arguments of one turn, for a CLI with no ACP.
  env?(t: Turn): Record<string, string>;
  // True when args() or env() give the spoken prompt. Else the bridge adds it to the prompt in a <voice-call> block.
  spoken: boolean;
  stdin?: boolean; // True when the CLI reads the prompt from stdin, not from args().
  parse(line: Record<string, any>): Step[];
  terminal(session: string): string[]; // The arguments that open the session in a terminal.
  // The arguments of a hidden run of one prompt that prints only the answer: the title of a new agent (askFor in
  // main.ts). `model` is the model of the agent, and no model gives the default model of the CLI. A CLI with none gets
  // its titles from Haiku of Claude Code.
  ask?(prompt: string, model?: string): string[];
  // The name of a new agent from the CLI itself, when the CLI titles its own sessions, such as Hermes. None gives the
  // task's first words, or the title of a model (titleOf in main.ts).
  sessionTitle?(session: string): string | undefined;
  // A CLI with an ACP mode runs in the ACP host (acp-host.ts), not as one process for each turn. `start` gives the command
  // of its ACP server, its environment, and the model and the effort that the host sets as options of the session.
  // `modes` gives the ACP mode, or the value of the option "mode", for each mode of Yonder.
  // `http`: the CLI takes the HTTP MCP servers also when its capabilities do not say so, as Hermes 0.23 does.
  acp?: { modes: Partial<Record<Mode, string>>; start(bin: string, t: Turn): { argv: string[]; env?: Record<string, string>; model?: string; effort?: string; http?: boolean } };
  // The folders of the skills of the CLI, which the prompt box offers after "/". With none, the prompt box offers no
  // commands, because a headless run of the CLI does not run them.
  skills?(cwd: string): string[];
  // The tools of Yonder in all the sessions of the CLI, also in a terminal: the switch of the Settings. `has` tells if
  // the CLI has the server `yonder` now.
  mcp?: { add(bin: string, url: string): Promise<void>; remove(bin: string): Promise<void>; has(bin: string): Promise<boolean> };
  mcpRun: boolean; // True when args() or env() give each turn the tools of Yonder.
  usage?(bin: string): Promise<Limit[] | undefined>;
  found?(): Promise<Found>; // The state of a CLI that is no binary on the PATH, such as an agent of the ACP registry.
};

// The folders where the installers put the CLIs. The bridge runs in the login shell of the user, but some setups,
// such as nvm, set the PATH only in an interactive shell.
export const nvm = (() => {
  const root = join(HOME, ".nvm/versions/node");
  try {
    return readdirSync(root).sort((a, b) => b.localeCompare(a, undefined, { numeric: true })).map((v) => join(root, v, "bin"));
  } catch {
    return [];
  }
})();
export const DIRS = [...[".local/bin", ".opencode/bin", ".bun/bin", ".npm-global/bin", ".grok/bin"].map((d) => join(HOME, d)), "/opt/homebrew/bin", "/usr/local/bin", ...nvm];
export const runnable = (path: string) => {
  try {
    // Windows has no execute bits: a file there runs by its extension.
    return statSync(path).isFile() && (process.platform === "win32" || !!(statSync(path).mode & 0o111));
  } catch {
    return false;
  }
};
// Each path of the binary of a CLI: first on the PATH, then in DIRS.
// The first path of a binary: on the PATH, then in DIRS.
export const locate = (bin: string) => [Bun.which(bin), ...DIRS.map((d) => join(d, bin))].find((p): p is string => !!p && runnable(p));
export const candidates = (cli: Cli) =>
  [...new Set(cli.bins.flatMap((bin) => [Bun.which(bin), ...DIRS.map((d) => join(d, bin))]).filter((p): p is string => !!p && runnable(p)))];

// Runs a short command of a CLI and gives its output, also when it fails. The PATH gets the folder of the binary,
// because an npm CLI starts with `#!/usr/bin/env node`, and node is in the same folder.
export async function run(argv: string[], timeout = 10_000, env: Record<string, string | undefined> = process.env, cwd?: string) {
  const path = `${dirname(argv[0])}${delimiter}${env.PATH ?? ""}`;
  const proc = Bun.spawn(argv, { cwd, env: { ...env, PATH: path, NO_COLOR: "1" }, stdin: "ignore", stdout: "pipe", stderr: "pipe", timeout });
  const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  return { out: out.trim(), err: err.trim(), code };
}

// The state of one CLI on this Mac, for the Settings and for Grok.
export type Found = { path?: string; version?: string; account?: string; error?: string; models?: string[]; mcp?: boolean; usage?: Limit[] };
export async function inspect(cli: Cli): Promise<Found> {
  if (cli.found) return cli.found();
  const paths = candidates(cli);
  if (!paths.length) return {};
  let error = "";
  for (const path of paths) {
    const v = await run([path, "--version"]).catch((e) => ({ out: "", err: String(e), code: 1 }));
    const text = v.out || v.err;
    if (v.code !== 0 || !cli.version.test(text)) {
      // The first line that names the error: a stack trace of Node ends with "}".
      const lines = (v.err || v.out).split("\n").map((l) => l.trim().replaceAll(HOME, "~")).filter(Boolean);
      error ||= (lines.find((l) => /error|ENOENT|not found/i.test(l)) ?? lines[0] ?? `exit ${v.code}`).slice(0, 160);
      continue;
    }
    const version = text.match(/\d+\.\d+(?:\.\d+)?(?:[-.\w]*)?/)?.[0] ?? v.out.split("\n")[0];
    const [account, mcp] = await Promise.all([cli.account(path).catch(() => undefined), cli.mcp?.has(path).catch(() => false)]);
    const [models, usage] = await Promise.all([
      account && cli.models ? cli.models(path).catch(() => []) : [],
      account && cli.usage ? cli.usage(path).catch(() => undefined) : undefined,
    ]);
    return { path, version, account, models, usage, ...(cli.mcp && { mcp: !!mcp }) };
  }
  // A binary that does not start: for example an npm install without its platform binary.
  return { path: paths[0], error: error || "It does not start." };
}

// The steps of one run, from its log, in order. A long log gives only its last `bytes`.
export async function steps(cli: Cli, file: string, bytes = 4_000_000): Promise<Step[]> {
  const f = Bun.file(file);
  if (!(await f.exists())) return [];
  const text = await f.slice(Math.max(0, f.size - bytes)).text();
  const out: Step[] = [];
  const ids = new Set<string>();
  for (const line of text.split("\n")) {
    if (!line.startsWith("{")) continue;
    try {
      for (const step of cli.parse(JSON.parse(line))) {
        if (step.id && ids.has(step.id)) continue;
        if (step.id) ids.add(step.id);
        out.push(step);
      }
    } catch {}
  }
  return out;
}
// The session ID of a run, from the start of its log.
export async function sessionOf(cli: Cli, file: string) {
  const f = Bun.file(file);
  if (!(await f.exists())) return "";
  for (const line of (await f.slice(0, 256_000).text()).split("\n")) {
    if (!line.startsWith("{")) continue;
    try {
      const id = cli.parse(JSON.parse(line)).find((s) => s.session)?.session;
      if (id) return id;
    } catch {}
  }
  return "";
}

export const read = (path: string) => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return "";
  }
};

// The end of a file, with no partial first line.
export function tail(path: string, bytes: number) {
  const text = read(path);
  return text.length <= bytes ? text : text.slice(-bytes).replace(/^[^\n]*\n/, "");
}
// The folders and files in a folder, newest name first. Codex names its folders and files by the date.
export const newest = (dir: string) => {
  try {
    return readdirSync(dir).filter((n) => !n.startsWith(".")).sort().reverse();
  } catch {
    return [];
  }
};
export const hours = (minutes: number) => (minutes === 10_080 ? "Week" : minutes % 60 ? `${minutes} minutes` : `${minutes / 60} hours`);

// The steps of the log of a turn in the ACP host (acp-host.ts). ACP gives each tool call a kind.
export const KINDS: Record<string, string> = { execute: "Bash", edit: "Edit", delete: "Delete", move: "Move", read: "Read", search: "Search", fetch: "Fetch" };
export function acpParse(e: Record<string, any>): Step[] {
  if (e.type === "session") return [{ session: e.id }];
  if (e.type === "model") return [{ model: e.model }];
  if (e.type === "usage") return [{ used: e.used, window: e.window }];
  if (e.type === "text") return [{ text: e.text }];
  if (e.type === "tool") {
    const input = e.input ?? {};
    const detail = { command: input.command, file_path: e.path ?? input.filePath ?? input.file_path ?? input.path, pattern: input.pattern, url: input.url, query: input.query };
    // The title often names the command or the file, so it is the detail when the input names nothing.
    return [{ id: e.id, tool: { name: KINDS[e.kind] ?? "Tool", input: Object.values(detail).some((v) => v) ? detail : { description: e.title } } }];
  }
  if (e.type === "permission") return [{ id: `permission-${e.id}`, tool: { name: e.allowed ? "Allowed" : "Refused", input: { description: e.title } } }];
  if (e.type === "end") return [e.stopReason === "end_turn" ? { done: true } : { error: e.stopReason === "cancelled" ? "The turn was stopped." : `The turn ended early (${e.stopReason}).` }];
  if (e.type === "error") return [{ error: e.message }];
  return [];
}

// The stream JSON of Claude Code, which Cursor and Grok also write: a system init with the session ID, assistant
// messages with text and tool_use blocks, and a result at the end. Grok calls an MCP tool through use_tool.
export function claudeStream(e: Record<string, any>): Step[] {
  const out: Step[] = e.session_id ? [{ session: e.session_id }] : [];
  if (e.type === "system" && e.subtype === "init" && e.model && e.model !== "unknown") out.push({ model: e.model });
  if (e.type === "assistant")
    for (const b of e.message?.content ?? []) {
      if (b.type === "text" && b.text) out.push({ text: b.text });
      if (b.type === "tool_use")
        out.push({ id: b.id, tool: b.name === "use_tool" && b.input?.tool_name ? { name: String(b.input.tool_name), input: b.input.tool_input } : { name: b.name, input: b.input } });
    }
  if (e.type === "result") out.push(e.is_error ? { error: [e.result, ...(e.errors ?? [])].filter((x) => typeof x === "string" && x).join(" ") || "The turn failed." } : { done: true });
  return out;
}
