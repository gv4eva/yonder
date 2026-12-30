// The calls of a page to another computer (`yonder.host`, src/elsewhere.ts): only the paths of the agents and their chats.
import { expect, mock, test } from "bun:test";

const asked: string[] = [];
mock.module("./bridge", () => ({ WIRE: "http://wire", phone: true, bridgeFetch: async () => new Response(), callTool: async () => "" }));
mock.module("./link", () => ({
  PEER_READ_MS: 100, guardedPost: () => {}, pickMac: () => {}, renamePairing: () => {}, switchPairing: () => {},
  macName: (p: { name: string }) => p.name, loadPairing: async () => ({ mac: "a", name: "Air" }), loadPairings: async () => [{ mac: "a", name: "Air" }, { mac: "b", name: "Mini" }],
  linkFetch: (p: { mac: string }) => Object.assign(async (url: string) => (asked.push(`${p.mac} ${url}`), url.includes("bad") ? new Response("No such agent.", { status: 404 }) : Response.json({ ok: 1 })), { close() {}, via() {}, check() {} }),
}));
Object.assign(globalThis, { localStorage: { getItem: () => null, setItem() {}, removeItem() {} } });
const { hostApi, hosts } = await import("./elsewhere");

test("the list has each paired computer, and marks the one in use", async () =>
  expect(await hosts()).toEqual([{ name: "Air", current: true }, { name: "Mini", current: false }]));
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
