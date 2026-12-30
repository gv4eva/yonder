// The end-to-end check of Settings › Marketplace (src/Marketplace.tsx), with its pictures: `bun bridge/marketplace-e2e.ts`.
// It needs the network (relay.yonder.so, and GitHub for the one theme that downloads) and Chrome for Testing, so GitHub
// does not run it. It uses no credits: a test bridge with the made-up agents of fixtures/themes-mock.ts and a stand-in
// for Claude Code. It does not touch the bridge on port 7787 or ~/.config/yonder. The list comes from a server of the
// check in place of yonder.so (YONDER_SITE): each built-in theme, a style that the app does not have (the Terminal
// style at a fixed commit, as "Night"), an own screen that the app does not have, the built-in pack of sounds, and a
// pack that the app does not have (the files of the built-in pack at a fixed commit, as "Bells"), the built-in orbs,
// and an orb that the app does not have (the file of Calm at a fixed commit, as "Drift"). Chrome gets each picture from
// themes/ of this checkout. Headless Chrome plays no sound, so the page counts each sound that starts.
// The computer: the page under Vite, with each request for 127.0.0.1:7787 sent to the test bridge. The phone: the same
// page with the user agent of an iPhone, paired through the relay. SHOTS gives the folder of the pictures.
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { marketList, orbEntry, RAW, soundEntry } from "./fixtures/marketplace";
import { writeMock } from "./fixtures/themes-mock";
import { CHROME } from "./test-chrome";
import { SAMPLES } from "./ui";

// The cards of the list: each built-in theme, and the style and the own screen that the app does not have. The phone
// lists the own screen that it does not have only off the iPhone.
const CARDS = Object.keys(SAMPLES).length + 2;

const WT = resolve(import.meta.dir, "..");
const TMP = mkdtempSync(join(tmpdir(), "yonder-marketplace-e2e-"));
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
const bin = writeMock(HOME, CONFIG, join(TMP, "projects"));

// A commit of the repository of the app that has themes/terminal/theme.json with this sha256.
const COMMIT = "194965b0b823de6c95eac8ce29c621c76f0a5b21";
const doc = marketList(COMMIT);
const extra = (id: string, name: string, about: string, theme: object) => ({ ...doc.entries[3], id, name, about, long: about, theme });
const at = `${RAW}/${COMMIT}/themes`;
doc.entries.push(
  extra("heyyonder/night", "Night", "The Terminal style, as a download.", { builtin: null, screen: false, files: [{ name: "theme.json", url: `${at}/terminal/theme.json`, sha256: "02c93ca3e7472349cc0d1cf9ba7882d4acf9e18de82db9f46000e2249b49df4f" }] }),
  extra("heyyonder/arcade", "Arcade", "An own screen that this app does not have, with a wrong hash.", { builtin: null, screen: true, files: [{ name: "theme.json", url: `${at}/duet/theme.json`, sha256: "" }, { name: "page.html", url: `${at}/duet/page.html`, sha256: "" }] }),
);
// A commit of the repository of the app that has the four files of public/sounds/yonder/.
doc.entries.push(soundEntry("heyyonder/bells", "Bells", "bb03e95e08467d5cf96735885d9fdda66f05b19d", null));
// A commit of the repository of the app that has orbs/calm/orb.json.
doc.entries.push(orbEntry("heyyonder/drift", "Drift", "793b22256e698066b7d5bacc37471f3f48e2ffdf", null, "calm"));
const site = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: (req) => (new URL(req.url).pathname === "/api/marketplace/" ? Response.json(doc) : new Response("", { status: 404 })) });

const vitePort = free();
const env = { ...process.env, HOME, YONDER_PORT: String(PORT), YONDER_RELAY_MARK: MARK, YONDER_SITE: `http://127.0.0.1:${site.port}`, YONDER_TEST_ORIGIN: `http://localhost:${vitePort}`, PATH: `${bin}:${process.env.PATH}` };
const bridge = Bun.spawn(["bun", join(WT, "bridge/main.ts")], { env, stdout: "ignore", stderr: Bun.file(join(TMP, "bridge.log")) });
const vite = Bun.spawn(["bunx", "vite", "--port", String(vitePort), "--strictPort"], { cwd: WT, stdout: "ignore", stderr: "ignore" });
let browser: Browser | undefined;
const stop = async () => {
  await browser?.close().catch(() => {});
  bridge.kill();
  vite.kill();
  site.stop(true);
  if (!process.env.KEEP) rmSync(HOME, { recursive: true, force: true });
};
// The run stops after 5 minutes, so a hang does not leave Chrome, the bridge or Vite behind.
const guard = setTimeout(() => void stop().then(() => (console.error("FAIL: the check took more than 5 minutes"), process.exit(1))), 300_000);

