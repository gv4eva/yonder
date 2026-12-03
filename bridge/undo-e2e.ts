// The end-to-end check of ⌘Z on the Mac: `bun bridge/undo-e2e.ts`. It needs Chrome for Testing, so GitHub does not run
// it. It uses no credits: a test bridge with fake agents, and CDP sends each request of the page for 127.0.0.1:7787 to
// the test bridge. It checks: ⌘Z brings back an agent that ⌘↩ moved to the Closed tab, a focused text field keeps
// ⌘Z for its text, ⌘Z on the Canvas tab leaves agents alone, and ⌘Z with nothing to undo does nothing.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { CHROME, closeChrome } from "./test-chrome";

const WT = resolve(import.meta.dir, "..");
const TMP = mkdtempSync(join(tmpdir(), "yonder-undo-e2e-"));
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
const now = Date.now();
const workers = ["Hero copy", "Price table"].map((name, i) => ({ id: `w${i + 1}`, num: i + 1, sessionId: crypto.randomUUID(), name, project: "landing", path: PROJECT, task: name, status: "done", activity: "", result: "Done.", unread: false, startedAt: now, updatedAt: now - i * 1000 }));
writeFileSync(join(CONFIG, "state.json"), JSON.stringify({ workers }));
writeFileSync(join(CONFIG, "config.json"), JSON.stringify({ sumUp: false, textUp: false }));

const chromePort = free();
const chrome = Bun.spawn([CHROME, "--headless=new", `--remote-debugging-port=${chromePort}`, `--user-data-dir=${join(TMP, "chrome")}`, "--no-first-run", "--no-default-browser-check", "--disable-web-security", "about:blank"], { stdout: "ignore", stderr: "ignore" });
const env = { ...process.env, HOME, YONDER_PORT: String(PORT) };
const bridge = Bun.spawn(["bun", join(WT, "bridge/main.ts")], { env, stdout: "ignore", stderr: Bun.file(join(TMP, "bridge.log")) });
const vitePort = free();
const vite = Bun.spawn(["bunx", "vite", "--port", String(vitePort), "--strictPort"], { cwd: WT, stdout: "ignore", stderr: "ignore" });

