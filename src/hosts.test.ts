// The calls of a page to another computer (`yonder.host`, src/elsewhere.ts): only the paths of the agents and their
// chats, each answered by the app's own link to that computer, and a computer that is away answers an error the page
// catches instead of a wait.
import { expect, mock, test } from "bun:test";

const asked: string[] = [];
// The pairings of the phone. A test sets them, so one computer and three computers both count.
let paired: { mac: string; name: string }[] = [
  { mac: "a", name: "Air" },
  { mac: "b", name: "Mini" },
  { mac: "c", name: "Away" },
];
mock.module("./bridge", () => ({ WIRE: "http://wire", phone: true, bridgeFetch: async () => new Response(), callTool: async () => "" }));
mock.module("./link", () => ({
  PEER_READ_MS: 100, guardedPost: () => {}, pickMac: () => {}, renamePairing: () => {}, switchPairing: () => {},
  macName: (p: { name: string }) => p.name, loadPairing: async () => paired[0], loadPairings: async () => paired,
  linkFetch: (p: { mac: string }) =>
    Object.assign(
      async (url: string) => {
        asked.push(`${p.mac} ${url}`);
        // "c" is a computer that is asleep: its link opens and then no answer comes.
        if (p.mac === "c") return new Promise<Response>(() => {});
        return url.includes("bad") ? new Response("No such agent.", { status: 404 }) : Response.json({ ok: 1 });
      },
      { close() {}, via() {}, check() {} },
    ),
}));
Object.assign(globalThis, { localStorage: { getItem: () => null, setItem() {}, removeItem() {} } });
const { hostApi, hosts } = await import("./elsewhere");

test("the list has each paired computer, and marks the one in use", async () =>
  expect(await hosts()).toEqual([{ name: "Air", current: true }, { name: "Mini", current: false }, { name: "Away", current: false }]));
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
// A page shows a line for a computer that is asleep, so its call ends in PEER_READ_MS: the link keeps a request for two
// minutes, which is a hang on a screen.
test("a computer that is away answers an error, not a wait", async () => {
  asked.length = 0;
  const at = Date.now();
  await expect(hostApi("Away", "/conversation", { worker: "x" })).rejects.toThrow("Away did not answer.");
  await expect(hostApi("Away", "/mcp", { tool: "list_workers" })).rejects.toThrow("Away did not answer.");
  expect(Date.now() - at).toBeLessThan(2_000);
  expect(asked).toEqual(["c http://wire/conversation?worker=x", "c http://wire/mcp"]);
});
// One computer, as before: the list has it and marks it, and a call to it answers.
test("one computer behaves as before", async () => {
  paired = [{ mac: "a", name: "Air" }];
  asked.length = 0;
  expect(await hosts()).toEqual([{ name: "Air", current: true }]);
  expect(await hostApi("Air", "/version")).toEqual({ ok: 1 });
  expect(asked).toEqual(["a http://wire/version"]);
  paired = [{ mac: "a", name: "Air" }, { mac: "b", name: "Mini" }, { mac: "c", name: "Away" }];
});