const until = async (check: () => Promise<unknown>, what: string, ms = 30_000) => {
  for (let t = Date.now(); Date.now() - t < ms; await Bun.sleep(250)) if (await check().catch(() => false)) return console.log(`ok: ${what}`);
  throw new Error(`FAIL: timed out: ${what}`);
};
const phoneJson = () => {
  try {
    return JSON.parse(readFileSync(join(CONFIG, "phone.json"), "utf8"));
  } catch {
    return {};
  }
};
// Chrome gets each picture of a theme from this checkout, and the picture of the author from src/.
const pictures = (context: BrowserContext) =>
  Promise.all([
    context.route("https://raw.githubusercontent.com/**", (route) => {
      const file = join(WT, "themes", new URL(route.request().url()).pathname.split("/themes/")[1] ?? "none");
      return existsSync(file) ? route.fulfill({ path: file }) : route.fulfill({ status: 404 });
    }),
    context.route("https://yonder.so/logo.svg", (route) => route.fulfill({ path: join(WT, "src/logo.svg") })),
  ]);
const opened = (page: Page, url: string) => page.evaluate((u) => (window as unknown as { yonderOpened(urls: string[]): void }).yonderOpened([u]), url);
const text = (page: Page, selector: string) => page.evaluate((s) => [...document.querySelectorAll(s)].map((el) => el.textContent ?? "").join("|"), selector);
// The title of the page at the top: the Settings, a section, or the page of an entry.
const title = (page: Page) => page.evaluate(() => [...document.querySelectorAll(".page-title")].at(-1)?.textContent ?? "");
// The look of the fake phone on the computer (looks.json).
const phoneLook = () => {
  try {
    return Object.values(JSON.parse(readFileSync(join(CONFIG, "looks.json"), "utf8")))[0] as Record<string, unknown>;
  } catch {
    return {};
  }
};
// The screen in use of the page. The window of the computer keeps it for itself, and a phone gives it to looks.json.
const inUse = (page: Page) => page.evaluate(() => localStorage.getItem("ui"));
const look = (page: Page) => page.evaluate(() => document.documentElement.dataset.look);
const shot = async (page: Page, name: string) => {
  await page.waitForFunction(() => [...([...document.querySelectorAll(".page")].at(-1)?.querySelectorAll<HTMLImageElement>(".market-shot img") ?? [])].slice(0, 3).every((i) => i.naturalWidth > 0));
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(SHOTS, name) });
  console.log(`shot: ${join(SHOTS, name)}`);
};
// Each sound that starts in the page, with its length in ms.
const ears = (context: BrowserContext) =>
  context.addInitScript(() => {
    const w = window as unknown as { __played: number[] };
    w.__played = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a) {
      w.__played.push(Math.round((this.buffer?.duration ?? 0) * 1000));
      return start.apply(this, a);
    };
  });
const played = (page: Page) => page.evaluate(() => (window as unknown as { __played: number[] }).__played.slice());
const sounds = (page: Page) => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith("sound.")).map((k) => [k, localStorage.getItem(k)])));
const orbValue = (page: Page) => page.evaluate(() => localStorage.getItem("orb"));
// The layers of the orb in the talk view or on the page of an orb, and if its ring moves.
const layers = (page: Page, root: string) => page.evaluate((r) => [...document.querySelectorAll(`${r} .orb > svg`)].map((s) => s.getAttribute("class")).join(","), root);
const moves = (page: Page, root: string) =>
  page.evaluate(async (r) => {
    const d = () => document.querySelector(`${r} .orb-ink`)?.getAttribute("d");
    const first = d();
    await new Promise((ok) => setTimeout(ok, 400));
    return !!first && first !== d();
  }, root);
const card = (page: Page, name: string) => page.locator(".market-card, .market-row", { has: page.locator(".market-open", { hasText: name }) });

