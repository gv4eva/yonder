// The check of the Marketplace (bridge/marketplace.ts) with no network: `bun bridge/marketplace-check.ts`. The list is
// a fixture, and a local server gives the files in place of GitHub. The install asks for the real addresses of GitHub,
// so the real test of the address runs, and `get` sends each request to the local server. It checks that a good style
// installs as a version of a theme of the user, and that a wrong hash, an address outside the repository of Yonder and
// an own screen save nothing.
import { strict as assert } from "node:assert";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { marketList, RAW, sha256 } from "./fixtures/marketplace";
import { clean, here, install, list, type Entry } from "./marketplace";
import { fork, list as screens, read, versions } from "./ui";

const COMMIT = "ab".repeat(20);
const STYLE = JSON.stringify({ name: "Neon", about: "Pink on black.", look: { dark: { bg: "#000000", accent: "#ff00aa" } } });
const FILES: Record<string, string> = {
  "/themes/neon/theme.json": STYLE,
  "/themes/neon/2/theme.json": JSON.stringify({ name: "Neon", about: "Pink on black, version 2." }),
  "/themes/neon/extra.txt": "extra",
  "/themes/sneak/theme.json": JSON.stringify({ name: "Sneak", kind: "screen" }),
  "/themes/sneak/page/theme.json": JSON.stringify({ name: "Sneak", page: "<script>yonder.ready()</script>" }),
};
const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: (req) => new Response(FILES[new URL(req.url).pathname] ?? "", { status: new URL(req.url).pathname in FILES ? 200 : 404 }) });
// Each address that an install asked for. An address outside the repository of Yonder gets no request at all.
const asked: string[] = [];
const get = (url: string, init?: RequestInit) => {
  asked.push(url);
  if (!url.startsWith(`${RAW}/${COMMIT}/`)) throw new Error(`a request left the repository of Yonder: ${url}`);
  return fetch(url.replace(`${RAW}/${COMMIT}`, `http://127.0.0.1:${server.port}`), init);
};
const file = (path: string, hash?: string) => ({ name: path.split("/").pop()!, url: `${RAW}/${COMMIT}${path}`, sha256: hash ?? sha256(FILES[path] ?? "") });
// An entry of a style that this app does not have.
const entry = (id: string, files: Entry["theme"]["files"], over: Partial<Entry["theme"]> = {}): Entry =>
  clean({ v: 1, entries: [{ id, kind: "theme", name: id.split("/")[1], lane: "checked", theme: { builtin: null, screen: false, files, ...over } }] })[0];

