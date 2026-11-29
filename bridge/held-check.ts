// Check the held start (hold in main.ts): `bun run check-held`. It uses no network and no credits. A start on a
// signed-out profile keeps the task and its message, a restart keeps them, and the end of the sign-in on the card sends it.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync, copyFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const APP = join(import.meta.dir, "..");
const ok = (c: unknown, what: string) => { if (!c) throw new Error(`FAIL: ${what}`); console.log(`ok: ${what}`); };
const free = Bun.serve({ port: 0, fetch: () => new Response() }); const PORT = free.port; free.stop();
const BASE = `http://127.0.0.1:${PORT}`;
const home = realpathSync(mkdtempSync(join(tmpdir(), "yonder-held-")));
const bin = join(home, "bin"); const project = join(home, "project"); const log = join(home, "fake.log");
mkdirSync(bin); mkdirSync(project); writeFileSync(log, "");
copyFileSync(join(import.meta.dir, "fixtures/fake-claude.sh"), join(bin, "claude")); Bun.spawnSync(["chmod", "+x", join(bin, "claude")]);
const config = join(home, `.config/yonder-${PORT}`); mkdirSync(config, { recursive: true });
writeFileSync(join(config, "config.json"), JSON.stringify({ profiles: [{ id: "work", name: "Work", cli: "claude", own: true }], summaries: false }));
const { CLAUDE_CONFIG_DIR, ...rest } = process.env;
const start = () => Bun.spawn(["bun", join(APP, "bridge/main.ts")], { cwd: APP, env: { ...rest, HOME: home, YONDER_PORT: String(PORT), PATH: `${bin}:${process.env.PATH}`, FAKE_LOG: log }, stdout: "ignore", stderr: "ignore" });
let bridge = start();
let client: Client;
const connect = async () => {
  for (let i = 0; i < 150; i++) { if (await fetch(`${BASE}/mcp`).then(() => true, () => false)) break; await Bun.sleep(100); }
  client = new Client({ name: "held-check", version: "0.1.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`)));
};
const call = async (name: string, args: Record<string, unknown> = {}) => {
  const res = await client.callTool({ name, arguments: args });
  const text = (res.content as { text: string }[]).map((c) => c.text).join("");
  if (res.isError) throw new Error(`${name}: ${text}`);
  return JSON.parse(text);
};
const agent = async (num: number) => (await call("list_workers", { full: true })).find((w: { num: number }) => w.num === num);
try {
  await connect();
  await fetch(`${BASE}/summaries`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ on: false }) });
  const w = await call("start_worker", { project, task: "Say hello to the held check", name: "Held", cli: "Work" });
  ok(w.status === "waiting" && w.signIn === "claude:work" && w.queue?.[0]?.startsWith("Say hello"), `a start on a signed-out profile waits with its message (${w.status}, ${w.signIn}, ${JSON.stringify(w.queue)})`);
  ok(!readFileSync(log, "utf8").includes("--bg"), "no session started yet");
  // A restart of the bridge keeps the held agent.
  bridge.kill(); await bridge.exited; bridge = start(); await connect();
  const again = await agent(w.num);
  ok(again?.signIn === "claude:work" && again.queue?.length === 1, "the held agent and its message stay after a restart");
  let setup: any = {};
  for (let i = 0; i < 50 && !setup.url; i++) { setup = await fetch(`${BASE}/setup?profile=work`).then((r) => r.json()); if (!setup.url) await Bun.sleep(100); }
  ok(setup.url?.startsWith("https://claude.com/cai/oauth/authorize"), "the card of the profile has the sign-in link");
  await fetch(`${BASE}/setup?profile=work`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: "abc#def" }) });
  let sent = false;
  for (let i = 0; i < 60 && !sent; i++) { sent = readFileSync(log, "utf8").split("\n").some((l) => l.includes("--bg") && l.includes("Say hello")); if (!sent) await Bun.sleep(250); }
  ok(sent, "the end of the sign-in sends the held message to a new session");
  const after = await agent(w.num);
  ok(!after.signIn, "the agent no longer waits for the sign-in");
} finally {
  bridge.kill(); await bridge.exited;
  rmSync(home, { recursive: true, force: true });
}
