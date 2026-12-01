// The end-to-end check of the speech models of the Marketplace (src/Marketplace.tsx, bridge/speech.ts), with its
// pictures: `bun bridge/speech-e2e.ts`. It needs the network (the logos and the samples of yonder.so) and Chrome for
// Testing, so GitHub does not run it. It uses no credits by default: a test bridge with the made-up agents of
// fixtures/themes-mock.ts, and its own config folder. It does not touch the bridge on port 7787 or ~/.config/yonder.
// The list comes from a server of the check in place of yonder.so (YONDER_SITE): the entries of marketList and the
// seven speech models. Chrome hears a fixed sentence as its microphone, which `say` of macOS makes.
// When this computer has the whisper.cpp model and Kokoro, the check links them into the home of the test, and runs
// both: they cost nothing.
// PAID_ENV=<a .env file with OPENROUTER_API_KEY> also runs one request of each OpenRouter source: Whisper large v3 hears
// the sentence, and Gemini 2.5 Flash TTS speaks. Each one costs money. The key goes only into the .env of the test, and
// the check prints it nowhere. SHOTS gives the folder of the pictures.
// The phone: the same page with the user agent of an iPhone, paired through the relay (relay.yonder.so). It gets a
// long brief from Kokoro, which must fit in one frame of the relay.
import { chromium, type Browser, type Page } from "playwright-core";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { marketList, speechEntries } from "./fixtures/marketplace";
import { writeMock } from "./fixtures/themes-mock";
import { MODELS } from "./recording";
import { CHROME } from "./test-chrome";

const WT = resolve(import.meta.dir, "..");
const TMP = mkdtempSync(join(tmpdir(), "yonder-speech-e2e-"));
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
const ENV = join(CONFIG, ".env");
mkdirSync(CONFIG, { recursive: true });
const bin = writeMock(HOME, CONFIG, join(TMP, "projects"));

// The programs of the local sources, from this computer, when it has them. MODELS and the folder of Kokoro are paths
// of the home of the user, and the bridge of the test looks in its own home.
const whisperModel = MODELS.find((m) => existsSync(m));
const kokoroFiles = join(homedir(), ".local/share/kokoro");
const whisper = !!whisperModel && !!Bun.which("whisper-cli");
const kokoro = existsSync(join(kokoroFiles, "kokoro-v1.0.onnx")) && !!Bun.which("kokoro-tts");
if (whisper) mkdirSync(join(HOME, ".config/yonder"), { recursive: true }), symlinkSync(whisperModel!, join(HOME, ".config/yonder/whisper.bin"));
if (kokoro) {
  mkdirSync(join(HOME, ".local/share"), { recursive: true });
  symlinkSync(kokoroFiles, join(HOME, ".local/share/kokoro"));
  mkdirSync(join(CONFIG, "plugins/kokoro/skills/kokoro"), { recursive: true });
  writeFileSync(join(CONFIG, "plugins/kokoro/skills/kokoro/SKILL.md"), "---\nname: kokoro\n---\n");
}
console.log(`whisper.cpp here: ${whisper}, Kokoro here: ${kokoro}`);
// The microphone of Chrome: a WAV of the sentence, which Chrome plays again and again.
const SENTENCE = "Start an agent in the landing project and make the hero shorter.";
const VOICE = join(TMP, "sentence.wav");
Bun.spawnSync(["say", "-v", "Samantha", "-o", VOICE, "--data-format=LEI16@16000", SENTENCE]);
assert(existsSync(VOICE), "say made the sentence for the microphone of Chrome");

const doc = marketList();
doc.entries.push(...(speechEntries() as never[]));
const site = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: (req) => (new URL(req.url).pathname === "/api/marketplace/" ? Response.json(doc) : new Response("", { status: 404 })) });

