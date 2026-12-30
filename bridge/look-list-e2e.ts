// The end-to-end check of a theme that carries its own pages (docs/wiki/screens.md): `bun bridge/look-list-e2e.ts`. It
// needs the network (relay.yonder.so) and Chrome for Testing, so GitHub does not run it. It uses no credits: a test
// bridge with fake data, two themes that show the same page two ways, and a phone page in headless Chrome that pairs
// through the relay. It does not touch the bridge on port 7787 or ~/.config/yonder.
//
// The two ways: "Look before" names an installed screen in its tab, so the screen is a theme of the Look list as well;
// "Look after" carries the same page in its own folder, so the list shows one entry and not two.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { CHROME, closeChrome } from "./test-chrome";

const WT = resolve(import.meta.dir, "..");
const TMP = mkdtempSync(join(tmpdir(), "yonder-look-list-e2e-"));
const SHOTS = process.env.SHOTS ?? join(TMP, "shots");
mkdirSync(SHOTS, { recursive: true });
const free = () => {
  const s = Bun.serve({ port: 0, fetch: () => new Response() });
  const p = s.port;
  s.stop(true);
  return p;
};
const HOME = join(TMP, "home");
const PORT = free();
const CONFIG = join(HOME, ".config", `yonder-${PORT}`);
mkdirSync(CONFIG, { recursive: true });
const MARK = crypto.randomUUID();
process.env.YONDER_RELAY_MARK = MARK; // Before relay.ts loads.
process.env.YONDER_PORT = String(PORT); // relay.ts takes the mark only with a test port.

writeFileSync(join(CONFIG, "state.json"), JSON.stringify({ workers: [] }));
writeFileSync(join(CONFIG, "config.json"), JSON.stringify({}));
writeFileSync(join(CONFIG, "phone.json"), JSON.stringify({ ui: "lookafter" }));

const THEMES = join(CONFIG, "themes");
const page = `<!doctype html><meta charset="utf-8"><body style="font:16px system-ui;padding:24px"><h1>The same page</h1>
<script>yonder.ready();</script></body>`;

// Before: the tab names an installed screen, so the screen is a theme of its own in the Look list.
mkdirSync(join(THEMES, "lookbefore"), { recursive: true });
writeFileSync(join(THEMES, "lookbefore", "theme.json"), JSON.stringify({ name: "Look before", about: "A tab that names an installed screen.", tabs: [{ id: "inbox", screen: "lookbefore-page", title: "Inbox" }] }));
mkdirSync(join(THEMES, "lookbefore-page"), { recursive: true });
writeFileSync(join(THEMES, "lookbefore-page", "theme.json"), JSON.stringify({ name: "Look before page", kind: "screen" }));
writeFileSync(join(THEMES, "lookbefore-page", "index.html"), page);

// After: the same page lives in the theme, and the tab names it with `page`.
mkdirSync(join(THEMES, "lookafter"), { recursive: true });
writeFileSync(join(THEMES, "lookafter", "theme.json"), JSON.stringify({ name: "Look after", kind: "style", about: "A tab that shows the page its theme carries.", pages: ["inbox"], tabs: [{ id: "inbox", page: "inbox", title: "Inbox" }] }));
writeFileSync(join(THEMES, "lookafter", "inbox.html"), page);

const chromePort = free();
const chrome = Bun.spawn([CHROME, "--headless=new", "--no-sandbox", "--disable-gpu", `--remote-debugging-port=${chromePort}`, `--user-data-dir=${join(TMP, "chrome")}`, "--use-mock-keychain", "--password-store=basic", "--no-first-run", "--no-default-browser-check", "about:blank"], { stdout: "ignore", stderr: "ignore" });
const env = { ...process.env, HOME, YONDER_PORT: String(PORT), YONDER_RELAY_MARK: MARK };
const bridge = Bun.spawn(["bun", join(WT, "bridge/main.ts")], { env, stdout: "ignore", stderr: Bun.file(join(TMP, "bridge.log")) });
const vitePort = free();
const vite = Bun.spawn(["bun", "x", "vite", "--port", String(vitePort), "--strictPort"], { cwd: WT, stdout: "ignore", stderr: "ignore" });

