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
  [21, "Page </script> $' tab", "yonder", "running"],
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

// The routes: two pages that work, one that throws, one that never calls ready, a screen that is not installed, and
// the built-in Closed view.
const THEMES = join(CONFIG, "themes");
mkdirSync(join(THEMES, "pagetest"), { recursive: true });
writeFileSync(
  join(THEMES, "pagetest", "theme.json"),
  JSON.stringify({
    name: "Page test",
    tabs: [
      { id: "inbox", screen: "pagetest-page", title: "Inbox", icon: "toString" },
      { id: "archive", screen: "closed", title: "Archive" },
      { id: "broken", screen: "broken-page", title: "Broken" },
      { id: "silent", screen: "silent-page", title: "Silent" },
      { id: "missing", screen: "not-installed", title: "Missing" },
      { id: "late", screen: "late-page", title: "Late" },
    ],
  }),
);
// The page: it reads its route and the snapshot, sets a badge on its tab, and draws what it got, for the check.
mkdirSync(join(THEMES, "pagetest-page"), { recursive: true });
writeFileSync(join(THEMES, "pagetest-page", "theme.json"), JSON.stringify({ name: "Page test page", kind: "screen" }));
writeFileSync(
  join(THEMES, "pagetest-page", "index.html"),
  `<!doctype html><meta charset="utf-8"><body style="font:16px system-ui;padding:24px"><div id="out">loading</div><script>
  const draw = (ctx) => {
    const state = { id: yonder.route.id, screen: yonder.route.screen, mode: yonder.route.mode, workers: (ctx.workers || []).length, keys: Object.keys(ctx || {}).sort(), people: (ctx.people || []).length, hasVersion: !!(ctx.version && ctx.version.build), at: typeof ctx.at };
    document.getElementById("out").dataset.state = JSON.stringify(state);
    document.getElementById("out").textContent = state.id + " " + state.screen + " " + state.mode + " " + state.workers;
  };
  draw(yonder.context);
  yonder.tab.badge((yonder.context.workers || []).length);
  setTimeout(async () => { const ctx = await yonder.context.refresh(); draw(ctx); yonder.tab.badge((ctx.workers || []).length); }, 1500);
  // At a switch to dark, the number tells the gates: 44 when a tool and an ability that theme.json does not name stay closed.
  yonder.on("theme", async (t) => {
    const open = await Promise.all([yonder.tool("list_workers"), yonder.phone.ability("location")].map((p) => p.then(() => 1, () => 0)));
    yonder.tab.badge(t === "dark" ? 44 + open[0] + open[1] : 45);
  });
  yonder.ready();
  </script></body>`,
);
// A page that throws before it says it is ready: the error belongs to its tab. The bridge refuses such a folder (lintScreen),
// so this one and the next are versions that an older bridge took.
mkdirSync(join(THEMES, "broken-page"), { recursive: true });
writeFileSync(join(THEMES, "broken-page", "1.json"), JSON.stringify({ name: "Broken page", kind: "screen", chrome: "own" }));
writeFileSync(join(THEMES, "broken-page", "1.html"), `<!doctype html><meta charset="utf-8"><body><script>throw new Error("the test page fails");</script></body>`);
// A page that draws and never calls ready: its tab says so after 5 seconds.
mkdirSync(join(THEMES, "silent-page"), { recursive: true });
writeFileSync(join(THEMES, "silent-page", "1.json"), JSON.stringify({ name: "Silent page", kind: "screen", chrome: "own" }));
writeFileSync(join(THEMES, "silent-page", "1.html"), `<!doctype html><meta charset="utf-8"><body><div id="out">never ready</div></body>`);
// A page opened after the agents load: it proves the name of an agent that closes a script tag reached it from the
// snapshot. Without the escape of the snapshot, its own script would end at that name, and it could set no badge.
mkdirSync(join(THEMES, "late-page"), { recursive: true });
writeFileSync(join(THEMES, "late-page", "theme.json"), JSON.stringify({ name: "Late page", kind: "screen" }));
writeFileSync(
  join(THEMES, "late-page", "index.html"),
  `<!doctype html><meta charset="utf-8"><body><div id="out">late</div><script>
  const ok = (yonder.context.workers || []).some((w) => w.name.includes("<\\/script> $' tab"));
  yonder.tab.badge(ok ? 7 : 99);
  document.getElementById("out").textContent = ok ? "the name arrived" : "the name was lost";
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
  // The phone at the size of the issue, with the notch and the home bar of the app.
  await cdp("Emulation.setDeviceMetricsOverride", { width: 402, height: 812, deviceScaleFactor: 3, mobile: true });
  await cdp("Emulation.setSafeAreaInsetsOverride", { insets: { top: 62, bottom: 34 } });
  await cdp("Page.navigate", { url: `http://localhost:${vitePort}/` });
  await until("document.readyState === 'complete'", "the page loads");
  await page(`(async () => { const L = await import('/src/link.ts'); await L.savePairing(await L.pair(${JSON.stringify(link)}, 'iPhone')); localStorage.setItem('theme', 'light'); return true })()`);
  await cdp("Page.reload");
  await until("document.readyState === 'complete' && !!document.querySelector('[role=tab]')", "the paired app shows");
  // The tab bar is the route table, in its order: the page, the built-in view, two pages that fail, and a route to a
  // screen that is not installed.
  await until("document.querySelectorAll('.tablist [role=tab]').length === 6", "the tab bar shows the six routes");
  for (const title of ["Inbox", "Archive", "Broken", "Silent", "Missing", "Late"]) await until(`document.querySelector('.tablist')?.textContent.includes(${JSON.stringify(title)})`, `the ${title} tab shows`);
  await until("!!document.querySelector('.page-tab')", "the page tab renders an iframe");
  // The number can be higher than the 2 open agents of the check, because a bridge also lists the sessions of this computer.
  // The page reads its route (id, screen, mode) and the workers of the snapshot, and sets a badge on its tab.
  await until("/(^|\\D)\\d+ Inbox/.test(document.querySelector('.tablist')?.textContent)", "the page reads its route and the snapshot, and sets a badge on its tab");
  const spans = await page(`(() => { const r = document.querySelector('.page-tab').getBoundingClientRect(); const bar = document.querySelector('.tablist').getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), width: Math.round(r.width), inner: innerHeight, wide: innerWidth, bar: Math.round(bar.height) }; })()`);
  const srcdoc: string = await page("document.querySelector('.page-tab').srcdoc");
  if (spans.width !== spans.wide) throw new Error(`FAIL: the page is ${spans.width} wide in a ${spans.wide} wide screen`);
  if (spans.top < 0 || spans.bottom > spans.inner || spans.bottom <= spans.top) throw new Error(`FAIL: the page does not fill the content area: ${JSON.stringify(spans)}`);
  if (spans.bar < 20) throw new Error(`FAIL: the tab bar is gone: ${JSON.stringify(spans)}`);
  for (const key of ["workers", "closed", "projects", "approvals", "usage", "people", "environment", "call", "theme", "device", "counts", "at"]) {
    if (!srcdoc.includes(`"${key}"`)) throw new Error(`FAIL: the snapshot has no ${key}`);
  }
  if (/"(sessionId|queue|runs)":/.test(srcdoc)) throw new Error("FAIL: the snapshot has the records of the app, not those of a page");
  await page("import('/src/api.ts').then((a) => a.yonder.settings.set('theme', 'dark'))");
  await until("document.querySelector('.tablist')?.textContent.includes('44 Inbox')", "a page tab follows the switch of light and dark, and has the gates of an own screen");
  await page("import('/src/api.ts').then((a) => a.yonder.settings.set('theme', 'light'))");
  console.log(`ok: the page fills the content area under the tab bar (${JSON.stringify(spans)})`);
  await shot("page-tab-phone.png");
  // The page draws the title bar and the round buttons (yonder.chrome.set): the shell hides them, and a built-in view
  // and a page that fails bring them back, so the user can always reach the Settings.
  const SHELL = "[!!document.querySelector('main > .titlebar [aria-label=Settings]'), !!document.querySelector('.reach')].join()";
  const ask = (chrome: object) => page(`dispatchEvent(new MessageEvent("message", { source: document.querySelector(".page-tab").contentWindow, data: { yonder: 2, id: 9999, op: "chrome.set", args: ${JSON.stringify(chrome)} } })), true`);
  await until(`${SHELL} === "true,true"`, "a page that asks for nothing keeps the title bar and the round buttons");
  await ask({ header: false });
  await until(`${SHELL} === "false,true"`, "a page that draws the header hides only the title bar");
  await ask({ buttons: false });
  await until(`${SHELL} === "false,false" && document.querySelectorAll(".tablist [role=tab]").length === 6`, "a page that draws the buttons hides them too, and the tab bar stays");
  await shot("page-chrome-phone.png");
  // A built-in view beside the page keeps its own list.
  await click(".tablist [role=tab]", "Archive");
  await until("!!document.querySelector('.panel:not([hidden]) .list')", "the built-in Archive tab shows its list");
  await until(`${SHELL} === "true,true"`, "a built-in view has the title bar again");
  await shot("archive-phone.png");
  // A page that throws fails only its tab: an error card in it, and the bar and the other tabs still work.
  await click(".tablist [role=tab]", "Broken");
  await until("!!document.querySelector('.page-error')?.textContent.includes('the test page fails')", "a page that throws shows an error in its tab");
  await until(`${SHELL} === "true,true"`, "a page with chrome own that throws gives the title bar back");
  await until("document.querySelectorAll('.tablist [role=tab]').length === 6", "the tab bar stays after a failed page");
  const again = await page("(() => { const b = document.querySelector('.empty-state button').getBoundingClientRect(); const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return e?.textContent; })()");
  if (again !== "Try again") throw new Error(`FAIL: a tap on Try again reaches ${again}`);
  const versions = await fetch(`http://127.0.0.1:${PORT}/ui`).then((r) => r.json());
  if (versions.screens.find((x: { name: string }) => x.name === "broken-page").versions.some((v: { bad?: boolean }) => v.bad)) throw new Error("FAIL: a page that fails in a tab marks its version as bad");
  await click(".tablist [role=tab]", "Archive");
  await until("!!document.querySelector('.panel:not([hidden]) .list')", "another tab works after a failed page");
  await click(".tablist [role=tab]", "Inbox");
  await until("/(^|\\D)\\d+ Inbox/.test(document.querySelector('.tablist')?.textContent) && !!document.querySelector('.page-tab')", "the page tab works after a failed page");
  // A page that never calls ready fails only its tab too, and the message names the call it missed.
  await click(".tablist [role=tab]", "Silent");
  await until("[...document.querySelectorAll('.page-error')].some((e) => e.textContent.includes('did not call yonder.ready()'))", "a page that never calls ready shows an error in its tab", 12_000);
  await until(`${SHELL} === "true,true"`, "a page with chrome own that never starts gives the title bar back");
  await click(".tablist [role=tab]", "Inbox");
  await until("/(^|\\D)\\d+ Inbox/.test(document.querySelector('.tablist')?.textContent) && !!document.querySelector('.page-tab')", "the page tab works after a page without ready");
  // A route to a screen that is not installed shows an error in its tab, and asks for no 5 seconds.
  await click(".tablist [role=tab]", "Missing");
  await until("[...document.querySelectorAll('.page-error')].some((e) => e.textContent.includes('is not installed'))", "a route to a screen that is not installed shows an error in its tab");
  // A page that opens after the agents load reads the name of an agent that closes a script tag: the snapshot escapes it.
  await click(".tablist [role=tab]", "Late");
  await until("document.querySelector('.tablist')?.textContent.includes('7 Late')", "a page reads a name that closes a script tag from the snapshot");
  // A page that stopped the app in its first seconds does not open again at the next start: the app never ran on, so the
  // name of the page is still there. Try again opens it.
  await click(".tablist [role=tab]", "Inbox");
  await until("localStorage.getItem('pageStart') === 'pagetest-page'", "a page that opens leaves its name for its first seconds");
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source: "if (window === top && !sessionStorage.hung) { sessionStorage.hung = 1; localStorage.setItem('pageStart', 'pagetest-page'); }" });
  await cdp("Page.reload");
  await until("!!document.querySelector('.page-error')?.textContent.includes('stopped the app') && !document.querySelector('iframe')", "a page that stopped the app does not open again at the next start");
  await click(".empty-state button", "Try again");
  await until("!!document.querySelector('.page-tab')", "Try again opens the page");
  // Only the open tab has a frame, so page tabs cost no memory while they are closed.
  await Bun.sleep(1000);
  const open = await page("document.querySelectorAll('iframe').length");
  if (open !== 1) throw new Error(`FAIL: ${open} pages run, and one tab is open`);
  console.log("ok: only the page of the open tab runs");
  // The Mac: the same page in the content area of a wide window.
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1000, height: 664, deviceScaleFactor: 2, mobile: false });
  await page("document.documentElement.removeAttribute('data-phone'); true");
  await click(".tablist [role=tab]", "Inbox");
  await until("!!document.querySelector('.page-tab')", "the page tab renders on the Mac");
  await shot("page-tab-mac.png");
  // A start with no computer: the style and the page of its tab show from their copies.
  bridge.kill();
  await bridge.exited;
  await cdp("Page.reload");
  await until("document.querySelectorAll('.tablist [role=tab]').length === 6 && !!document.querySelector('.page-tab')", "with no computer, the style and its page tab show from their copies", 6_000);
  console.log(`shots: ${SHOTS}`);
} finally {
  await closeChrome(chrome, join(TMP, "chrome"));
  for (const p of procs) p.kill();
  if (!process.env.KEEP) rmSync(join(TMP, "home"), { recursive: true, force: true });
}
// The socket of the relay keeps the process alive.
process.exit(0);
