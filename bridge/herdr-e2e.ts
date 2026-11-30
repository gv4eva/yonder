// The end-to-end check of herdr-core with the real `hc`: `bun bridge/herdr-e2e.ts`. It needs hc on the PATH (the
// installer of herdr.dev), so GitHub does not run it, and it uses no credits. It starts a herdr-core of its own (its own
// session and state folder), three terminals that report a state, and a test bridge on a free port with an empty home
// folder and a stand-in for Claude Code. It never reaches the bridge of the user or the herdr-core of the user, and it
// stops both at the end.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const assert = (ok: unknown, what: string) => {
  if (!ok) throw new Error(`FAIL: ${what}`);
  console.log(`ok: ${what}`);
};
const HC = Bun.which("hc");
if (!HC) {
  console.log("skip: no hc on the PATH");
  process.exit(0);
}
const free = Bun.serve({ port: 0, fetch: () => new Response() });
const PORT = free.port;
free.stop();
const home = realpathSync(mkdtempSync(join(tmpdir(), "yonder-herdr-")));
// A socket path has at most 103 bytes on macOS, so the state of herdr-core goes in a short folder.
const state = mkdtempSync("/tmp/yhc-");
const bin = join(home, "bin");
mkdirSync(bin);
// A clean environment for herdr-core: its terminals must not get the variables of a Claude Code session that runs this.
const hcEnv = { HOME: home, PATH: process.env.PATH!, TERM: "xterm-256color", HC_SESSION: "e2e", XDG_STATE_HOME: state, XDG_CONFIG_HOME: join(state, "c") };
const hc = (...args: string[]) => {
  const p = Bun.spawnSync([HC, ...args], { env: hcEnv });
  return JSON.parse(p.stdout.toString().trim().split("\n").pop() || "{}");
};
const report = (fields: string) => `printf '\\033]7501;${fields}\\033\\\\'`;
const b64 = (s: string) => Buffer.from(s).toString("base64");

// SHOTS=<folder>: pictures of the list and of a chat of a herdr agent, in the screen that the test bridge serves.
async function shots(base: string, dir: string) {
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch({ timeout: 30_000 });
  try {
    const page = await browser.newPage({ viewport: { width: 420, height: 860 }, deviceScaleFactor: 2 });
    // The first start of the app is done.
    await page.addInitScript(() => (localStorage.setItem("onboarded", "on"), localStorage.setItem("welcomed", "1")));
    await page.goto(base, { waitUntil: "networkidle", timeout: 30_000 });
    await page.getByRole("tab", { name: /Done/ }).first().click({ timeout: 10_000 });
    await page.getByText("herdr").first().waitFor({ timeout: 15_000 });
    await page.screenshot({ path: join(dir, "herdr-list.png") });
    await page.getByRole("tab", { name: /Agents/ }).first().click();
    await page.getByText("work", { exact: true }).first().click({ timeout: 10_000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(dir, "herdr-chat.png") });
  } finally {
    await browser.close();
  }
}

