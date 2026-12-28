// The check of the playground (docs/wiki/playground.md): the app opens with ?playground at the size of the Mac window
// and of the phone, goes to each tab, opens a chat and its sub-agents, and starts a new agent. It fails when the screen
// asks for a path or a tool that src/playground/ does not answer, when the page throws, or when a request leaves the
// page. So a new endpoint of the bridge gets its demo data before it merges. Run it with `bun run check-playground`,
// or with `mac` or `phone` after it for one size only: check.yml runs the two side by side.
// It needs Chrome for Testing: `bunx playwright-core install chromium`.
import { chromium, type Page } from "playwright-core";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..");
const SHOTS = join(tmpdir(), "yonder-playground-check");
mkdirSync(SHOTS, { recursive: true });
const port = (() => {
  const s = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data() {} } });
  const p = s.port;
  s.stop(true);
  return p;
})();
const ORIGIN = `http://127.0.0.1:${port}`;
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const SIZES = [
  { name: "mac", options: { viewport: { width: 1000, height: 664 } } },
  { name: "phone", options: { viewport: { width: 402, height: 874 }, isMobile: true, hasTouch: true, userAgent: UA } },
].filter((s) => !process.argv[2] || s.name === process.argv[2]);
if (!SIZES.length) throw new Error(`No size ${process.argv[2]}: use mac or phone.`);

let failed = 0;
const assert = (ok: unknown, what: string) => (ok ? console.log(`ok: ${what}`) : (failed++, console.log(`FAIL: ${what}`)));
const step = async (page: Page, name: string, run: () => Promise<unknown>) => {
  try {
    await run();
  } catch (e) {
    failed++;
    console.log(`FAIL: ${name}: ${(e as Error).message.split("\n")[0]}`);
  }
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
};

