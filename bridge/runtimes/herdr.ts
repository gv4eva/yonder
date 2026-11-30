// The connection to herdr-core (`hc`), the runtime that keeps terminals alive for the Herdr desktop and phone apps. Each
// terminal whose program reports its state with OSC 7501 (the Program Status Protocol) shows as an agent of Yonder. The
// API is JSON-RPC 2.0, one message per line on the socket of herdr-core, protocol generation 1. This file keeps no
// state of the bridge: main.ts makes the agents. The decisions are in docs/wiki/workers.md ("herdr-core").
import { existsSync } from "node:fs";
import { createConnection, type Socket } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";

// One 7501 record, in the words of the program: idle, working, done, blocked or error.
export type Status = { state: string; kind?: string | null; title?: string; msg?: string; app?: string };
export type Terminal = {
  address: string; // `t7`, or `machine/t7` for a terminal on a machine that this core added.
  name?: string | null;
  argv: string[];
  cwd: string;
  pid?: number | null;
  state: string; // live or finished
  status?: Status | null;
  status_ms?: number | null;
  created_ms: number;
  title?: string;
  foreground?: { pid: number; name: string; argv: string[]; cwd: string } | null;
};

// The socket of herdr-core, as herdr-core finds it (its security page): HC_SOCKET, else the runtime folder, else
// the state folder of the session. The tests give their own HC_SOCKET.
// shortcut: the `socket` setting of the config of herdr-core and the named pipe of Windows are not read. Read them when
// a user has one.
export function socketPath(env = process.env) {
  if (env.HC_SOCKET) return env.HC_SOCKET;
  if (process.platform === "win32") return "";
  const session = env.HC_SESSION || "default";
  const run = `/run/user/${process.getuid?.()}`;
  const runtime = env.XDG_RUNTIME_DIR || (existsSync(run) ? run : "");
  if (runtime) return join(runtime, "herdr-core", `${session}.sock`);
  return join(env.XDG_STATE_HOME || join(homedir(), ".local", "state"), "herdr-core", session, `${session}.sock`);
}

class HcError extends Error {
  constructor(public kind: string, message: string) {
    super(message);
  }
}

// One connection to the socket: calls with an id, and notifications without one.
class Line {
  private sock: Socket;
  private buf = "";
  private next = 1;
  private waits = new Map<number, { ok: (v: any) => void; fail: (e: Error) => void; timer: Timer }>();
  constructor(path: string, onNote: (m: { method: string; params: any }) => void, onClose: () => void) {
    this.sock = createConnection(path);
    this.sock.setEncoding("utf8");
    this.sock.on("data", (d: string) => {
      this.buf += d;
      for (let i = this.buf.indexOf("\n"); i >= 0; i = this.buf.indexOf("\n")) {
        const line = this.buf.slice(0, i);
        this.buf = this.buf.slice(i + 1);
        let m: any;
        try {
          m = JSON.parse(line);
        } catch {
          continue;
        }
        const w = m.id != null ? this.waits.get(m.id) : undefined;
        if (w) {
          this.waits.delete(m.id);
          clearTimeout(w.timer);
          if (m.error) w.fail(new HcError(m.error.data?.kind ?? "", m.error.message));
          else w.ok(m.result);
        } else if (m.method) onNote(m);
      }
    });
    this.sock.on("error", () => {}); // The close comes next.
    this.sock.on("close", () => {
      for (const w of this.waits.values()) (clearTimeout(w.timer), w.fail(new Error("herdr-core closed the connection")));
      this.waits.clear();
      onClose();
    });
  }
  // terminal.send waits for about 3 seconds of quiet, and up to 60 seconds after a key of a person in that terminal.
  call(method: string, params: object = {}, ms = 10_000): Promise<any> {
    const id = this.next++;
    return new Promise((ok, fail) => {
      const timer = setTimeout(() => (this.waits.delete(id), fail(new Error(`herdr-core did not answer ${method} in ${ms / 1000} s`))), ms);
      this.waits.set(id, { ok, fail, timer });
      this.sock.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });
  }
  close() {
    this.sock.destroy();
  }
}

// Two connections: after events.subscribe, a connection in plain mode carries only notifications.
let calls: Line | undefined;
let events: Line | undefined;
let methods = new Set<string>();
const terms = new Map<string, Terminal>();
let connecting = false;
let lastError = "";

// The actions that this herdr-core offers: each one is off when its method is missing.
export const can = (method: string) => methods.has(method);
export const connected = () => !!calls && !connecting;
// The connection starts now: the list is empty for a moment, but the agents did not go.
export const starting = () => connecting;

