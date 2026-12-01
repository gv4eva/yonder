// The check of the test call of the Mac (macCall and toggleCall in src/App.tsx): `bun bridge/maccall-e2e.ts`. It needs
// uv, Chrome for Testing and the voice plugin Pipecat in ~/.config/yonder/plugins/pipecat (Settings › Plugins), so GitHub
// does not run it. It uses no credits: a test bridge with its own config folder, and a Mac page in headless Chrome with
// a fake microphone. The brain gets no words, so it sends nothing to Claude. It does not touch the bridge on port 7787.
// It copies the plugin into the test folder, and uv installs its packages there from its cache. A page with no super
// user has no phone button. A super user gets it, and a click starts a Pipecat call, whatever the Model setting is.
// "End call" ends it, and the bot stops. SHOTS=<folder> keeps the pictures there.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { CHROME, closeChrome } from "./test-chrome";

const WT = resolve(import.meta.dir, "..");
const TMP = mkdtempSync(join(tmpdir(), "yonder-maccall-e2e-"));
const SHOTS = process.env.SHOTS ?? join(TMP, "shots");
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
const ACCOUNT = { email: "test@example.com", superuser: true };
const PORT = free();
const CONFIG = join(HOME, ".config", `yonder-${PORT}`);
mkdirSync(CONFIG, { recursive: true });
// The token of the bridge, which the rewrite below adds to each request, as the window of the Mac app has it.
const TOKEN = crypto.randomUUID();
writeFileSync(join(CONFIG, "config.json"), JSON.stringify({ token: TOKEN }));
writeFileSync(join(CONFIG, ".env"), "");
const PLUGIN = join(homedir(), ".config/yonder/plugins/pipecat");
cpSync(PLUGIN, join(CONFIG, "plugins/pipecat"), { recursive: true, filter: (f) => !f.includes("/.venv") && !f.includes("__pycache__") });

const chromePort = free();
const chrome = Bun.spawn([CHROME, "--headless=new", `--remote-debugging-port=${chromePort}`, `--user-data-dir=${join(TMP, "chrome")}`, "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required", "--disable-web-security", "--no-first-run", "--no-default-browser-check", "about:blank"], { stdout: "ignore", stderr: "ignore" });
// The caches of uv and of the models stay those of the user, so the install of Pipecat takes seconds, not 200 MB.
const synced = Bun.spawnSync(["uv", "sync", "--frozen", "--project", join(CONFIG, "plugins/pipecat")], { env: { ...process.env, UV_CACHE_DIR: process.env.UV_CACHE_DIR ?? join(homedir(), ".cache/uv") }, stdout: "ignore", stderr: "pipe" });
if (synced.exitCode) throw new Error(`uv sync of the plugin failed: ${synced.stderr.toString().slice(-300)}`);
const vitePort = free();
// The page keeps its Origin, as the window of the Mac app does, because the bridge refuses /token from a page with none.
const { CLAUDE_CONFIG_DIR: _, ...own } = process.env; // The test bridge must not see the sessions of the user.
const env = { ...own, HOME, YONDER_PORT: String(PORT), YONDER_TEST_ORIGIN: `http://localhost:${vitePort}`, UV_CACHE_DIR: process.env.UV_CACHE_DIR ?? join(homedir(), ".cache/uv"), HF_HOME: process.env.HF_HOME ?? join(homedir(), ".cache/huggingface") };
const bridge = Bun.spawn(["bun", join(WT, "bridge/main.ts")], { env, stdout: "ignore", stderr: Bun.file(join(TMP, "bridge.log")) });
const vite = Bun.spawn(["bunx", "vite", "--port", String(vitePort), "--strictPort"], { cwd: WT, stdout: "ignore", stderr: "ignore" });
const procs = [chrome, bridge, vite];
const timer = setTimeout(() => (console.log("FAIL: the check took more than 5 minutes"), procs.forEach((p) => p.kill()), process.exit(1)), 300_000);

