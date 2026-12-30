// The Marketplace (docs/wiki/marketplace.md): the public list of yonder.so, and the install of a theme, a pack of sounds
// or an orb from it. A speech model installs and runs in bridge/speech.ts. The screen reads the list at /marketplace of the bridge (bridge/main.ts), and the agents read it with the marketplace
// tool. The bridge asks yonder.so only for the list, and sends nothing about the user. Check this file with
// `bun bridge/marketplace-check.ts`.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BUILTIN, EVENTS, type Pack } from "../src/sounds";
import { badOrb, BUILTIN as ORBS, readOrb, type OrbFile, type OrbValues } from "../src/orbs";
import { LOCAL, modelOk, SOURCES, type SourceId } from "../src/speech";
import { read, SAMPLES, take } from "./ui";

type File = { name: string; url: string; sha256: string };
// One entry of the list, with only the keys that this app uses: a theme, a pack of sounds (`events` of each file), or an
// orb (one orb.json of values).
export type Theme = Common & { kind: "theme"; theme: { builtin: string; screen: boolean; files: File[] } };
export type Sounds = Common & { kind: "sounds"; sounds: { builtin: string; files: (File & { events: string[] })[] } };
export type Orb = Common & { kind: "orb"; orb: { builtin: string; files: File[] } };
// A speech model: its slot, its maker with a logo, whether it gives the words while the user talks, the sources that
// this app knows, and a sample (src/speech.ts).
export type Source = { id: SourceId; gb?: number; model?: string; voice?: string; format?: "mp3" };
export type Speech = Common & { kind: "speech"; speech: { slot: "stt" | "tts"; maker: string; logo: string; live: boolean; sources: Source[]; sample: string } };
export type Entry = Theme | Sounds | Orb | Speech;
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
// Or from yonder.so, for a theme that a person published from the app and staff checked: the address names the sha256
// of the file, and yonder.so keeps it under that name. No setting replaces this prefix either.
const PUBLISHED = /^https:\/\/yonder\.so\/marketplace\/files\/([0-9a-f]{64})$/;
const SOUND = /^https:\/\/raw\.githubusercontent\.com\/heyyonder\/yonder\/[0-9a-f]{40}\/public\/sounds\//;
const ORB = /^https:\/\/raw\.githubusercontent\.com\/heyyonder\/yonder\/[0-9a-f]{40}\/orbs\//;
// An orb.json has 4 KB at most: a file of values needs less than 1 KB.
const MAX_ORB = 4096;
const ID = /^[a-z0-9-]+\/[a-z0-9-]+$/;
// A file of a pack of sounds: its name, and a wav of 1 MB and 30 seconds at most (docs/wiki/marketplace.md).
export const WAV = /^[a-z0-9-]{1,40}\.wav$/;
const MAX_BYTES = 1_000_000;
const MAX_SECONDS = 30;
const SHA = /^[0-9a-f]{64}$/;
// The logo and the sample of a speech model come only from yonder.so, so the page and the bridge ask no other server.
export const LOGO = /^https:\/\/yonder\.so\/marketplace\/logos\/[a-z0-9-]+\.svg$/;
export const SAMPLE = /^https:\/\/yonder\.so\/marketplace\/samples\/[a-z0-9-]+\.(txt|mp3|wav)$/;
// The address as fetch reads it, so "/logos/../other.svg" does not pass a prefix.
const href = (v: unknown) => (URL.canParse(text(v)) ? new URL(text(v)).href : "");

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
    const part = e?.kind === "theme" ? e.theme : e?.kind === "sounds" ? e.sounds : e?.kind === "orb" ? e.orb : e?.kind === "speech" ? e.speech : undefined;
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
    if (e.kind === "speech") return speechOf(common, part);
    // An orb passes only with one file, orb.json, with a sha256.
    if (e.kind === "orb") return files.length === 1 && files[0].name === "orb.json" && SHA.test(files[0].sha256) ? [{ ...common, kind: "orb", orb: { builtin: text(part.builtin), files } }] : [];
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

