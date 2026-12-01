// The end-to-end check of the keyboard on the Mac: `bun bridge/keynav-e2e.ts`. It needs Chrome for Testing, so GitHub
// does not run it. It uses no credits: a test bridge with fake agents. The page of the Mac talks to 127.0.0.1:7787, so
// CDP sends each of those requests to the test bridge, and the bridge of the user gets none.
// It checks: a key of keybindings.json opens the Settings, ↑ and ↓ move the focus with a ring, Enter opens a section,
// Escape, ← and ⌘[ go back, ↓ goes past a switch, ↓ leaves the search of the Search tab, ↑ and ↓ move in an approval
// card and Enter answers it, and /settings writes a key to keybindings.json and takes it out of config.json.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { CHROME, closeChrome } from "./test-chrome";

const WT = resolve(import.meta.dir, "..");
const TMP = mkdtempSync(join(tmpdir(), "yonder-keynav-e2e-"));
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
// findKey in config.json, as an older version kept it: it still counts, and a change moves it to keybindings.json.
writeFileSync(join(CONFIG, "config.json"), JSON.stringify({ sumUp: false, textUp: false, findKey: "cmd+g" }));
writeFileSync(join(CONFIG, "keybindings.json"), JSON.stringify({ settingsKey: "cmd+k" }));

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
  const CODES: Record<string, [string, number]> = { ArrowDown: ["ArrowDown", 40], ArrowUp: ["ArrowUp", 38], ArrowLeft: ["ArrowLeft", 37], Enter: ["Enter", 13], Escape: ["Escape", 27], k: ["KeyK", 75], g: ["KeyG", 71], "[": ["BracketLeft", 219] };
  // A key, with ⌘ when `cmd` is set.
  const key = async (k: string, cmd = false) => {
    const [code, vk] = CODES[k];
    const base = { key: k, code, windowsVirtualKeyCode: vk, modifiers: cmd ? 4 : 0 };
    await cdp("Input.dispatchKeyEvent", { type: "keyDown", ...base, ...(k === "Enter" && { text: "\r" }) });
    await cdp("Input.dispatchKeyEvent", { type: "keyUp", ...base });
    await Bun.sleep(350);
  };
  const focused = "(() => { const a = document.activeElement; return (a?.getAttribute('aria-label') || a?.textContent || a?.tagName || '').trim(); })()";
  const title = "([...document.querySelectorAll('.page .page-title')].pop()?.textContent ?? '')";
  const ring = "(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2; })()";

  await cdp("Page.enable");
  await cdp("Fetch.enable", { patterns: [{ urlPattern: "http://127.0.0.1:7787/*" }] });
  await cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1100, height: 760, deviceScaleFactor: 2, mobile: false });
  await cdp("Page.navigate", { url: `http://localhost:${vitePort}/` });
  await until("document.readyState === 'complete'", "the page loads");
  await page("localStorage.setItem('welcomed', '1')");
  await cdp("Page.reload");
  await until("document.readyState === 'complete' && !!document.querySelector('.tablist [role=tab]')", "the list shows");
  await page(`[...document.querySelectorAll('.tablist [role=tab]')].find((t) => t.textContent.includes('Done')).click()`);
  await until("[...document.querySelectorAll('.worker.row')].filter((r) => /Hero copy|Price table/.test(r.textContent)).length === 2", "the two test agents show on the Done tab");
  await Bun.sleep(800);

  // The Settings: ⌘K of keybindings.json opens them, and ⌘S, the default, does not.
  await key("k", true);
  await until(`${title} === 'Settings'`, "⌘K of keybindings.json opens the Settings");
  await key("ArrowDown");
  assert((await page(focused)) === "Search the settings", "↓ goes to the search first");
  await key("ArrowDown");
  await key("ArrowDown");
  const first = await page(focused);
  assert(first && first !== "Search the settings" && (await page("document.activeElement.matches('.page .row.nav')")), `↓ goes on to the rows (${first})`);
  assert(await page(ring), "the focused row shows a ring");
  await shot("1-settings-focus.png");
  await key("ArrowUp");
  assert((await page("document.activeElement.matches('.page .row.nav.me')")), "↑ goes back to the row before");
  await key("ArrowDown");

  // Enter opens the section, and ↓ moves in it.
  await key("Enter");
  await until(`${title} !== 'Settings'`, `Enter opens the section ${first}`);
  await key("ArrowDown");
  assert(await page("document.activeElement.closest('.page') === [...document.querySelectorAll('.page')].pop()"), "↓ moves the focus into the section");
  await shot("2-section-focus.png");
  await key("Escape");
  await until(`${title} === 'Settings'`, "Escape goes back to the list of the sections");
  await until("document.activeElement?.textContent.includes('Runtimes')", "the focus goes back to the row that opened the section");
  await key("Enter");
  await until(`${title} !== 'Settings'`, "Enter opens a section again");
  await key("ArrowLeft");
  await until(`${title} === 'Settings'`, "← goes back to the list of the sections");

  // ⌘[ goes back too, and Escape on the list closes the Settings.
  await page(`[...document.querySelectorAll('.page .row.nav')].find((b) => b.textContent.includes('General')).click()`);
  await until(`${title} === 'General'`, "General opens");
  await key("[", true);
  await until(`${title} === 'Settings'`, "⌘[ goes back to the list of the sections");

  // A switch passes ↓ on: it took each key before.
  await page(`[...document.querySelectorAll('.page .row.nav')].find((b) => b.textContent.includes('Appearance')).click()`);
  await until(`${title} === 'Appearance' && !!document.querySelector('.page [role=switch]')`, "Appearance shows its switch");
  await page("document.querySelector('.page [role=switch]').focus()");
  await key("ArrowDown");
  assert(await page("document.activeElement.getAttribute('role') !== 'switch' && !!document.activeElement.closest('.page')"), `↓ on a switch moves the focus on (${await page(focused)})`);
  // Agent names, the row over the switch, is a menu button.
  await key("ArrowUp");
  await key("ArrowUp");
  assert((await page(focused)) === "Numbers", `the menu button is over the switch (${await page(focused)})`);
  await key("ArrowUp");
  assert((await page(focused)) !== "Numbers" && !(await page("!!document.querySelector('[role=listbox]:not([data-closed])')")), `↑ on a menu button moves on and does not open the menu (${await page(focused)})`);
  await page("[...document.querySelectorAll('.page [aria-haspopup=listbox]')].find((b) => b.textContent.includes('Numbers')).focus()");
  await key("Enter");
  await until("!!document.querySelector('[role=listbox]:not([data-closed])')", "Enter opens the menu");
  await key("Escape");
  await until("!document.querySelector('[role=listbox]:not([data-closed])')", "Escape closes the menu, and the page stays");
  assert(await page(`${title} === 'Appearance'`), "the section is still open");
  await key("Escape");
  await key("Escape");
  await until("!document.querySelector('.page')", "Escape on the list closes the Settings");

  // findKey of config.json (an older version) still counts: ⌘G opens the search of the Search tab. ↓ leaves the search.
  await key("g", true);
  await until("document.activeElement?.matches('.tools input')", "⌘G of config.json selects the search");
  await page(`(() => { const i = document.activeElement; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'Price'); i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await until("document.querySelectorAll('.panel:not([hidden]) .worker.row').length === 1", "the search finds Price table");
  await key("ArrowDown");
  assert(await page("document.activeElement.matches('.worker.row') && document.activeElement.textContent.includes('Price table')"), "↓ in the search goes to the first row");

  // An approval card: ↓ moves between the choices and Enter answers.
  const agent = new Client({ name: "fake-agent", version: "0.1.0" });
  await agent.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${PORT}/mcp?worker=w1`)));
  const asked = agent.callTool({ name: "ask_user", arguments: { kind: "choice", title: "Which plan?", text: "Agent 1 sets the price table.", choices: ["Free", "Pro", "Team"] } }, undefined, { timeout: 120_000 });
  await until("document.querySelectorAll('.approval .approval-yes').length === 3", "the approval card shows three choices");
  await until("!!document.activeElement?.closest('.approval')", "the card takes the focus");
  const start = await page(focused);
  await key("ArrowDown");
  if (start !== "Free") await key("ArrowDown");
  assert((await page(focused)) === "Pro", `↓ in the card goes to the next choice (it started on ${start})`);
  assert(await page(ring), "the focused choice shows a ring");
  await shot("3-approval.png");
  await key("Enter");
  const got = JSON.parse(((await asked).content as { text: string }[]).map((c) => c.text).join(""));
  assert(got.choice === "Pro", `Enter answers with the focused choice (${JSON.stringify(got)})`);

  // The Canvas tab: ↓ leaves the search, moves through the apps, and Enter opens one. The grid too.
  for (const title of ["Weather", "Forecast"]) await agent.callTool({ name: "show_app", arguments: { title, html: `<h1>${title}</h1>` } });
  await page(`[...document.querySelectorAll('.tablist [role=tab]')].find((t) => /canvas/i.test(t.textContent)).click()`);
  await until("document.querySelectorAll('.app-row[data-id^=\"page/\"]').length === 2", "the Canvas tab shows the two apps");
  await page("document.querySelector('.add-site input').focus()");
  await key("ArrowDown");
  assert(await page("document.activeElement.matches('.list.apps > .row')"), "↓ in the search of the Canvas goes to the first app");
  const firstApp = await page("document.activeElement.dataset.id");
  await key("ArrowDown");
  assert((await page("document.activeElement.dataset.id")) !== firstApp && (await page("document.activeElement.matches('.list.apps > .row')")), "↓ goes to the next app");
  for (let i = 0; i < 10 && !(await page("document.activeElement.dataset.id?.startsWith('page/')")); i++) await key("ArrowDown");
  await shot("4-canvas-focus.png");
  await key("Enter");
  await until("!!document.querySelector('iframe')", "Enter opens the focused app");
  await page("localStorage.setItem('appsView', 'grid')");
  await cdp("Page.reload");
  await until("(() => { [...document.querySelectorAll('.tablist [role=tab]')].find((t) => /canvas/i.test(t.textContent))?.click(); return document.querySelectorAll('.app-tile').length >= 2; })()", "the Canvas tab shows the grid");
  await page("document.querySelector('.add-site input').focus()");
  await key("ArrowDown");
  await key("ArrowDown");
  assert(await page("document.activeElement.matches('.app-grid > .app-tile')"), "↓ moves through the tiles of the grid");
  assert(await page(ring), "the focused tile shows a ring");
  await shot("5-grid-focus.png");

  // /settings writes a key to keybindings.json and takes it out of config.json.
  const r = await fetch(`http://127.0.0.1:${PORT}/settings`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: "findKey", value: "cmd+j" }) });
  assert(r.ok, "/settings takes a key");
  const kb = JSON.parse(readFileSync(join(CONFIG, "keybindings.json"), "utf8"));
  const cfg = JSON.parse(readFileSync(join(CONFIG, "config.json"), "utf8"));
  assert(kb.findKey === "cmd+j" && kb.settingsKey === "cmd+k" && !("findKey" in cfg), "the key moves to keybindings.json and leaves config.json");
  const values = (await (await fetch(`http://127.0.0.1:${PORT}/settings`)).json()).values;
  assert(values.findKey === "cmd+j" && values.backKey === "cmd+left,cmd+[", "GET gives the key of keybindings.json and the default of keys.json");
  // A file that is not valid JSON gives the defaults, and a change does not write over it.
  writeFileSync(join(CONFIG, "keybindings.json"), "{ broken");
  const bad = (await (await fetch(`http://127.0.0.1:${PORT}/settings`)).json()).values;
  assert(bad.settingsKey === "cmd+s", "a broken keybindings.json gives the defaults");
  await fetch(`http://127.0.0.1:${PORT}/settings`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: "findKey", value: "cmd+f" }) }).catch(() => {});
  assert(readFileSync(join(CONFIG, "keybindings.json"), "utf8") === "{ broken", "a change does not write over a broken keybindings.json");
  writeFileSync(join(CONFIG, "keybindings.json"), "null");
  const empty = await fetch(`http://127.0.0.1:${PORT}/settings`);
  assert(empty.ok && (await empty.json()).values.settingsKey === "cmd+s", "a keybindings.json of null gives the defaults");
  // The Keys page shows only in the Mac app, so a stub of Tauri makes the page think it runs there.
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source: "window.__TAURI_INTERNALS__ = { invoke: () => Promise.reject(new Error('stub')), transformCallback: () => 0, unregisterCallback: () => {}, convertFileSrc: (p) => p, metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main', windowLabel: 'main' } } }; window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };" });
  writeFileSync(join(CONFIG, "keybindings.json"), "{}");
  await cdp("Page.reload");
  await until("!!document.querySelector('.tablist [role=tab]')", "the page loads as the Mac app");
  await key("ArrowDown");
  await page("document.body.focus()");
  await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "s", code: "KeyS", windowsVirtualKeyCode: 83, modifiers: 4 });
  await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "s", code: "KeyS", windowsVirtualKeyCode: 83, modifiers: 4 });
  await until(`${title} === 'Settings'`, "⌘S opens the Settings");
  await page(`[...document.querySelectorAll('.page .row.nav')].find((b) => b.textContent.trim() === 'Keys').click()`);
  await until(`${title} === 'Keys'`, "Keys opens");
  const keyRows = await page("[...document.querySelectorAll('.page .page .row')].map((r) => r.textContent).join(' | ')");
  assert(keyRows.includes("Back⌘← or ⌘[") && keyRows.includes("Back from a pageEsc or ←") && keyRows.includes("Move↑ ↓"), `the Keys page lists the shortcuts and the fixed keys (${keyRows.slice(0, 160)}…)`);
  await page("[...document.querySelectorAll('.page .page .row')].find((r) => r.textContent.startsWith('Move')).scrollIntoView({ block: 'center' })");
  await shot("6-keys.png");
  await agent.close();
  console.log(`\nAll checks passed. The shots: ${SHOTS}`);
} finally {
  clearTimeout(deadline);
  await closeChrome(chrome, join(TMP, "chrome"));
  for (const p of procs) p.kill();
  if (!process.env.KEEP) rmSync(join(TMP, "home"), { recursive: true, force: true });
}
process.exit(0);