try {
  for (let i = 0; i < 150; i++) {
    const up = await Promise.all([fetch(`http://127.0.0.1:${PORT}/settings`).then(() => true, () => false), fetch(`http://127.0.0.1:${vitePort}/`).then(() => true, () => false), fetch(`http://127.0.0.1:${chromePort}/json/version`).then(() => true, () => false)]);
    if (up.every(Boolean)) break;
    await Bun.sleep(200);
  }
  const { keys } = (await (await fetch(`http://127.0.0.1:${PORT}/token?check`)).json()) as { keys: string[] };
  assert(keys.includes("pipecat"), "the bridge offers the voice plugin pipecat, because its folder is there and uv is on the computer");

  const targets = (await (await fetch(`http://127.0.0.1:${chromePort}/json/list`)).json()) as { type: string; webSocketDebuggerUrl: string }[];
  const ws = new WebSocket(targets.find((t) => t.type === "page")!.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const waits = new Map<number, (d: any) => void>();
  const send = (method: string, params: object) => ws.send(JSON.stringify({ id: ++id, method, params }));
  ws.onmessage = (m) => {
    const d = JSON.parse(String(m.data));
    if (d.id) waits.get(d.id)?.(d), waits.delete(d.id);
    // Each request to the bridge of the user goes to the test bridge.
    if (d.method === "Fetch.requestPaused") {
      const { url, headers } = d.params.request;
      // yonder.so knows no test account, so the check answers for it: a super user.
      if (!url.includes("127.0.0.1:7787")) {
        const body = Buffer.from(JSON.stringify({ account: ACCOUNT })).toString("base64");
        return send("Fetch.fulfillRequest", { requestId: d.params.requestId, responseCode: 200, responseHeaders: [{ name: "content-type", value: "application/json" }, { name: "access-control-allow-origin", value: "*" }], body });
      }
      // A request with new headers loses its Origin, so it goes back in.
      const all = [...Object.entries(headers as Record<string, string>).filter(([name]) => name.toLowerCase() !== "origin").map(([name, value]) => ({ name, value })), { name: "origin", value: `http://localhost:${vitePort}` }, { name: "x-yonder-token", value: TOKEN }];
      send("Fetch.continueRequest", { requestId: d.params.requestId, url: url.replace("127.0.0.1:7787", `127.0.0.1:${PORT}`), headers: all });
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
  const shot = async (name: string) => {
    await Bun.sleep(400);
    const { data } = await cdp("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(SHOTS, name), Buffer.from(data, "base64"));
    console.log(`shot: ${join(SHOTS, name)}`);
  };
  const until = async (expression: string, what: string, ms = 30_000) => {
    for (let t = Date.now(); Date.now() - t < ms; await Bun.sleep(250)) if (await page(expression).catch(() => false)) return console.log(`ok: ${what}`);
    await shot("failed.png");
    throw new Error(`FAIL: timed out: ${what}`);
  };
  const button = "document.querySelector('.titlebar button[aria-label=\"Start a Pipecat call\"]')";
  const callText = "(document.querySelector('.callrow .call')?.textContent ?? '')";

  await cdp("Page.enable");
  await cdp("Fetch.enable", { patterns: [{ urlPattern: "http://127.0.0.1:7787/*" }, { urlPattern: "https://yonder.so/api/app/*" }] });
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1100, height: 760, deviceScaleFactor: 2, mobile: false });
  await cdp("Page.navigate", { url: `http://localhost:${vitePort}/` });
  await until("document.readyState === 'complete'", "the page loads");
  // Grok is the Model setting, so the call is Pipecat only because of the button.
  await page("(localStorage.setItem('welcomed', '1'), localStorage.setItem('demoDone', '1'), localStorage.setItem('voiceProvider', 'grok'), true)");
  await cdp("Page.reload");
  await until("!!document.querySelector('.titlebar button[aria-label=Settings]')", "the Mac page shows its title bar");
  await Bun.sleep(1500);
  assert(!(await page(`!!${button}`)), "a page with no super user has no phone button");

  await page(`(localStorage.setItem('yonderAccount', JSON.stringify({ token: 'test', account: ${JSON.stringify(ACCOUNT)} })), true)`);
  await cdp("Page.reload");
  await until(`!!${button}`, "a super user gets the phone button at the top right");
  await shot("mac-call-button.png");

  // A cold start of the plugin can take longer than the start of the bridge allows, so the check presses again until the call is live.
  for (let t = Date.now(); !(await page(`${callText}.startsWith('End call')`)); await Bun.sleep(3000)) {
    if (Date.now() - t > 200_000) (await shot("failed.png"), assert(false, "the Pipecat call goes live"));
    if (await page(`!!${button} && !${button}.disabled`)) await page(`(${button}.click(), true)`);
  }
  console.log("ok: a click starts the call, and the call row says End call");
  await Bun.sleep(4000);
  const log = readFileSync(join(CONFIG, "pipecat.log"), "utf8");
  assert(/pipeline|Pipeline|bot/i.test(log), "the bot of the call runs (pipecat.log of the test folder)");
  assert(await page(`!${button}`), "the phone button hides while the call is on");
  await shot("mac-call-live.png");

  await page("document.querySelector('.callrow .call').click()");
  await until(`!!${button}`, "End call ends the call, and the phone button shows again");
  console.log("PASS");
} finally {
  clearTimeout(timer);
  procs.forEach((p) => p.kill());
  await closeChrome(chrome, join(TMP, "chrome"));
  if (!process.env.SHOTS) rmSync(TMP, { recursive: true, force: true });
}