function stop() {
  const [c, e] = [calls, events];
  calls = events = undefined;
  methods = new Set();
  terms.clear();
  c?.close();
  e?.close();
}

// Connects when the socket is there. Nothing runs while it is missing: the bridge only looks for the file when it reads
// the sessions. `onBlocked` gets each terminal that changes to blocked, never one of a snapshot, so a restart of the
// bridge or of herdr-core sends no push again.
export function sync(onBlocked: (t: Terminal) => void) {
  if (calls || connecting) return;
  const path = socketPath();
  if (!path || !existsSync(path)) return;
  connecting = true;
  start(path, onBlocked)
    .then(() => (lastError = ""))
    .catch((e) => {
      stop();
      if ((e as Error).message !== lastError) console.error("Cannot connect to herdr-core:", (lastError = (e as Error).message));
    })
    .finally(() => (connecting = false));
}

async function start(path: string, onBlocked: (t: Terminal) => void) {
  // An old connection that closes late must not end the new one.
  const c: Line = new Line(path, () => {}, () => c === calls && stop());
  calls = c;
  const hello = await c.call("hello", { generation: 1 });
  if (hello?.generation !== 1) throw new Error(`herdr-core speaks protocol generation ${hello?.generation}, and Yonder speaks 1`);
  methods = new Set(hello.methods ?? []);
  if (!can("events.subscribe")) return;
  const replace = (list: Terminal[]) => {
    terms.clear();
    for (const t of list ?? []) terms.set(t.address, t);
  };
  const e: Line = new Line(path, ({ method, params: p }) => {
    if (method === "missed") return replace(p.terminals);
    if (method !== "event" || !p.terminal) return;
    const t = terms.get(p.terminal);
    if (p.type === "created" || p.type === "restarted") terms.set(p.terminal, p.data);
    else if (p.type === "removed" || p.type === "finished") terms.delete(p.terminal);
    else if (!t) return;
    else if (p.type === "lost") Object.assign(t, { pid: null, foreground: null });
    else if (p.type === "title") t.title = p.data.title;
    else if (p.type === "foreground") t.foreground = p.data;
    else if (p.type === "status") {
      const was = t.status?.state;
      Object.assign(t, p.data);
      if (t.status?.state === "blocked" && was !== "blocked" && !t.address.includes("/")) onBlocked(t);
    }
  }, () => e === events && stop());
  events = e;
  replace((await e.call("events.subscribe", {})).terminals);
}

// The live terminals whose program reports a state. Without events.subscribe, a list of herdr-core each time.
// shortcut: a terminal on another machine (`machine/t7`) does not show, because a "/" in the ID of an agent means a
// sub-agent in the bridge. Show them when a user asks.
export async function list(): Promise<Terminal[]> {
  if (!calls || connecting) return [];
  const all = events ? [...terms.values()] : can("terminal.list") ? ((await calls.call("terminal.list", {}).catch(() => undefined))?.terminals ?? []) : [];
  return all.filter((t: Terminal) => t.state === "live" && t.status && !t.address.includes("/"));
}

function need(method: string) {
  if (!calls || connecting) throw new Error("herdr-core is not connected.");
  if (!can(method)) throw new Error(`This herdr-core has no ${method}, so Yonder cannot do this. Update herdr-core.`);
  return calls;
}

// The screen of a terminal and the history above it, as text.
export async function read(address: string, lines = 200): Promise<string> {
  return (await need("terminal.read").call("terminal.read", { terminal: address, lines })).text ?? "";
}

// What a blocked program waits for, in its own words.
export const asks = (t: Terminal) => [t.status?.title, t.status?.msg].filter(Boolean).join(": ") || t.status?.kind || "a question";

// Pastes the text into the terminal and presses Enter. A blocked program waits on a question, and the text could
// answer it, so the bridge refuses, as herdr-core does without `force`. Yonder never sends `force` or keys.
export async function send(address: string, text: string) {
  const blocked = (t?: Terminal) => new Error(`It waits for an answer in its terminal (${t ? asks(t) : "blocked"}). Answer it in herdr, then send the message.`);
  const t = terms.get(address);
  // The program ended and a shell is in front: the text would run there as a command.
  if (events && !t?.status) throw new Error("Its program ended, so the message does not go into the terminal.");
  if (t?.status?.state === "blocked") throw blocked(t);
  try {
    await need("terminal.send").call("terminal.send", { terminal: address, text }, 90_000);
  } catch (e) {
    if (e instanceof HcError && e.kind === "blocked") throw blocked(t);
    throw e;
  }
}

// Ends the connection, for a test.
export const close = stop;
