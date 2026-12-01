// The Marketplace (docs/wiki/marketplace.md): the public list of yonder.so, and the install of a theme or a pack of
// sounds from it. The
// screen reads the list at /marketplace of the bridge (bridge/main.ts), and the agents read it with the marketplace
// tool. The bridge asks yonder.so only for the list, and sends nothing about the user. Check this file with
// `bun bridge/marketplace-check.ts`.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BUILTIN, EVENTS, type Pack } from "../src/sounds";
import { read, SAMPLES, take } from "./ui";

type File = { name: string; url: string; sha256: string };
// One entry of the list, with only the keys that this app uses: a theme, or a pack of sounds (`events` of each file).
export type Theme = Common & { kind: "theme"; theme: { builtin: string; screen: boolean; files: File[] } };
export type Sounds = Common & { kind: "sounds"; sounds: { builtin: string; files: (File & { events: string[] })[] } };
export type Entry = Theme | Sounds;
type Common = {
  id: string;
  name: string;
  about: string;
  long: string;
  author: { name: string; picture: string; official: boolean };
  source: string;
  pictures: string[];
  lane: string;
  can: string[];
  version: string;
};
type Get = (url: string, init?: RequestInit) => Promise<Response>;

// The address of the list. YONDER_SITE gives another site, such as the local server of the site.
export const LIST = `${process.env.YONDER_SITE || "https://yonder.so"}/api/marketplace/`;
// A file of a theme comes only from a fixed commit of the repository of the app, so it never changes under its hash.
// No setting replaces this prefix (docs/wiki/marketplace.md).
const FILE = /^https:\/\/raw\.githubusercontent\.com\/heyyonder\/yonder\/[0-9a-f]{40}\/themes\//;
const SOUND = /^https:\/\/raw\.githubusercontent\.com\/heyyonder\/yonder\/[0-9a-f]{40}\/public\/sounds\//;
const ID = /^[a-z0-9-]+\/[a-z0-9-]+$/;
// A file of a pack of sounds: its name, and a wav of 1 MB and 30 seconds at most (docs/wiki/marketplace.md).
export const WAV = /^[a-z0-9-]{1,40}\.wav$/;
const MAX_BYTES = 1_000_000;
const MAX_SECONDS = 30;
const SHA = /^[0-9a-f]{64}$/;

const text = (v: unknown) => (typeof v === "string" ? v : "");
const texts = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const web = (v: unknown, start = "https://") => (text(v).startsWith(start) ? text(v) : "");

// The entries of a list that this app can use. An entry with a kind that the app does not know, or with a wrong shape,
// stays out, and so does each key that the app does not know. So a later list adds kinds and keys with no new version.
// The page gives `source` to the system and loads each picture, so only an https address passes.
export function clean(doc: unknown): Entry[] {
  const d = doc as { v?: unknown; entries?: unknown } | null;
  if (d?.v !== 1 || !Array.isArray(d.entries)) throw new Error("The list of the Marketplace has a form that this Yonder does not know.");
  return d.entries.flatMap((e): Entry[] => {
    const part = e?.kind === "theme" ? e.theme : e?.kind === "sounds" ? e.sounds : undefined;
    if (!ID.test(text(e?.id)) || !text(e.name) || !part || typeof part !== "object") return [];
    const files = (Array.isArray(part.files) ? part.files : []).map((f: Record<string, unknown> | null) => ({ name: text(f?.name), url: text(f?.url), sha256: text(f?.sha256) }));
    const common: Common = {
      id: e.id,
      name: e.name,
      about: text(e.about),
      long: text(e.long),
      author: { name: text(e.author?.name), picture: web(e.author?.picture), official: e.author?.official === true },
      source: web(e.source, "https://github.com/"),
      pictures: texts(e.pictures).filter((p) => web(p)).slice(0, 6),
      lane: text(e.lane),
      can: texts(e.can),
      version: text(e.version),
    };
    if (e.kind === "theme") return [{ ...common, kind: "theme", theme: { builtin: text(part.builtin), screen: part.screen === true, files } }];
    // A pack passes only whole: each file has a name of the form, a sha256, and events that this app knows, and no event
    // has two files.
    const sounds = files.map((f: File, i: number) => ({ ...f, events: texts(part.files[i]?.events) }));
    const events = sounds.flatMap((f: { events: string[] }) => f.events);
    const ok =
      sounds.length > 0 &&
      sounds.every((f: File & { events: string[] }) => WAV.test(f.name) && SHA.test(f.sha256) && f.events.length > 0) &&
      events.every((x: string) => EVENTS.some((ev) => ev.id === x)) &&
      new Set(events).size === events.length &&
      new Set(sounds.map((f: File) => f.name)).size === sounds.length;
    return ok ? [{ ...common, kind: "sounds", sounds: { builtin: text(part.builtin), files: sounds } }] : [];
  });
}

