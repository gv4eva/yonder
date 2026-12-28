// The end-to-end check of a page tab (docs/wiki/screens.md): `bun bridge/page-tabs-e2e.ts`. It needs the network
// (relay.yonder.so) and Chrome for Testing, so GitHub does not run it. It uses no credits: a test bridge with fake
// agents, a style whose first tab is a page, and a phone page in headless Chrome that pairs through the relay. It does
// not touch the bridge on port 7787 or ~/.config/yonder.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { CHROME, closeChrome } from "./test-chrome";

const WT = resolve(import.meta.dir, "..");
const TMP = mkdtempSync(join(tmpdir(), "yonder-page-tabs-e2e-"));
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

// Three agents: two open, one closed.
const now = Date.now();
const MICE = [
  [21, "Page tab", "yonder", "running"],
  [14, "Landing hero", "yonder-landing", "waiting"],
  [9, "October invoice", "time", "closed"],
] as const;
writeFileSync(
  join(CONFIG, "state.json"),
  JSON.stringify({
    workers: MICE.map(([num, name, project, status]) => {
      const path = join(TMP, project);
      mkdirSync(path, { recursive: true });
      return { id: `w${num}`, num, sessionId: `00000000-0000-4000-8000-0000000000${num}`, name, project, path, task: name, status, activity: status === "running" ? "Editing app.css" : "", result: "Done.", unread: false, startedAt: now, updatedAt: now - num * 60_000 };
    }),
  }),
);
writeFileSync(join(CONFIG, "config.json"), JSON.stringify({}));
writeFileSync(join(CONFIG, "phone.json"), JSON.stringify({ ui: "pagetest" }));

// The style: the first tab is a page, the second is the built-in Closed view.
const THEMES = join(CONFIG, "themes");
mkdirSync(join(THEMES, "pagetest"), { recursive: true });
writeFileSync(
  join(THEMES, "pagetest", "theme.json"),
  JSON.stringify({
    name: "Page test",
    tabs: [
      { id: "inbox", screen: "pagetest-page", title: "Inbox", icon: "layers" },
      { id: "closed", screen: "closed", title: "Archive" },
    ],
  }),
);
// The page: it reads its route and the snapshot, and sets a badge on its tab.
mkdirSync(join(THEMES, "pagetest-page"), { recursive: true });
writeFileSync(join(THEMES, "pagetest-page", "theme.json"), JSON.stringify({ name: "Page test page", kind: "screen" }));
writeFileSync(
  join(THEMES, "pagetest-page", "index.html"),
  `<!doctype html><meta charset="utf-8"><body style="font:16px system-ui;padding:24px"><div id="out">loading</div><script>
  const draw = (ctx) => { document.getElementById("out").textContent = yonder.route.id + " " + yonder.route.screen + " " + yonder.route.mode + " " + ((ctx.workers || []).length); };
  draw(yonder.context);
  yonder.tab.badge((yonder.context.workers || []).length);
  setTimeout(async () => { const ctx = await yonder.context.refresh(); draw(ctx); yonder.tab.badge((ctx.workers || []).length); }, 1500);
  yonder.ready();
  </script></body>`,
);

const chromePort = free();
const chrome = Bun.spawn([CHROME, "--headless=new", "--no-sandbox", "--disable-gpu", `--remote-debugging-port=${chromePort}`, `--user-data-dir=${join(TMP, "chrome")}`, "--use-mock-keychain", "--password-store=basic", "--no-first-run", "--no-default-browser-check", "about:blank"], { stdout: "ignore", stderr: "ignore" });
const env = { ...process.env, HOME, YONDER_PORT: String(PORT), YONDER_RELAY_MARK: MARK };
const bridge = Bun.spawn(["bun", join(WT, "bridge/main.ts")], { env, stdout: "ignore", stderr: Bun.file(join(TMP, "bridge.log")) });
const vitePort = free();
const vite = Bun.spawn(["bun", "x", "vite", "--port", String(vitePort), "--strictPort"], { cwd: WT, stdout: "ignore", stderr: "ignore" });

