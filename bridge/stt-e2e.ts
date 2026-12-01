// The end-to-end check of speech to text on the computer for the phone (Settings › Voice › Speech to text):
// `bun bridge/stt-e2e.ts`. A phone page in headless Chrome pairs with a test bridge through the relay, as in
// bridge/accent-e2e.ts. It picks "Apple on the Mac", and dictates a sentence that `say` speaks into the fake microphone of
// Chrome. The check passes when the parts of the sound go through the relay with `stt=mac`, and the text of the Mac comes
// back to the phone. It needs the network (relay.yonder.so), Chrome for Testing and yonder-dictate (a build of the app),
// so GitHub does not run it. It uses no credits, and it does not touch the bridge on port 7787 or ~/.config/yonder.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { wav } from "./dictate";
import { CHROME, closeChrome } from "./test-chrome";

const WT = resolve(import.meta.dir, "..");
const TMP = mkdtempSync(join(tmpdir(), "yonder-stt-e2e-"));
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
writeFileSync(join(CONFIG, "config.json"), JSON.stringify({}));
const MARK = crypto.randomUUID();
process.env.YONDER_RELAY_MARK = MARK; // Before relay.ts loads.
process.env.YONDER_PORT = String(PORT); // relay.ts takes the mark only with a test port.

// The fake microphone plays the file in a loop (the sandbox of the audio service is off, else it reads only zeros), so the sentence has 1 s of silence before it and 4 s after it.
const SENTENCE = "Open the landing page project and make the hero title bigger.";
const said = join(TMP, "say.wav");
Bun.spawnSync(["say", "--data-format=LEI16@16000", "-o", said, SENTENCE]);
const bytes = readFileSync(said);
const silence = (s: number) => Buffer.alloc(32000 * s);
const MIC = join(TMP, "mic.wav");
writeFileSync(MIC, wav(Buffer.concat([silence(1), bytes.subarray(bytes.indexOf("data") + 8), silence(4)])));