// The list stays for 10 minutes. When yonder.so gives no good answer, the last good list stays, and the next try comes
// a minute later. `now` is for the check.
// shortcut: the last good list is in memory, so a bridge that starts with no network has no list; keep it in a file
// when a user needs the list offline.
let kept: { at: number; entries: Entry[] } | undefined;
export async function list(get: Get = fetch, now = Date.now()): Promise<Entry[]> {
  if (kept && now - kept.at < 600_000) return kept.entries;
  try {
    const r = await get(LIST, { signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(`yonder.so answered ${r.status}.`);
    kept = { at: now, entries: clean(await r.json()) };
  } catch (e) {
    if (!kept) throw new Error(`Yonder cannot read the Marketplace: ${(e as Error).message}`);
    kept.at = now - 540_000;
  }
  return kept.entries;
}

const builtin = (e: Entry) => (e.kind === "theme" ? Object.hasOwn(SAMPLES, e.theme.builtin) : Object.hasOwn(BUILTIN, e.sounds.builtin));
// The folder of a downloaded theme: the name of the entry.
// shortcut: two entries with the same name from two owners get the same folder, so the second one is refused; put the
// owner in the folder name when the list has themes of the community.
const folder = (e: Entry) => e.id.split("/")[1];

// The screen of a theme that this computer has: the built-in theme of this app, else the theme of the user that an
// install saved (`from` is the id of the entry). For a pack, its name, in `sounds` (the folder of the packs). Nothing for
// an entry that is not here.
export function here(root: string, e: Entry, sounds = ""): string | undefined {
  if (builtin(e)) return e.kind === "theme" ? e.theme.builtin : e.sounds.builtin;
  try {
    if (e.kind === "sounds") return manifest(sounds, folder(e))?.from === e.id ? folder(e) : undefined;
    return read(root, folder(e)).look.from === e.id ? folder(e) : undefined;
  } catch {
    return undefined;
  }
}

// Installs a theme, and gives its screen. An app that has the theme built in uses its own copy and downloads nothing.
// Else each file comes from the repository of the app at a fixed commit, and must match its sha256. Only a style
// downloads: a downloaded page would get the whole API of a screen (docs/wiki/marketplace.md). The theme becomes a
// version of a theme of the user (bridge/ui.ts), so Settings › Appearance lists it and an older version stays. Each
// check comes before the save, so a refused or failed install saves nothing.
export async function install(root: string, e: Theme, get: Get = fetch): Promise<string> {
  if (e.lane !== "checked") throw new Error(`${e.name} is not in the checked lane, so Yonder does not install it.`);
  if (builtin(e)) return e.theme.builtin;
  const own = new Error(`${e.name} has its own screen. This Yonder downloads only a style.`);
  if (e.theme.screen || e.theme.files.some((f) => f.name === "page.html")) throw own;
  const name = folder(e);
  if (Object.hasOwn(SAMPLES, name)) throw new Error(`This Yonder has a theme with the name ${name} already.`);
  if (existsSync(join(root, name)) && here(root, e) !== name) throw new Error(`You have a theme with the name ${name} already.`);
  // The test is on the address as fetch reads it, so "/themes/../../other/file" does not pass.
  const files = e.theme.files.map((f) => ({ ...f, url: URL.canParse(f.url) ? new URL(f.url).href : "" }));
  if (files.some((f) => !FILE.test(f.url))) throw new Error(`Yonder refused ${e.name}: a file of it is not in the repository of Yonder.`);
  let theme = "";
  for (const f of files) {
    const r = await get(f.url, { redirect: "error", signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`GitHub answered ${r.status} for ${f.name} of ${e.name}.`);
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (createHash("sha256").update(bytes).digest("hex") !== f.sha256.toLowerCase()) throw new Error(`Yonder refused ${e.name}: the file ${f.name} does not match its hash.`);
    if (f.name === "theme.json") theme = new TextDecoder().decode(bytes);
  }
  if (!theme) throw new Error(`${e.name} has no theme.json.`);
  const look = JSON.parse(theme);
  if (!look || typeof look !== "object" || Array.isArray(look)) throw new Error(`The theme.json of ${e.name} is not a theme.`);
  // The file itself can name a page too, whatever the list says.
  if (look.kind === "screen" || "page" in look) throw own;
  take(root, name, { ...look, kind: "style", from: e.id }, "From the Marketplace");
  return name;
}

// The length in seconds of a wav: the bytes of its data chunk over the bytes of each second of its fmt chunk. It walks
// the chunks, because a converter such as afconvert puts other chunks before the data. undefined: not a wav.
export function wavSeconds(b: Uint8Array): number | undefined {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const tag = (at: number) => String.fromCharCode(...b.subarray(at, at + 4));
  if (b.length < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") return undefined;
  let rate = 0;
  let data = -1;
  for (let at = 12; at + 8 <= b.length; ) {
    const size = v.getUint32(at + 4, true);
    if (tag(at) === "fmt " && size >= 16 && at + 20 <= b.length) rate = v.getUint32(at + 16, true);
    if (tag(at) === "data") data = size;
    at += 8 + size + (size & 1); // A chunk of an odd size has a pad byte.
  }
  return rate > 0 && data >= 0 ? data / rate : undefined;
}

// The bytes of each file of a pack, after each check, else an error and no bytes. Each address must be in the repository
// of the app at a fixed commit, before any download. Each file must match its sha256, have 1 MB at most, and be a wav of
// 30 seconds at most. The preview of a pack that is not installed (`only`) gets one file with the same checks.
export async function soundFiles(e: Sounds, get: Get = fetch, only?: string): Promise<Map<string, Uint8Array<ArrayBuffer>>> {
  const files = e.sounds.files.filter((f) => !only || f.name === only).map((f) => ({ ...f, url: URL.canParse(f.url) ? new URL(f.url).href : "" }));
  if (!files.length) throw new Error(`${e.name} has no file ${only ?? ""}.`);
  // The test is on the address as fetch reads it, so "/public/sounds/../../other/file" does not pass.
  if (files.some((f) => !SOUND.test(f.url) || !WAV.test(f.name))) throw new Error(`Yonder refused ${e.name}: a file of it is not in the repository of Yonder.`);
  const out = new Map<string, Uint8Array<ArrayBuffer>>();
  for (const f of files) {
    const r = await get(f.url, { redirect: "error", signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`GitHub answered ${r.status} for ${f.name} of ${e.name}.`);
    if (Number(r.headers.get("content-length")) > MAX_BYTES) throw new Error(`Yonder refused ${e.name}: the file ${f.name} is larger than 1 MB.`);
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (bytes.length > MAX_BYTES) throw new Error(`Yonder refused ${e.name}: the file ${f.name} is larger than 1 MB.`);
    if (createHash("sha256").update(bytes).digest("hex") !== f.sha256.toLowerCase()) throw new Error(`Yonder refused ${e.name}: the file ${f.name} does not match its hash.`);
    const seconds = wavSeconds(bytes);
    if (seconds === undefined) throw new Error(`Yonder refused ${e.name}: the file ${f.name} is not a wav.`);
    if (seconds > MAX_SECONDS) throw new Error(`Yonder refused ${e.name}: the file ${f.name} is longer than 30 seconds.`);
    out.set(f.name, bytes);
  }
  return out;
}

// The pack.json of a saved pack, with only the files of the right form.
function manifest(root: string, name: string): (Pack & { from: string }) | undefined {
  try {
    const m = JSON.parse(readFileSync(join(root, name, "pack.json"), "utf8"));
    const files = (Array.isArray(m.files) ? m.files : []).filter((f: { name?: unknown }) => WAV.test(text(f?.name))).map((f: { name: string; events?: unknown }) => ({ name: f.name, events: texts(f.events) }));
    return { name, title: text(m.title) || name, from: text(m.from), files };
  } catch {
    return undefined;
  }
}
// The packs that an install saved in `root` (~/.config/yonder/sounds/), for Settings › Sounds.
export const packs = (root: string): Pack[] =>
  (existsSync(root) ? readdirSync(root) : []).filter((n) => /^[a-z0-9-]+$/.test(n)).flatMap((n) => manifest(root, n) ?? []).map(({ from: _, ...p }) => p);

// Installs a pack of sounds, and gives its name. An app that has the pack built in uses its own copy and downloads
// nothing. Else each file comes through soundFiles, and the pack goes into a temporary folder that takes the place of
// the folder of the pack only when each file is there, so a refused or failed install saves nothing.
export async function installSounds(root: string, e: Sounds, get: Get = fetch): Promise<string> {
  if (e.lane !== "checked") throw new Error(`${e.name} is not in the checked lane, so Yonder does not install it.`);
  if (builtin(e)) return e.sounds.builtin;
  const name = folder(e);
  if (Object.hasOwn(BUILTIN, name)) throw new Error(`This Yonder has a pack with the name ${name} already.`);
  if (existsSync(join(root, name)) && manifest(root, name)?.from !== e.id) throw new Error(`You have a pack with the name ${name} already.`);
  const files = await soundFiles(e, get);
  const temp = join(root, `.${name}-${crypto.randomUUID()}`);
  try {
    mkdirSync(temp, { recursive: true });
    for (const [file, bytes] of files) writeFileSync(join(temp, file), bytes);
    writeFileSync(join(temp, "pack.json"), `${JSON.stringify({ from: e.id, title: e.name, version: e.version, files: e.sounds.files.map((f) => ({ name: f.name, events: f.events })) }, null, 2)}\n`);
    rmSync(join(root, name), { recursive: true, force: true });
    renameSync(temp, join(root, name));
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
  return name;
}