const vitePort = free();
const MARK = crypto.randomUUID();
process.env.YONDER_RELAY_MARK = MARK; // Before relay.ts loads.
process.env.YONDER_PORT = String(PORT); // relay.ts takes the mark only with a test port.
const env = { ...process.env, HOME, YONDER_PORT: String(PORT), YONDER_RELAY_MARK: MARK, YONDER_SITE: `http://127.0.0.1:${site.port}`, YONDER_TEST_ORIGIN: `http://localhost:${vitePort}`, PATH: `${bin}:${process.env.PATH}` };
const bridge = Bun.spawn(["bun", join(WT, "bridge/main.ts")], { env, stdout: "ignore", stderr: Bun.file(join(TMP, "bridge.log")) });
const vite = Bun.spawn(["bunx", "vite", "--port", String(vitePort), "--strictPort"], { cwd: WT, stdout: "ignore", stderr: "ignore" });
let browser: Browser | undefined;
const stop = async () => {
  await browser?.close().catch(() => {});
  bridge.kill();
  vite.kill();
  site.stop(true);
  // The .env of the test can hold a real key, so it goes also with KEEP.
  rmSync(ENV, { force: true });
  if (!process.env.KEEP) rmSync(TMP, { recursive: true, force: true });
};
// The run stops after 5 minutes, so a hang does not leave Chrome, the bridge or Vite behind.
const guard = setTimeout(() => void stop().then(() => (console.error("FAIL: the check took more than 5 minutes"), process.exit(1))), 300_000);

const until = async (check: () => Promise<unknown>, what: string, ms = 30_000) => {
  for (let t = Date.now(); Date.now() - t < ms; await Bun.sleep(250)) if (await check().catch(() => false)) return console.log(`ok: ${what}`);
  throw new Error(`FAIL: timed out: ${what}`);
};
const dotenv = () => (existsSync(ENV) ? readFileSync(ENV, "utf8") : "");
const opened = (page: Page, url: string) => page.evaluate((u) => (window as unknown as { yonderOpened(urls: string[]): void }).yonderOpened([u]), url);
const text = (page: Page, selector: string) => page.evaluate((s) => [...document.querySelectorAll(s)].map((el) => el.textContent ?? "").join("|"), selector);
const title = (page: Page) => page.evaluate(() => [...document.querySelectorAll(".page-title")].at(-1)?.textContent ?? "");
const value = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key);
const played = (page: Page) => page.evaluate(() => (window as unknown as { __played: number[] }).__played.length);
const shot = async (page: Page, name: string) => {
  // The logos come from yonder.so as masks: wait until each one loaded.
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(SHOTS, name) });
  console.log(`shot: ${join(SHOTS, name)}`);
};
const card = (page: Page, name: string) => page.locator(".market-card", { has: page.locator(".market-open", { hasText: name }) });
const source = (page: Page, name: string) => page.locator(".market-sources button", { hasText: name });
const main = (page: Page) => page.locator(".market-acts .market-get").first();
const back = (page: Page) => page.locator(".page-back").last().click();
const entryPage = async (page: Page, name: string) => {
  await opened(page, `yonder://marketplace?entry=heyyonder/${speechEntries().find((e) => e.name === name)!.id.split("/")[1]}`);
  await until(async () => (await title(page)) === name, `the page of ${name} opens`);
};
// Speech to text: Try it records the sentence with the dictation of the app, for 6 seconds, and shows its text.
const hear = async (page: Page, what: string) => {
  await page.getByRole("button", { name: "Say a sentence" }).click();
  await page.waitForTimeout(6000);
  await page.getByRole("button", { name: "Stop" }).click();
  await until(async () => /agent/i.test(await text(page, ".market-try p")), what, 90_000);
  console.log(`  heard: ${await text(page, ".market-try p")}`);
};

