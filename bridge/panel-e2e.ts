// The end-to-end check of a panel of Claude Code in the app (/mcp): `bun bridge/panel-e2e.ts`. It needs the network
// (relay.yonder.so) and Chrome for Testing, so GitHub does not run it. It uses no credits: a stand-in `claude attach`
// draws the panel (fixtures/fake-panel.ts), and a phone page in headless Chrome pairs through the relay. The
// screenshots go to the shots folder that it prints.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { CHROME, closeChrome } from "./test-chrome";

const WT = resolve(import.meta.dir, "..");
const TMP = mkdtempSync(join(tmpdir(), "yonder-panel-e2e-"));
const SHOTS = join(TMP, "shots");
mkdirSync(SHOTS, { recursive: true });
const free = () => {
  const s = Bun.serve({ port: 0, fetch: () => new Response() });
  const p = s.port;
  s.stop(true);
  return p;
};
const assert = (ok: unknown, what: string) => {
  if (!ok) throw new Error(`FAIL: ${what}`);
  console.log(`ok: ${what}`);
};
const HOME = join(TMP, "home");
const PORT = free();
const CONFIG = join(HOME, ".config", `yonder-${PORT}`);
const PROJECT = join(TMP, "landing");
mkdirSync(CONFIG, { recursive: true });
mkdirSync(PROJECT, { recursive: true });
const MARK = crypto.randomUUID();
process.env.YONDER_RELAY_MARK = MARK; // Before relay.ts loads.
process.env.YONDER_PORT = String(PORT); // relay.ts takes the mark only with a test port.

// The stand-in `claude` writes each call into a log, lists no sessions, and draws the screen of the session for `attach`.
const BIN = join(TMP, "bin");
const CALLS = join(TMP, "claude-calls.log");
const KEYS = join(TMP, "keys.log");
mkdirSync(BIN);
writeFileSync(join(BIN, "claude"), `#!/bin/sh\necho "$*" >> '${CALLS}'\n[ "$1" = agents ] && echo '[]'\n[ "$1" = attach ] && exec bun '${join(WT, "bridge/fixtures/fake-panel.ts")}'\nexit 0\n`, { mode: 0o755 });
writeFileSync(KEYS, "");

const SESSION = "00000000-0000-4000-8000-000000000007";
const now = Date.now();
writeFileSync(
  join(CONFIG, "state.json"),
  JSON.stringify({ workers: [{ id: "w7", num: 7, sessionId: SESSION, name: "Landing hero", project: "landing", path: PROJECT, task: "Change the hero", status: "done", activity: "", result: "Done.", unread: false, startedAt: now, updatedAt: now }] }),
);
writeFileSync(join(CONFIG, "config.json"), JSON.stringify({ sumUp: false, textUp: false }));
// The session is live for the bridge: the roster of the daemon has it.
mkdirSync(join(HOME, ".claude", "daemon"), { recursive: true });
writeFileSync(join(HOME, ".claude", "daemon", "roster.json"), JSON.stringify({ workers: { [SESSION.slice(0, 8)]: {} } }));
const transcript = join(HOME, ".claude", "projects", PROJECT.replace(/[^a-zA-Z0-9]/g, "-"));
mkdirSync(transcript, { recursive: true });
const events = [
  { type: "user", timestamp: new Date(now - 60_000).toISOString(), message: { role: "user", content: "Make the hero say Talk to your agents." } },
  { type: "assistant", timestamp: new Date(now - 50_000).toISOString(), message: { role: "assistant", model: "claude-opus-5-5", stop_reason: "end_turn", content: [{ type: "text", text: "The hero now says **Talk to your agents**." }] } },
];
writeFileSync(join(transcript, `${SESSION}.jsonl`), events.map((e) => JSON.stringify({ ...e, sessionId: SESSION, cwd: PROJECT })).join("\n") + "\n");

