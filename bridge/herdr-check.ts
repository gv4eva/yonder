// Check the connection to herdr-core (runtimes/herdr.ts) against a fake herdr-core on a socket of its own: `bun
// bridge/herdr-check.ts`. It needs no hc, no network and no credits, and it never reaches a real herdr-core.
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as Herdr from "./runtimes/herdr";

function assert(ok: unknown, what: string) {
  if (!ok) throw new Error(`FAIL: ${what}`);
  console.log(`ok: ${what}`);
}
const until = async (ok: () => unknown, what: string) => {
  for (let i = 0; i < 100 && !(await ok()); i++) await Bun.sleep(20);
  assert(await ok(), what);
};

const dir = mkdtempSync(join(tmpdir(), "yonder-herdr-"));
const SOCKET = join(dir, "hc.sock");
process.env.HC_SOCKET = SOCKET;

const term = (address: string, status: Herdr.Status | null, extra: Partial<Herdr.Terminal> = {}): Herdr.Terminal =>
  ({ address, name: address, argv: ["sh"], cwd: "/tmp", pid: 100, state: "live", status, status_ms: 1, created_ms: 1, title: "", foreground: null, ...extra });
const ALL = ["hello", "terminal.list", "terminal.read", "terminal.send", "events.subscribe"];

// The fake core. `subscribers` are the connections that called events.subscribe.
let subscribers: Socket[] = [];
let sent: { terminal: string; text: string }[] = [];
function fake(methods: string[], snapshot: Herdr.Terminal[]): Promise<Server> {
  rmSync(SOCKET, { force: true });
  subscribers = [];
  const server = createServer((sock) => {
    let buf = "";
    sock.setEncoding("utf8");
    sock.on("error", () => {});
    sock.on("data", (d: string) => {
      buf += d;
      for (let i = buf.indexOf("\n"); i >= 0; i = buf.indexOf("\n")) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        const answer = (result: unknown) => sock.write(`${JSON.stringify({ jsonrpc: "2.0", id: m.id, result })}\n`);
        const fail = (kind: string, message: string) => sock.write(`${JSON.stringify({ jsonrpc: "2.0", id: m.id, error: { code: -32000, message, data: { kind } } })}\n`);
        if (m.method === "hello") answer({ generation: 1, methods, version: "0.1.22" });
        else if (m.method === "events.subscribe") (subscribers.push(sock), answer({ seq: 1, terminals: snapshot }));
        else if (m.method === "terminal.read") answer({ text: `screen of ${m.params.terminal}`, complete: true, how: "screen" });
        else if (m.method === "terminal.send" && m.params.terminal === "t3") fail("blocked", "t3 is blocked (permission)");
        else if (m.method === "terminal.send") (sent.push(m.params), answer({ started: true, status: "idle", turn: 1 }));
        else if (m.method === "terminal.list") answer({ terminals: snapshot, hidden_finished: 0, machines: [] });
        else fail("not_found", `no method ${m.method}`);
      }
    });
  });
  return new Promise((ok) => server.listen(SOCKET, () => ok(server)));
}
const note = (method: string, params: object) => {
  for (const s of subscribers) s.write(`${JSON.stringify({ jsonrpc: "2.0", method, params })}\n`);
};

