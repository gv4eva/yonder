// The end-to-end check that the chat of a new agent opens after the send (Open new agents): `bun bridge/new-agent-e2e.ts`.
// The page fakes the start, so it uses no credits: the row shows first with the short ID "new99", then with its session
// ID and no startId, as the other CLIs give it. It needs the network (relay.yonder.so) and Chrome, so GitHub does not
// run it. Only the Mac page: the phone page calls the bridge through the relay, which the fake of fetch does not reach.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { CHROME, closeChrome } from "./test-chrome";

const WT = resolve(import.meta.dir, "..");
const TMP = mkdtempSync(join(tmpdir(), "yonder-stay-"));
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
const PROJECT = join(TMP, "shop");
mkdirSync(CONFIG, { recursive: true });
mkdirSync(PROJECT, { recursive: true });
const MARK = crypto.randomUUID();
process.env.YONDER_RELAY_MARK = MARK; // Before relay.ts loads.
process.env.YONDER_PORT = String(PORT); // relay.ts takes the mark only with a test port.
// Agent 3 is saved already. Agents 1 and 2 are on the Done tab, and agent 4 waits on the user.
const now = Date.now();
const agent = (num: number, name: string, status: string, more = {}) => ({ id: `w${num}`, num, sessionId: `00000000-0000-4000-8000-00000000000${num}`, name, project: "shop", path: PROJECT, task: name, status, activity: "", result: "Done.", unread: false, startedAt: now - num * 600_000, updatedAt: now - num * 60_000, ...more });
writeFileSync(
  join(CONFIG, "state.json"),
  JSON.stringify({ workers: [agent(1, "Fix the cart badge", "done"), agent(2, "Add Apple Pay", "done"), agent(3, "Try a new mega menu", "done", { saved: true }), agent(4, "Pick a payment token", "waiting")] }),
);
writeFileSync(join(CONFIG, "config.json"), JSON.stringify({ sumUp: false }));

const chromePort = free();
const chrome = Bun.spawn([CHROME, "--headless=new", `--remote-debugging-port=${chromePort}`, `--user-data-dir=${join(TMP, "chrome")}`, "--no-first-run", "--no-default-browser-check", "--use-mock-keychain", "--password-store=basic", "about:blank"], { stdout: "ignore", stderr: "ignore" });
const bridge = Bun.spawn(["bun", join(WT, "bridge/main.ts")], { env: { ...process.env, HOME, YONDER_PORT: String(PORT), YONDER_RELAY_MARK: MARK }, stdout: "ignore", stderr: Bun.file(join(TMP, "bridge.log")) });
// The Mac page reaches the bridge only from this port (ORIGINS in bridge/main.ts).
const vitePort = 1420;

