// Checks which version of a screen of the user shows (src/look.ts): `bun src/look-check.ts`. src/screen-check.ts runs it
// too. A start after an update paints the copy of the version before, and each pick shows the version that it names.
import { mock } from "bun:test";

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
