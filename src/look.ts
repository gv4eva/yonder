// Screens and styles (docs/wiki/screens.md): the screen of the user is the default screen, a built-in theme of themes/, or
// a screen of the user's own in ~/.config/yonder/themes/<name>/ on the Mac. A style is data: values for the default screen
// (colors, font, corners, density, glass, talk layout, tabs and words). It cannot break the app: a value that is not
// valid keeps its default. An own screen (`kind: "screen"`) is a page in a sandboxed frame (src/OwnScreen.tsx). The key `ui`
// in localStorage and in phone.json names the screen in use: "terminal" (a sample), "my-terminal" (the newest good
// version) or "my-terminal@2" (one version).
import { useEffect, useState } from "react";
import { bridgeFetch, phone } from "./bridge";
import { cloudScreen } from "./look-cloud";
import { syncPhoneConfig } from "./phone-config";
import { swap } from "./names";
import { THEMES } from "../themes";
import type { Entry } from "../bridge/marketplace";
import { readOrb, type OrbValues } from "./orbs";
import { isView, routesOf, tabFor, type Route, type Screen } from "./routes";

// The tab bar of the default screen, and the shape of a route of it (src/routes.ts).
export { DEFAULT_ROUTES, type Route, type Screen } from "./routes";

export type Look = {
  name: string;
  about?: string;
  kind?: "style" | "screen";
  from?: string;
  theme?: string;
  look?: { light?: Record<string, string>; dark?: Record<string, string>; radius?: number; font?: string; density?: string; glass?: string; bubbles?: boolean; rows?: string; icons?: string; rail?: string };
  talk?: string;
  // The tabs of the bar, as routes to a built-in view (src/routes.ts). An older theme gives only `id`.
  tabs?: { id: string; screen?: string; title?: string; icon?: string }[];
  // `native` keeps the native controls of iOS, `page` draws them, and `own` of an own screen also draws the title bar
  // and the round buttons of the shell (docs/wiki/screens.md).
  chrome?: "native" | "page" | "own";
  // The parts of the title bar that a style keeps. No `header` keeps each of them, as the bar of Yonder.
  header?: string[];
  copy?: Record<string, string>;
  page?: string;
  // The pages of a style (docs/wiki/screens.md): the HTML by name. A tab names one with `page`.
  pages?: Record<string, string>;
  tools?: string[];
  abilities?: string[];
  calls?: string[];
};
// One version of a screen of the user, as the bridge lists it (bridge/ui.ts).
export type Version = { n: number; at: number; note?: string; by?: string; bad?: boolean };
export type Mine = { name: string; title: string; about?: string; kind?: string; from?: string; colors?: { light?: Record<string, string | undefined>; dark?: Record<string, string | undefined> }; versions: Version[] };

// The gallery, in its order. Yonder is the default and has no values.
export const SAMPLES = THEMES as Record<string, Look>;
export const DEFAULT = "yonder";
// The screen with no pick. The window on Omarchy (a page with no Tauri on Linux, docs/wiki/omarchy.md) starts on the Omarchy
// style, and the phones and the Mac start on the default.
const HOME = typeof window !== "undefined" && !phone && !("__TAURI_INTERNALS__" in window) && /Linux/.test(navigator.userAgent) ? "omarchy" : DEFAULT;

// The tokens that a style can set: the color variables of src/app.css, and the colors of the call button.
const TOKENS = ["bg", "page", "panel", "hover", "text", "muted", "line", "accent", "accent-text", "green", "red", "amber", "blue", "purple", "live", "call", "call-text"];
const FONTS: Record<string, string> = {
  rounded: 'ui-rounded, "SF Pro Rounded", -apple-system, system-ui, sans-serif',
  serif: 'ui-serif, "New York", Georgia, serif',
  mono: "var(--mono)",
};

const store = {
  get: (k: string) => localStorage.getItem(k),
  set: (k: string, v: string | null) => (v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v)),
};