try {
  // No socket: nothing connects and nothing shows.
  const blocked: string[] = [];
  Herdr.sync((t) => blocked.push(t.address));
  assert(!Herdr.connected() && (await Herdr.list()).length === 0, "no socket: no connection and no agents");

  // A blocked terminal in the snapshot, a working one, one with no state, and one on another machine.
  let server = await fake(ALL, [
    term("t1", { state: "blocked", kind: "permission", title: "Allow rm", msg: "Delete the file?" }),
    term("t2", { state: "working", app: "codex" }),
    term("t3", { state: "idle" }),
    term("t4", null),
    term("rohan/t7", { state: "working" }),
  ]);
  Herdr.sync((t) => blocked.push(t.address));
  await until(() => Herdr.connected(), "connects when the socket is there");
  await until(async () => (await Herdr.list()).length === 3, "lists the live terminals that report a state");
  assert((await Herdr.list()).map((t) => t.address).join() === "t1,t2,t3", "skips a terminal with no state and a terminal of another machine");
  assert(blocked.length === 0, "a terminal that is blocked in the snapshot sends no push");

  // A status event: t2 changes to blocked, once.
  note("event", { seq: 2, type: "status", terminal: "t2", data: { status: { state: "blocked", kind: "question", msg: "Which branch?" }, reported: true, status_ms: 2 } });
  await until(() => blocked.length === 1 && blocked[0] === "t2", "a change to blocked sends one push");
  note("event", { seq: 3, type: "status", terminal: "t2", data: { status: { state: "blocked", msg: "Which branch?" }, reported: true, status_ms: 3 } });
  await Bun.sleep(50);
  assert(blocked.length === 1, "a second blocked report sends no second push");
  assert(Herdr.asks((await Herdr.list()).find((t) => t.address === "t1")!) === "Allow rm: Delete the file?", "the question of a blocked program is its title and message");

  // Send: a blocked terminal refuses in the bridge and in herdr-core, a free one gets the text.
  const refused = async (address: string) => Herdr.send(address, "yes").then(() => "", (e) => (e as Error).message);
  assert(/waits for an answer/.test(await refused("t1")), "the bridge refuses a message to a blocked terminal");
  assert(/waits for an answer/.test(await refused("t3")), "a refusal of herdr-core for blocked is the same refusal");
  sent = [];
  note("event", { seq: 4, type: "status", terminal: "t2", data: { status: { state: "idle" }, reported: true, status_ms: 4 } });
  await until(async () => (await Herdr.list()).find((t) => t.address === "t2")?.status?.state === "idle", "a status event changes the state");
  await Herdr.send("t2", "run the tests");
  assert(sent.length === 1 && sent[0].text === "run the tests" && !("force" in sent[0]), "a message goes into the terminal, never with force");
  assert((await Herdr.read("t2")) === "screen of t2", "reads the screen of a terminal");

  // created, finished and missed.
  note("event", { seq: 5, type: "created", terminal: "t5", data: term("t5", { state: "working" }) });
  note("event", { seq: 6, type: "finished", terminal: "t1", data: { reason: "exited", exit_code: 0 } });
  await until(async () => (await Herdr.list()).map((t) => t.address).join() === "t2,t3,t5", "created adds a terminal and finished drops one");
  note("missed", { seq: 9, terminals: [term("t2", { state: "blocked" })] });
  await until(async () => (await Herdr.list()).map((t) => t.address).join() === "t2", "missed takes the new snapshot");
  assert(blocked.length === 1, "a missed snapshot sends no push");

  // herdr-core stops: the agents go, and nothing connects while the socket is missing.
  await new Promise((ok) => (subscribers.forEach((s) => s.destroy()), server.close(ok)));
  await until(() => !Herdr.connected(), "the end of herdr-core ends the connection");
  assert((await Herdr.list()).length === 0, "no agents while herdr-core is away");

  // A herdr-core with no terminal.read and no events: the list comes from terminal.list, and only the read is off.
  server = await fake(["hello", "terminal.list", "terminal.send"], [term("t8", { state: "done" })]);
  Herdr.sync((t) => blocked.push(t.address));
  await until(() => Herdr.connected(), "connects to a herdr-core with fewer methods");
  await until(async () => (await Herdr.list()).map((t) => t.address).join() === "t8", "lists with terminal.list when events.subscribe is missing");
  assert(/has no terminal.read/.test(await Herdr.read("t8").then(() => "", (e) => (e as Error).message)), "a missing method turns off only its action");
  await Herdr.send("t8", "next");
  assert(sent.at(-1)?.terminal === "t8", "the send still works");
  Herdr.close();
  await new Promise((ok) => server.close(ok));

  // The socket path of herdr-core.
  assert(Herdr.socketPath({ HC_SOCKET: "/x.sock" }) === "/x.sock", "HC_SOCKET wins");
  if (process.platform === "darwin")
    assert(Herdr.socketPath({ XDG_STATE_HOME: "/s", HC_SESSION: "w" }) === "/s/herdr-core/w/w.sock", "the socket of a session is in its state folder");
  console.log("herdr-core: all checks pass");
} finally {
  Herdr.close();
  rmSync(dir, { recursive: true, force: true });
}
process.exit(0);