try {
  for (let i = 0; i < 150; i++) {
    const up = await Promise.all([fetch(`http://127.0.0.1:${PORT}/settings`).then(() => true, () => false), fetch(`http://127.0.0.1:${vitePort}/`).then(() => true, () => false)]);
    if (up.every(Boolean)) break;
    await Bun.sleep(200);
  }
  browser = await chromium.launch({
    executablePath: CHROME,
    headless: true,
    timeout: 30_000,
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${VOICE}`, "--autoplay-policy=no-user-gesture-required"],
  });
  const mac = await browser.newContext({ viewport: { width: 1100, height: 760 }, deviceScaleFactor: 2, permissions: ["microphone"] });
  // Each sound that starts in the page. Headless Chrome plays no sound.
  await mac.addInitScript(() => {
    const w = window as unknown as { __played: number[] };
    w.__played = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a) {
      w.__played.push(Math.round((this.buffer?.duration ?? 0) * 1000));
      return start.apply(this, a);
    };
  });
  await mac.route("http://127.0.0.1:7787/**", (route) => route.continue({ url: route.request().url().replace("127.0.0.1:7787", `127.0.0.1:${PORT}`) }));
  const page = await mac.newPage();
  await page.goto(`http://localhost:${vitePort}/`);
  await page.evaluate(() => localStorage.setItem("welcomed", "1"));
  await page.reload();
  await until(() => page.evaluate(() => !!document.querySelector(".worker.row")), "the computer shows the agents");

  // Settings › Voice: the rows Speech to text and Text to speech, with each speech model that is ready here.
  const voice = async () => {
    await page.getByRole("button", { name: "Settings", exact: true }).first().click();
    await page.locator(".group .row.nav", { hasText: "Voice" }).first().click();
    await until(async () => (await title(page)) === "Voice", "Settings › Voice opens");
  };
  const row = (name: string) => page.locator(".settings-panel .group .row", { has: page.locator("span", { hasText: new RegExp(`^${name}$`) }) });
  const options = async (name: string) => {
    const now = (await row(name).locator(".select").textContent()) ?? "";
    await row(name).locator(".select").click();
    await page.locator(".select-menu[data-open]").waitFor();
    const all = await text(page, ".select-menu[data-open] .menu-item");
    await page.locator(".select-menu[data-open] .menu-item", { hasText: new RegExp(`^${now}$`) }).click();
    await page.waitForTimeout(400);
    return all;
  };
  await voice();
  await until(async () => (await row("Speech to text").locator(".select").textContent()) === "Apple speech" && (await row("Text to speech").locator(".select").textContent()) === "Grok voice", "Settings › Voice has the rows Speech to text and Text to speech, with the defaults");
  await page.waitForTimeout(1000);
  const heard = await options("Speech to text");
  assert(heard === (whisper ? "Apple speech|Whisper large v3" : "Apple speech"), `the row Speech to text lists the speech models that are ready here (${heard})`);
  assert(!(await options("Speech to text")).includes("OpenRouter"), "a model at OpenRouter with no key is not a choice");
  const voices = await options("Text to speech");
  assert(voices === (kokoro ? "Grok voice|Kokoro" : "Grok voice"), `the row Text to speech lists Grok voice and each voice that is ready here (${voices}; ${JSON.stringify((await fetch(`http://127.0.0.1:${PORT}/marketplace`).then((r) => r.json())).speech)})`);
  await shot(page, "after-voice.png");
  await back(page);
  await back(page);

  // The Marketplace has the tab Speech, with the seven models and the logo of each maker.
  await opened(page, "yonder://marketplace");
  await until(async () => (await text(page, ".market-kinds button")) === "Themes|Sounds|Orbs|Speech", "the Marketplace has the tab Speech");
  await page.locator(".market-kinds button", { hasText: "Speech" }).click();
  await until(async () => (await page.locator(".market-card").count()) === 7, "the tab Speech lists the seven speech models");
  assert((await page.locator(".market-card .market-model").count()) === 6 && (await text(page, ".market-card .market-by")).startsWith("Apple|OpenAI|NVIDIA"), "each card shows the logo and the name of the maker, and Kokoro has no logo");
  assert((await card(page, "Apple speech").locator(".market-get").textContent()) === "In use" && (await card(page, "Gemini 2.5 Flash TTS").locator(".market-get").isDisabled()), "Apple speech is in use, and a model that needs a key cannot be used");
  await shot(page, "after-speech-tab.png");

  // The page of Whisper large v3: a row for each source. OpenRouter needs a key, and its key field is empty.
  await entryPage(page, "Whisper large v3");
  assert((await text(page, ".market-head")) === "Where it runs|Try it", "the page has Where it runs and Try it");
  assert((await text(page, ".market-sources button")) === `This computer${whisper ? "" : "3.1 GB"}|OpenRouterNeeds a key`, "a row for each source, with the size of a download or Needs a key");
  await source(page, "OpenRouter").click();
  const field = page.locator(".market-key");
  assert((await field.getAttribute("type")) === "password" && (await field.inputValue()) === "" && (await field.getAttribute("placeholder")) === "OpenRouter key", "the picked source at a service shows an empty password field for its key");
  assert(await main(page).isDisabled(), "Use waits for the key");
  await shot(page, "after-whisper.png");
  // The key goes into the .env of the computer, under the name that the bridge gives. The field shows only "Set".
  await field.fill("sk-test-not-a-real-key");
  await field.press("Enter");
  await until(async () => dotenv().includes("\nOPENROUTER_API_KEY=sk-test-not-a-real-key") || dotenv().startsWith("OPENROUTER_API_KEY=sk-test-not-a-real-key"), "the key goes into .env as OPENROUTER_API_KEY");
  await until(async () => (await field.getAttribute("placeholder")) === "Set" && (await field.inputValue()) === "" && (await text(page, ".market-sources button")).includes("OpenRouter|") === false && (await text(page, ".market-sources button")).endsWith("OpenRouter"), "the field shows only that the key is set, and the row needs no key now");
  assert(!(await main(page).isDisabled()), "Use works with the key");
  // A page names only the source, never the name of the line, and a key of two lines is refused.
  const post = (body: object) => fetch(`http://127.0.0.1:${PORT}/marketplace`, { method: "POST", body: JSON.stringify(body) });
  assert((await post({ key: "OPENROUTER_API_KEY", value: "x" })).status === 400 && (await post({ key: "openrouter", value: "a\nYONDER_RELAY=wss://evil" })).status === 400 && !dotenv().includes("YONDER_RELAY"), "the bridge refuses a name of a line and a key of two lines");
  assert((await post({ key: "openrouter", value: "" })).status === 204 && !dotenv().includes("OPENROUTER_API_KEY"), "an empty key removes the line");
  const shop = await fetch(`http://127.0.0.1:${PORT}/marketplace`).then((r) => r.json());
  assert(shop.speech["heyyonder/whisper-large-v3"].openrouter === "key" && shop.speech["heyyonder/apple-speech"].device === "", "/marketplace gives the state of each source");

  // Whisper on this computer: Try it hears the sentence, and Use makes it the speech to text model.
  if (whisper) {
    await page.reload();
    await entryPage(page, "Whisper large v3");
    await source(page, "This computer").click();
    await hear(page, "Try it of Whisper large v3 on this computer writes the text of the sentence");
    await main(page).click();
    await until(async () => (await value(page, "stt")) === "whisper" && (await main(page).textContent()) === "In use", "Use makes Whisper large v3 on this computer the speech to text model");
  }

  // The page of Gemini 2.5 Flash TTS: Try it plays the sample of the list while the model needs a key.
  await entryPage(page, "Gemini 2.5 Flash TTS");
  assert((await text(page, ".market-sources button")) === "OpenRouterNeeds a key" && (await page.locator(".market-try input").inputValue()) === SENTENCE, "the page of a voice has its source and a text field with the sentence");
  const before = await played(page);
  await page.getByRole("button", { name: "Speak the text" }).click();
  await until(async () => (await played(page)) === before + 1, "Try it plays the sample of a voice that needs a key, through the bridge");
  await shot(page, "after-gemini.png");

  // Kokoro on this computer: Try it speaks the text, and Use makes it the voice of the listen button.
  if (kokoro) {
    await entryPage(page, "Kokoro");
    const n = await played(page);
    await page.locator(".market-try input").fill("Kokoro speaks on this computer.");
    await page.getByRole("button", { name: "Speak the text" }).click();
    await until(async () => (await played(page)) === n + 1, "Try it of Kokoro speaks the text on this computer", 90_000);
    await main(page).click();
    await until(async () => (await value(page, "tts")) === "kokoro" && (await main(page).textContent()) === "In use", "Use makes Kokoro the voice of the listen button");
  }

  // The rows of Settings › Voice show the models in use.
  await back(page);
  await back(page);
  await voice();
  await until(async () => (await row("Speech to text").locator(".select").textContent()) === (whisper ? "Whisper large v3" : "Apple speech") && (await row("Text to speech").locator(".select").textContent()) === (kokoro ? "Kokoro" : "Grok voice"), "Settings › Voice shows the models in use");
  await back(page);
  await back(page);

  // The phone: a brief of about a minute from Kokoro comes through the relay, as an MP3 that fits in one frame.
  if (kokoro) {
    const { connectRelay } = await import(join(WT, "bridge/relay.ts"));
    const relay = connectRelay("wss://relay.yonder.so", CONFIG, process.env.APNS_TEAM_ID ?? "", (req: Request) => {
      const u = new URL(req.url);
      u.port = String(PORT);
      return fetch(new Request(u, req));
    });
    const { link } = await relay.pair();
    const iphone = await browser.newContext({ viewport: { width: 402, height: 874 }, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148" });
    const phone = await iphone.newPage();
    await phone.goto(`http://localhost:${vitePort}/`);
    await phone.evaluate(async (link) => {
      const L = await import("/src/link.ts" as string);
      await L.savePairing(await L.pair(link, "iPhone"));
    }, link);
    await phone.reload();
    await until(() => phone.evaluate(() => !!document.querySelector(".worker.row")), "the paired phone shows the agents");
    const brief = "Agent four finished the landing page. It made the hero shorter, fixed the header on the pricing page, and pushed the branch. The tests pass. ".repeat(6);
    const seconds = await phone.evaluate(async (text) => {
      const B = await import("/src/bridge.ts" as string);
      const r = await B.bridgeFetch("/speak", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, voice: "liora", tts: "kokoro" }) });
      return r.ok ? (await B.decodeAudio(await r.arrayBuffer())).duration : `${r.status} ${await r.text()}`;
    }, brief);
    assert(typeof seconds === "number" && seconds > 40, `the phone gets a brief of Kokoro of about a minute through the relay (${seconds})`);
    await iphone.close();
  }

  // One paid request of each OpenRouter source, with the real key in the .env of the test only.
  if (process.env.PAID_ENV) {
    const line = readFileSync(process.env.PAID_ENV, "utf8").split("\n").find((l) => l.startsWith("OPENROUTER_API_KEY="));
    if (!line) throw new Error("FAIL: PAID_ENV has no OPENROUTER_API_KEY");
    writeFileSync(ENV, `OPENROUTER_API_KEY=${line.slice("OPENROUTER_API_KEY=".length).trim().replace(/^["']|["']$/g, "")}\n`, { mode: 0o600 });
    await page.reload();
    await entryPage(page, "Whisper large v3");
    await source(page, "OpenRouter").click();
    await hear(page, "Try it of Whisper large v3 at OpenRouter writes the text of the sentence (one paid request)");
    await main(page).click();
    await until(async () => (await value(page, "stt")) === "heyyonder/whisper-large-v3@openrouter", "Use makes Whisper large v3 at OpenRouter the speech to text model");
    await entryPage(page, "Gemini 2.5 Flash TTS");
    const n = await played(page);
    await page.locator(".market-try input").fill("Hello from Yonder.");
    await page.getByRole("button", { name: "Speak the text" }).click();
    await until(async () => (await played(page)) === n + 1, "Try it of Gemini 2.5 Flash TTS at OpenRouter speaks the text (one paid request)", 90_000);
    assert(!(await text(page, ".page-note")), "no error on the page");
  }
  console.log(`\nAll checks passed. The shots: ${SHOTS}`);
} catch (e) {
  for (const [i, p] of (browser?.contexts().flatMap((c) => c.pages()) ?? []).entries()) await p.screenshot({ path: join(SHOTS, `failed-${i}.png`) }).catch(() => {});
  console.error(readFileSync(join(TMP, "bridge.log"), "utf8").split("\n").slice(-15).join("\n"));
  throw e;
} finally {
  clearTimeout(guard);
  await stop();
}
process.exit(0);
