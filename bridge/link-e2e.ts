// The end-to-end check of the task links in the page: `bun bridge/link-e2e.ts`. It needs Chrome for Testing, so GitHub
// does not run it. It uses no credits: a test bridge with no agents. The page of the Mac talks to 127.0.0.1:7787, so
// CDP sends each of those requests to the test bridge, and the bridge of the user gets none.
// It checks that the page gives each link that it does not handle itself to the bridge (src/NewTask.tsx): an issue link
// shows its card, also a link of a kind that the page does not name, a link that is no task link shows nothing, and a
// task link that the bridge refuses shows the notice.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { CHROME, closeChrome } from "./test-chrome";

const WT = resolve(import.meta.dir, "..");
const TMP = mkdtempSync(join(tmpdir(), "yonder-link-e2e-"));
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
writeFileSync(join(CONFIG, "state.json"), JSON.stringify({ workers: [] }));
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
  // The links that the page gave to the bridge.
  let links = 0;
  const waits = new Map<number, (d: any) => void>();
  const send = (method: string, params: object) => ws.send(JSON.stringify({ id: ++id, method, params }));
  ws.onmessage = (m) => {
    const d = JSON.parse(String(m.data));
    if (d.id) waits.get(d.id)?.(d), waits.delete(d.id);
    // Each request to the bridge of the user goes to the test bridge, with no Origin.
    if (d.method === "Fetch.requestPaused") {
      const { url, headers } = d.params.request;
      if (url.endsWith("/link")) links++;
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
  await cdp("Page.enable");
  await cdp("Fetch.enable", { patterns: [{ urlPattern: "http://127.0.0.1:7787/*" }] });
  await cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1100, height: 760, deviceScaleFactor: 2, mobile: false });
  await cdp("Page.navigate", { url: `http://localhost:${vitePort}/` });
  await until("document.readyState === 'complete'", "the page loads");
  await page("localStorage.setItem('welcomed', '1')");
  await cdp("Page.reload");
  await until("document.readyState === 'complete' && !!document.querySelector('.tablist [role=tab]')", "the list shows");

  // The native app gives each yonder:// link to the page as window.yonderOpened(urls, app).
  const opened = (url: string) => page(`window.yonderOpened(${JSON.stringify([url])}, "Google Chrome")`);
  const card = "(document.querySelector('[role=dialog]')?.textContent ?? '')";
  const issue = `yonder://issue?url=${encodeURIComponent("https://github.com/heyyonder/yonder/issues/34")}`;
  await opened(issue);
  await until(`${card}.includes('Issue 34') && ${card}.includes('github.com')`, "an issue link shows its card, from github.com");
  assert(!(await page(card)).includes("Verified"), "the card of an issue link does not say Verified");
  await shot("1-issue.png");
  await page("[...document.querySelectorAll('[role=dialog] button')].find((b) => b.textContent.trim() === 'Cancel').click()");
  await until(`!${card}`, "Cancel closes the card");

  // A link that is no task link: the bridge answers 404, and the page shows no card and no notice.
  await opened("yonder://later?x=1");
  await Bun.sleep(1500);
  assert(!(await page(card)) && !(await page("document.body.textContent")).includes("blocked a link"), "a link that is no task link shows no card and no notice");
  // The page takes a link after it: the 404 closed the first one.
  await opened(issue);
  await until(`${card}.includes('Issue 34')`, "a task link after it shows its card");
  await page("[...document.querySelectorAll('[role=dialog] button')].find((b) => b.textContent.trim() === 'Cancel').click()");
  await until(`!${card}`, "Cancel closes the card again");

  // A task link that the bridge refuses: no card, and the notice.
  await opened("yonder://issue?url=https%3A%2F%2Fexample.com%2Fx");
  await until("document.body.textContent.includes('Yonder blocked a link from an unknown source.')", "a task link that the bridge refuses shows the notice");
  assert(!(await page(card)), "a refused link shows no card");
  // A link of the page itself does not go to the bridge: an agent link and a pairing link.
  assert(links === 4, `the page gave the four links to the bridge (${links})`);
  await opened("yonder://agent?id=none");
  await opened("yonder://pair?relay=x&room=y&mac=z&secret=s");
  await Bun.sleep(1000);
  assert(!(await page(card)) && links === 4, "an agent link and a pairing link do not go to the bridge");
  console.log(`\nAll checks passed. The shots: ${SHOTS}`);
} finally {
  clearTimeout(deadline);
  await closeChrome(chrome, join(TMP, "chrome"));
  for (const p of procs) p.kill();
  if (!process.env.KEEP) rmSync(join(TMP, "home"), { recursive: true, force: true });
}
process.exit(0);
