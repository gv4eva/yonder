// The check of an update of Yonder from far away: `bun bridge/update-e2e.ts`. It needs the network (relay.yonder.so)
// and Chromium of Playwright, so GitHub does not run it. It uses no credits. A test bridge with its own config folder
// runs from a second worktree of this commit, and a phone page of this source under Vite pairs with it through the relay.
// The second worktree gets one commit that changes src/, so its screen is one build newer than the phone.
//
// 1. The case that started this check: the phone gets the new screen, but in front, with the settings open, it keeps
//    the old screen, also behind other apps. The settings then say that a new screen is ready, and the phone tells
//    the bridge why it waits.
// 2. rebuild_app, as "update Yonder" by voice or by an agent: the phone takes the screen in front, but never while
//    the user talks.
// 3. rebuild_app gets a newer commit of the source, builds it, and its second call names the build of each part.
//
// REPRO=1 runs only the first steps of 1, which the code before this check passes too. SHOTS=<folder> keeps a picture
// of the settings.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { chromium, type Page } from "playwright-core";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { writeMock } from "./fixtures/themes-mock";

const WT = resolve(import.meta.dir, "..");
const TMP = mkdtempSync(join(tmpdir(), "yonder-update-e2e-"));
const NEXT = join(TMP, "next");
const REPRO = !!process.env.REPRO;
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
const sh = (cwd: string, ...cmd: string[]) => {
  const r = Bun.spawnSync(cmd, { cwd, env: { ...process.env, HOME } });
  if (r.exitCode) throw new Error(`${cmd.join(" ")}: ${r.stderr.toString()}`);
  return r.stdout.toString().trim();
};
const HOME = join(TMP, "home");
const PORT = free();
const CONFIG = join(HOME, ".config", `yonder-${PORT}`);
mkdirSync(CONFIG, { recursive: true });
const MARK = crypto.randomUUID();
process.env.YONDER_RELAY_MARK = MARK; // Before relay.ts loads.
process.env.YONDER_PORT = String(PORT); // relay.ts takes the mark only with a test port.
const bin = writeMock(HOME, CONFIG, join(TMP, "projects"));
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";

// The second worktree: this commit, then one commit that changes src/. Its upstream is a branch with one more such
// commit, for step 3. The branches go away at the end.
const BRANCH = `update-e2e-${PORT}`;
const mark = (n: number) => (writeFileSync(join(NEXT, "src", "update-e2e.txt"), `${n}\n`), sh(NEXT, "git", "add", "src/update-e2e.txt"), sh(NEXT, "git", "-c", "user.name=e2e", "-c", "user.email=e2e@yonder.so", "commit", "-qm", `e2e ${n}`));
const procs: { kill(): void }[] = [];
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
const watchdog = setTimeout(() => {
  console.log("FAIL: the check took more than 10 minutes");
  for (const p of procs) p.kill();
  process.exit(1);
}, 10 * 60_000);