const procs = [chrome, bridge, vite];
try {
  for (let i = 0; i < 100; i++) {
    const up = await Promise.all([fetch(`http://127.0.0.1:${PORT}/settings`).then(() => true, () => false), fetch(`http://127.0.0.1:${vitePort}/`).then(() => true, () => false), fetch(`http://127.0.0.1:${chromePort}/json/version`).then(() => true, () => false)]);
    if (up.every(Boolean)) break;
    await Bun.sleep(200);
  }
  // The bridge builds the two themes from their folders.
  for (let i = 0; i < 100; i++) {
    const list = await fetch(`http://127.0.0.1:${PORT}/ui`).then((r) => r.json()).catch(() => ({ screens: [] }));
    if (list.screens?.some((s: { name: string }) => s.name === "pagetest") && list.screens?.some((s: { name: string }) => s.name === "pagetest-page")) break;
    await Bun.sleep(200);
  }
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
  const page = async (expression: string) => {
    const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`page: ${JSON.stringify(r.exceptionDetails).slice(0, 400)}`);
    return r.result.value;
  };
  const until = async (check: string | (() => unknown), what: string, ms = 40_000) => {
    const ok = typeof check === "string" ? () => page(check) : check;
    for (let t = Date.now(); Date.now() - t < ms; await Bun.sleep(250)) if (await Promise.resolve().then(ok).catch(() => false)) return console.log(`ok: ${what}`);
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
  const click = (selector: string, text = "") =>
    until(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.textContent.includes(${JSON.stringify(text)})); return e && (e.click(), true); })()`, `click ${selector} ${text}`);

  await cdp("Page.enable");
  await cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
  await cdp("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148" });
  await cdp("Emulation.setDeviceMetricsOverride", { width: 402, height: 874, deviceScaleFactor: 3, mobile: true });
  await cdp("Emulation.setSafeAreaInsetsOverride", { insets: { top: 62, bottom: 34 } });
  await cdp("Page.navigate", { url: `http://localhost:${vitePort}/` });
  await until("document.readyState === 'complete'", "the page loads");
  await page(`(async () => { const L = await import('/src/link.ts'); await L.savePairing(await L.pair(${JSON.stringify(link)}, 'iPhone')); localStorage.setItem('theme', 'light'); return true })()`);
  await cdp("Page.reload");
  await until("document.readyState === 'complete' && !!document.querySelector('[role=tab]')", "the paired app shows");
  await until("document.querySelector('.tablist')?.textContent.includes('Inbox')", "the Inbox tab shows");
  await until("document.querySelector('.tablist')?.textContent.includes('Archive')", "the Archive tab shows");
  await until("!!document.querySelector('.page-tab')", "the page tab renders an iframe");
  await until("document.querySelector('.tablist')?.textContent.includes('3 Inbox')", "the page reads its route and the snapshot, and sets a badge on its tab");
  await shot("page-tab-phone.png");
  await click(".tablist [role=tab]", "Archive");
  await until("!!document.querySelector('.panel:not([hidden]) .list')", "the built-in Archive tab shows its list");
  await shot("archive-phone.png");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1000, height: 664, deviceScaleFactor: 2, mobile: false });
  await page("document.documentElement.removeAttribute('data-phone'); true");
  await click(".tablist [role=tab]", "Inbox");
  await until("!!document.querySelector('.page-tab')", "the page tab renders on the Mac");
  await shot("page-tab-mac.png");
  console.log(`shots: ${SHOTS}`);
} finally {
  await closeChrome(chrome, join(TMP, "chrome"));
  for (const p of procs) p.kill();
  if (!process.env.KEEP) rmSync(join(TMP, "home"), { recursive: true, force: true });
}
// The socket of the relay keeps the process alive.
process.exit(0);
