// The end-to-end check of the look of a phone (docs/wiki/screens.md), with its pictures: `bun bridge/looks-e2e.ts`.
// Two fake phones pair with one test bridge through the relay, and one of them moves to a second test bridge. It needs
// the network (relay.yonder.so) and Chrome for Testing, so GitHub does not run it. It uses no credits, and it does not
// touch the bridge on port 7787 or ~/.config/yonder. yonder.so is a route of the page, with the rules of /api/app/sync.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { chromium, type Browser, type Page } from "playwright-core";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { writeMock } from "./fixtures/themes-mock";
import { CHROME } from "./test-chrome";

const WT = resolve(import.meta.dir, "..");
const TMP = mkdtempSync(join(tmpdir(), "yonder-looks-e2e-"));
const SHOTS = process.env.SHOTS ?? join(TMP, "shots");
mkdirSync(SHOTS, { recursive: true });
const free = () => {
  const s = Bun.serve({ port: 0, fetch: () => new Response() });
  const p = s.port as number;
  s.stop(true);
  return p;
};
const until = async (check: () => Promise<unknown>, what: string, ms = 40_000) => {
  for (let t = Date.now(); Date.now() - t < ms; await Bun.sleep(250)) if (await check().catch(() => false)) return console.log(`ok: ${what}`);
  throw new Error(`FAIL: timed out: ${what}`);
};
const MARK = crypto.randomUUID();
const vitePort = free();
const computers = ["one", "two"].map((name) => {
  const home = join(TMP, name);
  const port = free();
  const config = join(home, ".config", `yonder-${port}`);
  mkdirSync(config, { recursive: true });
  const bin = writeMock(home, config, join(TMP, `projects-${name}`));
  return { name, home, port, config, bin };
});
process.env.YONDER_RELAY_MARK = MARK; // Before relay.ts loads.
process.env.YONDER_PORT = String(computers[0].port); // relay.ts takes the mark only with a test port.
writeFileSync(join(computers[1].config, "phone.json"), JSON.stringify({ ui: "omarchy", onboarded: "on" }));
const bridges = computers.map((c) =>
  Bun.spawn(["bun", join(WT, "bridge/main.ts")], {
    env: { ...process.env, HOME: c.home, YONDER_PORT: String(c.port), YONDER_RELAY_MARK: MARK, YONDER_SITE: "http://127.0.0.1:9", YONDER_TEST_ORIGIN: `http://localhost:${vitePort}`, PATH: `${c.bin}:${process.env.PATH}` },
    stdout: "ignore",
    stderr: Bun.file(join(TMP, `${c.name}.log`)),
  }),
);
const vite = Bun.spawn(["bunx", "vite", "--port", String(vitePort), "--strictPort"], { cwd: WT, stdout: "ignore", stderr: "ignore" });
let browser: Browser | undefined;
const stop = async () => {
  await browser?.close().catch(() => {});
  for (const b of bridges) b.kill();
  vite.kill();
  if (!process.env.KEEP) for (const c of computers) rmSync(c.home, { recursive: true, force: true });
};
const guard = setTimeout(() => void stop().then(() => (console.error("FAIL: the check took more than 5 minutes"), process.exit(1))), 300_000);

let backup = { version: 0, data: {} as Record<string, { v: unknown; at: number }> };
const look = (page: Page) => page.evaluate(() => document.documentElement.dataset.look);
const pick = (page: Page, id: string) => page.evaluate(async (id) => (await import("/src/look.ts" as string)).pickScreen(id), id);
const looks = (c: { config: string }) => Object.values(JSON.parse(readFileSync(join(c.config, "looks.json"), "utf8"))) as Record<string, string>[];
const shot = async (page: Page, name: string) => (await page.waitForTimeout(700), await page.screenshot({ path: join(SHOTS, name) }), console.log(`shot: ${join(SHOTS, name)}`));

