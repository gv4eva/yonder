// The end-to-end check of the chrome of a style (docs/wiki/phone.md, src/look.ts): `bun bridge/native-chrome-e2e.ts`.
// It needs the network (relay.yonder.so) and Chrome for Testing, so GitHub does not run it. It uses no credits: a test
// bridge with fake agents and six screens, and a phone page in headless Chrome that pairs through the relay. A stub of
// Tauri keeps each state that the page sends to `native_chrome`, as bridge/canvas-e2e.ts does, so the check reads what
// the app of iOS gets, with no phone: the native side itself is not here. It does not touch the bridge on port 7787 or
// ~/.config/yonder.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { CHROME, closeChrome } from "./test-chrome";

const WT = resolve(import.meta.dir, "..");
const TMP = mkdtempSync(join(tmpdir(), "yonder-native-chrome-e2e-"));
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

// Three agents: one of each list, so the tab bar has their counts.
const now = Date.now();
const MICE = [
  [21, "Native glass", "yonder", "running"],
  [14, "Landing hero", "yonder-landing", "waiting"],
  [9, "October invoice", "time", "closed"],
] as const;
writeFileSync(
  join(CONFIG, "state.json"),
  JSON.stringify({
    workers: MICE.map(([num, name, project, status]) => {
      const path = join(TMP, project);
      mkdirSync(path, { recursive: true });
      return { id: `w${num}`, num, sessionId: `00000000-0000-4000-8000-0000000000${num}`, name, project, path, task: name, status, activity: status === "running" ? "Editing look.ts" : "", result: "Done.", unread: false, startedAt: now, updatedAt: now - num * 60_000 };
    }),
  }),
);
writeFileSync(join(CONFIG, "config.json"), JSON.stringify({}));
// No screen in use: the check starts on the screen of Yonder, and picks each other one in turn.
writeFileSync(join(CONFIG, "phone.json"), JSON.stringify({}));