const chromePort = free();
const chrome = Bun.spawn([CHROME, "--headless=new", `--remote-debugging-port=${chromePort}`, `--user-data-dir=${join(TMP, "chrome")}`, "--no-first-run", "--no-default-browser-check", "about:blank"], { stdout: "ignore", stderr: "ignore" });
const env = { ...process.env, HOME, PATH: `${BIN}:${process.env.PATH}`, YONDER_PORT: String(PORT), YONDER_RELAY_MARK: MARK, FAKE_KEYS: KEYS };
const bridge = Bun.spawn(["bun", join(WT, "bridge/main.ts")], { env, stdout: "ignore", stderr: Bun.file(join(TMP, "bridge.log")) });
const vitePort = free();
const vite = Bun.spawn(["bunx", "vite", "--port", String(vitePort), "--strictPort"], { cwd: WT, stdout: "ignore", stderr: "ignore" });

const procs = [chrome, bridge, vite];
try {
  for (let i = 0; i < 100; i++) {
    const up = await Promise.all([fetch(`http://127.0.0.1:${PORT}/settings`).then(() => true, () => false), fetch(`http://127.0.0.1:${vitePort}/`).then(() => true, () => false), fetch(`http://127.0.0.1:${chromePort}/json/version`).then(() => true, () => false)]);
    if (up.every(Boolean)) break;
    await Bun.sleep(200);
  }
  const { connectRelay } = await import(join(WT, "bridge/relay.ts"));
  const relay = connectRelay("wss://relay.yonder.so", CONFIG, process.env.APNS_TEAM_ID ?? "", (req: Request) => {
    const u = new URL(req.url);
    u.port = String(PORT);
    return fetch(new Request(u, req));
  });
  const { link } = await relay.pair();

  // CDP to the phone page.
  const targets = (await (await fetch(`http://127.0.0.1:${chromePort}/json/list`)).json()) as { type: string; webSocketDebuggerUrl: string }[];
  const ws = new WebSocket(targets.find((t) => t.type === "page")!.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const waits = new Map<number, (d: any) => void>();
  ws.onmessage = (m) => {
    const d = JSON.parse(String(m.data));
    if (d.id) waits.get(d.id)?.(d), waits.delete(d.id);
  };
  const cdp = (method: string, params: object = {}) =>
    new Promise<any>((resolve, reject) => {
      const n = ++id;
      waits.set(n, (d) => (d.error ? reject(new Error(`${method}: ${JSON.stringify(d.error)}`)) : resolve(d.result)));
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  const page = async (expression: string) => {
    const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`page: ${JSON.stringify(r.exceptionDetails).slice(0, 400)}`);
    return r.result.value;
  };
  const shot = async (name: string) => {
    await Bun.sleep(700);
    const { data } = await cdp("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(SHOTS, name), Buffer.from(data, "base64"));
    console.log(`shot: ${join(SHOTS, name)}`);
  };
  const until = async (expression: string, what: string, ms = 40_000) => {
    for (let t = Date.now(); Date.now() - t < ms; await Bun.sleep(250)) if (await page(expression).catch(() => false)) return console.log(`ok: ${what}`);
    await shot("failed.png");
    throw new Error(`FAIL: timed out: ${what} (the screen: ${join(SHOTS, "failed.png")})`);
  };
  const click = (selector: string, text = "") =>
    page(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.textContent.includes(${JSON.stringify(text)})); e?.click(); return !!e; })()`);
  const type = async (text: string) => {
    await page("document.querySelector('.convo-foot textarea').focus()");
    await cdp("Input.insertText", { text });
  };
  const press = async (key: string, code: number) => {
    for (const type of ["keyDown", "keyUp"]) await cdp("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode: code });
  };
  await cdp("Page.enable");
  await cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
  await cdp("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148" });
  await cdp("Emulation.setDeviceMetricsOverride", { width: 402, height: 874, deviceScaleFactor: 2, mobile: true });
  await cdp("Emulation.setSafeAreaInsetsOverride", { insets: { top: 62, bottom: 34 } });
  await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
  await cdp("Page.navigate", { url: `http://localhost:${vitePort}/` });
  await until("document.readyState === 'complete'", "the page loads");
  await page(`(async () => { const L = await import('/src/link.ts'); await L.savePairing(await L.pair(${JSON.stringify(link)}, 'iPhone')); localStorage.setItem('theme', 'light'); localStorage.setItem('convoView', 'chat'); return true })()`);
  await cdp("Page.reload");
  await until("document.readyState === 'complete' && !!document.querySelector('[role=tab]')", "the paired app shows");
  await Bun.sleep(1500);
  await click("[role=tab]", "Done");
  await until("[...document.querySelectorAll('.worker.row')].some((r) => r.textContent.includes('Landing hero'))", "agent 7 is on the Done tab");
  await click(".worker.row", "Landing hero");
  await until("document.querySelectorAll('.convo > li').length > 0", "the conversation shows");

  // /mcp opens the panel of the session as a card, and sends no message.
  const title = "document.querySelector('.session-panel .panel-title')?.textContent";
  const row = (text: string) => `[...document.querySelectorAll('.panel-list button')].find((b) => b.textContent.includes(${JSON.stringify(text)}))`;
  const keys = () => readFileSync(KEYS, "utf8").trim().split("\n");
  await type("/mcp");
  await until("[...document.querySelectorAll('.commands li')].some((l) => l.textContent.includes('mcp'))", "the list of commands has /mcp");
  await press("Enter", 13);
  await until(`${title} === 'MCP servers'`, "the card shows the panel of the session");
  assert(await page(`${row("claude.ai GitHub")}.classList.contains('on') && ${row("claude.ai GitHub")}.lastChild.textContent === '47 tools'`), "the chosen line is a pill, with its value at the right");
  assert(await page("[...document.querySelectorAll('.panel-keys button')].map((b) => b.textContent).join() === '↑,↓,View,Close'"), "each key of the panel is a button");
  assert(!(await page("[...document.querySelectorAll('.convo > .user')].some((u) => u.textContent.includes('/mcp'))")), "/mcp is not a sent message");
  await shot("mcp.png");

  // A tap on a line moves the choice of the session to it, and opens it.
  await page(`${row("plugin:stripe:stripe")}.click()`);
  await until(`${title} === 'plugin:stripe:stripe'`, "a tap on a server opens its page");
  assert(keys().slice(-2).join() === '"\\u001b[B","\\r"', "the tap went as Down, then Enter");
  await page(`${row("Reconnect")}.click()`);
  await until(`!!${row("connected again")}`, "a tap on Reconnect runs it, and the card shows the new status");
  await shot("mcp-server.png");
  await click(".panel-keys button", "Go back");
  await until(`${title} === 'MCP servers'`, "Go back shows the list again");
  await click(".panel-keys button", "Close");
  await until("!document.querySelector('.session-panel')", "Close closes the panel and the card");

  // A card that the user closes on the page of a server leaves no panel open in the session: Esc goes one time for each
  // level, and never to the prompt box, where it stops the agent.
  await type("/mcp");
  await press("Enter", 13);
  await until(`${title} === 'MCP servers'`, "the card opens again");
  await page(`${row("plugin:stripe:stripe")}.click()`);
  await until(`${title} === 'plugin:stripe:stripe'`, "the page of the server shows");
  const before = keys().length;
  await press("Escape", 27);
  await until("!document.querySelector('.session-panel')", "Escape closes the card");
  for (let i = 0; i < 40 && keys().length < before + 2; i++) await Bun.sleep(250);
  await Bun.sleep(1500);
  assert(keys().slice(before).join() === '"\\u001b","\\u001b"', "the session got Esc two times: the page of the server, then the list");
  assert(!keys().includes("ESC AT THE PROMPT"), "no Esc went to the prompt box");
  const calls = readFileSync(CALLS, "utf8").split("\n");
  assert(calls.filter((c) => c === `attach ${SESSION.slice(0, 8)}`).length === 2 && !calls.some((c) => c.startsWith("--bg")), "the bridge opened the live session two times, and started no turn");
} finally {
  await closeChrome(chrome, join(TMP, "chrome"));
  for (const p of procs) p.kill();
  if (!process.env.KEEP) rmSync(join(TMP, "home"), { recursive: true, force: true });
}
// The socket of the relay keeps the process alive.
process.exit(0);
