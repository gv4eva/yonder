// The look of a phone (docs/wiki/screens.md): it goes with the phone to each computer, and to the account of the phone.
// Two computers and yonder.so are stand-ins, with the rules of /phone-config of the bridge and of /api/app/sync.
import { beforeEach, expect, mock, test } from "bun:test";
import { forPhone, type Look, type Looks, patch, split } from "../bridge/looks";

const store = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)), removeItem: (k: string) => void store.delete(k) },
});
type Computer = { phone: Look; looks: Looks; screens: Record<string, number>; old?: boolean; sync?: boolean; down?: boolean };
let on: Computer;
let device = "A";
mock.module("./bridge", () => ({
  isPaired: () => true, loadSoundPacks: async () => {}, phone: true, setPush: () => {},
  bridgeFetch: async (path: string, init?: RequestInit) => {
    if (on.down) throw new Error("offline");
    if (init) {
      const body = JSON.parse(String(init.body));
      if (on.old) patch(on.phone, body);
      else {
        const { look, shared } = split(body);
        const [name, n] = String(look.ui ?? "").split("@");
        if (on.screens[name] && (!n || path.includes("?moved"))) look.ui = `${name}@${on.screens[name]}`;
        if (Object.keys(look).length) on.looks[device] = patch({ ...(on.looks[device] ?? split(on.phone).look) }, look);
        patch(on.phone, shared);
      }
    }
    return Response.json(on.old ? on.phone : { ...forPhone(on.looks, on.phone, device), own: { new: !on.looks[device], sync: on.sync !== false } });
  },
}));
mock.module("./link", () => ({ loadPairing: () => {}, loadPairings: () => {}, pickMac: () => {}, switchPairing: () => {} }));
let account: { token: string; account: { email: string } } | undefined;
mock.module("./account", () => ({ SITE: "https://site.test", saved: () => account }));
let backup: { version: number; data: Record<string, { v: unknown; at: number }> };
let race = 0;
globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
  if (init.method !== "POST") return Response.json(String(url).endsWith(`version=${backup.version}`) ? { version: backup.version } : backup);
  if (race) (race--, (backup = { version: backup.version + 1, data: { ...backup.data, "config:steer": { v: true, at: 5 } } }));
  const body = JSON.parse(String(init.body));
  if (body.version !== backup.version) return Response.json(backup, { status: 409 });
  backup = { version: backup.version + 1, data: body.data };
  return Response.json({ version: backup.version });
}) as typeof fetch;

const { syncPhoneConfig } = await import("./phone-config");
const { syncLook } = await import("./look-cloud");
const sync = async () => (syncPhoneConfig(() => {}), await Bun.sleep(20));
const computer = (o: Partial<Computer> = {}): Computer => ({ phone: {}, looks: {}, screens: {}, ...o });
const go = (c: Computer) => ((on = c), store.delete("phoneConfigSeen"));
beforeEach(() => {
  store.clear();
  account = undefined;
  device = "A";
  race = 0;
  backup = { version: 0, data: {} };
});