let bridge: ReturnType<typeof Bun.spawn> | undefined;
try {
  hc("run", "--bg", "--name", "ask", "sh", "-c", `${report(`state=blocked:app=test:kind=permission:title=${b64("Allow rm")}:msg=${b64("Delete the file?")}`)}; sleep 600`);
  hc("run", "--bg", "--name", "work", "sh", "-c", `${report("state=idle:app=codex")}; read x; echo "got $x"; ${report("state=working:app=codex")}; sleep 600`);
  hc("run", "--bg", "--name", "quiet", "sh", "-c", "echo no state; sleep 600");
  // A stand-in for a Claude Code session in a terminal: `claude agents` lists the pid of this terminal.
  hc("run", "--bg", "--name", "cc", "sh", "-c", `${report("state=idle:app=claude-code")}; sleep 600`);
  await Bun.sleep(1000);
  const ccPid = hc("get", "cc").pid;
  assert(ccPid, "herdr-core runs the terminals");
  const session = "0b5e0c1d-0000-4000-8000-000000000001";
  writeFileSync(join(bin, "agents.json"), JSON.stringify([{ id: session.slice(0, 8), sessionId: session, cwd: home, kind: "interactive", pid: ccPid, status: "idle", name: "cc session" }]));
  writeFileSync(join(bin, "claude"), `#!/bin/sh\ncase "$1" in\n  agents) cat ${JSON.stringify(join(bin, "agents.json"))} ;;\n  --version) echo "2.1.332 (Claude Code)" ;;\n  *) exit 1 ;;\nesac\n`, { mode: 0o755 });

  const socket = join(state, "herdr-core", "e2e", "e2e.sock");
  mkdirSync(join(home, ".config", `yonder-${PORT}`), { recursive: true });
  writeFileSync(join(home, ".config", `yonder-${PORT}`, "phone.json"), JSON.stringify({ onboarded: "on" }));
  bridge = Bun.spawn(["bun", join(import.meta.dir, "main.ts")], {
    env: { ...process.env, HOME: home, YONDER_PORT: String(PORT), PATH: `${bin}:${process.env.PATH}`, HC_SOCKET: socket },
    stdout: "ignore",
    stderr: Bun.file(join(home, "bridge.log")),
  });
  const BASE = `http://127.0.0.1:${PORT}`;
  for (let i = 0; i < 150 && !(await fetch(`${BASE}/mcp`).then(() => true, () => false)); i++) await Bun.sleep(100);
  const client = new Client({ name: "yonder-herdr-e2e", version: "0.1.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`)));
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const res: any = await client.callTool({ name, arguments: args });
    const text = res.content?.[0]?.text ?? "";
    if (res.isError) throw new Error(text);
    return JSON.parse(text);
  };
  type Row = { num: number; id: string; name: string; status: string; kind?: string };
  const rows = async (): Promise<Row[]> => (await call("list_workers", { limit: 50 })).list ?? [];
  let all: Row[] = [];
  for (let i = 0; i < 50 && all.filter((w) => w.kind === "herdr").length < 3; i++) (await Bun.sleep(200), (all = await rows()));
  const herdr = all.filter((w) => w.kind === "herdr");
  console.log(herdr.map((w) => `${w.num} ${w.name} ${w.status}`).join("\n"));
  assert(herdr.length === 3, "the three terminals that report a state show as herdr agents");
  assert(!all.some((w) => w.name === "quiet"), "a terminal with no state does not show");
  assert(herdr.find((w) => w.name === "ask")?.status === "waiting", "a blocked program waits for the user");
  const cs = herdr.find((w) => w.name === "cc session");
  assert(cs && !all.some((w) => w.name === "cc") && !all.some((w) => w.kind === "terminal"), "a Claude Code session in herdr-core shows once, as herdr");

  const ask = herdr.find((w) => w.name === "ask")!;
  const refused = await call("message_worker", { worker: String(ask.num), message: "yes" }).then(() => "", (e) => (e as Error).message);
  assert(/waits for an answer/.test(refused) && /Delete the file/.test(refused), "a message to a blocked agent is refused with its question");
  const work = herdr.find((w) => w.name === "work")!;
  await call("message_worker", { worker: String(work.num), message: "hello from yonder" });
  const screen = Bun.spawnSync([HC, "read", "work"], { env: hcEnv }).stdout.toString();
  assert(screen.includes("got hello from yonder"), "a message goes into the real terminal");
  // The screen sends with the ID of the agent and reads its chat from /conversation.
  await call("message_worker", { worker: work.id, message: "second" });
  const chat = await fetch(`${BASE}/conversation?worker=${work.id}`).then((r) => r.json());
  assert(Array.isArray(chat) && chat.length === 1 && chat[0].text.includes("got hello from yonder"), "the chat of the screen is the screen of the terminal");
  if (process.env.SHOTS) await shots(BASE, process.env.SHOTS);
  const got = await call("get_worker", { worker: String(work.num) });
  assert(JSON.stringify(got).includes("got hello from yonder"), "get_worker reads the screen of the terminal");
  let after: Row | undefined;
  for (let i = 0; i < 20 && after?.status !== "running"; i++) (await Bun.sleep(200), (after = (await rows()).find((w) => w.num === work.num)));
  assert(after?.status === "running", "the state follows the reports of the program");
  const closeRefused = await call("close_worker", { worker: String(ask.num) }).then(() => "", (e) => (e as Error).message);
  assert(/herdr/.test(closeRefused), "Yonder does not close a program that herdr-core owns");
  console.log("herdr-core e2e: all checks pass");
} finally {
  bridge?.kill();
  await bridge?.exited;
  Bun.spawnSync([HC, "server", "stop"], { env: hcEnv });
  rmSync(home, { recursive: true, force: true });
  rmSync(state, { recursive: true, force: true });
}
process.exit(0);
