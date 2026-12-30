// The end-to-end check of the backup of the settings (bridge/sync.ts): `bun bridge/sync-e2e.ts`. Two test bridges, each
// with its own home folder, sync through a fake yonder.so with the rules of /api/app/sync (the yonder.so backend,
// private, whose own test checks the real server). It uses no credits and no Chrome, and it does not
// touch the bridge on port 7787 or ~/.config/yonder. Each bridge joins the relay with a new identity of its own.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const WT = resolve(import.meta.dir, "..");
const TMP = mkdtempSync(join(tmpdir(), "yonder-sync-e2e-"));
const assert = (ok: unknown, what: string) => {
  if (!ok) throw new Error(`FAIL: ${what}`);
  console.log(`ok: ${what}`);
};
const free = () => {
  const s = Bun.serve({ port: 0, fetch: () => new Response() });
  const p = s.port as number;
  s.stop(true);
  return p;
};

// The fake yonder.so: one backup for the token "t-ada", and the files of the themes by their sha256.
let backup = { version: 0, data: {} as Record<string, { v: unknown; at: number }> };
const files = new Map<string, string>();
const unzip = async (req: Request) => (req.headers.get("content-encoding") === "gzip" ? new TextDecoder().decode(Bun.gunzipSync(new Uint8Array(await req.arrayBuffer()))) : req.text());
const site = Bun.serve({
  port: 0,
  async fetch(req) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/app/")) return new Response("", { status: 404 });
    if (req.headers.get("authorization") !== "Bearer t-ada") return Response.json({ error: "Sign in again." }, { status: 401 });
    if (url.pathname === "/api/app/files" && req.method === "POST") {
      if (req.headers.get("content-encoding") !== "gzip" || !["page.html", "source.json"].includes(req.headers.get("x-yonder-file") ?? "")) return Response.json({ error: "gzip, page.html" }, { status: 400 });
      const text = await unzip(req);
      const sha256 = new Bun.CryptoHasher("sha256").update(text).digest("hex");
      files.set(sha256, text);
      return Response.json({ sha256, size: Buffer.byteLength(text) });
    }
    if (url.pathname.startsWith("/api/app/files/")) {
      const text = files.get(url.pathname.split("/").pop()!);
      return text === undefined ? Response.json({ error: "no file" }, { status: 404 }) : new Response(text);
    }
    if (url.pathname !== "/api/app/sync") return new Response("", { status: 404 });
    if (req.method === "GET") return Response.json(url.searchParams.get("version") === String(backup.version) ? { version: backup.version } : backup);
    const body = JSON.parse(await unzip(req));
    if (body.version !== backup.version) return Response.json(backup, { status: 409 });
    backup = { version: backup.version + 1, data: body.data };
    return Response.json({ version: backup.version });
  },
});

type Box = { port: number; config: string; proc: ReturnType<typeof Bun.spawn> };
const boxes: Box[] = [];
function start(name: string, config: Record<string, unknown>, phone: Record<string, unknown>, screens: Record<string, object> = {}, pages: Record<string, string> = {}, extra: Record<string, string> = {}) {
  const home = join(TMP, name);
  const port = free();
  const dir = join(home, ".config", `yonder-${port}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "config.json"), JSON.stringify(config));
  writeFileSync(join(dir, "phone.json"), JSON.stringify(phone));
  for (const [screen, look] of Object.entries(screens)) {
    mkdirSync(join(dir, "ui", screen), { recursive: true });
    writeFileSync(join(dir, "ui", screen, "screen.json"), JSON.stringify(look));
    if (pages[screen]) writeFileSync(join(dir, "ui", screen, "index.html"), pages[screen]);
  }
  for (const [path, text] of Object.entries(extra)) {
    mkdirSync(join(dir, "ui", path, ".."), { recursive: true });
    writeFileSync(join(dir, "ui", path), text);
  }
  const env = { ...process.env, HOME: home, YONDER_PORT: String(port), YONDER_SITE: `http://127.0.0.1:${site.port}` };
  const proc = Bun.spawn(["bun", join(WT, "bridge/main.ts")], { env, stdout: "ignore", stderr: Bun.file(join(TMP, `${name}.log`)) });
  const box = { port, config: dir, proc };
  boxes.push(box);
  return box;
}
const call = async (b: Box, path: string, body?: object) => {
  const res = await fetch(`http://127.0.0.1:${b.port}${path}`, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {});
  return res.json();
};
const read = (b: Box, file: string) => JSON.parse(readFileSync(join(b.config, file), "utf8"));
const until = async (what: string, ok: () => unknown | Promise<unknown>, ms = 20_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await Bun.sleep(250))
    try {
      if (await ok()) return assert(true, what);
    } catch {}
  assert(false, what);
};
const run = (b: Box) => call(b, "/sync?run");