test("a new phone starts with the look of the computer, and a pick stays its own", async () => {
  go(computer({ phone: { ui: "terminal", stt: "whisper" } }));
  await sync();
  expect([store.get("ui"), store.get("stt")]).toEqual(["terminal", "whisper"]);
  store.set("ui", "dots");
  await sync();
  expect([on.looks.A.ui, on.phone.ui]).toEqual(["dots", "terminal"]);
});
test("the phone of another person and the window change nothing on this phone", async () => {
  go(computer());
  store.set("theme", "dark");
  await sync();
  on.looks.B = { theme: "light" };
  on.phone.theme = "light";
  await sync();
  expect(store.get("theme")).toBe("dark");
});
test("an order of an agent to this phone reaches it", async () => {
  go(computer());
  await sync();
  on.looks.A.ui = "terminal";
  await sync();
  expect(store.get("ui")).toBe("terminal");
});
test("an update keeps the look of a phone that synced with the shared file", async () => {
  go(computer({ phone: { ui: "terminal" } }));
  store.set("ui", "terminal");
  store.set("phoneConfigSeen", JSON.stringify({ ui: "terminal" }));
  await sync();
  on.phone.ui = "dots";
  await sync();
  expect([store.get("ui"), on.looks.A.ui]).toEqual(["terminal", "terminal"]);
});
test("the look goes with the phone to another computer, with the version of that computer", async () => {
  go(computer({ screens: { chat: 2 } }));
  await sync();
  store.set("ui", "chat@2");
  await sync();
  go(computer({ phone: { ui: "omarchy", theme: "light" }, screens: { chat: 7 } }));
  await sync();
  expect([store.get("ui"), store.get("theme"), on.looks.A.ui]).toEqual(["chat@7", undefined, "chat@7"]);
  go(computer());
  store.set("ui", "chat@7");
  await sync();
  expect(store.get("ui")).toBe("chat@7");
});
test("a bridge from before does not change the look of the phone, and does not get it", async () => {
  go(computer());
  store.set("ui", "dots");
  await sync();
  go(computer({ old: true, phone: { ui: "terminal", stt: "whisper" } }));
  await sync();
  expect([store.get("ui"), on.phone.ui, store.get("stt")]).toEqual(["dots", "terminal", "whisper"]);
});
test("an older front end on an older computer does not change the look of the phone for good", async () => {
  account = { token: "t", account: { email: "a@test" } };
  go(computer());
  store.set("ui", "dots");
  await sync();
  // The older front end runs there: it takes the shared look and writes only its own keys. Then the phone goes on.
  store.set("ui", "terminal");
  store.set("theme", "light");
  go(computer({ phone: { ui: "omarchy" } }));
  const later = await import("./phone-config?later" as string); // A new run of the app.
  later.syncPhoneConfig(() => {});
  await Bun.sleep(20);
  expect([store.get("ui"), store.get("theme"), on.looks.A.ui, backup.data["phone:ui"].v]).toEqual(["dots", undefined, "dots", "dots"]);
});
test("the account gives its look back to a new phone, and the computer gets it", async () => {
  account = { token: "t", account: { email: "a@test" } };
  backup = { version: 3, data: { "phone:ui": { v: "chat", at: 50 }, "phone:usageBar": { v: false, at: 50 }, "config:accent": { v: "#fff", at: 9 }, "screen:chat": { v: { name: "Chat" }, at: 9 } } };
  go(computer({ screens: { chat: 4 } }));
  store.set("theme", "dark");
  await sync();
  await sync();
  expect([store.get("ui"), store.get("usageBar"), on.looks.A.ui]).toEqual(["chat@4", "off", "chat@4"]);
  expect(backup.data["phone:theme"].v).toBe("dark");
  expect([backup.data["config:accent"].v, backup.data["screen:chat"].at, backup.data["phone:ui"].v]).toEqual(["#fff", 9, "chat"]);
});
test("a pick goes to the account also with no computer, and a write of another device in between stays", async () => {
  account = { token: "t", account: { email: "a@test" } };
  go(computer());
  await sync();
  on.down = true;
  race = 1;
  store.set("theme", "light");
  await sync();
  expect([backup.data["phone:theme"].v, backup.data["config:steer"].v]).toEqual(["light", true]);
  const settled = backup.version;
  await syncLook();
  expect(backup.version).toBe(settled);
});
test("a reset to the default goes to the account as a delete", async () => {
  account = { token: "t", account: { email: "a@test" } };
  go(computer());
  store.set("ui", "dots");
  await sync();
  store.delete("ui");
  await sync();
  expect(backup.data["phone:ui"].v).toBe(null);
});
test("another account starts with a restore, and Sync off sends nothing", async () => {
  account = { token: "t", account: { email: "a@test" } };
  go(computer());
  store.set("ui", "dots");
  await sync();
  account = { token: "u", account: { email: "b@test" } };
  backup = { version: 8, data: { "phone:ui": { v: "duet", at: 1 } } };
  await sync();
  expect([store.get("ui"), backup.data["phone:ui"].v]).toEqual(["duet", "duet"]);
  on.sync = false;
  store.set("ui", "muse");
  await sync();
  expect(backup.data["phone:ui"].v).toBe("duet");
});
