// The screens of the user (docs/wiki/screens.md, src/look.ts): one folder for each screen in ~/.config/yonder/themes/<name>/,
// with one file for each version: <n>.json, and <n>.html for an own screen (a page). A version never changes, so a
// rollback is only a pick of an older number. state.json keeps the note, the agent and the bad mark of each version.
// The phone reads them through /ui, and the agents and the voice through the customize tool. The samples are the built-in
// themes of themes/, so the bridge and the screen have the same ones.
import { appendFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve, sep } from "node:path";
import { THEMES } from "../themes";
import { routesOf } from "../src/routes";
import { lintScreen } from "./screen-lint";
import { REACT_STARTER } from "./starter-react";
import { AGENTS, PROJECTS, USAGE } from "../src/playground/data";

export type Look = Record<string, unknown> & { name?: string; about?: string; kind?: string; page?: string; pages?: Record<string, string>; from?: string };
type Meta = { note?: string; by?: string; bad?: boolean; error?: string };
// `source`: the last change time and the hash of the folder that the last version came from, so a folder that did not
// change makes no new version. `error`: why the last build failed.
type State = { versions?: Record<string, Meta>; source?: { mtime: number; hash?: string; error?: string } };
export type Version = Meta & { n: number; at: number };

export const DEFAULT = "yonder";
export const SAMPLES: Record<string, () => Look> = Object.fromEntries(Object.entries(THEMES).map(([id, look]) => [id, () => ({ ...look })]));
const NAME = /^[a-z0-9][a-z0-9-]{0,40}$/;
// The relay sends one answer in one frame of 1 MiB (bridge/relay.ts), so a version is 1 MB or less when gzipped. The
// bridge gzips the answer of a large page (/ui in bridge/main.ts), and the phone unzips it (src/look.ts).
const MAX_PAGE = 4_000_000;
const MAX_ZIP = 1_000_000;

// The pages that a style carries (docs/wiki/screens.md). theme.json lists their names, and each one is the file
// <name>.html next to theme.json, or in dist/ of a build. So a theme names no path, and it can reach no file outside its
// folder. A version keeps each page as <n>-<name>.html. In a look, `pages` holds the HTML by name.
// A name starts with a letter, so its file is never one of the versions (3.html).
const PAGE_NAME = /^[a-z][a-z0-9-]{0,39}$/;
export function pageNames(pages: unknown): string[] {
  const names = Array.isArray(pages) ? pages : pages && typeof pages === "object" ? Object.keys(pages) : [];
  if (pages !== undefined && !names.length) throw new Error('"pages" is a list of names, such as ["inbox"].');
  const bad = names.find((n) => typeof n !== "string" || !PAGE_NAME.test(n) || n === "index");
  if (bad !== undefined) throw new Error(`${JSON.stringify(bad)} is not the name of a page. Use a to z, 0 to 9 and -, and start with a letter. The page "inbox" is the file inbox.html.`);
  return names;
}

export const slug = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "") || "screen";
const dirOf = (root: string, name: string) => {
  if (!NAME.test(name)) throw new Error(`"${name}" is not the name of a screen: use a to z, 0 to 9 and -.`);
  return join(root, name);
};
const stateOf = (dir: string): State => {
  try {
    return JSON.parse(readFileSync(join(dir, "state.json"), "utf8"));
  } catch {
    return {};
  }
};
const meta = (dir: string, n: number, m: Meta) => {
  const s = stateOf(dir);
  (s.versions ??= {})[n] = { ...s.versions[n], ...m };
  writeFileSync(join(dir, "state.json"), JSON.stringify(s, null, 2) + "\n");
};
// The numbers of the versions, the newest first.
const numbers = (dir: string) =>
  existsSync(dir)
    ? readdirSync(dir)
        .flatMap((f) => /^(\d+)\.json$/.exec(f)?.[1] ?? [])
        .map(Number)
        .sort((a, b) => b - a)
    : [];

// The folder of the screens of the user in the config folder: themes/. It was ui/ before, so at start the bridge renames
// ui/ to themes/ when only ui/ is there, and makes ui/ a link to themes/, so an agent in the old path keeps working.
// The key `ui` of phone.json and the route /ui stay, because the phone apps in the stores use them.
export function screensRoot(config: string) {
  const root = join(config, "themes");
  const old = join(config, "ui");
  const there = (p: string) => {
    try {
      return !!lstatSync(p);
    } catch {
      return false;
    }
  };
  try {
    if (there(old) && !lstatSync(old).isSymbolicLink() && !there(root)) renameSync(old, root);
    mkdirSync(root, { recursive: true });
    // A junction on Windows, which needs no rights of an administrator. The other systems ignore the type.
    if (!there(old)) symlinkSync(root, old, "junction");
  } catch (e) {
    console.error(`The folder of the themes was not moved: ${(e as Error).message}`);
  }
  return root;
}