// The screen in use, the screen of the preview, and the screen before the last change (for the shake and Undo).
let using: { id: string; look: Look } = { id: HOME, look: SAMPLES[HOME] };
let trying: { id: string; look: Look } | undefined;
let before: { id: string; at: number } | undefined;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());
export const onLook = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));

// The look on the screen now: the preview, else the screen in use.
export const shown = () => trying ?? using;
export const lookId = () => using.id;
// Whether the page draws its own controls, with no native tab bar, buttons, switches or menus of iOS (src/chrome.ts):
// docs/wiki/screens.md. An own screen covers the whole shell, so it always draws its own. A style draws its own too,
// unless it asks for the native ones with `chrome: "native"`, so a style of before the key keeps what it had. The screen
// of Yonder is native.
export const themedOf = (id: string, look?: Look) => id.split("@")[0] !== DEFAULT && (look?.kind === "screen" || look?.chrome !== "native");
export const themed = () => themedOf(shown().id, shown().look);
export const previewing = () => trying?.id;

// The parts of the title bar that a style keeps (`header`), in the order of the bar: the workspace button, the people
// button, the environment, the usage and the Settings.
export const HEADER = ["workspace", "people", "environment", "usage", "settings"] as const;
export type HeaderPart = (typeof HEADER)[number];
// The parts that the bar keeps: no `header` keeps each of them, as the bar of Yonder. A name that is not one of the
// five goes, and a value that is not a list keeps the bar, so a style cannot take away the way to the Settings by a
// mistake of one word (docs/wiki/screens.md).
export function headerOf(look?: Look): HeaderPart[] {
  const header: unknown = look?.header;
  if (!Array.isArray(header)) return [...HEADER];
  return HEADER.filter((part) => header.includes(part));
}
// What a page draws of the chrome of the shell: its own title bar, and its own round buttons. The shell keeps the tab
// bar in each case. A page says the other way around, as the shell has it (`yonder.chrome.set({ header: false })`: the
// title bar of the shell goes), and `chrome: "own"` of its theme.json gives both.
export type PageChrome = { header: boolean; buttons: boolean };
// Whether an own screen draws the chrome of the shell from its first paint, as its theme.json says with
// `"chrome": "own"` (docs/wiki/screens.md). A page of a tab asks at runtime too, because it opens a chat inside itself
// and the shell cannot see that.
export const ownsChrome = (look?: Look) => look?.kind === "screen" && look.chrome === "own";
export function useLook() {
  const [, render] = useState(0);
  useEffect(() => onLook(() => render((n) => n + 1)), []);
  return shown();
}

// A name for an id: "Terminal", "My Chat · v2".
export const nameOf = (id: string, look?: Look) => {
  const [name, n] = id.split("@");
  return `${look?.name ?? SAMPLES[name]?.name ?? name}${n ? ` · v${n}` : ""}`;
};

// The words of the screen by ID (`copy`): title, call, endCall, message. Unknown IDs keep the words of Yonder.
export const copy = (key: string, fallback: string) => {
  const v = shown().look.copy?.[key];
  return typeof v === "string" && v.trim() ? swap(v.slice(0, 40)) : fallback;
};
// The routes of the bar of the screen now: each tab shows one built-in view, in the order of the theme, with its names
// (src/routes.ts). With no `tabs`, they are the tabs of the default screen.
// An own screen covers the bar, so its tabs do not count, and no page of a tab runs under it.
export const routes = (): Route[] => routesOf(shown().look.kind === "screen" ? undefined : shown().look.tabs);
export const tabOfScreen = (screen: Screen) => tabFor(routes(), screen);
// The ids of the tabs of the bar, in their order.
export const tabIds = () => routes().map((r) => r.id);
// The view that a tab shows, else nothing for the list of workspaces, the calls and the New agent view.
export const screenOfTab = (id: string): Screen | undefined => routes().filter(isView).find((r) => r.id === id)?.screen;
// The name of a tab: the title of the theme, with the word of the user for an agent, else the name of its view.
export const tabTitle = (route: Route, fallback: string) =>
  typeof route.title === "string" && route.title.trim() ? swap(route.title.slice(0, 20)) : fallback;