const procs = [chrome, bridge, vite];
const deadline = setTimeout(() => (console.error("FAIL: the check took more than 3 minutes"), process.exit(1)), 180_000);
try {
  for (let i = 0; i < 100; i++) {
    const up = await Promise.all([fetch(`http://127.0.0.1:${PORT}/settings`).then(() => true, () => false), fetch(`http://127.0.0.1:${vitePort}/`).then(() => true, () => false), fetch(`http://127.0.0.1:${chromePort}/json/version`).then(() => true, () => false)]);
    if (up.every(Boolean)) break;
    await Bun.sleep(200);
  }
  const targets = (await (await fetch(`http://127.0.0.1:${chromePort}/json/list`)).json()) as { type: string; webSocketDebuggerUrl: string }[];
  const ws = new WebSocket(targets.find((t) => t.type === "page")!.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const waits = new Map<number, (d: any) => void>();
  const send = (method: string, params: object) => ws.send(JSON.stringify({ id: ++id, method, params }));
  ws.onmessage = (m) => {
    const d = JSON.parse(String(m.data));
    if (d.id) waits.get(d.id)?.(d), waits.delete(d.id);
    // Each request to the bridge of the user goes to the test bridge, with no Origin.
    if (d.method === "Fetch.requestPaused") {
      const { url, headers } = d.params.request;
      send("Fetch.continueRequest", {
        requestId: d.params.requestId,
        url: url.replace("127.0.0.1:7787", `127.0.0.1:${PORT}`),
        headers: Object.entries(headers as Record<string, string>).filter(([name]) => name.toLowerCase() !== "origin").map(([name, value]) => ({ name, value })),
      });
    }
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
  const until = async (expression: string, what: string, ms = 30_000) => {
    for (let t = Date.now(); Date.now() - t < ms; await Bun.sleep(200)) if (await page(expression).catch(() => false)) return console.log(`ok: ${what}`);
    const { data } = await cdp("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(SHOTS, "failed.png"), Buffer.from(data, "base64"));
    throw new Error(`FAIL: timed out: ${what} (the screen: ${join(SHOTS, "failed.png")})`);
  };
  const shot = async (name: string) => {
    await Bun.sleep(400);
    const { data } = await cdp("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(SHOTS, name), Buffer.from(data, "base64"));
    console.log(`shot: ${join(SHOTS, name)}`);
  };
  const CODES: Record<string, [string, number]> = { ArrowDown: ["ArrowDown", 40], ArrowUp: ["ArrowUp", 38], ArrowLeft: ["ArrowLeft", 37], Enter: ["Enter", 13], Escape: ["Escape", 27], z: ["KeyZ", 90] };
  // A key, with ⌘ when `cmd` is set.
  const key = async (k: string, cmd = false) => {
    const [code, vk] = CODES[k];
    const base = { key: k, code, windowsVirtualKeyCode: vk, modifiers: cmd ? 4 : 0 };
    await cdp("Input.dispatchKeyEvent", { type: "keyDown", ...base, ...(k === "Enter" && { text: "\r" }) });
    await cdp("Input.dispatchKeyEvent", { type: "keyUp", ...base });
    await Bun.sleep(350);
  };
  const row = (name: string) => `[...document.querySelectorAll('.panel:not([hidden]) .worker.row')].some((r) => r.textContent.includes('${name}'))`;
  const status = async (name: string) => {
    const r = (await voice.callTool({ name: "list_workers", arguments: {} })) as { content: { text: string }[] };
    return JSON.stringify(r.content).match(new RegExp(`${name}[^}]*?status[^a-z]+([a-z]+)`))?.[1];
  };

  await cdp("Page.enable");
  await cdp("Fetch.enable", { patterns: [{ urlPattern: "http://127.0.0.1:7787/*" }] });
  await cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1100, height: 760, deviceScaleFactor: 2, mobile: false });
  await cdp("Page.navigate", { url: `http://localhost:${vitePort}/` });
  await until("document.readyState === 'complete'", "the page loads");
  await page("localStorage.setItem('welcomed', '1')");
  await cdp("Page.reload");
  await until("!!document.querySelector('.tablist [role=tab]')", "the list shows");
  await page(`[...document.querySelectorAll('.tablist [role=tab]')].find((t) => t.textContent.includes('Done')).click()`);
  await until(`${row("Hero copy")} && ${row("Price table")}`, "the two test agents show on the Done tab");

  // ⌘↩ on the row of agent 1 closes it, as the check of the row does.
  const voice = new Client({ name: "voice", version: "0.1.0" });
  await voice.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${PORT}/mcp`)));
  await page(`[...document.querySelectorAll('.panel:not([hidden]) .worker.row')].find((r) => r.textContent.includes('Hero copy')).focus()`);
  await key("Enter", true);
  await until(`!${row("Hero copy")}`, "⌘↩ moves agent 1 off the Done tab");
  assert((await status("Hero copy")) === "closed", "agent 1 is closed on the bridge");
  await shot("1-closed.png");

  // A focused text field keeps ⌘Z for its own text, also when it is empty.
  for (const value of ["draft", ""]) {
    await page(`(() => { const i = document.createElement('input'); i.id = 'text'; i.value = '${value}'; document.body.append(i); i.focus(); })()`);
    await key("z", true);
    await Bun.sleep(800);
    assert((await status("Hero copy")) === "closed", `⌘Z in a text field with "${value}" undoes nothing`);
    await page("document.getElementById('text').remove()");
  }

  // The Canvas tab has no agents, so ⌘Z there leaves the close.
  await page(`[...document.querySelectorAll('.tablist [role=tab]')].find((t) => t.textContent.includes('Canvas')).click()`);
  await Bun.sleep(500);
  await page("document.activeElement?.blur()");
  await key("z", true);
  await Bun.sleep(800);
  assert((await status("Hero copy")) === "closed", "⌘Z on the Canvas tab leaves the close of an agent");
  await page(`[...document.querySelectorAll('.tablist [role=tab]')].find((t) => t.textContent.includes('Done')).click()`);
  await Bun.sleep(500);
  await page("document.activeElement?.blur()");

  // ⌘Z outside a text field takes the close back.
  await key("z", true);
  await until(row("Hero copy"), "⌘Z brings agent 1 back to the Done tab");
  assert((await status("Hero copy")) === "done", "agent 1 is done again on the bridge");
  await shot("2-undone.png");

  // Nothing to undo: ⌘Z shows no error.
  await key("z", true);
  await Bun.sleep(800);
  assert(!(await page("!!document.querySelector('.error, [role=alert]')")), "⌘Z with nothing to undo shows no error");
  await voice.close();
  console.log(`\nAll checks passed. The shots: ${SHOTS}`);
} finally {
  clearTimeout(deadline);
  await closeChrome(chrome, join(TMP, "chrome"));
  for (const p of procs) p.kill();
  if (!process.env.KEEP) rmSync(join(TMP, "home"), { recursive: true, force: true });
}
process.exit(0);