const chromePort = free();
const chrome = Bun.spawn([CHROME, "--headless=new", `--remote-debugging-port=${chromePort}`, `--user-data-dir=${join(TMP, "chrome")}`, "--use-mock-keychain", "--password-store=basic", "--no-first-run", "--no-default-browser-check", "--use-fake-ui-for-media-stream", "--disable-features=AudioServiceSandbox", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${MIC}`, "--autoplay-policy=no-user-gesture-required", "about:blank"], { stdout: "ignore", stderr: "ignore" });
const env = { ...process.env, HOME, YONDER_PORT: String(PORT), YONDER_RELAY_MARK: MARK };
const bridge = Bun.spawn(["bun", join(WT, "bridge/main.ts")], { env, stdout: "ignore", stderr: Bun.file(join(TMP, "bridge.log")) });
const vitePort = free();
const vite = Bun.spawn(["bunx", "vite", "--port", String(vitePort), "--strictPort"], { cwd: WT, stdout: "ignore", stderr: "ignore" });

const procs = [chrome, bridge, vite];
try {
  for (let i = 0; i < 100; i++) {
    const up = await Promise.all([`http://127.0.0.1:${PORT}/settings`, `http://127.0.0.1:${vitePort}/`, `http://127.0.0.1:${chromePort}/json/version`].map((u) => fetch(u).then(() => true, () => false)));
    if (up.every(Boolean)) break;
    await Bun.sleep(200);
  }
  // Each request of the phone that the relay brings to the bridge, so the check sees that the sound went through it.
  const relayed: string[] = [];
  const { connectRelay } = await import(join(WT, "bridge/relay.ts"));
  const relay = connectRelay("wss://relay.yonder.so", CONFIG, process.env.APNS_TEAM_ID ?? "", (req: Request) => {
    const u = new URL(req.url);
    u.port = String(PORT);
    relayed.push(u.pathname + u.search);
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
  const shot = async (name: string) => {
    await Bun.sleep(700);
    const { data } = await cdp("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(SHOTS, name), Buffer.from(data, "base64"));
    console.log(`shot: ${join(SHOTS, name)}`);
  };
  const until = async (check: string | (() => unknown), what: string, ms = 40_000) => {
    const ok = typeof check === "string" ? () => page(check) : check;
    for (let t = Date.now(); Date.now() - t < ms; await Bun.sleep(250)) if (await Promise.resolve().then(ok).catch(() => false)) return console.log(`ok: ${what}`);
    await shot("failed.png");
    throw new Error(`FAIL: timed out: ${what}`);
  };
  const click = (selector: string, text = "") =>
    until(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.textContent.includes(${JSON.stringify(text)})); return e && (e.click(), true); })()`, `click ${selector} ${text}`);

  await cdp("Page.enable");
  await cdp("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148" });
  await cdp("Emulation.setDeviceMetricsOverride", { width: 402, height: 874, deviceScaleFactor: 3, mobile: true });
  await cdp("Emulation.setSafeAreaInsetsOverride", { insets: { top: 62, bottom: 34 } });
  await cdp("Page.navigate", { url: `http://localhost:${vitePort}/` });
  await until("document.readyState === 'complete'", "the page loads");
  await page(`(async () => { const L = await import('/src/link.ts'); await L.savePairing(await L.pair(${JSON.stringify(link)}, 'iPhone')); return true })()`);
  await cdp("Page.reload");
  await until("document.readyState === 'complete' && !!document.querySelector('[role=tab]')", "the paired phone page shows");

  // Settings › Voice: the dropdown of the phone offers the recognizer of the phone and the model of Apple on the Mac.
  await click("[aria-label=Settings]");
  await click(".row.nav", "Voice");
  const STT_SELECT = `[...document.querySelectorAll('.native-select')].find((l) => l.dataset.dropdown?.includes('"mac"'))`;
  await until(`!!${STT_SELECT}`, "Speech to text offers Apple on the Mac");
  // The test bridge has no Parakeet, no whisper model and no key of the cloud, so the phone offers only these two.
  const labels = () => page(`JSON.parse(${STT_SELECT}.dataset.dropdown).map((o) => o.label).join(", ")`);
  await until(async () => (await labels()) === "On the phone, Apple on the Mac", "the phone offers only On the phone and Apple on the Mac", 10_000).catch(async (e) => {
    console.log(`the choices: ${await labels()}; hasVoiceKey("soniox"): ${await page("import('/src/voice.ts').then((v) => v.hasVoiceKey('soniox'))")}`);
    throw e;
  });
  // A pick in the native select, as the menu of iOS does it.
  await page(`(() => { const s = ${STT_SELECT}.querySelector('select'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'mac'); s.dispatchEvent(new Event('change', { bubbles: true })); return true })()`);
  await until("localStorage.getItem('stt') === 'mac'", "the phone keeps Apple on the Mac");
  await page(`${STT_SELECT}.scrollIntoView({ block: 'center' }), true`);
  await shot("phone-speech-to-text.png");

  // A dictation of the phone: the sound goes through the relay to the bridge, and the Mac makes the words.
  await page(`(async () => {
    const D = await import('/src/dictate.ts');
    window.__said = '';
    window.__error = '';
    window.__dictation = await D.dictate((t) => (window.__said = t), (e) => (window.__error = e));
    return true;
  })()`);
  await until("/hero/i.test(window.__said) || !!window.__error", "the words come back while the phone talks", 30_000);
  const error = await page("window.__error");
  if (error) throw new Error(`FAIL: the dictation failed: ${error}`);
  await Bun.sleep(1500);
  const t0 = Date.now();
  const text: string = await page("window.__dictation.stop().then((t) => (typeof t === 'string' ? t : JSON.stringify(t)))");
  console.log(`ok: the last text came ${Date.now() - t0} ms after the stop`);
  if (!/landing page/i.test(text) || !/hero title/i.test(text)) throw new Error(`FAIL: the text is ${JSON.stringify(text)}`);
  console.log(`ok: the Mac made the text of the phone: ${JSON.stringify(text)}`);
  const parts = relayed.filter((p) => p.startsWith("/dictate?") && p.includes("stt=mac"));
  if (!parts.length) throw new Error(`FAIL: no part of the sound went through the relay (${relayed.filter((p) => p.startsWith("/dictate")).slice(0, 3).join(" ")})`);
  console.log(`ok: ${parts.length} parts of the sound went through the relay with stt=mac`);
  console.log(`shots: ${SHOTS}`);
} finally {
  await closeChrome(chrome, join(TMP, "chrome"));
  for (const p of procs) p.kill();
  if (!process.env.KEEP) rmSync(join(TMP, "home"), { recursive: true, force: true });
}
// The socket of the relay keeps the process alive.
process.exit(0);