// The CSS of a look: its tokens over the light and the dark tokens of src/app.css, and its font. :root:root wins over
// [data-theme="dark"] and over a stylesheet that loads later (the live CSS of src/front.ts).
function css(look: Look) {
  const vars = (o?: Record<string, string>) =>
    Object.entries(o && typeof o === "object" ? o : {})
      .filter(([k, v]) => TOKENS.includes(k) && typeof v === "string" && CSS.supports("color", v))
      .map(([k, v]) => `--${k}:${v};`)
      .join("");
  const font = FONTS[look.look?.font ?? ""];
  return `:root:root{${vars(look.look?.light)}${font ? `--sans:${font};` : ""}}:root:root[data-theme="dark"]{${vars(look.look?.dark)}}`;
}

// Puts a look on the page: the CSS above, and the knobs as attributes of <html> that src/app.css reads.
// shortcut: only a radius of 0 changes the corners (data-sharp). A scale of radii needs a variable on each control.
function paint(look: Look) {
  const root = document.documentElement;
  let style = document.getElementById("look") as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement("style");
    style.id = "look";
    document.head.append(style);
  }
  style.textContent = css(look);
  const attr = (name: string, on: boolean, value = "") => (on ? root.setAttribute(name, value) : root.removeAttribute(name));
  const density = look.look?.density;
  attr("data-sharp", look.look?.radius === 0);
  attr("data-density", density === "compact" || density === "large", density);
  attr("data-glass", look.look?.glass === "off", "off");
  // The font of the style: mono adds the marks of a terminal to the controls (src/app.css).
  attr("data-font", !!FONTS[look.look?.font ?? ""], look.look?.font);
  attr("data-bubbles", look.look?.bubbles === false, "off");
  attr("data-talk", look.talk === "big", "big");
  attr("data-rows", look.look?.rows === "compact", "compact");
  // Plain icons in the Canvas tab: an icon of the app on a plain tile in place of the icon that an agent drew (Terminal).
  attr("data-icons", look.look?.icons === "plain", "plain");
  // A rail at the left with an icon for All projects and for each starred project, as the servers of Discord.
  attr("data-rail", look.look?.rail === "starred", "starred");
  attr("data-look", true, (trying ?? using).id.split("@")[0]);
}