// A speech model passes with a slot and one source that this app knows, at least. A source of another id drops. A source
// at a service passes only with a model id of the form, and a local source only for an entry whose program this app
// knows (LOCAL), so the list names no address, no key and no command. A logo or a sample that is not on yonder.so drops,
// and the entry stays.
const VOICE = /^[A-Za-z0-9_.:-]{1,80}$/;
function speechOf(common: Common, part: Record<string, unknown>): Speech[] {
  const slot = part.slot === "stt" || part.slot === "tts" ? part.slot : undefined;
  const sources = (Array.isArray(part.sources) ? part.sources : []).flatMap((x: Record<string, unknown> | null): Source[] => {
    const id = text(x?.id) as SourceId;
    const model = id === "openrouter" || id === "deepgram";
    if (!Object.hasOwn(SOURCES, id) || (id === "local" && !LOCAL[common.id]) || (model && !modelOk(id, x?.model))) return [];
    const gb = typeof x?.gb === "number" && x.gb > 0 && x.gb < 100 ? x.gb : undefined;
    // The voice of a model of OpenRouter goes in the JSON of the request, never in an address.
    const voice = id === "openrouter" && VOICE.test(text(x?.voice)) ? text(x?.voice) : undefined;
    // A voice whose provider makes no WAV gives an MP3.
    const mp3 = id === "openrouter" && x?.format === "mp3";
    return [{ id, ...(gb && { gb }), ...(model && { model: text(x?.model) }), ...(voice && { voice }), ...(mp3 && { format: "mp3" as const }) }];
  });
  const ids = sources.map((x) => x.id);
  if (!slot || !sources.length || new Set(ids).size !== ids.length) return [];
  const logo = href(part.logo);
  const sample = href(part.sample);
  return [{ ...common, kind: "speech", speech: { slot, maker: text(part.maker), logo: LOGO.test(logo) ? logo : "", live: part.live === true, sources, sample: SAMPLE.test(sample) ? sample : "" } }];
}