export function versions(root: string, name: string): Version[] {
  const dir = dirOf(root, name);
  const all = stateOf(dir).versions ?? {};
  return numbers(dir).map((n) => ({ n, at: statSync(join(dir, `${n}.json`)).mtimeMs, ...all[n] }));
}

// One version: `n`, or the newest that is not bad. An own screen gets its page.
export function read(root: string, name: string, n?: number): { n: number; look: Look } {
  const dir = dirOf(root, name);
  const all = versions(root, name);
  const v = n ? all.find((x) => x.n === n) : all.find((x) => !x.bad);
  if (!v) throw new Error(n ? `The screen ${name} has no version ${n}.` : all.length ? `Each version of ${name} failed.` : `There is no screen ${name}.`);
  const look = JSON.parse(readFileSync(join(dir, `${v.n}.json`), "utf8")) as Look;
  if (look.kind === "screen") look.page = existsSync(join(dir, `${v.n}.html`)) ? readFileSync(join(dir, `${v.n}.html`), "utf8") : "";
  if (look.pages) look.pages = Object.fromEntries(pageNames(look.pages).map((p) => [p, readFileSync(join(dir, `${v.n}-${p}.html`), "utf8")]));
  return { n: v.n, look };
}

// The newest version of a screen that the account gets: the newest one whose page is not empty. A version that built to 0
// bytes never goes to the account, where it would replace the good page of every computer with a blank one
// (docs/wiki/screens.md). A style has no page, so it goes as before.
export function latest(root: string, name: string): { n: number; look: Look } {
  for (const v of versions(root, name).filter((x) => !x.bad)) {
    const { look } = read(root, name, v.n);
    if (look.kind !== "screen" || (typeof look.page === "string" && !!look.page.trim())) return { n: v.n, look };
  }
  throw new Error(`Each version of ${name} has an empty page.`);
}

// The page of the newest version of a screen on this computer, or "" when it has none.
export function pageHere(root: string, name: string): string {
  try {
    const page = read(root, name).look.page;
    return typeof page === "string" ? page : "";
  } catch {
    return "";
  }
}

// The screens of the user, the newest change first.
export function list(root: string) {
  if (!existsSync(root)) return [];
  return readdirSync(root)
    .filter((name) => NAME.test(name) && numbers(join(root, name)).length)
    .flatMap((name) => {
      try {
        const all = versions(root, name);
        const { look } = read(root, name, (all.find((v) => !v.bad) ?? all[0]).n);
        // The colors of the swatch in the light and the dark look: each theme has both (docs/wiki/screens.md).
        const pick = (mode: string) => {
          const c = ((look.look as Record<string, Record<string, string>> | undefined)?.[mode] ?? {}) as Record<string, string>;
          return { bg: c.bg, text: c.text, accent: c.accent, live: c.live, call: c.call };
        };
        return [{ name, title: String(look.name ?? name), about: look.about, kind: look.kind ?? "style", from: look.from, colors: { light: pick("light"), dark: pick("dark") }, versions: all }];
      } catch {
        return [];
      }
    })
    .sort((a, b) => b.versions[0].at - a.versions[0].at);
}

// The tabs of a theme are routes to a built-in view (src/routes.ts, docs/wiki/screens.md). A version keeps only the
// routes that the phone can draw: an unknown `screen` takes the view of the same name as its `id`, a tab with neither is
// dropped, and a theme with no route left keeps the default bar. So an older phone draws a bar, and the app of a phone
// checks the routes again, because it may hold an older copy of the theme.
const withRoutes = (look: Look): Look => (look.tabs === undefined ? look : { ...look, tabs: routesOf(look.tabs) });

const sized = (look: Look) => {
  if (typeof look.page === "string" && look.page.length > MAX_PAGE) throw new Error("The page is larger than 4 MB.");
  for (const [name, page] of Object.entries(look.pages ?? {})) {
    if (typeof page === "string" && page.length > MAX_PAGE) throw new Error(`The page "${name}" is larger than 4 MB.`);
  }
  if (Bun.gzipSync(JSON.stringify(look)).length > MAX_ZIP) throw new Error("The page is larger than 1 MB when gzipped. Make the pictures and the scripts smaller.");
};