const vite = Bun.spawn(["bunx", "vite", "--port", String(port), "--strictPort", "--host", "127.0.0.1"], { cwd: ROOT, stdout: "ignore", stderr: "ignore" });
const browser = await chromium.launch();
try {
  for (let t = Date.now(); !(await fetch(ORIGIN).then((r) => r.ok, () => false)); await Bun.sleep(200)) if (Date.now() - t > 30_000) throw new Error("The dev server did not start.");
  for (const size of SIZES) {
    const context = await browser.newContext({ ...size.options, deviceScaleFactor: 2 });
    const page = await context.newPage();
    const errors: string[] = [];
    const outside = new Set<string>();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => /^(data|blob):/.test(r.url()) || r.url().startsWith(ORIGIN) || outside.add(r.url().split("?")[0]));
    await page.goto(`${ORIGIN}/?playground`);
    const n = size.name;

    await step(page, `${n}-agents`, async () => {
      await page.waitForSelector(".worker.row", { timeout: 20_000 });
      assert((await page.locator(".worker.row").count()) >= 3, `${n}: the Agents tab lists the running agents of the demo`);
    });
    await step(page, `${n}-approval`, async () => {
      const allow = page.getByRole("button", { name: /^(Allow|Yes|Approve)/ }).first();
      await allow.waitFor({ timeout: 30_000 });
      await allow.click({ timeout: 5000 });
      assert(true, `${n}: the approval of agent 32 comes, and Allow answers it`);
    });
    await step(page, `${n}-settings`, async () => {
      await page.getByRole("button", { name: "Settings", exact: true }).first().click({ timeout: 5000 });
      const rows = page.locator(".group .row.nav");
      await rows.first().waitFor({ timeout: 5000 });
      const count = await rows.count();
      for (let i = 0; i < count; i++) {
        await rows.nth(i).click({ timeout: 5000 });
        await page.waitForTimeout(400);
        await page.screenshot({ path: join(SHOTS, `${n}-settings-${i}.png`) });
        await page.locator(".page-back").last().click({ timeout: 5000 });
      }
      assert(count >= 5, `${n}: the Settings open each of their ${count} sections`);
      // The Mac closes the Settings with Escape, and the phone with its back button.
      await page.keyboard.press("Escape");
      if (await rows.first().isVisible()) await page.locator(".page-back").last().click({ timeout: 5000 });
    });
    const tabs = await page.locator("[role=tab]").allTextContents();
    for (const [i, name] of tabs.entries()) {
      if (!/Done|Saved|Closed|Canvas|Search/.test(name)) continue;
      await step(page, `${n}-tab-${i}`, () => page.locator("[role=tab]").nth(i).click({ timeout: 5000 }));
    }
    await step(page, `${n}-chat`, async () => {
      await page.locator("[role=tab]").first().click({ timeout: 5000 });
      await page.locator(".worker.row", { hasText: "Port the product page" }).first().click({ timeout: 5000 });
      await page.waitForSelector(".convo-tabs", { timeout: 10_000 });
      const sub = page.locator(".convo-tabs [role=tab]", { hasText: /^Sub/ });
      assert((await sub.count()) === 1, `${n}: the chat of agent 14 has a tab of its sub-agents`);
      await sub.click({ timeout: 5000 });
      await page.waitForTimeout(500);
    });
    await step(page, `${n}-message`, async () => {
      await page.locator(".convo-tabs [role=tab]", { hasText: "Context" }).click({ timeout: 5000 });
      const box = page.locator(".prompt textarea").first();
      await box.fill("Also check the cart on Safari", { timeout: 5000 });
      await box.press("Enter");
      await page.locator("li.user", { hasText: "Also check the cart on Safari" }).first().waitFor({ timeout: 5000 });
    });
    await step(page, `${n}-new-agent`, async () => {
      const num = await page.evaluate(async () => {
        const { yonder } = await import(new URL("/src/api.ts", location.href).href);
        return (await yonder.mice.start("Write a haiku about the demo")).num as number;
      });
      const done = await page.evaluate(async (num) => {
        const { yonder } = await import(new URL("/src/api.ts", location.href).href);
        for (let t = Date.now(); Date.now() - t < 8000; await new Promise((r) => setTimeout(r, 300)))
          if ((await yonder.mice.all()).find((w: { num: number; status: string }) => w.num === num)?.status === "done") return true;
        return false;
      }, num);
      assert(done, `${n}: a new agent of the demo runs, then answers`);
    });
    // A new schedule saves when its task loses the focus, and its page then shows the schedule that the save returns.
    // It runs in a new context, because the page keeps the open chat.
    const fresh = await browser.newContext({ ...size.options, deviceScaleFactor: 2 });
    const sched = await fresh.newPage();
    sched.on("pageerror", (e) => errors.push(e.message));
    await step(sched, `${n}-new-schedule`, async () => {
      await sched.goto(`${ORIGIN}/?playground`);
      await sched.getByRole("button", { name: "Settings", exact: true }).first().click({ timeout: 20_000 });
      await sched.locator(".group .row.nav", { hasText: "Automations" }).first().click({ timeout: 5000 });
      await sched.locator("button.row", { hasText: "New schedule" }).first().click({ timeout: 5000 });
      const task = sched.getByRole("textbox", { name: "Task" });
      await task.fill("Check the demo", { timeout: 5000 });
      await task.blur();
      await sched.waitForTimeout(500);
      assert(await task.isVisible(), `${n}: a new schedule saves, and its page stays open`);
    });
    await fresh.close();
    const misses = await page.evaluate(() => [...((window as { playgroundMisses?: Set<string> }).playgroundMisses ?? [])]);
    assert(!misses.length, `${n}: the playground answers each request of the screen${misses.length ? `, but not: ${misses.join(", ")}` : ""}`);
    assert(!errors.length, `${n}: the page throws no error${errors.length ? `, but: ${errors.slice(0, 3).join(" | ")}` : ""}`);
    assert(!outside.size, `${n}: no request leaves the page${outside.size ? `, but: ${[...outside].slice(0, 3).join(", ")}` : ""}`);
    await context.close();
  }
} finally {
  await browser.close();
  vite.kill();
}
console.log(`The pictures are in ${SHOTS}.`);
if (failed) process.exit(1);