const root = mkdtempSync(join(tmpdir(), "yonder-marketplace-"));
const refused = async (e: Entry, why: RegExp, requests = 0) => {
  asked.length = 0;
  const before = readdirSync(root).join();
  await assert.rejects(install(root, e, get), why);
  assert.equal(asked.length, requests, `the requests of ${e.id}: ${asked.join()}`);
  assert.equal(readdirSync(root).join(), before, `${e.id} saved nothing`);
};
try {
  // The list: with no answer and no list from before, the error tells why. A good list stays for 10 minutes, and the
  // last good list stays when yonder.so gives no answer.
  const down = () => Promise.reject(new Error("offline"));
  await assert.rejects(list(down), /cannot read the Marketplace: offline/);
  let asks = 0;
  const up = async () => (asks++, Response.json(marketList(COMMIT)));
  const now = Date.now();
  const all = await list(up, now);
  await list(up, now + 60_000);
  assert.equal(asks, 1, "a list of one minute ago needs no request");
  assert.equal(await list(down, now + 11 * 60_000), all, "the last good list stays when the network fails");
  assert.equal(await list(async () => Response.json({ v: 2, entries: [] }), now + 30 * 60_000), all, "a list of another version does not replace the good list");

  // The form: an entry of a kind that the app does not know stays out, and so does an entry with an id of another form.
  assert.equal(all.map((e) => e.id).join(), "heyyonder/yonder,heyyonder/dashboard,heyyonder/big,heyyonder/terminal,heyyonder/omarchy,heyyonder/playful,heyyonder/duet,heyyonder/grok-bot,heyyonder/muse,heyyonder/dots");
  assert.ok(!("repo" in all[0]), "a key that the app does not know stays out");
  const odd = (over: object) => clean({ v: 1, entries: [{ id: "a/b", kind: "theme", name: "B", theme: {}, ...over }] });
  assert.deepEqual([odd({}).length, odd({ id: "A/b" }).length, odd({ id: "a/b/c" }).length, odd({ id: "ab" }).length, odd({ kind: "plugin" }).length, odd({ theme: null }).length], [1, 0, 0, 0, 0, 0]);
  // The page gives the source to the system and loads each picture: only https, and 6 pictures at most: 3 of each look.
  const linked = odd({ source: "file:///etc/hosts", pictures: ["http://a.example/1.png", ...Array.from({ length: 7 }, (_, i) => `https://a.example/${i}.png`)], author: { picture: "javascript:alert(1)" } })[0];
  assert.deepEqual([linked.source, linked.pictures.length, linked.pictures[0], linked.author.picture], ["", 6, "https://a.example/0.png", ""]);
  assert.throws(() => clean({ entries: [] }), /a form that this Yonder does not know/);

  // A built-in theme downloads nothing and saves nothing.
  const terminal = all.find((e) => e.id === "heyyonder/terminal")!;
  assert.equal(await install(root, terminal, get), "terminal");
  assert.deepEqual([asked.length, readdirSync(root).length, here(root, terminal)], [0, 0, "terminal"]);

  // A good style installs as version 1 of a theme of the user, so Settings › Appearance lists it.
  const neon = entry("heyyonder/neon", [file("/themes/neon/theme.json"), file("/themes/neon/extra.txt")]);
  assert.equal(here(root, neon), undefined);
  assert.equal(await install(root, neon, get), "neon");
  assert.equal(asked.length, 2, "each file is downloaded");
  const saved = read(root, "neon");
  assert.deepEqual([saved.n, saved.look.name, saved.look.kind, saved.look.from, versions(root, "neon")[0].note], [1, "Neon", "style", "heyyonder/neon", "From the Marketplace"]);
  assert.deepEqual([screens(root).map((m) => m.name).join(), here(root, neon), existsSync(join(root, "neon", "1.html"))], ["neon", "neon", false]);
  // A second install of the same files makes no version. New files make version 2, and version 1 stays for a rollback.
  await install(root, neon, get);
  assert.equal(versions(root, "neon").length, 1);
  await install(root, entry("heyyonder/neon", [file("/themes/neon/2/theme.json")]), get);
  assert.deepEqual([read(root, "neon").n, read(root, "neon", 1).look.about], [2, "Pink on black."]);

  // A wrong hash saves nothing, also when it is the second file.
  await refused(entry("heyyonder/wrong", [file("/themes/neon/theme.json", "0".repeat(64))]), /does not match its hash/, 1);
  await refused(entry("heyyonder/wrong", [file("/themes/neon/theme.json"), file("/themes/neon/extra.txt", sha256("other"))]), /does not match its hash/, 2);
  // An address outside the repository of Yonder at a fixed commit is refused before each download.
  for (const url of [
    `https://example.com/themes/neon/theme.json`,
    `https://raw.githubusercontent.com/other/yonder/${COMMIT}/themes/neon/theme.json`,
    `${RAW}/dev/themes/neon/theme.json`,
    `${RAW}/${COMMIT}/plugins/neon/theme.json`,
    `${RAW}/${COMMIT}/themes/../../../../other/repo/main/theme.json`,
    `${RAW}/${COMMIT}/themes/neon/theme.json`.replace("https:", "http:"),
    `https://raw.githubusercontent.com@example.com/heyyonder/yonder/${COMMIT}/themes/neon/theme.json`,
    "",
  ])
    await refused(entry("heyyonder/outside", [file("/themes/neon/theme.json"), { name: "theme.json", url, sha256: sha256(STYLE) }]), /not in the repository of Yonder/);
  // An own screen is refused: by the list, by a page file, and by the theme.json itself.
  await refused(entry("heyyonder/sneak", [file("/themes/neon/theme.json")], { screen: true }), /only a style/);
  await refused(entry("heyyonder/sneak", [file("/themes/neon/theme.json"), { ...file("/themes/neon/extra.txt"), name: "page.html" }]), /only a style/);
  await refused(entry("heyyonder/sneak", [file("/themes/sneak/theme.json")]), /only a style/, 1);
  await refused(entry("heyyonder/sneak", [file("/themes/sneak/page/theme.json")]), /only a style/, 1);
  // Only the checked lane installs, and a file that GitHub does not have stops the install.
  await refused({ ...neon, id: "heyyonder/later", lane: "reviewed" }, /not in the checked lane/);
  await refused(entry("heyyonder/gone", [file("/themes/gone/theme.json")]), /GitHub answered 404/, 1);
  await refused(entry("heyyonder/empty", [file("/themes/neon/extra.txt")]), /no theme\.json/, 1);
  // A theme of the user, or a built-in theme, with the same name stays as it is.
  const mine = fork(root, "terminal").name;
  await refused(entry(`other/${mine}`, [file("/themes/neon/theme.json")]), /You have a theme with the name my-terminal already/);
  await refused(entry("other/neon", [file("/themes/neon/theme.json")]), /You have a theme with the name neon already/);
  await refused(entry("other/terminal", [file("/themes/neon/theme.json")]), /This Yonder has a theme with the name terminal already/);
  console.log("ok: the Marketplace installs a good style, and a wrong hash, an address outside the repository, an own screen and an unknown kind save nothing");
} finally {
  server.stop(true);
  rmSync(root, { recursive: true, force: true });
}