try {
  const style = { name: "Night", kind: "style", theme: "dark", look: { dark: { bg: "#000", text: "#fff", accent: "#0090ff" } } };
  // A: the first computer. B: a new computer with its own values.
  const work = { id: "work", name: "Work", cli: "claude", own: true };
  const page = `<p>Grid</p><script>yonder.ready()</script><!-- ${"x".repeat(3_000_000)} -->`;
  const a = start("a", { contextDetail: "verbose", steer: true, accent: "#0090ff", defaultFolder: "/a/work", mode: "auto", cli: "work", profiles: [{ ...work, env: { KEY: "a-secret" }, program: "/a/claude" }] }, { theme: "dark", wake: "on" }, { night: style, tabs: { name: "Tabs", kind: "style", pages: ["inbox"], tabs: [{ id: "inbox", page: "inbox" }, { id: "closed" }] }, grid: { name: "Grid", kind: "screen" }, shop: { name: "Shop", kind: "screen" } }, { grid: page, shop: "<p>Shop</p><script>yonder.ready()</script>" }, { "tabs/inbox.html": "<p>Inbox</p><script>yonder.ready()</script>", "shop/package.json": JSON.stringify({ scripts: { build: "mkdir -p dist && cp index.html dist/index.html" } }), "shop/src/app.js": "export const shop = 1;" });
  const b = start("b", { contextDetail: "minimal", defaultFolder: "/b/work", profiles: [{ id: "work", name: "Old", cli: "claude", env: { KEY: "b-secret" } }] }, { theme: "light", wake: "off" });
  for (const x of [a, b]) await until(`the bridge on ${x.port} answers`, () => call(x, "/sync").then((s) => s.token === false));
  await until("the screen of A has version 1", () => existsSync(join(a.config, "ui", "night", "1.json")));
  await until("the own screen of A has version 1", () => existsSync(join(a.config, "ui", "grid", "1.html")), 60_000);
  await until("the built theme of A has version 1 with its source", () => existsSync(join(a.config, "ui", "shop", "1.src.json")), 60_000);
  await call(a, "/phone-config", { ui: "night@1" });

  // A signs in: its settings and its screen go up, and nothing that stays on the computer.
  await call(a, "/sync", { token: "t-ada" });
  await until("A backs up its settings", () => backup.data["phone:theme"]);
  await run(a);
  const keys = Object.keys(backup.data);
  assert(["config:contextDetail", "config:steer", "config:accent", "phone:theme", "phone:ui", "screen:night"].every((k) => keys.includes(k)), `the backup has the synced keys: ${keys.join(", ")}`);
  const stay = ["config:defaultFolder", "config:mode", "config:preview", "config:cli", "config:clis", "config:sync", "phone:wake"];
  assert(!keys.some((k) => stay.includes(k) || k.includes("token")), "no path, mode, tunnel, wake word or login goes up");
  assert(backup.data["phone:ui"].v === "night", "the screen in use goes with no version");
  assert(!keys.includes("config:profiles"), "the profiles do not go up");
  // The page of an own screen goes as a file, and the backup names it by its sha256.
  const grid = backup.data["screen:grid"]?.v as { page?: { sha256: string; size: number } };
  assert(grid?.page?.sha256 && files.get(grid.page.sha256) === readFileSync(join(a.config, "ui", "grid", "1.html"), "utf8"), "the page goes to the files, and the backup names its sha256");
  const tabs = backup.data["screen:tabs"]?.v as { pages?: Record<string, { sha256: string }> };
  assert(files.get(tabs?.pages?.inbox?.sha256 ?? "")?.includes("<p>Inbox</p>"), "a page of a style goes to the files, and the backup names its sha256");
  assert(JSON.stringify(backup.data).length < 100_000, "the backup stays small with a page of 3 MB");
  const shop = backup.data["screen:shop"]?.v as { bundle?: { sha256: string } };
  assert(shop?.bundle?.sha256 && files.get(shop.bundle.sha256) === readFileSync(join(a.config, "ui", "shop", "1.src.json"), "utf8"), "the source of a built theme goes to the files, and the backup names its sha256");
  // A bridge of before sends a page in the backup itself, and a new bridge still takes it.
  // It also sent its profiles. That list stays as it is, for the computers that still run that bridge.
  const oldProfiles = { v: [{ ...work, name: "Of an older bridge" }], at: Date.now() };
  backup = { version: backup.version + 1, data: { ...backup.data, "config:profiles": oldProfiles, "screen:old": { v: { name: "Old", kind: "screen", page: "<p>Old</p><script>yonder.ready()</script>" }, at: Date.now() } } };

  // B signs in: a restore. The account wins, and the wake word and the folder stay as they were on B.
  await call(b, "/sync", { token: "t-ada" });
  await until("B gets the theme of the account", () => read(b, "phone.json").theme === "dark");
  await until("B gets the screen and uses it", () => existsSync(join(b.config, "ui", "night", "1.json")) && read(b, "phone.json").ui?.startsWith("night@"));
  await until("B gets the page of the own screen from the files", () => readFileSync(join(b.config, "ui", "grid", "1.html"), "utf8") === page);
  await until("B gets the page that a style carries", () => readFileSync(join(b.config, "ui", "tabs", "1-inbox.html"), "utf8").includes("<p>Inbox</p>") && read(b, "ui/tabs/theme.json").pages[0] === "inbox");
  await until("B takes a page that a bridge of before put in the backup", () => readFileSync(join(b.config, "ui", "old", "1.html"), "utf8").includes("<p>Old</p>"));
  await until("B gets the source of the built theme, to change it there", () => readFileSync(join(b.config, "ui", "shop", "src", "app.js"), "utf8") === "export const shop = 1;" && existsSync(join(b.config, "ui", "shop", "package.json")));
  assert(!existsSync(join(b.config, "ui", "shop", "theme.json")) || !("bundle" in JSON.parse(readFileSync(join(b.config, "ui", "shop", "theme.json"), "utf8"))), "the name of the source does not go into theme.json");
  assert(read(b, "config.json").contextDetail === "verbose" && read(b, "config.json").steer === true, "B gets the settings of A");
  assert(read(b, "phone.json").wake === "off" && read(b, "config.json").defaultFolder === "/b/work", "B keeps its wake word and its folder");
  const bWork = read(b, "config.json").profiles;
  assert(bWork.length === 1 && bWork[0].name === "Old" && bWork[0].env?.KEY === "b-secret", "B keeps its own profiles");

  // A change on each side: both reach the other device, key by key.
  const before = backup.version;
  await call(b, "/phone-config", { theme: "light" });
  await call(a, "/settings", { key: "contextGroup", value: true });
  await run(b);
  await run(a);
  await run(b);
  assert(read(a, "phone.json").theme === "light" && read(b, "config.json").contextGroup === true, "a change on each device reaches the other");
  assert(backup.version > before, "the backup has a new version");
  const settled = backup.version;
  await run(a);
  await run(b);
  assert(backup.version === settled, "no change makes no new version");

  const left = JSON.stringify(backup.data["config:profiles"]);
  assert(left === JSON.stringify(oldProfiles) && read(a, "config.json").profiles[0].env.KEY === "a-secret", "the list of an older bridge stays in the account, and A keeps its profiles");

  // A delete of a screen reaches the other device.
  await call(a, "/ui", { action: "delete", name: "night" });
  await run(a);
  await run(b);
  assert(!existsSync(join(b.config, "ui", "night")) && !read(b, "phone.json").ui, "a deleted screen goes from B too, and B goes back to the default screen");

  // With Sync off, B keeps its own settings.
  await call(b, "/settings", { key: "sync", value: false });
  await call(a, "/settings", { key: "accent", value: "#30a46c" });
  await run(a);
  await run(b);
  assert(read(b, "config.json").accent === "#0090ff", "with Sync off, B does not change");
  assert((await call(b, "/settings")).schema.find((s: { key: string }) => s.key === "sync").help.startsWith("Off"), "the line under the switch says Off");
  await call(b, "/settings", { key: "sync", value: true });
  await run(b);
  assert(read(b, "config.json").accent === "#30a46c", "Sync on again brings the change");

  // The sign-in stays with mode 600, and a sign-in that yonder.so refuses signs the bridge out.
  assert((statSync(join(a.config, "sync.json")).mode & 0o777) === 0o600, "sync.json has mode 600");
  await call(a, "/sync", { token: "t-old" });
  await run(a);
  assert((await call(a, "/sync")).token === false, "a refused sign-in signs the bridge out");
  console.log("sync-e2e: all checks passed");
} finally {
  for (const b of boxes) b.proc.kill();
  site.stop(true);
  if (!process.env.KEEP) rmSync(TMP, { recursive: true, force: true });
}
