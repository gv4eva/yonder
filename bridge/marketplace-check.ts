// The check of the Marketplace (bridge/marketplace.ts) with no network: `bun bridge/marketplace-check.ts`. The list is
// a fixture, and a local server gives the files in place of GitHub. The install asks for the real addresses of GitHub,
// so the real test of the address runs, and `get` sends each request to the local server. It checks that a good style
// installs as a version of a theme of the user, and that a wrong hash, an address outside the repository of Yonder and
// an own screen save nothing. For a pack of sounds: a good pack installs, and a bad name, an address outside
// public/sounds/, a wrong hash, a file that is too large or too long, and a file that is not a wav save nothing. For an
// orb: the reader clamps each value, a good orb installs, and an address outside orbs/, a wrong hash, a file over 4 KB,
// a file that is not JSON and a value of a wrong type save nothing. For a speech model: an unknown source drops, a bad
// model id drops its source, a local source of an entry that the app does not know drops, a logo or a sample that is not
// on yonder.so drops, and the state of each source and the value of each choice are as the code says.
import { strict as assert } from "node:assert";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { marketList, RAW, sha256, speechEntries } from "./fixtures/marketplace";
import { clean, here, install, installOrb, installSounds, list, orbValues, packs, sample, savedOrbs, soundFiles, wavSeconds, type Orb, type Sounds, type Speech, type Theme } from "./marketplace";
import { choiceOf, serviceOf } from "../src/speech";
import { states } from "./speech";
import { BUILTIN as ORBS, readOrb } from "../src/orbs";
import { fork, list as screens, read, versions } from "./ui";
import { seal } from "./push";
import { BUILTIN, phoneSound } from "../src/sounds";

const COMMIT = "ab".repeat(20);
// A wav: 16-bit mono at 8 kHz of `seconds`, with a LIST chunk of an odd size before the data, as afconvert adds one.
const wav = (seconds: number, extra = true) => {
  const data = Math.round(seconds * 8000) * 2;
  const list = extra ? Buffer.concat([Buffer.from("LIST"), Buffer.from([3, 0, 0, 0]), Buffer.from("abc"), Buffer.from([0])]) : Buffer.alloc(0);
  const head = Buffer.alloc(36);
  head.write("RIFF", 0);
  head.writeUInt32LE(28 + list.length + 8 + data, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(8000, 24);
  head.writeUInt32LE(16000, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  const tag = Buffer.alloc(8);
  tag.write("data", 0);
  tag.writeUInt32LE(data, 4);
  return new Uint8Array(Buffer.concat([head, list, tag, Buffer.alloc(data)]));
};
const SOUND_FILES: Record<string, Uint8Array> = {
  "/public/sounds/bells/ding.wav": wav(0.5),
  "/public/sounds/bells/dong.wav": wav(1, false),
  "/public/sounds/bells/long.wav": wav(31),
  "/public/sounds/bells/big.wav": new Uint8Array(1_000_001),
  "/public/sounds/bells/text.wav": new TextEncoder().encode("not a sound"),
  "/themes/bells/ding.wav": wav(0.5),
};
const DRIFT = JSON.stringify({ rings: 1, glow: 1, dots: false, waves: [[2, 2, 0.5]], about: "a key that the reader does not know" });
const ORB_FILES: Record<string, string> = {
  "/orbs/drift/orb.json": DRIFT,
  "/orbs/drift/2/orb.json": JSON.stringify({ rings: 9, glow: -2, dots: true, waves: [[9.6, 7, -4], [0, 0, 0], [3, 1, 1], [4, 1, 1], [5, 1, 1]] }),
  "/orbs/drift/big/orb.json": JSON.stringify({ rings: 1 }) + " ".repeat(4096),
  "/orbs/drift/text/orb.json": "{ rings: 1 }",
  "/orbs/drift/list/orb.json": "[1, 2]",
  "/orbs/drift/type/orb.json": JSON.stringify({ rings: "two" }),
  "/orbs/drift/waves/orb.json": JSON.stringify({ waves: [[2, 3]] }),
  "/themes/drift/orb.json": DRIFT,
};
const STYLE = JSON.stringify({ name: "Neon", about: "Pink on black.", look: { dark: { bg: "#000000", accent: "#ff00aa" } } });
const FILES: Record<string, string> = {
  "/themes/neon/theme.json": STYLE,
  "/themes/neon/2/theme.json": JSON.stringify({ name: "Neon", about: "Pink on black, version 2." }),
  "/themes/neon/extra.txt": "extra",
  "/themes/sneak/theme.json": JSON.stringify({ name: "Sneak", kind: "screen" }),
  "/themes/sneak/page/theme.json": JSON.stringify({ name: "Sneak", page: "<script>yonder.ready()</script>" }),
};
const server = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  fetch: (req) => {
    const path = new URL(req.url).pathname;
    const body = FILES[path] ?? SOUND_FILES[path] ?? ORB_FILES[path];
    return new Response(body ?? "", { status: body === undefined ? 404 : 200 });
  },
});
// Each address that an install asked for. An address outside the repository of Yonder gets no request at all.
// The files of the themes that a person published (yonder.so/marketplace/files/<sha256>).
const GRID = JSON.stringify({ name: "Grid", kind: "screen", tools: ["notify"] });
const GRID_PAGE = "<p>Grid</p><script>yonder.ready()</script>";
const PUBLISHED: Record<string, string> = Object.fromEntries([GRID, GRID_PAGE, STYLE].map((t) => [sha256(t), t]));
const pub = (name: string, text: string, sha = sha256(text)) => ({ name, url: `https://yonder.so/marketplace/files/${sha}`, sha256: sha256(text) });
const asked: string[] = [];
const get = (url: string, init?: RequestInit) => {
  asked.push(url);
  const published = /^https:\/\/yonder\.so\/marketplace\/files\/([0-9a-f]{64})$/.exec(url);
  if (published) return Promise.resolve(new Response(PUBLISHED[published[1]] ?? "", { status: PUBLISHED[published[1]] === undefined ? 404 : 200 }));
  if (!url.startsWith(`${RAW}/${COMMIT}/`)) throw new Error(`a request left the repository of Yonder: ${url}`);
  return fetch(url.replace(`${RAW}/${COMMIT}`, `http://127.0.0.1:${server.port}`), init);
};
const file = (path: string, hash?: string) => ({ name: path.split("/").pop()!, url: `${RAW}/${COMMIT}${path}`, sha256: hash ?? sha256(FILES[path] ?? SOUND_FILES[path] ?? ORB_FILES[path] ?? "") });
// An entry of a style that this app does not have.
const entry = (id: string, files: Theme["theme"]["files"], over: Partial<Theme["theme"]> = {}): Theme =>
  clean({ v: 1, entries: [{ id, kind: "theme", name: id.split("/")[1], lane: "checked", theme: { builtin: null, screen: false, files, ...over } }] })[0] as Theme;