// A new version: the next number, with the page of an own screen in its own file.
export function save(root: string, name: string, look: Look, m: Meta = {}) {
  if (!look || typeof look !== "object" || Array.isArray(look)) throw new Error("A screen is a JSON object.");
  look = withRoutes(look);
  const dir = dirOf(root, name);
  mkdirSync(dir, { recursive: true });
  const n = (numbers(dir)[0] ?? 0) + 1;
  const { page, pages, ...data } = look;
  const names = pageNames(pages);
  sized(look);
  if (data.kind === "screen") writeFileSync(join(dir, `${n}.html`), typeof page === "string" ? page : "");
  // The pages of a style keep their own files, and the version keeps their names.
  for (const p of names) writeFileSync(join(dir, `${n}-${p}.html`), String(pages![p]));
  if (names.length) data.pages = names;
  writeFileSync(join(dir, `${n}.json`), JSON.stringify(data, null, 2) + "\n");
  if (m.note || m.by) meta(dir, n, m);
  return n;
}

// A free name for a new screen: "my-chat", else "my-chat-2" and so on.
const freeName = (root: string, base: string) => {
  let name = base;
  for (let i = 2; existsSync(join(root, name)); i++) name = `${base}-${i}`;
  return name;
};

// The source folder (docs/wiki/screens.md): a theme folder with theme.json is the source of its versions. The user, an
// agent or an import changes theme.json and index.html, and the bridge makes the versions. An imported folder is the
// link or the clone `source/` in the screen folder. So the user can drop a theme or a whole front end into a folder, and
// the phone gets it over the air.
const sourceOf = (dir: string) => (existsSync(join(dir, "source")) ? join(dir, "source") : dir);
// theme.json is the manifest. screen.json is its old name: a folder of before keeps it, and theme.json wins when both
// are there.
export const MANIFESTS = ["theme.json", "screen.json"];
const manifestOf = (dir: string) => [sourceOf(dir), dir].flatMap((d) => MANIFESTS.map((f) => join(d, f))).find((f) => existsSync(f));
// The files that the bridge writes, and the folders of a build, are not changes of the source.
const OWN = /^(\d+\.(json|html|src\.json)|\d+-[a-z][a-z0-9-]*\.html|state\.json|build\.log|CLAUDE\.md)$/;
const SKIP = new Set(["node_modules", ".git", "dist", "starter"]);
// The newest change time of the files of a screen folder, with its source.
// shortcut: reads up to 2000 files each 3 seconds; watch the folders if that ever costs.
function newest(dir: string) {
  let max = 0;
  let left = 2000;
  const walk = (d: string, top: boolean) => {
    for (const f of readdirSync(d)) {
      if (--left < 0 || SKIP.has(f) || (top && OWN.test(f))) continue;
      const st = statSync(join(d, f), { throwIfNoEntry: false });
      if (st?.isDirectory()) walk(join(d, f), false);
      else if (st && st.mtimeMs > max) max = st.mtimeMs;
    }
  };
  walk(dir, true);
  return max;
}

// The source of a theme that the computer builds, such as the React starter, as one file: the relative path and the
// base64 of each file of code, style, picture and font. Each version that a build makes keeps it as <n>.src.json, and
// the sync of the account carries it (bridge/sync.ts), so another computer can change the theme from its source.
// yonder.so takes only these kinds of file (source_ok of the backend).
const SOURCE_PATH = /^[A-Za-z0-9_-][A-Za-z0-9._-]*(\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$/;
const SOURCE_EXT = new Set("js jsx ts tsx mjs cjs css scss html json md txt svg png jpg jpeg gif webp avif ico woff woff2 ttf otf mp3 wav".split(" "));
// The files that the computer makes or that come with the version: a lockfile comes back with the next install.
const NOT_SOURCE = new Set(["theme.json", "screen.json", "CLAUDE.md", "build.log", "state.json", "bun.lock", "bun.lockb", "package-lock.json", "yarn.lock", "pnpm-lock.yaml"]);
const MAX_SOURCE = 4_000_000;
export const sourcePathOk = (path: string) => SOURCE_PATH.test(path) && !path.includes("..") && SOURCE_EXT.has(path.split(".").pop()!.toLowerCase());
function bundle(dir: string) {
  const files: Record<string, string> = {};
  let size = 0;
  const walk = (d: string, rel: string) => {
    for (const f of readdirSync(d)) {
      const path = rel ? `${rel}/${f}` : f;
      if (SKIP.has(f) || (!rel && (OWN.test(f) || NOT_SOURCE.has(f)))) continue;
      const st = lstatSync(join(d, f));
      if (st.isDirectory()) walk(join(d, f), path);
      else if (st.isFile() && sourcePathOk(path) && Object.keys(files).length < 500) {
        files[path] = readFileSync(join(d, f)).toString("base64");
        size += files[path].length;
      }
    }
  };
  walk(dir, "");
  return Object.keys(files).length && size <= MAX_SOURCE ? JSON.stringify(files) : undefined;
}

// The source of a version, as <n>.src.json keeps it, else nothing.
export function readSource(root: string, name: string, n: number) {
  const file = join(dirOf(root, name), `${n}.src.json`);
  return existsSync(file) ? readFileSync(file, "utf8") : undefined;
}

// The source of version n from another computer: its files go into the theme folder, over the built page that the
// version wrote as index.html. The folder then counts as built, so no build runs until the next change.
export function takeSource(root: string, name: string, n: number, text: string) {
  const dir = dirOf(root, name);
  const files = JSON.parse(text) as Record<string, string>;
  if (!files || typeof files !== "object" || Array.isArray(files)) throw new Error("The source of the theme is not a list of files.");
  for (const [path, b64] of Object.entries(files)) {
    const to = resolve(dir, path);
    if (!sourcePathOk(path) || typeof b64 !== "string" || !to.startsWith(dir + sep)) throw new Error(`The source of the theme has a wrong file: ${path}`);
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, Buffer.from(b64, "base64"));
  }
  writeFileSync(join(dir, `${n}.src.json`), text);
  const s = stateOf(dir);
  s.source = { ...s.source, mtime: newest(dir) };
  writeFileSync(join(dir, "state.json"), JSON.stringify(s, null, 2) + "\n");
}

