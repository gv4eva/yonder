// Checks which version of a screen of the user shows (src/look.ts), and which screens draw their own controls instead of
// the native chrome of iOS: `bun src/look-check.ts`. src/screen-check.ts runs it too. A start after an update paints the
// copy of the version before, and each pick shows the version that it names.
import { mock } from "bun:test";
import type { Look } from "./look";

function assert(ok: unknown, what: string) {
  if (!ok) throw new Error(`FAIL: ${what}`);
  console.log(`ok: ${what}`);
}
const store: Record<string, unknown> = {};
const methods = { getItem: (k: string) => (store[k] as string) ?? null, setItem: (k: string, v: string) => void (store[k] = v), removeItem: (k: string) => void delete store[k] };
for (const [k, value] of Object.entries(methods)) Object.defineProperty(store, k, { value });
const html = { dataset: {}, setAttribute() {}, removeAttribute() {} };
Object.assign(globalThis, { localStorage: store, CSS: { supports: () => true }, document: { documentElement: html, getElementById: () => ({}), head: { append() {} } } });

const look = (n: number) => ({ name: "Inbox", kind: "screen", page: `v${n}` });
let online = true;
mock.module("./bridge", () => ({
  phone: true,
  bridgeFetch: async (path: string) => (online ? Response.json(look(Number(/n=(\d+)/.exec(path)?.[1]))) : Promise.reject(new Error("offline"))),
}));
mock.module("./phone-config", () => ({ syncPhoneConfig() {} }));
const copy = (n: number) => {
  for (const k of Object.keys(store)) delete store[k];
  store[`look:inbox@${n}`] = JSON.stringify(look(n));
};

// The start after an update from 9 to 10: the import of look.ts paints before the first render.
copy(9);
store.ui = "inbox@10";
const L = await import("./look");
const now = () => `${L.shown().id} ${L.shown().look.page}`;
assert(now() === "inbox@9 v9", "the start after an update paints the version before, under its own id");
online = false;
L.loadLook();
await Bun.sleep(20);
assert(now() === "inbox@9 v9", "with no computer, the version before stays");
online = true;
L.loadLook();
await Bun.sleep(20);
assert(now() === "inbox@10 v10" && store.ui === "inbox@10", "the new version takes its place when the bridge gives it");

copy(9);
await L.preview("inbox@10");
assert(now() === "inbox@10 v10", "a preview shows the version that it names");
L.endPreview();
copy(9);
await L.pickScreen("inbox@10");
assert(now() === "inbox@10 v10", "a pick shows the version that it names");
await L.pickScreen("inbox@9");
assert(now() === "inbox@9 v9", "the way back shows the version before");
copy(10);
store.ui = "inbox@9";
L.loadLook();
assert(L.shown().look.page !== "v10", "a way back from the computer never shows the newer version");
await Bun.sleep(20);
assert(now() === "inbox@9 v9", "a way back from the computer shows the version that it names");

// The native chrome of iOS follows the shell, not the id of the screen (docs/wiki/screens.md): a style keeps it when it
// asks for it, and an own screen never does.
const style = (chrome?: string): Look => ({ name: "Terminal", chrome } as Look);
assert(!L.themedOf("yonder", undefined), "the default screen keeps the native chrome");
assert(L.themedOf("terminal@3", style()), "a style draws its own controls");
assert(L.themedOf("terminal@3", style("page")), "a style that asks for the controls of the page draws them");
assert(!L.themedOf("terminal@3", style("native")), "a style that asks for the native chrome keeps it");
assert(L.themedOf("terminal@3", style("glass")), "a value that is not valid keeps the controls of the page");
assert(L.themedOf("inbox@7", { ...style("native"), kind: "screen" }), "an own screen draws its own controls, also when it asks for the native ones");
assert(L.themed(), "the screen in use is an own screen");

// The parts of the title bar that a style keeps (`header`), and the page that draws the chrome of the shell
// (docs/wiki/screens.md): the shell hides a part that a style does not keep, and the title bar and the round buttons
// of a page that says `chrome: "own"`.
const parts = (look: Look) => L.headerOf(look).join();
const bar = (header?: unknown) => parts({ name: "Terminal", header } as Look);
assert(bar() === "workspace,people,environment,usage,settings", "a style with no header keeps each part of the title bar");
assert(bar(["usage", "settings"]) === "usage,settings", "a header keeps the parts that it names, in the order of the bar");
assert(bar([]) === "", "a header with nothing keeps no part, so the bar of a phone goes");
assert(bar(["usage", "nope"]) === "usage", "a name that is no part of the bar goes");
assert(bar(["Settings", "workspace"]) === "workspace", "a name with a capital letter is no part of the bar");
assert(bar("usage") === "workspace,people,environment,usage,settings", "a value that is not a list keeps the bar");
assert(bar({ usage: true }) === "workspace,people,environment,usage,settings", "a value that is an object keeps the bar");
assert(!L.ownsChrome({ name: "Inbox", kind: "screen" }), "an own screen that asks for nothing keeps the chrome of the shell");
assert(L.ownsChrome({ name: "Inbox", kind: "screen", chrome: "own" }), "an own screen with chrome own draws the title bar and the round buttons");
assert(!L.ownsChrome({ name: "Terminal", chrome: "own" }), "a style draws no title bar of its own, so chrome own does nothing there");
assert(!L.ownsChrome({ name: "Terminal", kind: "style", chrome: "own" }), "a style of kind style draws no title bar of its own");