try {
  for (let i = 0; i < 150; i++) {
    const up = await Promise.all([...computers.map((c) => `http://127.0.0.1:${c.port}/settings`), `http://127.0.0.1:${vitePort}/`].map((u) => fetch(u).then(() => true, () => false)));
    if (up.every(Boolean)) break;
    await Bun.sleep(200);
  }
  browser = await chromium.launch({ executablePath: CHROME, headless: true, timeout: 30_000 });
  const { connectRelay } = await import(join(WT, "bridge/relay.ts"));
  const relays = computers.map((c) =>
    connectRelay("wss://relay.yonder.so", c.config, "", (req: Request) => {
      const u = new URL(req.url);
      u.port = String(c.port);
      return fetch(new Request(u, req));
    }),
  );
  const pair = async (page: Page, i: number, name: string) => {
    const { link } = await relays[i].pair();
    await page.evaluate(async ([link, name]) => {
      const L = await import("/src/link.ts" as string);
      await L.savePairing(await L.pair(link, name));
    }, [link, name]);
  };
  const phone = async (name: string) => {
    const context = await browser!.newContext({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148" });
    await context.route("https://yonder.so/api/app/**", async (route) => {
      const [req, url] = [route.request(), new URL(route.request().url())];
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "Authorization, Content-Type" };
      if (req.method() === "OPTIONS") return route.fulfill({ status: 200, headers });
      if (url.pathname !== "/api/app/sync") return route.fulfill({ status: 404, headers, json: {} });
      if (req.method() === "GET") return route.fulfill({ headers, json: url.searchParams.get("version") === String(backup.version) ? { version: backup.version } : backup });
      const body = req.postDataJSON();
      if (body.version !== backup.version) return route.fulfill({ status: 409, headers, json: backup });
      backup = { version: backup.version + 1, data: body.data };
      return route.fulfill({ headers, json: { version: backup.version } });
    });
    const page = await context.newPage();
    await page.goto(`http://localhost:${vitePort}/`);
    await pair(page, 0, name);
    await page.reload();
    await until(() => page.evaluate(() => !!document.querySelector(".worker.row")), `${name} pairs and shows the agents`);
    return page;
  };

  const a = await phone("Phone A");
  const b = await phone("Phone B");
  await until(async () => looks(computers[0]).length === 2, "the computer has a look for each phone");
  await pick(a, "terminal");
  await pick(b, "playful");
  await until(async () => looks(computers[0]).map((l) => l.ui).sort().join() === "playful,terminal", "each phone saves its own pick");
  await Bun.sleep(12_000); // One more pull of each phone.
  if ((await look(a)) !== "terminal" || (await look(b)) !== "playful") throw new Error("FAIL: a phone lost its look");
  console.log("ok: each phone keeps its own look");
  await shot(a, "phone-a.png");
  await shot(b, "phone-b.png");

  // A phone that asks changes only itself. An agent of the computer changes each phone of its one person.
  await a.evaluate(async () => (await import("/src/bridge.ts" as string)).callTool("customize", { action: "use", screen: "big" }));
  await until(async () => (await look(a)) === "big" && (await look(b)) === "playful", "customize from a phone changes only that phone");
  const agent = new Client({ name: "looks-e2e", version: "0.1.0" });
  await agent.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${computers[0].port}/mcp`)));
  await agent.callTool({ name: "customize", arguments: { action: "use", screen: "omarchy" } });
  await agent.close();
  await until(async () => (await look(a)) === "omarchy" && (await look(b)) === "omarchy", "with one person, an order of an agent reaches each phone");
  await pick(a, "terminal");
  await until(async () => looks(computers[0]).some((l) => l.ui === "terminal"), "a pick after the order stays");

  // Phone A moves to the second computer, whose own look is Omarchy.
  await pair(a, 1, "Phone A");
  await a.evaluate(() => localStorage.removeItem("phoneConfigSeen")); // As switchPairing does.
  await a.reload();
  await until(async () => looks(computers[1])[0]?.ui === "terminal", "the second computer gets the look of the phone");
  if ((await look(a)) !== "terminal") throw new Error("FAIL: the phone took the look of the second computer");
  console.log("ok: the look goes with the phone to another computer");
  await shot(a, "phone-a-second-computer.png");

  // A page of the phone reads the agents of both computers, and no key.
  const hosts = await a.evaluate(async () => {
    const { yonder } = await import("/src/api.ts" as string);
    const list: { name: string; current: boolean }[] = await yonder.hosts.list();
    const agents = await Promise.all(list.map((h) => yonder.host(h.name).api("/mcp", { tool: "list_workers", args: { full: true } }).then((l: unknown[]) => l.length)));
    const refused = await yonder.host(list[0].name).api("/token").then(() => "", (e: Error) => e.message);
    return { current: list.filter((h) => h.current).length, agents, refused };
  });
  if (hosts.current !== 1 || hosts.agents.length !== 2 || hosts.agents.some((n) => !n) || !hosts.refused.includes("cannot call /token")) throw new Error(`FAIL: the computers of a page: ${JSON.stringify(hosts)}`);
  console.log("ok: a page reads the agents of each computer of the phone, and not its keys");

  // The account: phone A signs in and saves its look, and phone B restores it with the same account.
  const signIn = (page: Page) => page.evaluate(() => localStorage.setItem("yonderAccount", JSON.stringify({ token: "t", account: { email: "a@example.com" } })));
  backup.data["config:accent"] = { v: "#0090ff", at: 1 };
  backup.version = 1;
  await signIn(a);
  await until(async () => backup.data["phone:ui"]?.v === "terminal" && backup.data["config:accent"]?.v === "#0090ff", "the phone saves its look to its account, and the other settings stay");
  await signIn(b);
  await until(async () => (await look(b)) === "terminal", "a phone with the same account gets the look");
  console.log(`\nAll checks passed. The shots: ${SHOTS}`);
} catch (e) {
  for (const [i, p] of (browser?.contexts().flatMap((c) => c.pages()) ?? []).entries()) await p.screenshot({ path: join(SHOTS, `failed-${i}.png`) }).catch(() => {});
  throw e;
} finally {
  clearTimeout(guard);
  await stop();
}
// The socket of the relay keeps the process alive.
process.exit(0);