// The bytes of the sample of a speech model, for its page: a text for speech to text, a sound for text to speech. The
// address must be on yonder.so (SAMPLE), and the file has 1 MB at most.
export async function sample(e: Speech, get: Get = fetch): Promise<{ bytes: Uint8Array<ArrayBuffer>; type: string }> {
  if (!SAMPLE.test(e.speech.sample)) throw new Error(`${e.name} has no sample.`);
  const r = await get(e.speech.sample, { redirect: "error", signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`yonder.so answered ${r.status} for the sample of ${e.name}.`);
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw new Error(`The sample of ${e.name} is larger than 1 MB.`);
  const ext = e.speech.sample.split(".").pop()!;
  return { bytes, type: ext === "txt" ? "text/plain; charset=utf-8" : ext === "mp3" ? "audio/mpeg" : "audio/wav" };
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

const builtin = (e: Entry) =>
  e.kind === "theme" ? Object.hasOwn(SAMPLES, e.theme.builtin) : e.kind === "orb" ? Object.hasOwn(ORBS, e.orb.builtin) : e.kind === "sounds" && Object.hasOwn(BUILTIN, e.sounds.builtin);
// The folder of a downloaded theme: the name of the entry.
// shortcut: two entries with the same name from two owners get the same folder, so the second one is refused; put the
// owner in the folder name when the list has themes of the community.
const folder = (e: Entry) => e.id.split("/")[1];

// The screen of a theme that this computer has: the built-in theme of this app, else the theme of the user that an
// install saved (`from` is the id of the entry). For a pack, its name, in `sounds` (the folder of the packs), and for an
// orb, its name, in `orbs`. Nothing for an entry that is not here, and for a speech model, whose sources tell it
// (states in bridge/speech.ts).
export function here(root: string, e: Entry, sounds = "", orbs = ""): string | undefined {
  if (e.kind === "speech") return undefined;
  if (builtin(e)) return e.kind === "theme" ? e.theme.builtin : e.kind === "orb" ? e.orb.builtin : e.sounds.builtin;
  try {
    if (e.kind === "sounds") return manifest(sounds, folder(e))?.from === e.id ? folder(e) : undefined;
    if (e.kind === "orb") return savedOrb(orbs, folder(e))?.from === e.id ? folder(e) : undefined;
    return read(root, folder(e)).look.from === e.id ? folder(e) : undefined;
  } catch {
    return undefined;
  }
}

// Installs a theme, and gives its screen. An app that has the theme built in uses its own copy and downloads nothing.
// Else each file comes from the repository of the app at a fixed commit, or from yonder.so for a published theme, and
// must match its sha256. An own screen installs only after a tap of the person on Install (`byUser`), because its page
// gets the API of a screen: it can act on the agents (docs/wiki/marketplace.md). The theme becomes a version of a theme
// of the user (bridge/ui.ts), so Settings › Appearance lists it and an older version stays. Each check comes before the
// save, so a refused or failed install saves nothing. Nothing of a theme runs on the computer: it is the built page, and
// no build runs.
export async function install(root: string, e: Theme, get: Get = fetch, byUser = false): Promise<string> {
  if (e.lane !== "checked") throw new Error(`${e.name} is not in the checked lane, so Yonder does not install it.`);
  if (builtin(e)) return e.theme.builtin;
  const screen = e.theme.screen || e.theme.files.some((f) => f.name === "page.html");
  if (screen && !byUser) throw new Error(`${e.name} has its own screen, which can act on your agents. Install it with Install on its page in the Marketplace, after you read what it can do.`);
  const name = folder(e);
  if (Object.hasOwn(SAMPLES, name)) throw new Error(`This Yonder has a theme with the name ${name} already.`);
  if (existsSync(join(root, name)) && here(root, e) !== name) throw new Error(`You have a theme with the name ${name} already.`);
  // The test is on the address as fetch reads it, so "/themes/../../other/file" does not pass.
  const files = e.theme.files.map((f) => ({ ...f, url: URL.canParse(f.url) ? new URL(f.url).href : "" }));
  const ok = (f: File) => FILE.test(f.url) || PUBLISHED.exec(f.url)?.[1] === f.sha256.toLowerCase();
  // A published theme has only its two files.
  if (files.some((f) => !ok(f) || (PUBLISHED.test(f.url) && !["theme.json", "page.html"].includes(f.name)))) throw new Error(`Yonder refused ${e.name}: a file of it is not in the repository of Yonder or on yonder.so.`);
  const got: Record<string, string> = {};
  for (const f of files) {
    const r = await get(f.url, { redirect: "error", signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`${new URL(f.url).host} answered ${r.status} for ${f.name} of ${e.name}.`);
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (createHash("sha256").update(bytes).digest("hex") !== f.sha256.toLowerCase()) throw new Error(`Yonder refused ${e.name}: the file ${f.name} does not match its hash.`);
    got[f.name] = new TextDecoder().decode(bytes);
  }
  if (!got["theme.json"]) throw new Error(`${e.name} has no theme.json.`);
  const look = JSON.parse(got["theme.json"]);
  if (!look || typeof look !== "object" || Array.isArray(look) || "page" in look) throw new Error(`The theme.json of ${e.name} is not a theme.`);
  // A page can act on the agents, and the entry of a style tells the person of no page. So a style with pages does not install.
  if ("pages" in look) throw new Error(`Yonder refused ${e.name}: a style of the Marketplace cannot bring its own pages.`);
  // The list and the file must agree: a style names no page, and an own screen has its page.
  if ((look.kind === "screen") !== screen || (screen && !got["page.html"])) throw new Error(`Yonder refused ${e.name}: its files do not match its entry.`);
  take(root, name, screen ? { ...look, kind: "screen", page: got["page.html"], from: e.id } : { ...look, kind: "style", from: e.id }, "From the Marketplace");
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
  const pack = { from: e.id, title: e.name, version: e.version, files: e.sounds.files.map((f) => ({ name: f.name, events: f.events })) };
  swap(root, name, [...files, ["pack.json", `${JSON.stringify(pack, null, 2)}\n`]]);
  return name;
}

// Writes the files of a folder into a temporary folder that takes the place of the folder only when each file is there,
// so a failed write saves nothing.
function swap(root: string, name: string, files: Iterable<[string, string | Uint8Array]>) {
  const temp = join(root, `.${name}-${crypto.randomUUID()}`);
  try {
    mkdirSync(temp, { recursive: true });
    for (const [file, bytes] of files) writeFileSync(join(temp, file), bytes);
    rmSync(join(root, name), { recursive: true, force: true });
    renameSync(temp, join(root, name));
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

// The values of an orb that this app does not have, after each check, else an error. The address must be in orbs/ of the
// repository of the app at a fixed commit, before the download. The file must match its sha256, have 4 KB at most, and
// be JSON with a value of the right type for each key that this app knows. A value out of its range clamps (readOrb).
// The page of an orb that is not installed gets its values the same way, with no save.
export async function orbValues(e: Orb, get: Get = fetch): Promise<OrbValues> {
  const f = e.orb.files[0];
  // The test is on the address as fetch reads it, so "/orbs/../../other/file" does not pass.
  const url = f && URL.canParse(f.url) ? new URL(f.url).href : "";
  if (!f || f.name !== "orb.json" || !ORB.test(url)) throw new Error(`Yonder refused ${e.name}: its file is not in the repository of Yonder.`);
  const r = await get(url, { redirect: "error", signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`GitHub answered ${r.status} for orb.json of ${e.name}.`);
  const big = new Error(`Yonder refused ${e.name}: its orb.json is larger than 4 KB.`);
  if (Number(r.headers.get("content-length")) > MAX_ORB) throw big;
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (bytes.length > MAX_ORB) throw big;
  if (createHash("sha256").update(bytes).digest("hex") !== f.sha256.toLowerCase()) throw new Error(`Yonder refused ${e.name}: its orb.json does not match its hash.`);
  let doc: unknown;
  try {
    doc = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error(`Yonder refused ${e.name}: its orb.json is not JSON.`);
  }
  const bad = badOrb(doc);
  if (bad) throw new Error(`Yonder refused ${e.name}: in its orb.json, ${bad}.`);
  return readOrb(doc);
}

// The orb.json of a saved orb: its values, with the id of its entry, its title and its version as keys that the reader
// ignores.
function savedOrb(root: string, name: string): (OrbFile & { from: string }) | undefined {
  try {
    const doc = JSON.parse(readFileSync(join(root, name, "orb.json"), "utf8"));
    return { name, title: text(doc.title) || name, from: text(doc.from), values: readOrb(doc) };
  } catch {
    return undefined;
  }
}
// The orbs that an install saved in `root` (~/.config/yonder/orbs/), for Settings › Appearance and the talk button.
export const savedOrbs = (root: string): OrbFile[] =>
  (existsSync(root) ? readdirSync(root) : []).filter((n) => /^[a-z0-9-]+$/.test(n)).flatMap((n) => savedOrb(root, n) ?? []).map(({ from: _, ...o }) => o);

// Installs an orb, and gives its name. An app that has the orb built in downloads nothing. Else its values come through
// orbValues, and the bridge saves them as a new orb.json, so the file on the computer has only clamped values.
export async function installOrb(root: string, e: Orb, get: Get = fetch): Promise<string> {
  if (e.lane !== "checked") throw new Error(`${e.name} is not in the checked lane, so Yonder does not install it.`);
  if (builtin(e)) return e.orb.builtin;
  const name = folder(e);
  if (Object.hasOwn(ORBS, name)) throw new Error(`This Yonder has an orb with the name ${name} already.`);
  if (existsSync(join(root, name)) && savedOrb(root, name)?.from !== e.id) throw new Error(`You have an orb with the name ${name} already.`);
  const values = await orbValues(e, get);
  swap(root, name, [["orb.json", `${JSON.stringify({ ...values, from: e.id, title: e.name, version: e.version }, null, 2)}\n`]]);
  return name;
}
