// The Marketplace (docs/wiki/marketplace.md): the public list of yonder.so, and the install of a theme from it. The
// screen reads the list at /marketplace of the bridge (bridge/main.ts), and the agents read it with the marketplace
// tool. The bridge asks yonder.so only for the list, and sends nothing about the user. Check this file with
// `bun bridge/marketplace-check.ts`.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { read, SAMPLES, take } from "./ui";

// One entry of the list, with only the keys that this app uses.
export type Entry = {
  id: string;
  kind: "theme";
  name: string;
  about: string;
  long: string;
  author: { name: string; picture: string; official: boolean };
  source: string;
  pictures: string[];
  lane: string;
  can: string[];
  version: string;
  theme: { builtin: string; screen: boolean; files: { name: string; url: string; sha256: string }[] };
};
type Get = (url: string, init?: RequestInit) => Promise<Response>;

// The address of the list. YONDER_SITE gives another site, such as the local server of the site.
export const LIST = `${process.env.YONDER_SITE || "https://yonder.so"}/api/marketplace/`;
// A file of a theme comes only from a fixed commit of the repository of the app, so it never changes under its hash.
// No setting replaces this prefix (docs/wiki/marketplace.md).
const FILE = /^https:\/\/raw\.githubusercontent\.com\/heyyonder\/yonder\/[0-9a-f]{40}\/themes\//;
const ID = /^[a-z0-9-]+\/[a-z0-9-]+$/;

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
    if (e?.kind !== "theme" || !ID.test(text(e.id)) || !text(e.name) || !e.theme || typeof e.theme !== "object") return [];
    const files = (Array.isArray(e.theme.files) ? e.theme.files : []).map((f: Record<string, unknown> | null) => ({ name: text(f?.name), url: text(f?.url), sha256: text(f?.sha256) }));
    return [{
      id: e.id,
      kind: "theme",
      name: e.name,
      about: text(e.about),
      long: text(e.long),
      author: { name: text(e.author?.name), picture: web(e.author?.picture), official: e.author?.official === true },
      source: web(e.source, "https://github.com/"),
      pictures: texts(e.pictures).filter((p) => web(p)).slice(0, 6),
      lane: text(e.lane),
      can: texts(e.can),
      version: text(e.version),
      theme: { builtin: text(e.theme.builtin), screen: e.theme.screen === true, files },
    }];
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

const builtin = (e: Entry) => Object.hasOwn(SAMPLES, e.theme.builtin);
// The folder of a downloaded theme: the name of the entry.
// shortcut: two entries with the same name from two owners get the same folder, so the second one is refused; put the
// owner in the folder name when the list has themes of the community.
const folder = (e: Entry) => e.id.split("/")[1];

// The screen of an entry that this computer has: the built-in theme of this app, else the theme of the user that an
// install saved (`from` is the id of the entry). Nothing for an entry that is not here.
export function here(root: string, e: Entry): string | undefined {
  if (builtin(e)) return e.theme.builtin;
  try {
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
export async function install(root: string, e: Entry, get: Get = fetch): Promise<string> {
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
