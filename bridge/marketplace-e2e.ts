// The end-to-end check of Settings › Marketplace (src/Marketplace.tsx), with its pictures: `bun bridge/marketplace-e2e.ts`.
// It needs the network (relay.yonder.so, and GitHub for the one theme that downloads) and Chrome for Testing, so GitHub
// does not run it. It uses no credits: a test bridge with the made-up agents of fixtures/themes-mock.ts and a stand-in
// for Claude Code. It does not touch the bridge on port 7787 or ~/.config/yonder. The list comes from a server of the
// check in place of yonder.so (YONDER_SITE): each built-in theme, a style that the app does not have (the Terminal
// style at a fixed commit, as "Night"), and an own screen that the app does not have. Chrome gets each picture from
// themes/ of this checkout.
// The computer: the page under Vite, with each request for 127.0.0.1:7787 sent to the test bridge. The phone: the same
// page with the user agent of an iPhone, paired through the relay. SHOTS gives the folder of the pictures.
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { marketList, RAW } from "./fixtures/marketplace";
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
  extra("heyyonder/arcade", "Arcade", "An own screen that this app does not have.", { builtin: null, screen: true, files: [{ name: "theme.json", url: `${at}/duet/theme.json`, sha256: "" }, { name: "page.html", url: `${at}/duet/page.html`, sha256: "" }] }),
);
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
// The screen in use of the page. The window of the computer keeps it for itself, and a phone gives it to phone.json.
const inUse = (page: Page) => page.evaluate(() => localStorage.getItem("ui"));
const look = (page: Page) => page.evaluate(() => document.documentElement.dataset.look);
const shot = async (page: Page, name: string) => {
  await page.waitForFunction(() => [...([...document.querySelectorAll(".page")].at(-1)?.querySelectorAll<HTMLImageElement>(".market-shot img") ?? [])].slice(0, 3).every((i) => i.naturalWidth > 0));
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(SHOTS, name) });
  console.log(`shot: ${join(SHOTS, name)}`);
};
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

  // A link opens the page of its entry, and never installs.
  await opened(page, "yonder://marketplace?entry=heyyonder/terminal");
  await until(async () => (await title(page)) === "Terminal", "a Marketplace link opens the page of its entry");
  assert((await look(page)) === "yonder" && !existsSync(join(CONFIG, "themes", "terminal")), "the link installs nothing, and the screen in use stays");
  assert((await text(page, ".market-acts button")) === "Install|Tell your agent|View on GitHub", "the page of an entry has Install, Tell your agent and View on GitHub");
  const srcs = () => page.evaluate(() => [...document.querySelectorAll(".market-slides img")].map((i) => i.getAttribute("src") ?? ""));
  assert((await page.locator(".market-slides .market-shot").count()) === 3 && (await page.locator(".market-dots button").count()) === 3 && (await srcs()).every((s) => s.includes("-light.")), "the page shows the 3 pictures of the light look of the app in a slider with dots");
  await shot(page, "mac-entry.png");
  await page.locator(".market-dots button").nth(2).click();
  await until(() => page.evaluate(() => document.querySelectorAll(".market-dots button")[2].hasAttribute("aria-current")), "a dot shows its picture");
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

  // An own screen that the app does not have does not install.
  await card(page, "Arcade").locator(".market-get").click();
  await until(async () => (await text(page, ".page-note")).includes("downloads only a style"), "an own screen that the app does not have is refused");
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
  // The phone keeps the screen of the computer (phone.json). The pictures show the default screen.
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
  await until(async () => phoneJson().ui === "terminal" && (await look(phone)) === "terminal", "Keep on the phone uses the theme, and the computer gets it");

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