try {
  for (let i = 0; i < 150; i++) {
    const up = await Promise.all([fetch(`http://127.0.0.1:${PORT}/settings`).then(() => true, () => false), fetch(`http://127.0.0.1:${vitePort}/`).then(() => true, () => false)]);
    if (up.every(Boolean)) break;
    await Bun.sleep(200);
  }
  browser = await chromium.launch({ executablePath: CHROME, headless: true, timeout: 30_000 });

  // The computer.
  const mac = await browser.newContext({ viewport: { width: 1100, height: 760 }, deviceScaleFactor: 2 });
  await pictures(mac);
  await ears(mac);
  // The links that the page gave to the bridge (src/NewTask.tsx), and the task of the agent that the page started.
  let links = 0;
  let told = "";
  await mac.route("http://127.0.0.1:7787/**", (route) => {
    if (new URL(route.request().url()).pathname === "/link") links++;
    const body = route.request().postData() ?? "";
    if (body.includes('"start_worker"')) told = body;
    return route.continue({ url: route.request().url().replace("127.0.0.1:7787", `127.0.0.1:${PORT}`) });
  });
  const page = await mac.newPage();
  await page.goto(`http://localhost:${vitePort}/`);
  await page.evaluate(() => localStorage.setItem("welcomed", "1"));
  await page.reload();
  await until(() => page.evaluate(() => !!document.querySelector(".worker.row")), "the computer shows the agents");

  // Settings › Sounds: one row for each event, with the sounds of today, and Off for Finished and Needs you.
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(SHOTS, "mac-settings-list.png") });
  await page.locator(".group .row.nav", { hasText: "Sounds" }).click();
  await until(async () => (await title(page)) === "Sounds", "Settings › Sounds opens");
  const soundRows = () => text(page, ".settings-panel .group .row");
  assert((await soundRows()) === "New agentYonder|Voice noteYonder|DoneYonder|FinishedOff|Needs youOff|Call startsYonder|Call endsYonder", "Settings › Sounds has a row for each event, with the sounds of today");
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(SHOTS, "mac-sounds.png") });
  const heard = (await played(page)).length;
  await page.locator(".settings-panel .group .row", { hasText: "Done" }).locator("span").first().click();
  await until(async () => (await played(page)).length === heard + 1 && (await played(page)).at(-1)! > 100, "a tap on a row plays its sound, the drip of the built-in pack");
  await page.locator(".settings-panel .group .row", { hasText: "Finished" }).locator("span").first().click();
  await page.waitForTimeout(500);
  assert((await played(page)).length === heard + 1, "a row that is Off plays nothing");
  await page.locator(".page-back").last().click();
  await page.locator(".page-back").last().click();

  // The Marketplace has a tab for each kind. The page of a pack has a play button for each sound, also before the
  // install: the bridge gets the file from GitHub with the checks of an install, and saves nothing.
  await opened(page, "yonder://marketplace");
  await until(async () => (await text(page, ".market-kinds button")) === "Themes|Sounds|Orbs", "the Marketplace has a tab for each kind");
  await page.locator(".market-kinds button", { hasText: "Sounds" }).click();
  await until(async () => (await text(page, ".market-card .market-open")).startsWith("Yonder") && (await page.locator(".market-card").count()) === 2, "the tab Sounds lists the packs");
  assert((await page.locator(".market-card").first().locator(".market-get").textContent()) === "In use" && (await card(page, "Bells").locator(".market-get").textContent()) === "Install", "the built-in pack is in use, and the other pack says Install");
  await page.screenshot({ path: join(SHOTS, "mac-sounds-list.png") });
  await card(page, "Bells").locator(".market-open").click();
  await until(async () => (await title(page)) === "Bells", "a tap on a pack opens its page");
  assert((await text(page, ".market-sounds li")) === "New agent|Voice note|Done|Finished|Needs you|Call starts|Call ends", "the page of a pack has a row for each event of its files");
  const before = (await played(page)).length;
  await page.getByRole("button", { name: "Play Done" }).click();
  await until(async () => (await played(page)).length === before + 1, "the play button plays a sound of a pack that is not installed", 30_000);
  assert(!existsSync(join(CONFIG, "sounds", "bells")), "the play button saves nothing");
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(SHOTS, "mac-pack.png") });

  // Install downloads each file, checks it, saves the pack, and uses it at once with Keep or Back. An event that is Off
  // stays Off.
  await page.locator(".market-acts .primary").click();
  await until(async () => (await text(page, ".keep-bar")).includes("Keep Bells?"), "Install of a pack uses it with Keep", 60_000);
  assert(JSON.parse(readFileSync(join(CONFIG, "sounds", "bells", "pack.json"), "utf8")).from === "heyyonder/bells" && existsSync(join(CONFIG, "sounds", "bells", "drip.wav")), "the bridge saved the pack with its files");
  const used = await sounds(page);
  assert(used["sound.done"] === "bells" && used["sound.call-end"] === "bells" && !used["sound.finish"], "the pack plays each event that is not Off");
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(SHOTS, "mac-pack-keep.png") });
  await page.locator(".keep-bar .go").click();
  await until(async () => (await page.locator(".keep-bar").count()) === 0 && (await page.locator(".market-acts .market-get").first().textContent()) === "In use", "Keep keeps the pack");
  // A built-in pack shows Keep too, and Back goes back to the sounds before it.
  await page.locator(".page-back").last().click();
  await page.locator(".market-card").first().locator(".market-get").click();
  await until(async () => (await text(page, ".keep-bar")).includes("Keep Yonder?") && (await sounds(page))["sound.done"] === "yonder", "Install of the built-in pack uses it with Keep");
  await page.locator(".keep-bar button", { hasText: "Back" }).click();
  await until(async () => (await sounds(page))["sound.done"] === "bells" && (await page.locator(".keep-bar").count()) === 0, "Back goes back to the sounds before");
  // A close of the page with no answer goes back too.
  await page.locator(".market-card").first().locator(".market-get").click();
  await until(async () => (await sounds(page))["sound.done"] === "yonder", "Install of the built-in pack again");
  await page.locator(".page-back").last().click();
  await until(async () => (await sounds(page))["sound.done"] === "bells" && (await page.locator(".keep-bar").count()) === 0, "a close of the page with no answer goes back to the sounds before");
  // Settings › Sounds offers the new pack, and the file comes from the bridge.
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  await page.locator(".group .row.nav", { hasText: "Sounds" }).click();
  await until(async () => (await soundRows()).startsWith("New agentBells|Voice noteBells|DoneBells|FinishedOff"), "Settings › Sounds shows the pack in use");
  const now = (await played(page)).length;
  await page.locator(".settings-panel .group .row", { hasText: "Done" }).locator("span").first().click();
  await until(async () => (await played(page)).length === now + 1, "a row plays the saved file of the pack from the bridge");
  await page.locator(".settings-panel .group .row", { hasText: "Finished" }).locator(".select").click();
  await page.locator(".select-menu .menu-item", { hasText: "Bells" }).click();
  await until(async () => (await sounds(page))["sound.finish"] === "bells" && (await played(page)).length === now + 2, "a pick in the dropdown plays the new sound");
  // The start tone of a call plays the file of the choice on the AudioContext of the call, and nothing with Off.
  const tones = await page.evaluate(async () => {
    const w = window as unknown as { __played: number[] };
    const V = await import("/src/voice.ts" as string);
    const n = w.__played.length;
    const ctx = new AudioContext();
    V.chime(true, ctx);
    await new Promise((r) => setTimeout(r, 500));
    localStorage.setItem("sound.call-start", "off");
    V.chime(true, ctx);
    await new Promise((r) => setTimeout(r, 500));
    localStorage.removeItem("sound.call-start");
    return w.__played.slice(n);
  });
  assert(tones.length === 1 && Math.abs(tones[0] - 400) < 20, `chime plays the 400 ms file of the choice, and nothing for Off (${tones})`);
  await page.locator(".page-back").last().click();
  await page.locator(".page-back").last().click();

  // The orbs: the tab Orbs lists the built-in orbs and an orb that the app does not have. A built-in orb says Use. The
  // page of an orb shows the orb move, also before the install: the bridge gets its values from GitHub with the checks
  // of an install, and saves nothing.
  await opened(page, "yonder://marketplace");
  await page.locator(".market-kinds button", { hasText: "Orbs" }).click();
  await until(async () => (await text(page, ".market-card .market-get")) === "In use|Use|Install", "the tab Orbs lists the orbs: Rings in use, Calm to use, and Drift to install");
  assert(await moves(page, ".market-card"), "the card of an orb shows the orb move");
  await card(page, "Drift").locator(".market-open").click();
  await until(async () => (await title(page)) === "Drift" && (await layers(page, ".market-entry")) === "orb-sharp", "the page of an orb that is not installed shows its orb, with the values of its file");
  assert((await moves(page, ".market-entry")) && !existsSync(join(CONFIG, "orbs", "drift")), "the orb of the page moves, and the page saves nothing");
  // Install downloads the file, checks it, saves the orb, and uses it at once with Keep or Back.
  await page.locator(".market-acts .primary").click();
  await until(async () => (await text(page, ".keep-bar")).includes("Keep Drift?") && (await orbValue(page)) === "drift", "Install of an orb uses it with Keep", 60_000);
  assert(JSON.parse(readFileSync(join(CONFIG, "orbs", "drift", "orb.json"), "utf8")).from === "heyyonder/drift", "the bridge saved the orb");
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(SHOTS, "mac-orb-keep.png") });
  await page.locator(".keep-bar button", { hasText: "Back" }).click();
  await until(async () => (await orbValue(page)) === null && (await page.locator(".keep-bar").count()) === 0, "Back goes back to the orb before");
  // An orb that is on the computer says Use, and Use needs no question.
  await until(async () => (await page.locator(".market-acts .market-get").first().textContent()) === "Use", "an installed orb says Use");
  await page.locator(".market-acts .primary").click();
  await until(async () => (await orbValue(page)) === "drift" && (await page.locator(".keep-bar").count()) === 0 && (await page.locator(".market-acts .market-get").first().textContent()) === "In use", "Use of an installed orb uses it at once");
  await page.locator(".page-back").last().click();
  // The search looks in the name and the description of each kind.
  await page.locator(".market-search input").fill("no glow");
  await until(async () => (await text(page, ".market-card .market-open > span:last-child")).replace(/Yonder/g, "") === "Calm|Drift" && (await page.locator(".market-kinds .on").count()) === 0, "the search finds the orbs by their description, in each kind");
  await page.locator(".market-search input").fill("terminal");
  await until(async () => (await text(page, ".market-card .market-open > span:last-child")).replace(/Yonder/g, "") === "Terminal|Night", "the search finds a theme by its name or its description");
  await page.screenshot({ path: join(SHOTS, "mac-search.png") });
  await page.locator(".market-search input").fill("");
  await page.locator(".page-back").last().click();
  // Settings › Appearance has the row Orb, with each orb on this computer.
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  await page.locator(".group .row.nav", { hasText: "Appearance" }).click();
  const orbRow = page.locator(".settings-panel .group .row", { has: page.locator("span", { hasText: /^Orb$/ }) });
  await until(async () => (await orbRow.locator(".select").textContent()) === "Drift", "Settings › Appearance shows the orb in use");
  await orbRow.locator(".select").click();
  await until(async () => (await text(page, ".select-menu .menu-item")) === "Rings|Calm|Drift", "the row Orb lists each orb on this computer");
  await page.locator(".select-menu .menu-item", { hasText: "Calm" }).click();
  await until(async () => (await orbValue(page)) === "calm", "a pick in the row Orb changes the orb");
  await page.screenshot({ path: join(SHOTS, "mac-appearance-orb.png") });
  await page.locator(".page-back").last().click();
  await page.locator(".page-back").last().click();
  // The talk view draws Calm with one plain layer, and Rings as before.
  await page.getByRole("button", { name: "New agent", exact: true }).first().click();
  await until(async () => (await layers(page, ".talk")) === "orb-sharp", "the talk view draws Calm with no blurred layer");
  await page.screenshot({ path: join(SHOTS, "mac-talk-calm.png") });
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.evaluate(() => localStorage.removeItem("orb"));
  await page.getByRole("button", { name: "New agent", exact: true }).first().click();
  await until(async () => (await layers(page, ".talk")) === "orb-far,orb-mid,orb-near,orb-rim,orb-sharp", "the talk view draws Rings with each layer of before");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.evaluate(() => localStorage.setItem("orb", "drift"));

  // A link opens the page of its entry, and never installs.
  await opened(page, "yonder://marketplace?entry=heyyonder/terminal");
  await until(async () => (await title(page)) === "Terminal", "a Marketplace link opens the page of its entry");
  assert((await look(page)) === "yonder" && !existsSync(join(CONFIG, "themes", "terminal")), "the link installs nothing, and the screen in use stays");
  assert((await text(page, ".market-acts button")) === "Use|Tell your agent|View on GitHub", "the page of a built-in theme has Use, Tell your agent and View on GitHub: nothing downloads");
  const srcs = () => page.evaluate(() => [...document.querySelectorAll(".market-slides img")].map((i) => i.getAttribute("src") ?? ""));
  assert((await page.locator(".market-slides .market-shot").count()) === 3 && (await page.locator(".market-dots button").count()) === 3 && (await srcs()).every((s) => s.includes("-light.")), "the page shows the 3 pictures of the light look of the app in a slider with dots");
  await shot(page, "mac-entry.png");
  await page.locator(".market-dots button").nth(2).click();
  await until(() => page.evaluate(() => document.querySelectorAll(".market-dots button")[2].hasAttribute("aria-current")), "a dot shows its picture");
  // The arrows of a mouse: the last picture has no next arrow, and the arrow before shows the picture before.
  assert(!(await page.locator(".market-arrow.next").isEnabled()), "the last picture has no next arrow");
  await page.locator(".market-arrow.prev").click();
  await until(() => page.evaluate(() => document.querySelectorAll(".market-dots button")[1].hasAttribute("aria-current")), "the arrow before shows the picture before");
  // Dark shows the same views in the dark look, and Light goes back.
  await page.locator(".market-look button", { hasText: "Dark" }).click();
  await until(async () => (await srcs()).length === 3 && (await srcs()).every((s) => s.includes("-dark.")), "Dark shows the 3 pictures of the dark look");
  await shot(page, "mac-entry-dark.png");
  await page.locator(".market-look button", { hasText: "Light" }).click();
  await until(async () => (await srcs()).every((s) => s.includes("-light.")), "Light shows the pictures of the light look again");
  // Tell your agent starts an agent with a task that names the entry.
  await page.getByRole("button", { name: "Tell your agent" }).click();
  await until(async () => (await text(page, ".market-acts button")).includes("Agent started") && told.includes("Install the theme heyyonder/terminal from the Yonder Marketplace"), "Tell your agent starts an agent with the entry in its task");
  await page.locator(".page-back").last().click();
  await until(async () => (await page.locator(".market-card").count()) === CARDS, "the computer lists the themes as a grid of cards, also an own screen that it does not have");
  assert((await page.evaluate(() => getComputedStyle(document.querySelector(".market-grid")!).gridTemplateColumns.split(" ").length)) >= 3, "the grid has 3 columns or more");
  await shot(page, "mac-list.png");

  // An entry that the list does not have shows the list.
  await opened(page, "yonder://marketplace?entry=nobody/nothing");
  await until(async () => (await page.locator(".market-card").count()) === CARDS && (await page.locator(".market-entry").count()) === 0, "a link to an entry that the list does not have shows the list");
  // A browser can put a slash before the "?". Both forms open the entry, and the page gives neither to the bridge.
  await opened(page, "yonder://marketplace/?entry=heyyonder/duet");
  await until(async () => (await title(page)) === "Duet", "a link with a slash before its query opens the page of its entry too");
  await page.waitForTimeout(1500);
  assert(links === 0 && !(await text(page, "body")).includes("blocked a link"), "the page gives no Marketplace link to the bridge");
  await page.locator(".page-back").last().click();

  // An own screen installs after the tap on Install (bridge/marketplace-check.ts checks a good one), and a file with a
  // wrong hash stops it.
  await card(page, "Arcade").locator(".market-get").click();
  await until(async () => (await text(page, ".page-note")).includes("does not match its hash"), "an own screen with a wrong hash is refused", 60_000);
  assert(!existsSync(join(CONFIG, "themes", "arcade")), "the refused theme saved nothing");

  // A style that the app does not have: the bridge downloads it from GitHub, checks its hash, and the page shows it live.
  await card(page, "Night").locator(".market-get").click();
  await until(async () => (await text(page, ".keep-bar")).includes("Keep Terminal?"), "Install of a style that downloads shows it live with Keep", 60_000);
  assert((await look(page)) === "night" && JSON.parse(readFileSync(join(CONFIG, "themes", "night", "1.json"), "utf8")).from === "heyyonder/night", "the bridge saved the style as version 1 of a theme of the user");
  assert((await page.locator(".page").count()) === 0 && !(await inUse(page)), "the Settings close for the preview, and the screen in use stays until Keep");
  await page.screenshot({ path: join(SHOTS, "mac-keep.png") });
  await page.locator(".keep-bar .go").click();
  await until(async () => (await inUse(page)) === "night" && (await look(page)) === "night", "Keep uses the theme");
  // Settings › Appearance lists it, with its version, and its row opens the Marketplace.
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(SHOTS, "mac-settings.png") });
  await page.locator(".settings-search input").fill("themes");
  await until(async () => (await text(page, ".group .row.nav")).includes("ThemesMarketplace"), "the search of the Settings finds the Marketplace");
  await page.locator(".settings-search input").fill("");
  await page.locator(".group .row.nav", { hasText: "Appearance" }).click();
  await until(async () => (await text(page, ".row.theme")).includes("from heyyonder/night"), "Settings › Appearance lists the installed theme");
  await page.locator(".row.theme").scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(SHOTS, "mac-appearance.png") });
  await page.locator(".group .row.nav", { hasText: "Marketplace" }).last().click();
  await until(async () => (await card(page, "Night").locator(".market-get").textContent()) === "In use", "the row of Appearance opens the Marketplace, and the theme in use says In use");

  // A built-in theme shows at once, and Back of the bar goes back.
  await card(page, "Playful").locator(".market-get").click();
  await until(async () => (await text(page, ".keep-bar")).includes("Keep Playful?") && (await look(page)) === "playful", "Install of a built-in theme shows it live with Keep");
  await page.locator(".keep-bar button", { hasText: "Back" }).click();
  await until(async () => (await look(page)) === "night" && (await inUse(page)) === "night", "Back goes back to the theme in use");

  // A theme that is on the computer and not in use says Use, and shows at once. The Settings are the same in an own screen.
  await page.evaluate(async () => (await import("/src/look.ts" as string)).pickScreen("dashboard"));
  await page.waitForSelector("iframe.own-screen");
  await opened(page, "yonder://marketplace");
  await until(async () => (await card(page, "Night").locator(".market-get").textContent()) === "Use" && (await card(page, "Dashboard").locator(".market-get").textContent()) === "In use", "the Marketplace opens over an own screen");
  await shot(page, "mac-own-screen.png");
  await card(page, "Night").locator(".market-get").click();
  await until(async () => (await inUse(page)) === "night" && (await card(page, "Night").locator(".market-get").textContent()) === "In use", "Use shows a theme that is on the computer");
  await mac.close();

  // The phone.
  const { connectRelay } = await import(join(WT, "bridge/relay.ts"));
  const relay = connectRelay("wss://relay.yonder.so", CONFIG, process.env.APNS_TEAM_ID ?? "", (req: Request) => {
    const u = new URL(req.url);
    u.port = String(PORT);
    return fetch(new Request(u, req));
  });
  const { link } = await relay.pair();
  const iphone = await browser.newContext({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148" });
  await pictures(iphone);
  // A phone app from before the built-in pack has no file of it.
  await iphone.route(`http://localhost:${vitePort}/sounds/**`, (route) => route.fulfill({ status: 404 }));
  const phone = await iphone.newPage();
  const cdp = await iphone.newCDPSession(phone);
  await cdp.send("Emulation.setSafeAreaInsetsOverride" as never, { insets: { top: 62, bottom: 34 } } as never);
  await phone.goto(`http://localhost:${vitePort}/`);
  await phone.evaluate(async (link) => {
    const L = await import("/src/link.ts" as string);
    await L.savePairing(await L.pair(link, "iPhone"));
  }, link);
  await phone.reload();
  await until(() => phone.evaluate(() => !!document.querySelector(".worker.row")), "the paired phone shows the agents");
  // The phone starts with the screen of the computer (phone.json). The pictures show the default screen.
  await phone.evaluate(async () => (await import("/src/look.ts" as string)).pickScreen("yonder"));

  await opened(phone, "yonder://marketplace");
  await until(async () => (await phone.locator(".group .market-row").count()) === CARDS - 1, "the phone lists the themes as rows, through the relay");
  assert(!(await text(phone, ".market-open")).includes("Arcade") && (await text(phone, ".market-open")).includes("Night"), "the iPhone lists a theme that is not built in only when it is a style");
  await shot(phone, "phone-list.png");
  await card(phone, "Terminal").locator(".market-open").click();
  await until(async () => (await title(phone)) === "Terminal", "a tap on a row opens the page of the entry");
  await shot(phone, "phone-entry.png");
  await phone.locator(".market-acts .primary").click();
  await until(async () => (await text(phone, ".keep-bar")).includes("Keep Terminal?") && (await look(phone)) === "terminal", "Install on the phone shows the theme live with Keep");
  await phone.waitForTimeout(700);
  await phone.screenshot({ path: join(SHOTS, "phone-keep.png") });
  await phone.locator(".keep-bar .go").click();
  await until(async () => phoneLook().ui === "terminal" && (await look(phone)) === "terminal", "Keep on the phone uses the theme, and the computer gets it");

  // The sounds on the phone come through the relay: a saved pack, and the built-in pack of a phone app from before it,
  // which has no such file (the page answers 404 for it here). A pick on the phone goes to its look.
  const far = await phone.evaluate(async () => {
    const B = await import("/src/bridge.ts" as string);
    return Promise.all(["/sounds/bells/drip.wav", "/sounds/yonder/whoosh.wav"].map((p) => B.soundBuffer(p).then((b: AudioBuffer | null) => b?.duration ?? 0)));
  });
  assert(far[0] > 0.1 && far[1] > 0.3, "the phone gets a saved pack and the built-in pack from the computer, through the relay");
  await opened(phone, "yonder://marketplace?entry=heyyonder/bells");
  await until(async () => (await title(phone)) === "Bells" && (await text(phone, ".market-acts .market-get")).startsWith("Use|"), "the phone shows the page of the pack that the computer installed, with Use");
  await phone.waitForTimeout(500);
  await phone.screenshot({ path: join(SHOTS, "phone-pack.png") });
  await phone.locator(".page-back").last().click();
  await phone.evaluate(async () => (localStorage.setItem("sound.ask", "bells"), (await import("/src/phone-config.ts" as string)).syncPhoneConfig()));
  await until(async () => phoneLook()["sound.ask"] === "bells", "a pick of a sound on the phone goes to its look, as the screen in use");
  // The phone lists the orbs, gets the saved orb from the computer through the relay, and a pick goes to its look.
  const saved = await phone.evaluate(async () => (await (await import("/src/bridge.ts" as string)).loadOrbs()).map((o: { name: string }) => o.name).join());
  assert(saved === "rings,calm,drift", `the phone gets the saved orb from the computer, through the relay (${saved})`);
  await opened(phone, "yonder://marketplace?entry=heyyonder/drift");
  await until(async () => (await title(phone)) === "Drift" && (await text(phone, ".market-acts .market-get")).startsWith("Use|"), "the phone shows the page of the orb that the computer installed, with Use");
  await phone.locator(".page-back").last().click();
  await phone.locator(".market-kinds button", { hasText: "Orbs" }).click();
  await until(async () => (await phone.locator(".market-row .market-orb .orb").count()) === 3, "the phone lists the orbs as rows, each with its orb");
  await phone.waitForTimeout(500);
  await phone.screenshot({ path: join(SHOTS, "phone-orbs.png") });
  await phone.evaluate(async () => (localStorage.setItem("orb", "drift"), (await import("/src/phone-config.ts" as string)).syncPhoneConfig()));
  await until(async () => phoneLook().orb === "drift", "a pick of an orb on the phone goes to its look, as the screen in use");
  // A touch screen swipes the pictures, so it has no arrows.
  await opened(phone, "yonder://marketplace?entry=heyyonder/terminal");
  await until(async () => (await title(phone)) === "Terminal", "the phone opens the page of a theme");
  assert(await phone.evaluate(() => getComputedStyle(document.querySelector(".market-arrow")!).display === "none"), "the phone hides the arrows of the pictures");
  await phone.locator(".page-back").last().click();

  // The Settings of an own screen are the same Settings.
  await phone.evaluate(async () => (await import("/src/look.ts" as string)).pickScreen("duet"));
  await phone.waitForSelector("iframe.own-screen");
  await opened(phone, "yonder://marketplace?entry=heyyonder/big");
  await until(async () => (await title(phone)) === "Big button", "a Marketplace link opens the page of its entry over an own screen");
  await phone.locator(".page-back").last().click();
  await until(async () => (await card(phone, "Duet").locator(".market-get").textContent()) === "In use", "the own screen in use says In use");
  await shot(phone, "phone-own-screen.png");
  console.log(`\nAll checks passed. The shots: ${SHOTS}`);
} catch (e) {
  // The screen at the failure, of each page that is open.
  for (const [i, p] of (browser?.contexts().flatMap((c) => c.pages()) ?? []).entries()) await p.screenshot({ path: join(SHOTS, `failed-${i}.png`) }).catch(() => {});
  throw e;
} finally {
  clearTimeout(guard);
  await stop();
}
// The socket of the relay keeps the process alive.
process.exit(0);