const TYPES: Record<string, string> = {
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".avif": "image/avif", ".svg": "image/svg+xml",
  ".ico": "image/x-icon", ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".otf": "font/otf", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".mp4": "video/mp4",
};
// Puts each local script, style sheet, picture and font of a page into the page, because a page on the phone has no
// network and no files (the CSP of src/OwnScreen.tsx). A path out of the folder, or to the web, stays as it is.
function inline(html: string, base: string, root: string) {
  const top = realpathSync(root);
  const file = (ref: string, from: string) => {
    if (/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(ref)) return;
    const path = resolve(ref.startsWith("/") ? base : from, ref.replace(/[?#].*$/, "").replace(/^\/+/, ""));
    if (!existsSync(path)) return;
    const real = realpathSync(path);
    return real.startsWith(top + sep) && statSync(real).isFile() ? real : undefined;
  };
  const data = (ref: string, from: string) => {
    const f = file(ref, from);
    return f ? `data:${TYPES[extname(f).toLowerCase()] ?? "application/octet-stream"};base64,${readFileSync(f).toString("base64")}` : ref;
  };
  const css = (text: string, from: string) => text.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (all, q, ref) => `url(${q}${data(ref, from)}${q})`);
  // A value of an attribute, with double quotes, single quotes or none.
  const V = `(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`;
  return html
    .replace(new RegExp(`<script\\b([^>]*?)\\ssrc=${V}([^>]*)>\\s*</script>`, "gi"), (all, a, d, q, u, b) => {
      const f = file(d ?? q ?? u, base);
      return f ? `<script${a}${b}>${readFileSync(f, "utf8").replace(/<\/(script)/gi, "<\\/$1")}</script>` : all;
    })
    .replace(/<link\b[^>]*>/gi, (all) => {
      const m = new RegExp(`\\shref=${V}`, "i").exec(all);
      const ref = m && (m[1] ?? m[2] ?? m[3]);
      const f = /\srel=["']?stylesheet/i.test(all) && ref ? file(ref, base) : undefined;
      return f ? `<style>${css(readFileSync(f, "utf8"), dirname(f)).replace(/<\/(style)/gi, "<\\/$1")}</style>` : all;
    })
    .replace(new RegExp(`(<(?:img|source|video|audio|image)\\b[^>]*?\\s(?:src|href)=)${V}`, "gi"), (all, a, d, q, u) => `${a}"${data(d ?? q ?? u, base)}"`)
    .replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi, (all, a, text) => `<style${a}>${css(text, base)}</style>`);
}

// A theme folder as a version: theme.json, and the page of an own screen with its files in it. A build puts the page
// in dist/ (or the folder of "dist" in theme.json). A folder with an index.html and no "kind" is an own screen.
function pack(dir: string, built: boolean): Look {
  const manifest = manifestOf(dir);
  if (!manifest) throw new Error("The folder has no theme.json.");
  const conf = JSON.parse(readFileSync(manifest, "utf8")) as Look;
  const src = sourceOf(dir);
  const base = built ? join(src, String(conf.dist ?? "dist")) : src;
  const html = join(base, "index.html");
  const kind = conf.kind ?? (existsSync(html) ? "screen" : "style");
  if (kind !== "screen") {
    // A link out of the folder is no page of the theme.
    const pages = pageNames(conf.pages).map((name) => {
      const file = join(base, `${name}.html`);
      if (!existsSync(file) || !realpathSync(file).startsWith(realpathSync(src) + sep)) throw new Error(`The theme has no page ${name}.html${built ? ` in ${String(conf.dist ?? "dist")}/` : ""}.`);
      const page = inline(readFileSync(file, "utf8"), base, src);
      if (!page.trim()) throw new Error(`The page ${name}.html is empty.`);
      return [name, page];
    });
    return withRoutes({ ...conf, kind, ...(pages.length && { pages: Object.fromEntries(pages) }) });
  }
  if (conf.pages !== undefined) throw new Error('"pages" is for a style. An own screen has one page, index.html.');
  if (!existsSync(html)) throw new Error(`The screen has no ${built ? `${String(conf.dist ?? "dist")}/` : ""}index.html.`);
  return withRoutes({ ...conf, kind, page: inline(readFileSync(html, "utf8"), base, src) });
}

// Saves a version of a source folder, only when the version changed. The answer is its number.
function commit(root: string, name: string, look: Look, mtime: number, m: Meta = {}) {
  const dir = dirOf(root, name);
  const hash = Bun.hash(JSON.stringify(look)).toString(36);
  const s = stateOf(dir);
  const n = hash === s.source?.hash ? undefined : save(root, name, look, m);
  const after = stateOf(dir);
  after.source = { mtime, hash };
  writeFileSync(join(dir, "state.json"), JSON.stringify(after, null, 2) + "\n");
  return n;
}

// Runs `bun run build` in the source, with `bun install` first when it has no node_modules. The log is build.log.
async function build(src: string, log: string) {
  const install = existsSync(join(src, "node_modules")) ? "" : "bun install && ";
  const p = Bun.spawn(["/bin/sh", "-c", `(${install}bun run build) > "$1" 2>&1`, "sh", log], { cwd: src, env: process.env });
  const timer = setTimeout(() => p.kill(), 300_000);
  const code = await p.exited;
  clearTimeout(timer);
  if (code) throw new Error(`The build failed with the code ${code}.`);
}

// A new version of a source folder when it changed after the last version. The answer is the new number, else nothing:
// no change, the same page, or an error, which goes into build.log and state.json.
export async function publish(root: string, name: string, force = false) {
  const dir = dirOf(root, name);
  if (!manifestOf(dir)) return;
  const mtime = newest(dir);
  const last = stateOf(dir).source;
  // A change of the last 2 seconds waits, so an editor or an agent that writes several files makes one version.
  if (!force && (last?.mtime === mtime || Date.now() - mtime < 2000)) return;
  const log = join(dir, "build.log");
  try {
    const src = sourceOf(dir);
    const pkg = existsSync(join(src, "package.json")) ? JSON.parse(readFileSync(join(src, "package.json"), "utf8")) : undefined;
    if (pkg?.scripts?.build) await build(src, log);
    const look = pack(dir, !!pkg?.scripts?.build);
    // A page that throws, does not start, or cuts a control at the Mac or the phone size does not become a version.
    sized(look);
    if (Bun.hash(JSON.stringify(look)).toString(36) !== last?.hash) {
      const bad = await lintScreen(look);
      if (bad) throw new Error(`The check failed: ${bad}`);
      for (const [name, page] of Object.entries(look.pages ?? {})) {
        const why = await lintScreen({ ...look, kind: "screen", page });
        if (why) throw new Error(`The check of ${name}.html failed: ${why}`);
      }
    }
    const n = commit(root, name, look, mtime, { note: "From the folder" });
    // The source of a built theme goes with its version, so the sync can carry it. An imported folder keeps its own.
    const source = n && pkg?.scripts?.build && src === dir ? bundle(dir) : undefined;
    if (n && source) writeFileSync(join(dir, `${n}.src.json`), source);
    return n;
  } catch (e) {
    appendFileSync(log, `${new Date().toISOString()} ${(e as Error).message}\n`);
    const s = stateOf(dir);
    s.source = { mtime, hash: last?.hash, error: (e as Error).message.slice(0, 500) };
    writeFileSync(join(dir, "state.json"), JSON.stringify(s, null, 2) + "\n");
  }
}

// Each source folder that changed, one after the other. The bridge on port 7787 calls it each 3 seconds.
let busy = false;
export async function watch(root: string, done?: (name: string, n: number) => void) {
  if (busy || !existsSync(root)) return;
  busy = true;
  try {
    for (const name of readdirSync(root).filter((n) => NAME.test(n))) {
      const n = await publish(root, name);
      if (n) done?.(name, n);
    }
  } finally {
    busy = false;
  }
}

// Writes a look as a source folder (theme.json, and index.html for a page) and saves it as the next version.
function write(root: string, name: string, look: Look, m: Meta) {
  const dir = dirOf(root, name);
  mkdirSync(dir, { recursive: true });
  const { page, pages, ...data } = look;
  const names = pageNames(pages);
  if (names.length) data.pages = names;
  for (const p of names) writeFileSync(join(dir, `${p}.html`), String(pages![p]));
  rmSync(join(dir, "screen.json"), { force: true });
  writeFileSync(join(dir, "theme.json"), JSON.stringify(data, null, 2) + "\n");
  if (typeof page === "string") writeFileSync(join(dir, "index.html"), page);
  writeFileSync(join(dir, "CLAUDE.md"), RULES(name));
  return commit(root, name, pack(dir, false), newest(dir), m);
}

// A screen from the backup of the account (bridge/sync.ts) or from the Marketplace (bridge/marketplace.ts), as the next
// version. It also becomes the source folder, so the next change of an agent starts from it. An imported folder stays
// as the user keeps it, and gets only the version.
export function take(root: string, name: string, look: Look, note = "From your account") {
  const m = { note };
  return existsSync(join(dirOf(root, name), "source")) ? save(root, name, look, m) : write(root, name, look, m);
}

// A sample or a screen of the user, as the start of a new screen of the user's own: "My Terminal", version 1.
export function fork(root: string, from: string) {
  const [name, n] = from.split("@");
  const look = SAMPLES[name]?.() ?? read(root, name, n ? Number(n) : undefined).look;
  const title = `My ${String(look.name ?? "screen").replace(/^My /, "")}`.slice(0, 40);
  const to = freeName(root, slug(title));
  const v = write(root, to, { ...look, name: title, from }, { note: `From ${look.name ?? from}` })!;
  return { name: to, n: v, look: read(root, to, v).look };
}

// A new name for a screen of the user. The folder keeps its name, so the links and "ui" in phone.json stay. A folder
// with a theme.json gets the name there, and the next version comes from the folder; a screen with only versions gets
// a new version with the name.
export async function rename(root: string, name: string, title: string) {
  const dir = dirOf(root, name);
  if (!existsSync(dir)) throw new Error(`There is no screen ${name}.`);
  const clean = title.trim().slice(0, 40);
  if (!clean) throw new Error("Give the new name.");
  const manifest = manifestOf(dir);
  if (!manifest) return save(root, name, { ...read(root, name).look, name: clean }, { note: `Renamed to ${clean}` });
  const conf = JSON.parse(readFileSync(manifest, "utf8"));
  writeFileSync(manifest, JSON.stringify({ ...conf, name: clean }, null, 2) + "\n");
  const n = await publish(root, name, true);
  const error = lastError(root, name);
  if (!n && error) throw new Error(error);
  return n;
}

// Import: a folder of the user stays where it is, as the link `source` in a new screen folder, so the user and the agents
// keep their work there. A Git URL is cloned into `source`. A folder with no theme.json gets one in the theme folder,
// as an own screen. Import only a screen that you trust: its build runs on the computer.
export async function importScreen(root: string, from: string, title?: string) {
  const git = /^(https?:\/\/|git@|ssh:\/\/)/.test(from);
  const label = title || from.replace(/\/+$/, "").split("/").pop()!.replace(/\.git$/, "");
  const name = freeName(root, slug(label));
  const dir = dirOf(root, name);
  mkdirSync(dir, { recursive: true });
  if (git) {
    const p = Bun.spawnSync(["git", "clone", "--depth", "1", from, join(dir, "source")]);
    if (!p.success) throw new Error(`git clone failed: ${p.stderr.toString().trim().slice(-300)}`);
  } else {
    if (!existsSync(from) || !statSync(from).isDirectory()) throw new Error(`There is no folder ${from}.`);
    symlinkSync(realpathSync(from), join(dir, "source"));
  }
  if (!manifestOf(dir)) writeFileSync(join(dir, "theme.json"), JSON.stringify({ name: label, kind: "screen" }, null, 2) + "\n");
  writeFileSync(join(dir, "CLAUDE.md"), RULES(name));
  const n = await publish(root, name, true);
  if (!n) throw new Error(stateOf(dir).source?.error ?? "The folder gave no screen.");
  return { name, n, dir: sourceOf(dir) };
}

// Deletes a screen of the user with all its versions. An imported folder stays: only its link or its clone `source/` goes.
export function remove(root: string, name: string) {
  const dir = dirOf(root, name);
  if (!existsSync(dir)) throw new Error(`There is no screen ${name}.`);
  rmSync(dir, { recursive: true, force: true });
}

// The reason that the last change of a source folder did not become a version (a build or the check), else nothing.
export const lastError = (root: string, name: string) => (existsSync(dirOf(root, name)) ? stateOf(dirOf(root, name)).source?.error : undefined);

// A version that did not start on the phone. The answer is the newest good version.
export function markBad(root: string, name: string, n: number | undefined, error: string) {
  const dir = dirOf(root, name);
  const bad = n ?? read(root, name).n;
  meta(dir, bad, { bad: true, error: error.slice(0, 500) });
  return versions(root, name).find((v) => !v.bad)?.n;
}

// Build your own, and a new screen by voice: a new source folder with the sample to start from as version 1, and the
// rules for the agent that changes it (CLAUDE.md). From "react", the folder is the React starter (bridge/starter-react.ts),
// and its first build makes version 1.
export function starter(root: string, words: string, from: string) {
  const sample = SAMPLES[from.split("@")[0]] ? from.split("@")[0] : "dashboard";
  const name = freeName(root, slug(`my ${words.split(/\s+/).slice(0, 4).join(" ")}`));
  const title = `My ${words.split(/\s+/).slice(0, 4).join(" ")}`.slice(0, 40);
  if (from === "react") {
    const dir = dirOf(root, name);
    for (const [path, text] of Object.entries(REACT_STARTER)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), path === "theme.json" ? JSON.stringify({ ...JSON.parse(text), name: title, about: words.slice(0, 200) }, null, 2) + "\n" : text);
    }
    writeFileSync(join(dir, "CLAUDE.md"), RULES(name));
    return { name, dir };
  }
  write(root, name, { ...SAMPLES[sample](), name: title, about: words.slice(0, 200), from: sample }, { note: `From ${SAMPLES[sample]().name}` });
  return { name, dir: dirOf(root, name) };
}