// A look from its id: a sample, else a screen of the user from the bridge, kept in localStorage so that it shows at the
// start with no network. A screen that the bridge cannot give keeps its copy. With no copy, it is the default.
const cached = (id: string): Look | undefined => {
  try {
    return JSON.parse(store.get(`look:${id}`) ?? "null") ?? undefined;
  } catch {
    return undefined;
  }
};
// The copy of an older version of the same screen, with its own id. An update gives a screen a new version, so the start
// has no copy of it yet: the version before paints until the bridge gives the new one (loadLook). It is only for that
// paint: a pick, a preview and a way back always load the version that they name.
const olderCopy = (id: string): { id: string; look: Look } | undefined => {
  const [name, n] = id.split("@");
  const old = Object.keys(localStorage)
    .filter((k) => k.startsWith(`look:${name}@`))
    .map((k) => k.slice("look:".length))
    .find((k) => Number(k.split("@")[1]) < Number(n));
  const look = old && cached(old);
  return old && look ? { id: old, look } : undefined;
};
// `null`: no answer of the computer. `undefined`: it has no such screen.
async function fetchLook(id: string, copies = (_look: Look) => true): Promise<Look | undefined | null> {
  const [name, n] = id.split("@");
  const r = await bridgeFetch(`/ui?name=${encodeURIComponent(name)}${n ? `&n=${n}` : ""}`).catch(() => null);
  if (!r?.ok) return r && undefined;
  // A page larger than 500 KB comes gzipped (/ui in bridge/main.ts), because the relay sends one frame of 1 MiB. The
  // first two bytes of gzip tell it, as a header does not always pass the relay.
  const bytes = new Uint8Array(await r.arrayBuffer());
  const zip = bytes[0] === 0x1f && bytes[1] === 0x8b;
  const look = JSON.parse(zip ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text() : new TextDecoder().decode(bytes)) as Look;
  if (copies(look)) keep(id, look);
  return look;
}
const resolve = (id: string) => (Object.hasOwn(SAMPLES, id) ? SAMPLES[id] : cached(id));
// The screen that a page tab shows (PageTab in src/App.tsx): its copy at once, and the one of the bridge after it.
// shortcut: only a page of 200 KB or less keeps a copy, because localStorage holds about 5 MB for all of the app, and a
// theme can have 8 page tabs; use IndexedDB when larger pages must show with no wait.
export const pageCopy = (name: string) => resolve(name);
export async function loadPage(name: string) {
  if (Object.hasOwn(SAMPLES, name)) return SAMPLES[name];
  const look = await fetchLook(name, (l) => (l.page?.length ?? 0) <= 200_000);
  if (look !== undefined) return look;
  const mine = await cloudScreen(name).catch(() => undefined);
  if (!mine) store.set(`look:${name}`, null);
  return mine;
}
// The screen in use from localStorage at the start, before the first render: a theme then never shows the native tab
// bar, buttons and switches of the default screen for a moment.
// The bridge imports this file too, where there is no page.
if (typeof localStorage !== "undefined" && typeof document !== "undefined") {
  const id = store.get("ui") || HOME;
  const look = resolve(id);
  const first = look ? { id, look } : olderCopy(id);
  if (first) (using = first), paint(first.look);
}
// The tokens of the Omarchy style from the colors.toml of the current Omarchy theme (/omarchy-theme of the bridge): each
// token takes the first key that the theme has. A theme with none of the keys gives no tokens.
const OMARCHY: Record<string, string[]> = {
  bg: ["background"], page: ["dark_background", "background"], panel: ["lighter_background", "background"], hover: ["selection"],
  line: ["selection"], text: ["bright_foreground", "foreground"], muted: ["foreground"], accent: ["accent"],
  "accent-text": ["background"], green: ["green"], red: ["red"], amber: ["yellow"], blue: ["blue"], purple: ["magenta"],
};
export const omarchyTokens = (colors: Record<string, string>) =>
  Object.fromEntries(Object.entries(OMARCHY).flatMap(([token, keys]) => {
    const v = keys.map((k) => colors[k]).find((c) => typeof c === "string" && /^#[0-9a-f]{3,8}$/i.test(c));
    return v ? [[token, v]] : [];
  }));
// The window on Omarchy takes the colors of the Omarchy theme into the Omarchy style: at the start, and every 5 seconds
// while the page is visible, because showing the panel gives the page no focus event. Light and dark take the same
// colors, because the theme itself is light or dark.
let omarchyColors = "";
async function followOmarchy() {
  const r = await bridgeFetch("/omarchy-theme").catch(() => undefined);
  const tokens = omarchyTokens(r?.ok ? await r.json().catch(() => ({})) : {});
  const look = SAMPLES.omarchy?.look;
  if (!look || !Object.keys(tokens).length || JSON.stringify(tokens) === omarchyColors) return;
  omarchyColors = JSON.stringify(tokens);
  look.light = { ...look.light, ...tokens };
  look.dark = { ...look.dark, ...tokens };
  if (shown().id === "omarchy") paint(shown().look);
}
if (HOME === "omarchy") {
  void followOmarchy();
  setInterval(() => document.visibilityState === "visible" && void followOmarchy(), 5000);
}

// Keeps one version of each screen of the user for a start with no computer. A page can be 4 MB and localStorage holds
// about 5 MB, so the other versions of that screen go, and a page with no room is not kept.
function keep(id: string, look: Look) {
  const name = id.split("@")[0];
  Object.keys(localStorage)
    .filter((k) => k !== `look:${id}` && (k === `look:${name}` || k.startsWith(`look:${name}@`)))
    .forEach((k) => localStorage.removeItem(k));
  try {
    store.set(`look:${id}`, JSON.stringify(look));
  } catch {
    store.set(`look:${id}`, null);
  }
}

// Loads the screen in use from localStorage (also after a sync of phone.json) and paints it. The newest version of a
// screen of the user comes from the bridge after the paint.
export function loadLook() {
  // There is no Chat sample now: a phone set to it goes back to the default.
  if (store.get("ui") === "chat" && !cached("chat")) store.set("ui", null);
  const id = store.get("ui") || HOME;
  const look = resolve(id);
  // The screen that shows now stays until its new version comes.
  const now = using.id.split("@")[0] === id.split("@")[0] ? using : undefined;
  const next = look ? { id, look } : (olderCopy(id) ?? now ?? { id: HOME, look: SAMPLES[HOME] });
  if (next.id !== using.id || next.look !== using.look) {
    using = next;
    if (!trying) paint(using.look);
    emit();
  }
  if (!SAMPLES[id])
    // A screen that the computer does not have, and this phone has no copy of: the account of the person can have it.
    void fetchLook(id).then(async (here) => {
      const fresh = here === undefined && !look && next.id === HOME ? await cloudScreen(id).catch(() => undefined) : here;
      if (fresh && !here) keep(id, fresh);
      if (!fresh || store.get("ui") !== id || (using.id === id && JSON.stringify(fresh) === JSON.stringify(using.look))) return;
      using = { id, look: fresh };
      if (!trying) paint(fresh);
      emit();
    });
}

// Uses a screen: it shows at once, and the copy of the look on the computer gets it (src/phone-config.ts). The theme of a
// style becomes the theme of the app.
export async function pickScreen(id: string, look?: Look) {
  const next = look ?? resolve(id) ?? (await fetchLook(id));
  if (!next) throw new Error(`There is no screen "${id}".`);
  if (look && !SAMPLES[id]) keep(id, look);
  if (id !== using.id) before = { id: using.id, at: Date.now() };
  // A pick of another screen asks again for each phone ability of it (src/OwnScreen.tsx).
  const name = id.split("@")[0];
  if (name !== using.id.split("@")[0]) Object.keys(localStorage).filter((k) => k.startsWith(`allow:${name}:`)).forEach((k) => localStorage.removeItem(k));
  trying = undefined;
  using = { id, look: next };
  store.set("ui", id === HOME ? null : id);
  paint(next);
  syncPhoneConfig();
  emit();
}

// A preview: the screen shows on the real agents, and goes back by itself after 30 seconds with no answer.
let timer: ReturnType<typeof setTimeout> | undefined;
export async function preview(id: string) {
  const look = resolve(id) ?? (await fetchLook(id));
  if (!look) throw new Error(`There is no screen "${id}".`);
  trying = { id, look };
  paint(look);
  clearTimeout(timer);
  timer = setTimeout(endPreview, 30_000);
  emit();
}
export function endPreview(keep = false) {
  clearTimeout(timer);
  const t = trying;
  if (!t) return;
  if (keep) return void pickScreen(t.id, t.look);
  trying = undefined;
  const theme = store.get("theme");
  document.documentElement.dataset.theme =
    theme === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : theme ?? document.documentElement.dataset.theme;
  paint(using.look);
  emit();
}

// The change to undo: the screen before the last change, for 10 minutes (the shake and the toast).
export const undoable = () => (before && Date.now() - before.at < 10 * 60_000 ? before.id : undefined);
export const undoScreen = () => before && void pickScreen(before.id).then(() => (before = undefined));

// The toast of the app (App.tsx) for a screen that did not start.
let notify = (_text: string) => {};
export const onNotice = (f: (text: string) => void) => void (notify = f);

// An own screen that did not start: the bridge marks the version as bad, and the screen goes back to the newest good
// version, else to the default (src/OwnScreen.tsx). A toast says so.
export async function failed(id: string, error: string) {
  const [name, n] = id.split("@");
  const title = nameOf(id, shown().look);
  if (SAMPLES[name]) return void pickScreen(HOME).then(() => notify(`${title} did not start. Back on the default screen.`));
  const r = await bridgeFetch("/ui", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "bad", name, n: n ? Number(n) : undefined, error }) }).catch(() => undefined);
  const good = r?.ok ? ((await r.json()) as { good?: number }).good : undefined;
  store.set(`look:${id}`, null);
  await pickScreen(good ? `${name}@${good}` : HOME).catch(() => pickScreen(HOME));
  notify(`${title} did not start. Back on ${good ? `version ${good}` : "the default screen"}.`);
}