// The vite of the Mac app, when it does not run already.
const vite = (await fetch(`http://localhost:${vitePort}/`).then(() => true, () => false)) ? undefined : Bun.spawn(["bunx", "vite", "--port", String(vitePort), "--strictPort"], { cwd: WT, stdout: "ignore", stderr: "ignore" });
const procs = [chrome, bridge, ...(vite ? [vite] : [])];
try {
  for (let i = 0; i < 300; i++) {
    const up = await Promise.all([fetch(`http://127.0.0.1:${PORT}/canvas`).then(() => true, () => false), fetch(`http://localhost:${vitePort}/`).then(() => true, () => false), fetch(`http://127.0.0.1:${chromePort}/json/version`).then(() => true, () => false)]);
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
  const client = new Client({ name: "new-agent-e2e", version: "0.1.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${PORT}/mcp`)));
  const workers = async () => {
    const r = await client.callTool({ name: "list_workers", arguments: { full: true } });
    const list = JSON.parse((r.content as { text: string }[]).map((c) => c.text).join("")) as { id: string; saved?: boolean }[];
    return Object.fromEntries(list.map((w) => [w.id, w]));
  };

  // One CDP connection to a page.
  const open = async () => {
    const t = (await (await fetch(`http://127.0.0.1:${chromePort}/json/new?about:blank`, { method: "PUT" })).json()) as { webSocketDebuggerUrl: string };
    const ws = new WebSocket(t.webSocketDebuggerUrl);
    await new Promise((r) => (ws.onopen = r));
    let id = 0;
    const waits = new Map<number, (d: any) => void>();
    const events: ((d: any) => void)[] = [];
    ws.onmessage = (m) => {
      const d = JSON.parse(String(m.data));
      if (d.id) waits.get(d.id)?.(d), waits.delete(d.id);
      else events.forEach((f) => f(d));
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
      for (let t = Date.now(); Date.now() - t < ms; await Bun.sleep(250)) if (await page(expression).catch(() => false)) return;
      await shot("failed.png");
      throw new Error(`FAIL: timed out: ${what}`);
    };
    const click = (selector: string, text = "") =>
      page(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.textContent.includes(${JSON.stringify(text)})); e?.click(); return !!e; })()`);
    // A right-click on the row of an agent opens its menu.
    const menu = async (name: string) => {
      const box = await page(`(() => { const r = [...document.querySelectorAll('.worker.row')].find((e) => e.textContent.includes(${JSON.stringify(name)})).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
      await cdp("Input.dispatchMouseEvent", { type: "mousePressed", x: box.x, y: box.y, button: "right", clickCount: 1 });
      await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", x: box.x, y: box.y, button: "right", clickCount: 1 });
      await until("!!document.querySelector('.menu .menu-item')", "the menu of a row opens");
    };
    const rows = `[...document.querySelectorAll('[role=tabpanel]:not([hidden]) .worker.row .name')].map((e) => e.textContent).join()`;
    await cdp("Page.enable");
    await cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
    return { cdp, page, shot, until, click, menu, rows, events };
  };


  const ID = "abc123";
  // The page fakes the start: start_worker answers after 2.5 s with the session ID, and list_workers shows the new row
  // as "new99" for the first 1.2 s, then as abc123.
  const fake = `(() => {
    const real = window.fetch.bind(window);
    const R = window.Response;
    const row = (base, id) => ({ ...base, id, num: 99, name: "Bigger cart badge", task: "Make the cart badge bigger", status: "running", activity: "Starting", saved: false, startedBy: undefined });
    const patch = (text) => text.split("\\n").map((line) => {
      const i = line.indexOf("{");
      if (i < 0 || !line.includes('"jsonrpc"')) return line;
      const msg = JSON.parse(line.slice(i));
      const c = msg.result?.content?.[0];
      if (!c) return line;
      const list = JSON.parse(c.text);
      if (!Array.isArray(list) || !list.length) return line;
      const t = Date.now() - window.__start;
      list.unshift(row(list[0], t < 1200 ? "new99" : "${ID}"));
      c.text = JSON.stringify(list);
      return line.slice(0, i) + JSON.stringify(msg);
    }).join("\\n");
    window.fetch = async (input, init) => {
      const body = typeof init?.body === "string" ? init.body : "";
      if (body.includes('"start_worker"')) {
        window.__start = Date.now();
        const id = JSON.parse(body).id;
        await new Promise((r) => setTimeout(r, 2500));
        return new R(JSON.stringify({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify({ id: "${ID}", num: 99 }) }] } }), { headers: { "content-type": "application/json" } });
      }
      const r = await real(input, init);
      if (!window.__start || !body.includes('"list_workers"')) return r;
      return new R(patch(await r.text()), { status: r.status, headers: r.headers });
    };
  })()`;
  const mac = await open();
  await mac.cdp("Page.addScriptToEvaluateOnNewDocument", { source: fake });
  await mac.cdp("Emulation.setDeviceMetricsOverride", { width: 1100, height: 760, deviceScaleFactor: 2, mobile: false });
  await mac.cdp("Fetch.enable", { patterns: [{ urlPattern: "http://127.0.0.1:7787/*" }] });
  mac.events.push((d) => d.method === "Fetch.requestPaused" && void mac.cdp("Fetch.continueRequest", { requestId: d.params.requestId, url: d.params.request.url.replace(":7787", `:${PORT}`) }).catch(() => {}));
  await mac.cdp("Page.navigate", { url: `http://localhost:${vitePort}/` });
  await mac.until("document.readyState === 'complete'", "the Mac page loads");
  for (const b of ["Continue without a phone", "Skip", "Later", "Skip", "Skip"]) await Bun.sleep(800), await mac.click("button", b);
  await mac.until(`${mac.rows}.includes('Fix the cart badge') || [...document.querySelectorAll('[role=tab]')].length >= 5`, "tabs");
  await mac.page(`(() => { const b = [...document.querySelectorAll('button[aria-label="New chat"]')].pop(); b.click(); return !!b })()`);
  await mac.until("!!document.querySelector('.sheet.fade textarea')", "the New agent view opens");
  await mac.page(`(() => { const t = document.querySelector('.sheet.fade textarea'); t.focus(); return true })()`);
  await mac.cdp("Input.insertText", { text: "Make the cart badge bigger" });
  await Bun.sleep(300);
  await mac.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  await mac.cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  const sent = Date.now();
  await mac.until("!!document.querySelector('.sheet:not(.fade) .prompt textarea')", "the chat of the new agent opens", 5000);
  console.log(`ok: the chat opens ${Date.now() - sent} ms after the send`);
  await mac.shot("1-new-open.png");
  const title = () => mac.page("document.querySelector('.sheet:not(.fade)')?.innerText.slice(0, 200) ?? ''");
  assert((await title()).includes("Bigger cart badge"), "the open chat is the new agent (short ID)");
  for (let i = 0; i < 10; i++, await Bun.sleep(500)) assert((await title()).includes("Bigger cart badge"), `the chat stays open through the change of the ID (${i})`);
  await mac.shot("2-after-id.png");
} finally {
  await closeChrome(chrome, join(TMP, "chrome"));
  for (const p of procs) p.kill();
}
process.exit(0);