// A page to test an own screen in a browser on the Mac: the page with a stand-in SDK and the agents of the playground
// (src/playground/data.ts), one of each state, so the check and the preview draw the same data as the demo.
const TRY = [14, 13, 12, 23, 11, 31];
// `given`: other agents, for a check that needs agents of its own states (bridge/themes-e2e.ts).
export function tryPage(look: Look, given?: object[]) {
  const now = Date.now();
  const mice = given ?? AGENTS.filter((a) => TRY.includes(a.num)).map((a) => {
    const at = now - a.minutes * 60_000;
    const context = a.context?.window ? Math.round((100 * a.context.used) / a.context.window) : undefined;
    return { id: `play-${a.num}`, num: a.num, label: String(a.num), name: a.name, project: a.project, task: a.task, status: a.status, activity: a.activity ?? "", summary: a.summary, next: a.next, model: a.model, effort: a.effort, cli: a.cli, profile: a.profile, context, startedAt: at, createdAt: at, updatedAt: a.status === "running" ? now : at, unread: a.unread, attention: a.attention, avatar: a.avatar };
  });
  const turns: { who: string; text: string; media?: { src: string; v?: number }[] }[] = AGENTS.find((a) => a.num === TRY[0])!.turns.map(({ who, text }) => ({ who, text }));
  // A picture in the last answer of the preview, so a screen that shows the pictures of a chat shows one here. The stub
  // of `media.get` gives it back as a data URL, as the bridge does (src/OwnScreen.tsx).
  const PICTURE = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='720' height='420'><rect width='720' height='420' fill='%23dfe8f7'/><circle cx='360' cy='210' r='120' fill='%232f6fde'/><text x='360' y='224' font-family='system-ui' font-size='40' fill='%23ffffff' text-anchor='middle'>Yonder</text></svg>";
  if (turns.length) turns[turns.length - 1].media = [{ src: "preview/picture.png", v: now }];
  const limits = USAGE.plan.limits ?? [];
  const pct = (re: RegExp) => limits.find((l) => re.test(l.name))?.percent ?? 0;
  const usage = { week: pct(/^Week/), session: pct(/session/i) };
  const projects = PROJECTS.map(({ name, path, starred }) => ({ name, path, starred }));
  // The API of a page (src/OwnScreen.tsx), version 2 and version 1, with the made-up data.
  const sdk = `<script>(()=>{const subs={};const mice=${JSON.stringify(mice)};const turns=${JSON.stringify(turns)};const call={phase:"idle",muted:false};
const ok=async()=>({ok:true}),on=(e)=>(f)=>((subs[e]=subs[e]||[]).push(f),()=>{});
window.yonder={word:{one:"agent",many:"agents",One:"Agent",Many:"Agents"},
route:{id:"try",screen:"try",mode:"full"},context:{workers:mice,closed:[],projects:${JSON.stringify(projects)},approvals:[],usage:${JSON.stringify(usage)},people:{people:[],me:null},environment:[],call,theme:{mode:"light"},device:{phone:true,mac:false},counts:{agents:mice.length,completed:0,saved:0,closed:0},at:Date.now(),refresh:async()=>window.yonder.context},tab:{badge:ok},chrome:{set:ok},
people:{list:async()=>({people:[],me:null}),scope:async()=>"mine",setScope:ok},environment:{list:async()=>[],switch:ok},hosts:{list:async()=>[],on:on("hosts")},host:()=>({api:ok}),level:()=>()=>{},theme:()=>"light",api:ok,
attach:{camera:async()=>null,photo:async()=>null,file:async()=>null,paste:async()=>null,location:async()=>null,version:async()=>null},apps:{list:async()=>[],archived:async()=>[],open:ok,archive:ok,restore:ok,remove:ok},ready:async()=>{window.__ready=true;document.title=document.title||"ready"},
mice:Object.assign(async()=>mice,{list:async()=>mice,closed:async()=>[],on:on("mice"),start:async()=>({num:15}),send:ok,stop:ok,done:ok,close:ok,rename:ok,avatar:ok,choices:async()=>({models:[],efforts:[],modes:[]})}),chat:{get:async()=>turns,subs:async()=>[]},media:{get:async()=>${JSON.stringify(PICTURE)}},
call:{state:async()=>call,on:on("call"),start:async()=>call,end:async()=>call,mute:async()=>call},dictation:{start:ok,stop:async()=>"Make the hero one line",cancel:ok,on:on("dictation")},projects:{list:async()=>${JSON.stringify(projects)},current:async()=>({name:"All projects",path:"*"}),select:ok,on:on("project"),star:ok,icon:async()=>""},
usage:{get:async()=>(${JSON.stringify(usage)})},approvals:{list:async()=>[],answer:ok},settings:{get:async()=>({}),schema:async()=>[],set:ok,open:ok},screen:{list:async()=>[],use:ok,rename:ok},
phone:{ability:ok},tool:async()=>(${JSON.stringify({ claude_code_usage: limits.map((l) => `${l.name}: ${l.percent}% used`) })}),icon:()=>"",icons:[],
mouse:async()=>turns,send:ok,start:async()=>({num:15}),done:ok,close:ok,open:async()=>null,on:(e,f)=>on(e)(f)};window.yonder.workspaces=window.yonder.projects;})();</script>`;
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${sdk}${look.page ?? ""}`;
}

// The note in each screen folder for the agents that build or change it. The rules are in the skill yonder-screens
// (bridge/skill.ts), which Yonder hosts for each CLI.
export const RULES = (name: string) => `# The screen "${name}" of Yonder

This folder is the screen "${name}" of the Yonder app. Use the skill
\`yonder-screens\` before you change it. Without the skill, read
\`curl -s "\${YONDER_BRIDGE:-http://127.0.0.1:7787}/ui?guide"\`.

Change only \`theme.json\` (\`screen.json\` in an older folder), \`index.html\`
and their files, or the source of a build. Never change
\`<n>.json\`, \`<n>.html\` or \`state.json\`.
`;

// Writes the note of today into each screen folder, over the rules of an older bridge. CLAUDE.md is not a change of the
// source (OWN), so it makes no new version.
export function refreshRules(root: string) {
  if (!existsSync(root)) return;
  for (const name of readdirSync(root).filter((n) => NAME.test(n))) {
    const file = join(root, name, "CLAUDE.md");
    if (existsSync(file) && readFileSync(file, "utf8") !== RULES(name)) writeFileSync(file, RULES(name));
  }
}

// The check of a source folder as the next version gets it, with no new version: the build, the size and the check
// of the page. The answer is the reason that it fails, else nothing.
export async function check(root: string, name: string) {
  const dir = dirOf(root, name);
  if (!manifestOf(dir)) return `The theme ${name} has no theme.json.`;
  try {
    const src = sourceOf(dir);
    const pkg = existsSync(join(src, "package.json")) ? JSON.parse(readFileSync(join(src, "package.json"), "utf8")) : undefined;
    if (pkg?.scripts?.build) await build(src, join(dir, "build.log"));
    const look = pack(dir, !!pkg?.scripts?.build);
    sized(look);
    return await lintScreen(look);
  } catch (e) {
    return (e as Error).message;
  }
}
