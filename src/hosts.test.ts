// The calls of a page to another computer (`yonder.host`, src/elsewhere.ts): only the paths of the agents and their chats,
// and the changes of their rows (`yonder.hosts.on`).
import { expect, mock, test } from "bun:test";

const asked: string[] = [];
// The rows that each computer gives to `list_workers`, the computers that give no answer, and each look that asked a
// computer, so a check sees how often the feed asked, and that it never asked the computer in use.
const rows: Record<string, { id: string; status: string; task?: string }[]> = {};
const down = new Set<string>();
// A computer that takes no answer at all, as a Mac with the lid closed: its look waits the whole `PEER_READ_MS`.
const slow = new Set<string>();
const looked: string[] = [];
const looks = (mac: string) => looked.filter((m) => m === mac).length;
// The MCP client of a link (linkOf in src/elsewhere.ts), as the bridge answers it: the handshake, then the tool.
const mcp = (mac: string, body: { id?: number; method?: string }) =>
  body.method === "initialize"
    ? Response.json({ jsonrpc: "2.0", id: body.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "check", version: "1" } } })
    : body.method === "tools/call"
      ? Response.json({ jsonrpc: "2.0", id: body.id, result: { content: [{ type: "text", text: JSON.stringify(rows[mac] ?? []) }] } })
      : new Response("{}", { headers: { "content-type": "application/json" } });
mock.module("./bridge", () => ({ WIRE: "http://wire", phone: true, bridgeFetch: async () => new Response(), callTool: async () => "" }));
mock.module("./link", () => ({
  PEER_READ_MS: 1500, guardedPost: () => {}, pickMac: () => {}, renamePairing: () => {}, switchPairing: () => {},
  macName: (p: { name: string }) => p.name, loadPairing: async () => ({ mac: "a", name: "Air" }), loadPairings: async () => [{ mac: "a", name: "Air" }, { mac: "b", name: "Mini" }, { mac: "c", name: "Studio" }],
  linkFetch: (p: { mac: string }) =>
    Object.assign(
      async (url: string, init?: RequestInit) => {
        if (!String(url).endsWith("/mcp")) return (asked.push(`${p.mac} ${url}`), url.includes("bad") ? new Response("No such agent.", { status: 404 }) : Response.json({ ok: 1 }));
        looked.push(p.mac);
        if (slow.has(p.mac)) return new Promise<Response>(() => {});
        return down.has(p.mac) ? new Response("The computer is asleep.", { status: 503 }) : mcp(p.mac, JSON.parse(String(init?.body ?? "{}")));
      },
      { close() {}, via() {}, check() {} },
    ),
}));
Object.assign(globalThis, { localStorage: { getItem: () => null, setItem() {}, removeItem() {} } });
const { hostApi, hosts, watchHosts } = await import("./elsewhere");

const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
// Waits for the feed to reach a point, and fails with the time that it waited when it does not.
const until = async (ok: () => boolean) => {
  for (const end = Date.now() + 20_000; Date.now() < end; await sleep(5)) if (ok()) return;
  throw new Error("The feed did not get there in 20 seconds.");
};

test("the list has each paired computer, and marks the one in use", async () =>
  expect(await hosts()).toEqual([{ name: "Air", current: true }, { name: "Mini", current: false }, { name: "Studio", current: false }]));
test("a chat comes from the named computer", async () => {
  expect(await hostApi("Mini", "/conversation", { worker: "x 1" })).toEqual({ ok: 1 });
  expect(asked).toEqual(["b http://wire/conversation?worker=x%201"]);
});
test("a path with keys or files never leaves the phone", async () => {
  asked.length = 0;
  for (const path of ["/token", "/media", "/phone-config", "/conversation/../token", "/mcp?worker=1", "conversation", ""]) await expect(hostApi("Mini", path)).rejects.toThrow("cannot call");
  expect(asked).toEqual([]);
});
test("a refusal of the computer and an unknown computer are errors", async () => {
  await expect(hostApi("Mini", "/conversation", { worker: "bad" })).rejects.toThrow("No such agent.");
  await expect(hostApi("Other", "/conversation")).rejects.toThrow("does not know");
});