// A pack of sounds that this app does not have, through clean, so only a pack of the right form gets to the install. The
// entry of the install skips clean, to test the checks of the install itself.
const pack = (id: string, files: (ReturnType<typeof file> & { events?: string[] })[], builtin: string | null = null) => ({ id, kind: "sounds", name: id.split("/")[1], lane: "checked", sounds: { builtin, files: files.map((f, i) => ({ events: [["done"], ["finish"]][i] ?? ["ask"], ...f })) } });
const packOf = (...a: Parameters<typeof pack>) => clean({ v: 1, entries: [pack(...a)] })[0] as Sounds | undefined;
const raw = (...a: Parameters<typeof pack>) => ({ ...pack(...a), sounds: pack(...a).sounds, author: { name: "", picture: "", official: false } }) as unknown as Sounds;

// An orb that this app does not have, through clean.
const orbOf = (id: string, files: ReturnType<typeof file>[], builtin: string | null = null) => clean({ v: 1, entries: [{ id, kind: "orb", name: id.split("/")[1], lane: "checked", orb: { builtin, files } }] })[0] as Orb | undefined;

const root = mkdtempSync(join(tmpdir(), "yonder-marketplace-"));
const sounds = join(root, "sounds");
const orbs = join(root, "orbs");
const refused = async (e: Theme, why: RegExp, requests = 0, byUser = false) => {
  asked.length = 0;
  const before = readdirSync(root).join();
  await assert.rejects(install(root, e, get, byUser), why);
  assert.equal(asked.length, requests, `the requests of ${e.id}: ${asked.join()}`);
  assert.equal(readdirSync(root).join(), before, `${e.id} saved nothing`);
};
const refusedPack = async (e: Sounds, why: RegExp, requests = 0) => {
  asked.length = 0;
  const before = readdirSync(sounds).join();
  await assert.rejects(installSounds(sounds, e, get), why);
  assert.equal(asked.length, requests, `the requests of ${e.id}: ${asked.join()}`);
  assert.equal(readdirSync(sounds).join(), before, `${e.id} saved nothing, also no temporary folder`);
};
const refusedOrb = async (e: Orb, why: RegExp, requests = 0) => {
  asked.length = 0;
  const before = readdirSync(orbs).join();
  await assert.rejects(installOrb(orbs, e, get), why);
  assert.equal(asked.length, requests, `the requests of ${e.id}: ${asked.join()}`);
  assert.equal(readdirSync(orbs).join(), before, `${e.id} saved nothing, also no temporary folder`);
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
  assert.equal(all.map((e) => e.id).join(), "heyyonder/yonder,heyyonder/dashboard,heyyonder/big,heyyonder/terminal,heyyonder/omarchy,heyyonder/playful,heyyonder/duet,heyyonder/grok-bot,heyyonder/muse,heyyonder/dots,heyyonder/yonder-sounds,heyyonder/rings,heyyonder/calm");
  assert.ok(!("repo" in all[0]), "a key that the app does not know stays out");
  const odd = (over: object) => clean({ v: 1, entries: [{ id: "a/b", kind: "theme", name: "B", theme: {}, ...over }] });
  assert.deepEqual([odd({}).length, odd({ id: "A/b" }).length, odd({ id: "a/b/c" }).length, odd({ id: "ab" }).length, odd({ kind: "plugin" }).length, odd({ theme: null }).length], [1, 0, 0, 0, 0, 0]);
  // The page gives the source to the system and loads each picture: only https, and 6 pictures at most: 3 of each look.
  const linked = odd({ source: "file:///etc/hosts", pictures: ["http://a.example/1.png", ...Array.from({ length: 7 }, (_, i) => `https://a.example/${i}.png`)], author: { picture: "javascript:alert(1)" } })[0];
  assert.deepEqual([linked.source, linked.pictures.length, linked.pictures[0], linked.author.picture], ["", 6, "https://a.example/0.png", ""]);
  assert.throws(() => clean({ entries: [] }), /a form that this Yonder does not know/);

  // A built-in theme downloads nothing and saves nothing.
  const terminal = all.find((e) => e.id === "heyyonder/terminal")! as Theme;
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
  for (const url of ["http://yonder.so/marketplace/files/", "https://yonder.so.example.com/marketplace/files/", "https://yonder.so/marketplace/other/"])
    await refused(entry("ada/outside", [{ name: "theme.json", url: url + sha256(STYLE), sha256: sha256(STYLE) }]), /not in the repository of Yonder/);
  // An own screen installs only after a tap of the person on Install: never from an agent. The list, the page file and
  // the theme.json itself must agree, and a theme.json with a page in it is no theme.
  await refused(entry("heyyonder/sneak", [file("/themes/neon/theme.json")], { screen: true }), /has its own screen/);
  await refused(entry("heyyonder/sneak", [file("/themes/neon/theme.json"), { ...file("/themes/neon/extra.txt"), name: "page.html" }]), /has its own screen/);
  await refused(entry("heyyonder/sneak", [file("/themes/neon/theme.json")], { screen: true }), /do not match its entry/, 1, true);
  await refused(entry("heyyonder/sneak", [file("/themes/sneak/theme.json")]), /do not match its entry/, 1);
  await refused(entry("heyyonder/sneak", [file("/themes/sneak/page/theme.json")]), /is not a theme/, 1);
  // A published theme: its files come from yonder.so, under the sha256 in the address. An own screen installs with its
  // page after the tap of the person, and a published style installs as a style.
  const grid = entry("ada/grid", [pub("theme.json", GRID), pub("page.html", GRID_PAGE)], { screen: true });
  await refused(grid, /has its own screen/);
  asked.length = 0;
  assert.equal(await install(root, grid, get, true), "grid");
  assert.deepEqual([asked.length, read(root, "grid").look.kind, read(root, "grid").look.page, read(root, "grid").look.from, read(root, "grid").look.tools], [2, "screen", GRID_PAGE, "ada/grid", ["notify"]]);
  assert.equal(await install(root, entry("ada/glow", [pub("theme.json", STYLE)]), get), "glow");
  assert.equal(read(root, "glow").look.kind, "style");
  // An address on yonder.so with another sha256 than the file, another file name, or a file of another size is refused.
  await refused(entry("ada/swap", [pub("theme.json", STYLE, sha256(GRID))]), /not in the repository of Yonder or on yonder\.so/);
  await refused(entry("ada/swap", [pub("theme.json", STYLE), { ...pub("page.html", GRID_PAGE), name: "run.sh" }]), /not in the repository of Yonder or on yonder\.so/);
  await refused(entry("ada/swap", [{ ...pub("theme.json", STYLE), sha256: sha256(GRID) }]), /not in the repository of Yonder or on yonder\.so/);
  await refused(entry("ada/lost", [pub("theme.json", "{}")]), /yonder\.so answered 404/, 1);
  // Only the checked lane installs, and a file that GitHub does not have stops the install.
  await refused({ ...neon, id: "heyyonder/later", lane: "reviewed" }, /not in the checked lane/);
  await refused(entry("heyyonder/gone", [file("/themes/gone/theme.json")]), /answered 404/, 1);
  await refused(entry("heyyonder/empty", [file("/themes/neon/extra.txt")]), /no theme\.json/, 1);
  // A theme of the user, or a built-in theme, with the same name stays as it is.
  const mine = fork(root, "terminal").name;
  await refused(entry(`other/${mine}`, [file("/themes/neon/theme.json")]), /You have a theme with the name my-terminal already/);
  await refused(entry("other/neon", [file("/themes/neon/theme.json")]), /You have a theme with the name neon already/);
  await refused(entry("other/terminal", [file("/themes/neon/theme.json")]), /This Yonder has a theme with the name terminal already/);
  console.log("ok: the Marketplace installs a good style, and a wrong hash, an address outside the repository, an own screen and an unknown kind save nothing");
  // The length of a wav: the four files of the built-in pack, a LIST chunk of an odd size before the data, and no wav.
  const real = (name: string) => wavSeconds(new Uint8Array(readFileSync(join(import.meta.dir, "../public/sounds/yonder", name))))!;
  assert.ok(real("whoosh.wav") > 0.3 && real("whoosh.wav") < 3 && real("drip.wav") > 0.1 && real("drip.wav") < 2, "the built-in files have their real length");
  assert.equal(Math.round(real("chime-up.wav") * 100), 40);
  assert.deepEqual([wavSeconds(wav(0.5)), wavSeconds(wav(1, false)), wavSeconds(SOUND_FILES["/public/sounds/bells/text.wav"]), wavSeconds(new Uint8Array(0))], [0.5, 1, undefined, undefined]);

  // The form of a pack: a pack passes only whole. A bad name, a bad hash, an unknown event, an event in two files or no
  // file keeps the whole entry out.
  const ding = file("/public/sounds/bells/ding.wav");
  const dong = file("/public/sounds/bells/dong.wav");
  assert.equal(packOf("heyyonder/bells", [ding, dong])?.sounds.files.map((f) => `${f.name}:${f.events}`).join(), "ding.wav:done,dong.wav:finish");
  const bads: (ReturnType<typeof file> & { events?: string[] })[][] = [
    [{ ...ding, name: "Ding.wav" }],
    [{ ...ding, name: "../ding.wav" }],
    [{ ...ding, name: "ding.mp3" }],
    [{ ...ding, name: `${"a".repeat(41)}.wav` }],
    [{ ...ding, sha256: "abc" }],
    [{ ...ding, events: ["done", "party"] }],
    [{ ...ding, events: [] }],
    [ding, { ...dong, events: ["done"] }],
    [ding, { ...dong, name: "ding.wav" }],
    [],
  ];
  for (const bad of bads)
    assert.equal(packOf("heyyonder/bells", bad), undefined, `a pack with ${JSON.stringify(bad.map((f) => [f.name, f.events]))} stays out`);

  // The built-in pack downloads nothing and saves nothing.
  mkdirSync(sounds);
  const builtinPack = all.find((e) => e.id === "heyyonder/yonder-sounds")! as Sounds;
  asked.length = 0;
  assert.deepEqual([await installSounds(sounds, builtinPack, get), asked.length, readdirSync(sounds).length, here(root, builtinPack, sounds)], ["yonder", 0, 0, "yonder"]);
  // A good pack downloads each file, and saves the pack with the events of each file.
  const bells = packOf("heyyonder/bells", [ding, dong])!;
  assert.equal(here(root, bells, sounds), undefined);
  assert.equal(await installSounds(sounds, bells, get), "bells");
  assert.deepEqual([asked.length, readdirSync(join(sounds, "bells")).sort().join(), here(root, bells, sounds)], [2, "ding.wav,dong.wav,pack.json", "bells"]);
  assert.deepEqual(packs(sounds), [{ name: "bells", title: "bells", files: [{ name: "ding.wav", events: ["done"] }, { name: "dong.wav", events: ["finish"] }] }]);
  // A new version takes the place of the old one, and leaves no temporary folder.
  await installSounds(sounds, packOf("heyyonder/bells", [ding])!, get);
  assert.deepEqual([readdirSync(sounds).join(), readdirSync(join(sounds, "bells")).sort().join()], ["bells", "ding.wav,pack.json"]);
  // The preview of one file has the same checks, and saves nothing.
  asked.length = 0;
  assert.equal((await soundFiles(bells, get, "dong.wav")).get("dong.wav")?.length, SOUND_FILES["/public/sounds/bells/dong.wav"].length);
  assert.equal(asked.length, 1);
  await assert.rejects(soundFiles(packOf("heyyonder/bells", [{ ...ding, sha256: sha256("other") }])!, get, "ding.wav"), /does not match its hash/);

  // A wrong file stops the install, also when it is the second file, and nothing is saved.
  await refusedPack(packOf("heyyonder/wrong", [ding, { ...dong, sha256: sha256("other") }])!, /dong\.wav does not match its hash/, 2);
  await refusedPack(packOf("heyyonder/wrong", [file("/public/sounds/bells/big.wav")])!, /larger than 1 MB/, 1);
  await refusedPack(packOf("heyyonder/wrong", [file("/public/sounds/bells/text.wav")])!, /is not a wav/, 1);
  await refusedPack(packOf("heyyonder/wrong", [ding, file("/public/sounds/bells/long.wav")])!, /longer than 30 seconds/, 2);
  await refusedPack(packOf("heyyonder/gone", [file("/public/sounds/bells/gone.wav")])!, /GitHub answered 404/, 1);
  // A bad name that skips the form of the list is refused by the install too.
  await refusedPack(raw("heyyonder/wrong", [{ ...ding, name: "../../ding.wav" }]), /not in the repository of Yonder/);
  // An address outside public/sounds/ of the repository of Yonder at a fixed commit is refused before each download.
  for (const url of [
    `https://example.com/public/sounds/bells/ding.wav`,
    `https://raw.githubusercontent.com/other/yonder/${COMMIT}/public/sounds/bells/ding.wav`,
    `${RAW}/dev/public/sounds/bells/ding.wav`,
    `${RAW}/${COMMIT}/themes/bells/ding.wav`,
    `${RAW}/${COMMIT}/public/sounds/../../themes/bells/ding.wav`,
    `${RAW}/${COMMIT}/public/sounds/%2e%2e/%2e%2e/themes/bells/ding.wav`,
    `${RAW}/${COMMIT}/public/sounds/bells/ding.wav`.replace("https:", "http:"),
    `https://raw.githubusercontent.com@example.com/heyyonder/yonder/${COMMIT}/public/sounds/bells/ding.wav`,
    "",
  ])
    await refusedPack(packOf("heyyonder/outside", [ding, { ...dong, url }])!, /not in the repository of Yonder/);
  // Only the checked lane installs, and the name of a built-in pack or of a pack from another entry stays as it is.
  await refusedPack({ ...bells, id: "heyyonder/later", lane: "reviewed" }, /not in the checked lane/);
  await refusedPack(packOf("other/yonder", [ding])!, /This Yonder has a pack with the name yonder already/);
  await refusedPack(packOf("other/bells", [ding])!, /You have a pack with the name bells already/);
  console.log("ok: a good pack of sounds installs, and a bad name, an address outside public/sounds/, a wrong hash, a large, a long or a wrong file save nothing");

  // The reader of an orb: the values of Rings are the orb of today. Each value clamps to its range, a wave count is
  // whole, a wave of a wrong form drops, 4 waves at most, and a key with a wrong type or no value takes the default.
  assert.deepEqual(ORBS.rings.values, { rings: 2, glow: 3, dots: true, waves: [[2, 3, 0.7], [3, 2.4, -0.9], [5, 1.1, 1.3]] });
  assert.deepEqual(ORBS.calm.values, { rings: 1, glow: 0, dots: false, waves: [[2, 2, 0.5], [3, 1.2, -0.6]] });
  assert.deepEqual(readOrb({ rings: 9, glow: 1.6, dots: "yes", waves: [[9.6, 7, -4], [0, -1, 9], [2, 2], "wave", [3, 1, 1], [4, 1, 1], [5, 1, 1]], page: "<script>" }), { rings: 2, glow: 2, dots: true, waves: [[8, 6, -3], [1, 0, 3], [3, 1, 1], [4, 1, 1]] });
  assert.deepEqual(readOrb({ rings: 0, glow: -5, waves: [] }), { ...ORBS.rings.values, rings: 1, glow: 0 });
  assert.deepEqual([readOrb(null), readOrb("calm"), readOrb([1])], [ORBS.rings.values, ORBS.rings.values, ORBS.rings.values]);

  // The form of an orb: one file, orb.json, with a sha256.
  const drift = file("/orbs/drift/orb.json");
  assert.equal(orbOf("heyyonder/drift", [drift])?.orb.files[0].name, "orb.json");
  for (const bad of [[], [drift, drift], [{ ...drift, name: "page.html" }], [{ ...drift, sha256: "abc" }]])
    assert.equal(orbOf("heyyonder/drift", bad), undefined, `an orb with ${JSON.stringify(bad.map((f) => [f.name, f.sha256.length]))} stays out`);

  // A built-in orb downloads nothing and saves nothing.
  mkdirSync(orbs);
  const calm = all.find((e) => e.id === "heyyonder/calm")! as Orb;
  asked.length = 0;
  assert.deepEqual([await installOrb(orbs, calm, get), asked.length, readdirSync(orbs).length, here(root, calm, sounds, orbs)], ["calm", 0, 0, "calm"]);
  // A good orb downloads its file, and saves its values with the id of its entry. A key that the reader does not know
  // stays out of the saved file.
  const driftOrb = orbOf("heyyonder/drift", [drift])!;
  assert.equal(here(root, driftOrb, sounds, orbs), undefined);
  assert.equal(await installOrb(orbs, driftOrb, get), "drift");
  const savedFile = JSON.parse(readFileSync(join(orbs, "drift", "orb.json"), "utf8"));
  assert.deepEqual([asked.length, readdirSync(join(orbs, "drift")).join(), savedFile.from, "about" in savedFile, here(root, driftOrb, sounds, orbs)], [1, "orb.json", "heyyonder/drift", false, "drift"]);
  assert.deepEqual(savedOrbs(orbs), [{ name: "drift", title: "drift", values: { rings: 1, glow: 1, dots: false, waves: [[2, 2, 0.5]] } }]);
  // A new version takes the place of the old one, and its values out of range clamp.
  await installOrb(orbs, orbOf("heyyonder/drift", [file("/orbs/drift/2/orb.json")])!, get);
  assert.deepEqual([readdirSync(orbs).join(), savedOrbs(orbs)[0].values], ["drift", { rings: 2, glow: 0, dots: true, waves: [[8, 6, -3], [1, 0, 0], [3, 1, 1], [4, 1, 1]] }]);
  // The page of an orb that is not installed gets its values with the same checks, and saves nothing.
  asked.length = 0;
  assert.deepEqual([await orbValues(orbOf("heyyonder/other", [drift])!, get), asked.length, readdirSync(orbs).join()], [{ rings: 1, glow: 1, dots: false, waves: [[2, 2, 0.5]] }, 1, "drift"]);

  // A wrong file stops the install, and nothing is saved.
  await refusedOrb(orbOf("heyyonder/wrong", [file("/orbs/drift/orb.json", sha256("other"))])!, /does not match its hash/, 1);
  await refusedOrb(orbOf("heyyonder/wrong", [file("/orbs/drift/big/orb.json")])!, /larger than 4 KB/, 1);
  await refusedOrb(orbOf("heyyonder/wrong", [file("/orbs/drift/text/orb.json")])!, /is not JSON/, 1);
  await refusedOrb(orbOf("heyyonder/wrong", [file("/orbs/drift/list/orb.json")])!, /it is not an object/, 1);
  await refusedOrb(orbOf("heyyonder/wrong", [file("/orbs/drift/type/orb.json")])!, /rings is not a number/, 1);
  await refusedOrb(orbOf("heyyonder/wrong", [file("/orbs/drift/waves/orb.json")])!, /waves is not a list/, 1);
  await refusedOrb(orbOf("heyyonder/gone", [file("/orbs/gone/orb.json")])!, /GitHub answered 404/, 1);
  // An address outside orbs/ of the repository of Yonder at a fixed commit is refused before the download.
  for (const url of [
    `https://example.com/orbs/drift/orb.json`,
    `https://raw.githubusercontent.com/other/yonder/${COMMIT}/orbs/drift/orb.json`,
    `${RAW}/dev/orbs/drift/orb.json`,
    `${RAW}/${COMMIT}/themes/drift/orb.json`,
    `${RAW}/${COMMIT}/orbs/../themes/drift/orb.json`,
    `${RAW}/${COMMIT}/orbs/%2e%2e/themes/drift/orb.json`,
    `${RAW}/${COMMIT}/orbs/drift/orb.json`.replace("https:", "http:"),
    `https://raw.githubusercontent.com@example.com/heyyonder/yonder/${COMMIT}/orbs/drift/orb.json`,
    "",
  ])
    await refusedOrb(orbOf("heyyonder/outside", [{ ...drift, url }])!, /not in the repository of Yonder/);
  // Only the checked lane installs, and the name of a built-in orb or of an orb from another entry stays as it is.
  await refusedOrb({ ...driftOrb, id: "heyyonder/later", lane: "reviewed" }, /not in the checked lane/);
  await refusedOrb(orbOf("other/calm", [drift])!, /This Yonder has an orb with the name calm already/);
  await refusedOrb(orbOf("other/drift", [drift])!, /You have an orb with the name drift already/);
  console.log("ok: the reader clamps the values of an orb, a good orb installs, and an address outside orbs/, a wrong hash, a large file, a file that is not JSON and a wrong value save nothing");
  // The speech models: the seven entries of the list pass, with their sources, logos and samples.
  const voices = clean({ v: 1, entries: speechEntries() }) as Speech[];
  assert.equal(voices.length, 7);
  const whisper = voices.find((e) => e.id === "heyyonder/whisper-large-v3")!;
  assert.deepEqual(whisper.speech, { slot: "stt", maker: "OpenAI", logo: "https://yonder.so/marketplace/logos/openai.svg", live: false, sources: [{ id: "local", gb: 3.1 }, { id: "openrouter", model: "openai/whisper-large-v3" }], sample: "https://yonder.so/marketplace/samples/whisper-large-v3.txt" });
  assert.equal(voices.find((e) => e.id === "heyyonder/kokoro")!.speech.logo, "", "an entry with no logo passes with none");
  const speechOf = (over: object, id = "heyyonder/whisper-large-v3") => clean({ v: 1, entries: [{ ...speechEntries()[1], id, speech: { ...speechEntries()[1].speech, ...over } }] })[0] as Speech | undefined;
  // A source of an id that the app does not know drops, and so does an entry with no source that it knows.
  assert.deepEqual(speechOf({ sources: [{ id: "groq", model: "openai/whisper-large-v3" }, { id: "openrouter", model: "openai/whisper-large-v3" }] })?.speech.sources, [{ id: "openrouter", model: "openai/whisper-large-v3" }]);
  assert.equal(speechOf({ sources: [{ id: "groq", model: "openai/whisper-large-v3" }, { id: "openai" }] }), undefined, "an entry with only unknown sources stays out");
  // A model id of another form drops its source: the list cannot name an address, a path or a query.
  for (const model of ["https://evil.example/v1", "openai/whisper large", "../../v1/keys", "openai/whisper?key=1", "Openai/whisper", "openai", "", 7])
    assert.equal(speechOf({ sources: [{ id: "openrouter", model }] }), undefined, `the model id ${JSON.stringify(model)} stays out`);
  // A voice of OpenRouter passes with a voice name, and a voice of another form drops, not its source.
  assert.deepEqual(speechOf({ slot: "tts", sources: [{ id: "openrouter", model: "elevenlabs/eleven-v4", voice: "george" }] })?.speech.sources, [{ id: "openrouter", model: "elevenlabs/eleven-v4", voice: "george" }]);
  assert.deepEqual(speechOf({ slot: "tts", sources: [{ id: "openrouter", model: "elevenlabs/eleven-v4", voice: "a b\"}" }] })?.speech.sources, [{ id: "openrouter", model: "elevenlabs/eleven-v4" }]);
  assert.deepEqual(speechOf({ slot: "tts", sources: [{ id: "openrouter", model: "elevenlabs/eleven-v4", voice: "george", format: "mp3" }] })?.speech.sources[0].format, "mp3");
  assert.equal(speechOf({ slot: "tts", sources: [{ id: "openrouter", model: "elevenlabs/eleven-v4", format: "ogg" }] })?.speech.sources[0].format, undefined, "only mp3 passes as a format");
  // A model of Deepgram goes into the query of its WebSocket, so only a nova model id passes.
  assert.deepEqual(speechOf({ sources: [{ id: "deepgram", model: "nova-3" }] })?.speech.sources, [{ id: "deepgram", model: "nova-3" }]);
  for (const model of ["nova-3&keyterm=x", "nova-3?a", "wss://evil.example", "nova/3", "deepgram/nova-3", "nova-", "", undefined])
    assert.equal(speechOf({ sources: [{ id: "deepgram", model }] }), undefined, `the Deepgram model ${JSON.stringify(model)} stays out`);
  // The list gives no address and no key name: keys of a source other than the model id do not pass.
  assert.deepEqual(speechOf({ sources: [{ id: "openrouter", model: "openai/whisper-large-v3", url: "https://evil.example", key: "XAI_API_KEY" }] })?.speech.sources, [{ id: "openrouter", model: "openai/whisper-large-v3" }]);
  // A local source passes only for an entry whose program the app knows, so a list cannot name a program.
  assert.deepEqual(speechOf({ sources: [{ id: "local", gb: 1, command: "rm -rf ~" }, { id: "openrouter", model: "a/b" }] }, "other/whisper")?.speech.sources, [{ id: "openrouter", model: "a/b" }]);
  // A wrong slot, or two sources with one id, keep the entry out.
  assert.deepEqual([speechOf({ slot: "call" }), speechOf({ slot: undefined }), speechOf({ sources: [{ id: "local" }, { id: "local" }] })], [undefined, undefined, undefined]);
  // A logo or a sample that is not on yonder.so drops, and the entry stays.
  for (const logo of ["https://example.com/marketplace/logos/openai.svg", "https://yonder.so/marketplace/logos/../../evil.svg", "https://yonder.so/marketplace/logos/%2e%2e/evil.svg", "http://yonder.so/marketplace/logos/openai.svg", "https://yonder.so.evil.example/marketplace/logos/openai.svg", `https://yonder.so${"@"}evil.example/marketplace/logos/openai.svg`, "https://yonder.so/marketplace/logos/openai.png", "javascript:alert(1)"])
    assert.equal(speechOf({ logo })?.speech.logo, "", `the logo ${logo} drops`);
  for (const s of ["https://example.com/marketplace/samples/a.mp3", "https://yonder.so/marketplace/samples/a.exe", "https://yonder.so/marketplace/samples/../logos/a.mp3"])
    assert.equal(speechOf({ sample: s })?.speech.sample, "", `the sample ${s} drops`);
  // The sample: a refused address asks nothing, and a file of more than 1 MB stays out.
  const sampled: string[] = [];
  const sampleGet = async (url: string) => (sampled.push(url), new Response(url.endsWith(".mp3") ? new Uint8Array(1_000_001) : "Start an agent."));
  await assert.rejects(sample(speechOf({ sample: "https://example.com/a.txt" })!, sampleGet), /has no sample/);
  assert.equal(sampled.length, 0, "a sample that is not on yonder.so asks nothing");
  assert.deepEqual(await sample(whisper, sampleGet).then((x) => [new TextDecoder().decode(x.bytes), x.type]), ["Start an agent.", "text/plain; charset=utf-8"]);
  await assert.rejects(sample(voices.find((e) => e.id === "heyyonder/kokoro")!, sampleGet), /larger than 1 MB/);
  // The value of each choice: the default of each slot is "", a local source keeps the value of before, and a source at a
  // service names the entry, not the model.
  assert.deepEqual(
    voices.flatMap((e) => e.speech.sources.map((x) => choiceOf(e.id, x.id))),
    ["", "whisper", "heyyonder/whisper-large-v3@openrouter", "parakeet-v3", "heyyonder/parakeet-v3@openrouter", "heyyonder/gpt-4o-transcribe@openrouter", "", "kokoro", "heyyonder/gemini-flash-tts@openrouter"],
  );
  assert.deepEqual([serviceOf("heyyonder/kokoro@openrouter"), serviceOf("openai/whisper-large-v3"), serviceOf("a/b@xai"), serviceOf(null), serviceOf("heyyonder/deepgram-nova-3@deepgram")], [{ id: "heyyonder/kokoro", source: "openrouter" }, undefined, undefined, undefined, { id: "heyyonder/deepgram-nova-3", source: "deepgram" }]);
  // The state of each source: a service with no key needs one, a tool that is not here installs, and Parakeet is only
  // on a Mac with its helper.
  const keyOf = (keys: string[]) => (name: string) => (keys.includes(name) ? "k" : undefined);
  const tools = (whisperPath: string | undefined, kokoroBusy = false) => [{ id: "whisper", path: whisperPath, skill: true, busy: false }, { id: "kokoro", path: undefined, skill: false, busy: kokoroBusy }];
  const by = (id: string) => voices.find((e) => e.id === `heyyonder/${id}`)!;
  assert.deepEqual(states(whisper, keyOf([]), tools(undefined), false, false), { local: "install", openrouter: "key" });
  assert.deepEqual(states(whisper, keyOf(["OPENROUTER_API_KEY"]), tools("/bin/whisper-cli"), true, false), { local: "", openrouter: "" });
  assert.deepEqual([states(by("parakeet-v3"), keyOf([]), [], false, false).local, states(by("parakeet-v3"), keyOf([]), [], false, true).local], ["none", ""]);
  assert.deepEqual([states(by("kokoro"), keyOf([]), tools(undefined, true), false, false), states(by("kokoro"), keyOf([]), [], false, false)], [{ local: "busy" }, { local: "none" }]);
  assert.deepEqual([states(by("grok-voice"), keyOf(["OPENROUTER_API_KEY"]), [], false, false), states(by("apple-speech"), keyOf([]), [], false, false)], [{ xai: "key" }, { device: "" }]);
  console.log("ok: a speech model passes with only the sources, the model ids, the logo and the sample of the right form, and each source gets its state");

  // The push of a finished agent names the file of `finish` in the sealed text, and with Off it has no `sound`, so its
  // bytes are as before. The name of the file keeps two packs apart.
  const key = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
  const open = async (sealed: string) => {
    const box = Buffer.from(sealed, "base64");
    const k = await crypto.subtle.importKey("raw", Buffer.from(key, "base64"), "AES-GCM", false, ["decrypt"]);
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: box.subarray(0, 12) }, k, box.subarray(12))));
  };
  const name = phoneSound(BUILTIN.yonder, "finish");
  assert.equal(name, "yonder_drip.wav");
  assert.notEqual(phoneSound({ name: "a-b", files: [{ name: "c.wav", events: ["finish"] }] }, "finish"), phoneSound({ name: "a", files: [{ name: "b-c.wav", events: ["finish"] }] }, "finish"));
  assert.deepEqual(await open(await seal(key, "T", "B", name)), { title: "T", body: "B", sound: name });
  assert.deepEqual(await open(await seal(key, "T", "B")), { title: "T", body: "B" });
  console.log("ok: the sealed push names the sound of finish, and none for Off");

} finally {
  server.stop(true);
  rmSync(root, { recursive: true, force: true });
}