const procs = [chrome, bridge, vite];
try {
  for (let i = 0; i < 100; i++) {
    const up = await Promise.all([fetch(`http://127.0.0.1:${PORT}/status`).then(() => true, () => false), fetch(`http://127.0.0.1:${vitePort}/`).then(() => true, () => false), fetch(`http://127.0.0.1:${chromePort}/json/version`).then(() => true, () => false)]);
    if (up.every(Boolean)) break;
    await Bun.sleep(200);
  }
  // The bridge makes a version of the two themes from their folders.
  for (let i = 0; i < 100; i++) {
    const list = await fetch(`http://127.0.0.1:${PORT}/ui`).then((r) => r.json()).catch(() => ({ screens: [] }));
    const names = (list.screens ?? []).map((s: { name: string }) => s.name);
    if (names.includes("lookbefore") && names.includes("lookbefore-page") && names.includes("lookafter")) break;
    await Bun.sleep(200);
  }
  const list = await fetch(`http://127.0.0.1:${PORT}/ui`).then((r) => r.json());
  const names = (list.screens ?? []).map((s: { name: string }) => s.name);
  console.log(`screens: ${JSON.stringify(names)}`);
  if (!names.includes("lookbefore-page")) throw new Error("FAIL: the screen that a style names is not a theme of its own");
  if (names.includes("lookafter-page") || names.includes("page")) throw new Error("FAIL: the page of a style became a theme");

  const { connectRelay } = await import(join(WT, "bridge/relay.ts"));
  const relay = connectRelay("wss://relay.yonder.so", CONFIG, process.env.APNS_TEAM_ID ?? "", (req: Request) => {
    const u = new URL(req.url);
    u.port = String(PORT);
    return fetch(new Request(u, req));
  });
  const { link } = await relay.pair();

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
  const evalPage = async (expression: string) => {
    const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`page: ${JSON.stringify(r.exceptionDetails).slice(0, 400)}`);
    return r.result.value;
  };
  const until = async (check: string, what: string, ms = 40_000) => {
    for (const t = Date.now(); Date.now() - t < ms; await Bun.sleep(250)) if (await evalPage(check).catch(() => false)) return console.log(`ok: ${what}`);
    const { data } = await cdp("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(SHOTS, "failed.png"), Buffer.from(data, "base64"));
    throw new Error(`FAIL: timed out: ${what} (the screen: ${join(SHOTS, "failed.png")})`);
  };
  const shot = async (name: string) => {
    await Bun.sleep(700);
    const { data } = await cdp("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(SHOTS, name), Buffer.from(data, "base64"));
    console.log(`shot: ${join(SHOTS, name)}`);
  };

  await cdp("Page.enable");
  await cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
  await cdp("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148" });
  await cdp("Emulation.setDeviceMetricsOverride", { width: 402, height: 812, deviceScaleFactor: 3, mobile: true });
  await cdp("Emulation.setSafeAreaInsetsOverride", { insets: { top: 62, bottom: 34 } });
  await cdp("Page.navigate", { url: `http://localhost:${vitePort}/` });
  await until("document.readyState === 'complete'", "the page loads");
  await evalPage(`(async () => { const L = await import('/src/link.ts'); await L.savePairing(await L.pair(${JSON.stringify(link)}, 'iPhone')); localStorage.setItem('theme', 'light'); return true })()`);
  await cdp("Page.reload");
  await until("document.readyState === 'complete' && !!document.querySelector('[role=tab]')", "the paired app shows");
  const frame = `document.querySelector("iframe.page-tab")?.srcdoc ?? ""`;
  await until(`(${frame}).includes("The same page")`, "the tab shows the page that the style carries");
  await shot("the-tab.png");
  // A change of the page shows in the open tab.
  writeFileSync(join(THEMES, "lookafter", "inbox.html"), page.replace("The same page", "A new version"));
  await until(`(${frame}).includes("A new version")`, "a new version of the page shows in the open tab");
  // The Look list of Settings: it shows the styles of the phone, and a page only when it is a theme of its own.
  await until(`(() => { const b = document.querySelector('button[aria-label="Settings"]'); return b && (b.click(), true); })()`, "Settings opens");
  // The list is under Appearance: its row is a span in the sheet.
  await until(`(() => { const els = [...document.querySelectorAll('*')].filter((e) => e.textContent.trim() === 'Appearance'); const row = els[els.length - 1]; return row && (row.click(), true); })()`, "the Appearance list opens");
  await until("document.body.innerText.includes('Look after')", "the list shows the style that carries its page");
  const listed = await evalPage(`(() => { const t = document.body.innerText; return { after: t.includes("Look after"), before: t.includes("Look before"), beforePage: t.includes("Look before page"), twice: (t.match(/Look after/g) || []).length > 1 }; })()`);
  console.log(`ok: the list shows ${JSON.stringify(listed)}`);
  if (!listed.after || !listed.before) throw new Error("FAIL: the two styles are not in the list");
  if (!listed.beforePage) throw new Error("FAIL: the page of the old shape is not a theme of its own, so the check proves nothing");
  await evalPage(`(() => { const h = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && e.textContent.includes('Look after')); h?.scrollIntoView({ block: 'center' }); return true; })()`);
  await shot("look-list-phone.png");
  console.log(`shots: ${SHOTS}`);
} finally {
  await closeChrome(chrome, join(TMP, "chrome"));
  for (const p of procs) p.kill();
  if (!process.env.KEEP) rmSync(join(TMP, "home"), { recursive: true, force: true });
}
// The socket of the relay keeps the process alive.
process.exit(0);