// The screens of the user on the computer in use.
export const loadMine = (): Promise<Mine[]> => bridgeFetch("/ui").then((r) => (r.ok ? r.json() : { screens: [] })).then((r) => r.screens ?? []);
const post = (body?: object, path = "/ui") =>
  bridgeFetch(path, body && { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then(async (r) => {
    const out = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(out.error ?? `The bridge answered ${r.status}.`);
    return out;
  });
// The Marketplace (bridge/marketplace.ts, src/Marketplace.tsx): the list of yonder.so from the bridge, with the screen,
// the pack or the orb of each entry that the computer has. An install saves a theme, a pack or an orb on the computer,
// and gives its screen, its pack or its orb. `orbValues` gives the values of an orb that is not installed, checked by
// the bridge, with no save.
// `speech` gives the state of each source of each speech model (states in bridge/speech.ts). `installSpeech` installs
// the program of the local source of a speech model in the background, and `setKey` writes the key of a service.
export type Market = { entries: Entry[]; here: Record<string, string | undefined>; speech?: Record<string, Record<string, string>> };
export const loadMarket = (): Promise<Market> => post(undefined, "/marketplace");
export const installTheme = (id: string): Promise<string> => post({ install: id }, "/marketplace").then((out) => out.screen);
export const installPack = (id: string): Promise<string> => post({ install: id }, "/marketplace").then((out) => out.pack);
export const installOrb = (id: string): Promise<string> => post({ install: id }, "/marketplace").then((out) => out.orb);
export const installSpeech = (id: string): Promise<Record<string, string>> => post({ install: id }, "/marketplace").then((out) => out.speech);
export const setKey = (key: string, value: string) => post({ key, value }, "/marketplace");
export const orbValues = (id: string): Promise<OrbValues> => post(undefined, `/marketplace?orb=${encodeURIComponent(id)}`).then((out) => readOrb(out.values));
// The entry of a yonder://marketplace?entry=<owner>/<name> link: "" for a link with no entry, and nothing for a link of
// another kind. A browser can put a slash before the "?", so the link is parsed, not matched by its start. An older web
// view gives the host of a yonder:// link as the start of its path.
export function marketLink(url: string): string | undefined {
  try {
    const u = new URL(url);
    if (u.protocol === "yonder:" && (u.host || u.pathname).replace(/^\/+|\/+$/g, "") === "marketplace") return u.searchParams.get("entry") ?? "";
  } catch {}
  return undefined;
}
// Fork: a copy of the screen in use (or of `id`) becomes version 1 of a screen of the user, and it is used at once.
export async function fork(id = shown().id) {
  const look = id === shown().id ? shown().look : resolve(id) ?? (await fetchLook(id));
  const out = (await post({ action: "fork", from: id, look })) as { name: string; n: number; look: Look };
  await pickScreen(out.name, out.look);
  return out.name;
}
// A new name for a screen of the user (bridge/ui.ts). The version with the name comes from the bridge.
export const rename = (name: string, title: string) => post({ action: "rename", name, title });
// Deletes a screen of the user with all its versions. The phone goes back to the default first when it is in use, and
// forgets the copies of it in localStorage.
export async function remove(name: string) {
  if (lookId().split("@")[0] === name) await pickScreen(HOME);
  Object.keys(localStorage).filter((k) => k === `look:${name}` || k.startsWith(`look:${name}@`)).forEach((k) => localStorage.removeItem(k));
  await post({ action: "delete", name });
}
