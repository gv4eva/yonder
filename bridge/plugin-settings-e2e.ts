// The check of the page of a plugin in the Settings (bridge/plugin-settings.ts, docs/wiki/settings.md):
// `bun bridge/plugin-settings-e2e.ts`. It needs the network (relay.yonder.so) and Chrome for Testing, so GitHub does not
// run it. It uses no credits: a test bridge with a plugin "echo" in its own config folder, and a phone page in headless
// Chrome that pairs through the relay. It does not touch the bridge on port 7787 or ~/.config/yonder. Settings › Plugins
// lists the folder, its page shows the rows of its settings.json with the line of .env as the value, a tap saves a value
// under plugins.<id> of config.json, and Remove deletes the folder and the values. SHOTS=<folder> keeps the pictures.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { CHROME, closeChrome } from "./test-chrome";

const WT = resolve(import.meta.dir, "..");
const TMP = mkdtempSync(join(tmpdir(), "yonder-plugin-settings-e2e-"));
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
const PORT = free();
const CONFIG = join(HOME, ".config", `yonder-${PORT}`);
mkdirSync(CONFIG, { recursive: true });
const MARK = crypto.randomUUID();
process.env.YONDER_RELAY_MARK = MARK; // Before relay.ts loads.
process.env.YONDER_PORT = String(PORT); // relay.ts takes the mark only with a test port.
writeFileSync(join(CONFIG, "config.json"), JSON.stringify({}));
writeFileSync(join(CONFIG, ".env"), "ECHO_STT=deepgram\n");
// The plugin: a folder with a plugin.json, a voice.json and a settings.json, as a person puts it there by hand.
mkdirSync(join(CONFIG, "plugins/echo/.claude-plugin"), { recursive: true });
writeFileSync(join(CONFIG, "plugins/echo/.claude-plugin/plugin.json"), JSON.stringify({ name: "echo", version: "0.3.0", description: "A voice that says your words again." }));
writeFileSync(join(CONFIG, "plugins/echo/voice.json"), JSON.stringify({ name: "Echo", start: ["true"], needs: ["true"] }));
writeFileSync(join(CONFIG, "plugins/echo/settings.json"), JSON.stringify([
  { key: "stt", type: "string", default: "parakeet-v3", label: "Speech to text", control: "text" },
  { key: "voice", type: "enum", default: "af_heart", label: "Voice", control: "dropdown", options: [{ value: "af_heart", label: "Heart" }, { value: "bf_emma", label: "Emma" }] },
  { key: "brain", type: "enum", default: "sonnet", label: "Brain", control: "segmented", options: [{ value: "haiku", label: "Haiku" }, { value: "sonnet", label: "Sonnet" }, { value: "opus", label: "Opus" }] },
  { key: "api_key", type: "string", label: "API key", control: "secret", help: "The key of the speech service." },
]));

const chromePort = free();
const chrome = Bun.spawn([CHROME, "--headless=new", `--remote-debugging-port=${chromePort}`, `--user-data-dir=${join(TMP, "chrome")}`, "--use-mock-keychain", "--password-store=basic", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--no-first-run", "--no-default-browser-check", "about:blank"], { stdout: "ignore", stderr: "ignore" });
const env = { ...process.env, HOME, YONDER_PORT: String(PORT), YONDER_RELAY_MARK: MARK };
const bridge = Bun.spawn(["bun", join(WT, "bridge/main.ts")], { env, stdout: "ignore", stderr: Bun.file(join(TMP, "bridge.log")) });
const vitePort = free();
const vite = Bun.spawn(["bunx", "vite", "--port", String(vitePort), "--strictPort"], { cwd: WT, stdout: "ignore", stderr: "ignore" });
const procs = [chrome, bridge, vite];
const timer = setTimeout(() => (console.log("FAIL: the check took more than 3 minutes"), procs.forEach((p) => p.kill()), process.exit(1)), 180_000);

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
  await page(`(async () => { const L = await import('/src/link.ts'); await L.savePairing(await L.pair(${JSON.stringify(link)}, 'iPhone')); localStorage.setItem('theme', 'light'); localStorage.removeItem('yonderAccount'); return true })()`);
  await cdp("Page.reload");
  await until("document.readyState === 'complete' && !!document.querySelector('[role=tab]')", "the paired app shows, with no sign-in");
  await click("[aria-label=Settings]");
  await click(".row.nav", "Plugins");
  await until("[...document.querySelectorAll('.row.nav')].some((r) => r.textContent.includes('Echo'))", "Settings › Plugins lists a plugin folder that a person put there by hand");
  await shot("plugins.png");
  await click(".row.nav", "Echo");
  const labels = "[...document.querySelectorAll('.page .page .page .group .row > span:first-child')].map((s) => s.firstChild.textContent.trim()).join(',')";
  await until(`${labels} === 'Installed,Version,Speech to text,Voice,Brain,API key'`, "the page of the plugin shows its version and its rows");
  assert(await page("[...document.querySelectorAll('.page .page .page .field-input')].some((i) => i.value === 'deepgram')"), "a line of .env shows as the value of its row");
  assert(await page("[...document.querySelectorAll('.page .page .page .row')].some((r) => r.textContent.includes('0.3.0'))"), "the page shows the version of plugin.json");
  await shot("plugin-page.png");
  const saved = () => JSON.parse(readFileSync(join(CONFIG, "config.json"), "utf8")).plugins?.echo;
  await click(".page .page .page .seg button", "Opus");
  await until(() => saved()?.brain === "opus", "a tap on a row saves the value under plugins.echo of config.json");
  await page("(() => { const i = document.querySelector('.page .page .page input[type=password]'); i.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'sk-echo'); i.dispatchEvent(new Event('input', { bubbles: true })); i.blur(); return true })()");
  await until(() => readFileSync(join(CONFIG, ".env"), "utf8").includes("ECHO_API_KEY=sk-echo"), "a secret row saves its value as a line of .env");
  assert(!readFileSync(join(CONFIG, "config.json"), "utf8").includes("sk-echo"), "the secret is not in config.json");
  const tools = (body?: object) => fetch(`http://127.0.0.1:${PORT}/tools`, body && { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json()) as Promise<{ id: string; folder?: { update: boolean; remove: boolean; voice: boolean } }[]>;
  const echo = (await tools()).find((t) => t.id === "echo");
  assert(echo?.folder?.voice && echo.folder.remove && !echo.folder.update, "a folder that a person put there has Remove, and no Update");
  await tools({ id: "../plugins/echo", action: "remove" });
  assert(existsSync(join(CONFIG, "plugins/echo")), "Remove takes only the ID of a plugin folder");
  await tools({ id: "echo", action: "remove" });
  assert(!existsSync(join(CONFIG, "plugins/echo")) && saved() === undefined && !readFileSync(join(CONFIG, ".env"), "utf8").includes("ECHO_API_KEY"), "Remove deletes the folder, the values and the secret");
  assert(readFileSync(join(CONFIG, ".env"), "utf8").includes("ECHO_STT=deepgram"), "Remove keeps a line of .env that a person wrote");
  console.log(`shots: ${SHOTS}`);
} finally {
  clearTimeout(timer);
  await closeChrome(chrome, join(TMP, "chrome"));
  for (const p of procs) p.kill();
  if (!process.env.KEEP) rmSync(join(TMP, "home"), { recursive: true, force: true });
}
// The socket of the relay keeps the process alive.
process.exit(0);