const THEMES = join(CONFIG, "themes");
const style = (name: string, look: object) => {
  mkdirSync(join(THEMES, name), { recursive: true });
  writeFileSync(join(THEMES, name, "theme.json"), JSON.stringify(look));
};
const own = (name: string, title: string, page: string) => {
  mkdirSync(join(THEMES, name), { recursive: true });
  writeFileSync(join(THEMES, name, "theme.json"), JSON.stringify({ name: title, kind: "screen" }));
  writeFileSync(join(THEMES, name, "index.html"), page);
};
const ACCENT = "#123456"; // rgb(18, 52, 86) on the open tab, and the tint of the native bar.
// A style that keeps the native chrome, with a page in its bar: the bar follows its four routes and its accent.
style("nativetest", {
  name: "Native test",
  chrome: "native",
  look: { light: { accent: ACCENT }, dark: { accent: ACCENT } },
  tabs: [
    { id: "agents", title: "Agents" },
    { id: "completed", title: "Done" },
    { id: "notes", screen: "nativetest-page", title: "Notes", icon: "layers" },
    { id: "preview", title: "Canvas" },
  ],
});
own(
  "nativetest-page",
  "Notes page",
  `<!doctype html><meta charset="utf-8"><body style="font:16px system-ui;padding:24px"><div id="out">notes</div><script>
  document.getElementById("out").textContent = "the notes page " + yonder.route.id + " " + yonder.route.mode;
  yonder.tab.badge(2);
  yonder.ready();
  </script></body>`,
);
// A style with no `chrome`: it draws the controls of the page, as every style did before the key.
style("pagetest", {
  name: "Page test",
  look: { light: { accent: "#a0522d" } },
  tabs: [
    { id: "agents", title: "Agents" },
    { id: "completed", title: "Done" },
    { id: "saved", title: "Saved" },
  ],
});
// A style that says "page" itself.
style("chromepage", {
  name: "Page chrome",
  chrome: "page",
  look: { light: { accent: "#a0522d", bg: "#fdf8f4" } },
  tabs: [
    { id: "agents", title: "Agents" },
    { id: "completed", title: "Done" },
    { id: "saved", title: "Saved" },
  ],
});
// A style with the native chrome and the glass off: the flat bar of the page, edge to edge, and no native button.
style("nativeflat", {
  name: "Flat test",
  chrome: "native",
  look: { glass: "off", light: { accent: "#0f9d58" }, dark: { accent: "#0f9d58" } },
  tabs: [
    { id: "agents", title: "Agents" },
    { id: "completed", title: "Done" },
    { id: "saved", title: "Saved" },
    { id: "closed", title: "Closed" },
    { id: "preview", title: "Canvas" },
  ],
});
// An own screen over the whole screen: the native chrome belongs to what is under it, so it hides.
own(
  "nativeown",
  "Own test",
  `<!doctype html><meta charset="utf-8"><body style="font:16px system-ui;padding:24px;background:#111;color:#eee"><div id="out">the own screen</div><script>yonder.ready();</script></body>`,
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
  // The bridge builds each theme from its folder.
  const NAMES = ["nativetest", "nativetest-page", "pagetest", "chromepage", "nativeflat", "nativeown"];
  for (let i = 0; i < 150; i++) {
    const list = await fetch(`http://127.0.0.1:${PORT}/ui`).then((r) => r.json()).catch(() => ({ screens: [] }));
    if (NAMES.every((name) => list.screens?.some((s: { name: string }) => s.name === name))) break;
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
  const until = async (check: string, what: string, ms = 30_000) => {
    for (let t = Date.now(); Date.now() - t < ms; await Bun.sleep(250)) if (await page(check).catch(() => false)) return console.log(`ok: ${what}`);
    const { data } = await cdp("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(SHOTS, "failed.png"), Buffer.from(data, "base64"));
    throw new Error(`FAIL: timed out: ${what} (the screen: ${join(SHOTS, "failed.png")})`);
  };
  const ok = (pass: unknown, what: string) => {
    if (pass) return console.log(`ok: ${what}`);
    throw new Error(`FAIL: ${what}`);
  };
  const click = (selector: string, text = "") =>
    until(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.textContent.includes(${JSON.stringify(text)})); return e && (e.click(), true); })()`, `click ${selector} ${text}`);
  // The state of the native chrome at the last send of the page, and the one of a pick of a screen: the page debounces
  // its sends, so a check reads the last state of a screen, not the first.
  const state = () => page("window.__chromeLog[window.__chromeLog.length - 1] ?? null");
  const untilState = (test: string, what: string, ms = 20_000) => until(`(() => { const s = window.__chromeLog[window.__chromeLog.length - 1]; return !!s && (${test}); })()`, what, ms);
  // A screen in use, as a phone picks it: the file of the bridge and this page agree, so the sync keeps it.
  const useScreen = async (name: string | null) => {
    await fetch(`http://127.0.0.1:${PORT}/phone-config`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ui: name }) });
    await page(`(() => {
      const name = ${JSON.stringify(name)};
      name === null ? localStorage.removeItem("ui") : localStorage.setItem("ui", name);
      const seen = JSON.parse(localStorage.getItem("phoneConfigSeen") ?? "{}");
      seen.ui = name;
      localStorage.setItem("phoneConfigSeen", JSON.stringify(seen));
      return true;
    })()`);
    await cdp("Page.reload");
    await until(`document.readyState === "complete" && !!document.querySelector("[role=tab]")`, `${name ?? "the default screen"} shows`);
  };

  await cdp("Page.enable");
  await cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
  await cdp("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148" });
  // The phone at 402 by 812, with the notch and the home bar of the app.
  await cdp("Emulation.setDeviceMetricsOverride", { width: 402, height: 812, deviceScaleFactor: 3, mobile: true });
  await cdp("Emulation.setSafeAreaInsetsOverride", { insets: { top: 62, bottom: 34 } });
  // The stub of Tauri: `native_chrome` answers version 5, and the check reads the state that the page sent. Each other
  // command fails, as in a browser. Only the page gets the stub, as Tauri gives its commands only to the page.
  await cdp("Page.addScriptToEvaluateOnNewDocument", {
    source: `if (window === window.top) {
      window.__chromeLog = [];
      window.__TAURI_INTERNALS__ = {
        invoke: (cmd, args) => {
          if (cmd !== "native_chrome") return Promise.reject(new Error("no Tauri: " + cmd));
          const s = JSON.parse(args.state);
          window.__chromeLog.push({ tabs: (s.tabs || []).map((t) => t.id), selected: s.selected, bar: s.bar, buttons: (s.buttons || []).map((b) => b.id), tint: s.tint, toggles: (s.toggles || []).length, dropdowns: (s.dropdowns || []).length });
          if (window.__chromeLog.length > 60) window.__chromeLog.shift();
          return Promise.resolve(5);
        },
        transformCallback: () => 0, unregisterCallback: () => {},
        metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
      };
    }`,
  });
  await cdp("Page.navigate", { url: `http://localhost:${vitePort}/` });
  await until("document.readyState === 'complete'", "the page loads");
  await page(`(async () => { const L = await import('/src/link.ts'); await L.savePairing(await L.pair(${JSON.stringify(link)}, 'iPhone')); localStorage.setItem('theme', 'light'); return true })()`);
  await cdp("Page.reload");
  await until("document.readyState === 'complete' && !!document.querySelector('[role=tab]')", "the paired app shows");

  // 1. The screen of Yonder: the native bar of iOS, with the six tabs, as before the key.
  await untilState("s.tabs.length === 6 && s.bar && s.bar.w > 0 && s.buttons.length > 0", "the default screen sends the native bar and its buttons");
  ok(await page("document.documentElement.hasAttribute('data-native-chrome') && document.querySelector('.tablist').hasAttribute('data-native-on')"), "the default screen leaves its bar to the native side");
  const six = await state();
  ok(six.selected === "agents" && six.tabs.join() === "agents,completed,saved,closed,preview,search", `the native bar follows the six routes (${six.tabs.join()})`);

  // 2. A style with `chrome: "native"`: the bar and the buttons stay native, in the routes and the accent of the style.
  await useScreen("nativetest");
  await until("document.querySelectorAll('.tablist [role=tab]').length === 4", "the style shows its four routes");
  await untilState("s.tabs.length === 4 && s.bar && s.bar.w > 0", "a style with chrome native sends the native bar");
  const native = await state();
  ok(native.tabs.join() === "agents,completed,notes,preview", `the native bar follows the routes of the style (${native.tabs.join()})`);
  ok(native.selected === "agents" && native.buttons.includes("new"), "the native bar has the open tab and the button of a new agent");
  const tint = await page("getComputedStyle(document.querySelector('.tablist [data-active]')).color");
  ok(native.tint === tint && tint === "rgb(18, 52, 86)", `the native bar takes the accent of the style (${native.tint})`);
  ok(await page("document.documentElement.hasAttribute('data-native-chrome')"), "a style with chrome native takes the place of the bar of iOS");
  // A tap of the native bar reaches the tab of the style: the Done tab shows the agent that waits.
  await page("window.yonderChrome('tab', 'completed'), true");
  await until("document.querySelector('.panel:not([hidden])')?.textContent.includes('Landing hero')", "a tap of the native bar opens the tab of the style");
  await untilState("s.selected === 'completed'", "the native bar shows the tab that the tap opened");
  await page("window.yonderChrome('tab', 'agents'), true");
  await untilState("s.selected === 'agents'", "a second tap of the native bar goes back");

  // 3. A page in a tab keeps the native bar: the shell draws the bar, and the page fills the content area only.
  await click(".tablist [role=tab]", "Notes");
  await until("!!document.querySelector('.page-tab')", "the Notes tab renders its page");
  await untilState("s.selected === 'notes' && s.tabs.length === 4 && s.bar && s.bar.w > 0 && s.bar.h > 20", "a page in a tab keeps the native bar");
  const box = await page(`(() => { const r = document.querySelector('.page-tab').getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), inner: innerHeight, wide: innerWidth, width: Math.round(r.width) }; })()`);
  ok(box.top >= 0 && box.bottom <= box.inner && box.bottom > box.top && box.width === box.wide, `the page fills the content area under the bar (${JSON.stringify(box)})`);

  // 4. A style with no `chrome`, and one with "page": the empty state, and the page draws its own bar.
  for (const name of ["pagetest", "chromepage"]) {
    await useScreen(name);
    await until("document.querySelectorAll('.tablist [role=tab]').length === 3", `${name} shows its three routes`);
    await untilState("s.tabs.length === 0 && !s.bar && s.buttons.length === 0 && s.toggles === 0", `${name} sends the empty state to the native side`);
    ok(await page("!document.documentElement.hasAttribute('data-native-chrome') && !document.querySelector('.tablist').hasAttribute('data-native-on')"), `${name} draws the controls of the page`);
  }

  // 5. A style with chrome native and the glass off: the flat bar of the page, edge to edge, and no native button.
  await useScreen("nativeflat");
  await until("document.querySelectorAll('.tablist [role=tab]').length === 5", "the flat style shows its five routes");
  await untilState("s.tabs.length === 5 && !s.bar && s.buttons.length === 0", "a style with the glass off sends no native bar and no native button");
  ok(await page("!document.documentElement.hasAttribute('data-native-chrome') && !document.querySelector('.tablist').hasAttribute('data-native-on')"), "a style with the glass off draws its flat bar itself");
  const flat = await page(`(() => { const r = document.querySelector('.tablist').getBoundingClientRect(); return { left: Math.round(r.left), width: Math.round(r.width), wide: innerWidth, height: Math.round(r.height) }; })()`);
  ok(flat.left === 0 && flat.width === flat.wide && flat.height > 40, `the flat bar goes edge to edge (${JSON.stringify(flat)})`);
  const shot = await cdp("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(SHOTS, "flat.png"), Buffer.from(shot.data, "base64"));

  // 6. An own screen over the whole screen: it covers the bar, so the native chrome hides under it.
  await useScreen("nativeown");
  await until("!!document.querySelector('.own-screen')", "the own screen shows over the shell");
  await untilState("s.tabs.length === 0 && !s.bar", "an own screen sends the empty state to the native side");
  ok(await page("!document.documentElement.hasAttribute('data-native-chrome')"), "an own screen takes the native chrome away");
  const own = await page(`(() => { const o = document.querySelector('.own-screen').getBoundingClientRect(); const t = document.querySelector('.tablist').getBoundingClientRect(); return { own: [o.left, o.top, o.right, o.bottom].map(Math.round), tab: [t.left, t.top, t.right, t.bottom].map(Math.round) }; })()`);
  ok(own.own[0] <= own.tab[0] && own.own[1] <= own.tab[1] && own.own[2] >= own.tab[2] && own.own[3] >= own.tab[3], `the own screen covers the tab bar (${JSON.stringify(own)})`);

  // 7. Back to the screen of Yonder: the native bar is there again, with its six tabs.
  await useScreen(null);
  await untilState("s.tabs.length === 6 && s.bar && s.bar.w > 0", "the default screen takes the native bar again");
  console.log(`shots: ${SHOTS}`);
} finally {
  await closeChrome(chrome, join(TMP, "chrome"));
  for (const p of procs) p.kill();
  if (!process.env.KEEP) rmSync(join(TMP, "home"), { recursive: true, force: true });
}
// The socket of the relay keeps the process alive.
process.exit(0);