// The changes of the rows of another computer (`yonder.hosts.on`). The clock is short here, so the check runs in a moment:
// a look every 10 ms, and one event for a computer in 5 ms. The checks wait for a look to finish, never for a time, so a
// computer that runs other work does not make them fail.
const EVERY = 10;
const GAP = 5;
// The first look at a computer is its baseline, and a page read the list itself, so it hears nothing of it. Two looks of
// one listener mean that its first one is done, because a look starts only after the one before it. A look of the check
// before may still be in flight, so wait for three.
const baseline = (mac: string, from: number) => until(() => looks(mac) >= from + 3);
// Waits until the feed asks nothing more, and gives the number of looks so far: a look that was in flight ends here.
const quiet = async (mac: string) => {
  for (let n = looks(mac); ; await sleep(100)) {
    if (looks(mac) === n) return n;
    n = looks(mac);
  }
};

test("a row of a second computer that appears, changes or goes is one event for that computer", async () => {
  rows.b = [{ id: "w1", status: "running" }];
  const heard: { name: string; change: { added: { id: string }[]; changed: { id: string }[]; removed: string[] } }[] = [];
  const from = looks("b");
  const off = watchHosts((e) => heard.push(e), EVERY, GAP);
  try {
    await baseline("b", from);
    expect(heard).toEqual([]);
    rows.b = [{ id: "w1", status: "done" }, { id: "w2", status: "running" }];
    await until(() => heard.length === 1);
    expect(heard[0].name).toBe("Mini");
    expect(heard[0].change.added.map((w) => w.id)).toEqual(["w2"]);
    expect(heard[0].change.changed.map((w) => w.id)).toEqual(["w1"]);
    expect(heard[0].change.removed).toEqual([]);
    rows.b = [{ id: "w2", status: "running" }];
    await until(() => heard.length === 2);
    expect(heard[1].change).toEqual({ added: [], changed: [], removed: ["w1"] });
  } finally {
    off();
  }
}, 60_000);
test("a computer that gives no answer gives no event and no error", async () => {
  rows.b = [{ id: "w1", status: "running" }];
  down.delete("b");
  const heard: unknown[] = [];
  const from = looks("b");
  const off = watchHosts((e) => heard.push(e), EVERY, GAP);
  try {
    await baseline("b", from);
    const before = looks("b");
    down.add("b");
    rows.b = [{ id: "w1", status: "done" }, { id: "w2", status: "running" }];
    await until(() => looks("b") >= before + 3);
    expect(heard).toEqual([]);
  } finally {
    (off(), down.delete("b"));
  }
}, 60_000);
test("a page that stops listening hears nothing more", async () => {
  rows.b = [{ id: "w1", status: "running" }];
  const heard: unknown[] = [];
  const from = looks("b");
  const off = watchHosts((e) => heard.push(e), EVERY, GAP);
  await baseline("b", from);
  off();
  const before = await quiet("b");
  rows.b = [{ id: "w1", status: "done" }];
  await sleep(300);
  expect(heard).toEqual([]);
  expect(looks("b")).toBe(before);
}, 60_000);
test("the computer in use gives no event, and no look asks it", async () => {
  rows.a = [{ id: "here", status: "running" }];
  rows.b = [{ id: "w1", status: "running" }];
  const heard: { name: string }[] = [];
  const from = looks("b");
  const off = watchHosts((e) => heard.push(e), EVERY, GAP);
  try {
    await baseline("b", from);
    rows.a = [{ id: "here", status: "done" }];
    rows.b = [{ id: "w1", status: "done" }];
    await until(() => heard.length > 0);
    await sleep(100);
    expect(heard.some((e) => e.name === "Air")).toBe(false);
    expect(heard.every((e) => e.name === "Mini")).toBe(true);
    expect(looks("a")).toBe(0);
  } finally {
    off();
  }
}, 60_000);
test("a computer that gives no answer holds no other computer back", async () => {
  rows.b = [{ id: "b1", status: "running" }];
  rows.c = [{ id: "c1", status: "running" }];
  const heard: { name: string }[] = [];
  const from = looks("c");
  slow.add("b");
  const off = watchHosts((e) => heard.push(e), EVERY, GAP);
  try {
    await baseline("c", from);
    rows.c = [{ id: "c2", status: "running" }];
    const at = Date.now();
    await until(() => heard.length > 0);
    // Mini answers nothing, so its look waits the whole PEER_READ_MS (1500 ms here). Studio hears of its row well before
    // that: one computer does not set the pace of the others.
    expect(Date.now() - at).toBeLessThan(700);
    expect(heard[0].name).toBe("Studio");
  } finally {
    (off(), slow.delete("b"));
  }
}, 60_000);