try {
  sh(WT, "git", "worktree", "add", "-q", "-b", BRANCH, NEXT, "HEAD");
  symlinkSync(join(WT, "node_modules"), join(NEXT, "node_modules"));
  const phoneBuild = sh(WT, "bun", "version.ts");
  mark(1);
  sh(NEXT, "git", "branch", "-q", `${BRANCH}-up`, "HEAD");
  sh(NEXT, "git", "branch", "-q", "--set-upstream-to", `${BRANCH}-up`);
  console.log("building the newer screen…");
  sh(NEXT, "bun", "run", "build");
  const newBuild = readFileSync(join(NEXT, "dist", "build.txt"), "utf8");
  assert(Number(newBuild.split(".")[2]) === Number(phoneBuild.split(".")[2]) + 1, `the test bridge serves ${newBuild}, one build after the phone (${phoneBuild})`);

  const env = { ...process.env, HOME, YONDER_PORT: String(PORT), YONDER_RELAY_MARK: MARK, PATH: `${bin}:${process.env.PATH}` };
  const bridge = Bun.spawn(["bun", join(NEXT, "bridge/main.ts")], { env, stdout: "ignore", stderr: Bun.file(join(TMP, "bridge.log")) });
  procs.push(bridge);
  const vitePort = free();
  procs.push(Bun.spawn(["bunx", "vite", "--port", String(vitePort), "--strictPort"], { cwd: WT, stdout: "ignore", stderr: "ignore" }));
  for (let i = 0; i < 150; i++) {
    const up = await Promise.all([fetch(`http://127.0.0.1:${PORT}/front`).then((r) => r.ok, () => false), fetch(`http://127.0.0.1:${vitePort}/`).then(() => true, () => false)]);
    if (up.every(Boolean)) break;
    await Bun.sleep(200);
  }
  const { connectRelay } = await import(join(WT, "bridge/relay.ts"));
  const relay = connectRelay("wss://relay.yonder.so", CONFIG, "", (req: Request) => {
    const u = new URL(req.url);
    u.port = String(PORT);
    return fetch(new Request(u, req));
  });
  procs.push({ kill: () => void relay.stop?.("end of the check") });

  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: UA });
  // A fake visibility that stays through each new load, as in lock-e2e.ts.
  await context.addInitScript(() => {
    const t = () => !!localStorage.getItem("test.hidden");
    Object.defineProperty(Document.prototype, "visibilityState", { configurable: true, get: () => (t() ? "hidden" : "visible") });
    Object.defineProperty(Document.prototype, "hidden", { configurable: true, get: t });
  });
  const page: Page = await context.newPage();
  const { link } = await relay.pair();
  await page.goto(`http://localhost:${vitePort}/`);
  await page.evaluate(async (link) => {
    const L = await import(/* @vite-ignore */ new URL("/src/link.ts", location.href).href);
    await L.savePairing(await L.pair(link, "iPhone"));
  }, link);
  await page.reload();
  await page.waitForSelector("[role=tab]", { timeout: 30_000 });
  assert(true, "the phone pairs through the relay and shows the agents of the test bridge");

  // The build that the page runs: the start record names a bundle of the bridge that runs ("run <build>").
  const runs = () => page.evaluate(() => /; run (\S+)/.exec((window as any).yonderBoot?.text ?? "")?.[1] ?? (window as any).yonderBoot?.own);
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("front") ?? "null")?.build ?? "");
  const loads = () => page.evaluate(() => Number(sessionStorage.getItem("test.loads") ?? 0));
  await page.evaluate(() => addEventListener("pagehide", () => sessionStorage.setItem("test.loads", String(Number(sessionStorage.getItem("test.loads") ?? 0) + 1))));
  const visibility = (hidden: boolean) => page.evaluate((h) => (localStorage.setItem("test.hidden", h ? "1" : ""), document.dispatchEvent(new Event("visibilitychange"))), hidden);
  const until = async (f: () => Promise<unknown>, what: string, ms = 30_000) => {
    for (let t = Date.now(); Date.now() - t < ms; await Bun.sleep(250)) if (await f().catch(() => false)) return;
    throw new Error(`FAIL: timed out: ${what}`);
  };
  // The agent that asks for the update, and the report of each part (about_yonder gives it with no change).
  const agent = new Client({ name: "update-e2e", version: "0.1.0" });
  await agent.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${PORT}/mcp`)));
  const call = async (name: string) => ((await agent.callTool({ name, arguments: {} }, undefined, { timeout: 120_000 })).content as { text: string }[])[0].text;
  const parts = async () => JSON.parse(/What each part runs now[^:]*: (\{.*\})/.exec(await call("about_yonder"))?.[1] ?? "{}");
  const phones = async () => ((await parts()).phones ?? []) as { screen: string; waits?: string; hold?: string }[];
  const settingsRow = () => page.evaluate(() => [...document.querySelectorAll(".page .row span")].map((s) => s.textContent ?? "").find((t) => /Up to date|is ready|needs|Updating/.test(t)) ?? "");

  // 1. The user opens Settings, General to see the version, as on the iPhone today.
  await page.click("[aria-label=Settings]");
  await page.getByText("General", { exact: true }).first().click().catch(() => {});
  await until(async () => (await settingsRow()) !== "", "the settings show the update row");
  await until(async () => (await saved()) === newBuild, "the phone downloads the new screen", 90_000);
  assert(true, `the phone keeps the new screen ${newBuild} in localStorage`);
  await Bun.sleep(12_000);
  assert((await runs()) === phoneBuild && (await loads()) === 0, `in front with the settings open, the phone still runs ${phoneBuild} after 12 seconds`);
  await visibility(true);
  await Bun.sleep(8_000);
  assert((await loads()) === 0, "behind other apps with the settings open, it still keeps the old screen");
  await visibility(false);
  // SHOTS=<folder> keeps a picture of the update row, for the review.
  if (process.env.SHOTS) await page.locator(".page .group", { hasText: "What's new" }).screenshot({ path: join(process.env.SHOTS, `settings-${REPRO ? "before" : "after"}.png`) });
  if (REPRO) {
    console.log(`the update row says: "${await settingsRow()}"`);
  } else {
    assert((await settingsRow()) === `${newBuild} is ready`, `the update row says "${newBuild} is ready", not "Up to date"`);
    await until(async () => (await phones())[0]?.hold === "in use", "the phone tells the bridge that it waits while in use");
    const s = (await phones())[0];
    assert(s.screen === phoneBuild && s.waits === newBuild, `about_yonder says that the phone runs ${phoneBuild} and waits with ${newBuild} ("in use")`);

    // 2. "Update Yonder" by an agent. A talk on the phone holds it, and the end of the talk lets it in.
    const update = async () => JSON.parse(await call("rebuild_app"));
    await page.evaluate(async () => ((await import(/* @vite-ignore */ new URL("/src/link.ts", location.href).href)).hold.talk = true));
    const first = await update();
    console.log(`rebuild_app: ${JSON.stringify(first)}`);
    await until(async () => (await phones())[0]?.hold === "talk", "the phone says that it waits for the end of the talk");
    assert((await loads()) === 0, "while the user talks, the phone keeps its screen");
    await page.evaluate(async () => ((await import(/* @vite-ignore */ new URL("/src/link.ts", location.href).href)).hold.talk = false));
    await until(async () => (await loads()) > 0, "after the talk, the phone loads the new screen in front, with the settings open", 20_000);
    await page.waitForSelector("[role=tab]", { timeout: 30_000 });
    await until(async () => (await runs()) === newBuild, `the phone runs ${newBuild}`);
    assert(true, `the update reached the phone in front: it runs ${newBuild}`);

    // 3. A newer commit of the source: rebuild_app gets it, builds it, and the phone takes it.
    mark(2);
    sh(NEXT, "git", "branch", "-qf", `${BRANCH}-up`, "HEAD");
    sh(NEXT, "git", "reset", "-q", "--hard", "HEAD~1");
    const newest = String(Number(newBuild.split(".")[2]) + 1);
    const started = await update();
    console.log(`rebuild_app: ${JSON.stringify(started)}`);
    assert(started.started && started.source?.endsWith(newest), `rebuild_app gets the newer commit (3.0.${newest}) and builds it`);
    let report: any;
    await until(async () => ((report = await update()), report.phones?.[0]?.screen === `3.0.${newest}`), "a second rebuild_app names the phone on the new build", 90_000);
    console.log(`rebuild_app: ${JSON.stringify(report)}`);
    assert(report.screen === `3.0.${newest}` && report.upToDate, `the second call says that the screen of the computer and the phone both run 3.0.${newest}`);
  }
  await agent.close();
} finally {
  clearTimeout(watchdog);
  await browser?.close().catch(() => {});
  for (const p of procs) p.kill();
  // A bridge that restarted itself runs on in its own process group.
  Bun.spawnSync(["/bin/sh", "-c", `lsof -ti tcp:${PORT} | xargs kill 2>/dev/null`]);
  Bun.spawnSync(["git", "worktree", "remove", "--force", NEXT], { cwd: WT });
  Bun.spawnSync(["git", "branch", "-qD", BRANCH, `${BRANCH}-up`], { cwd: WT });
  if (!process.env.KEEP) rmSync(TMP, { recursive: true, force: true });
  else console.log(`kept: ${TMP}`);
}
process.exit(0);
