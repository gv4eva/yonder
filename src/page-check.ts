// Checks what a page gets at its first paint (`snapshot` in src/api.ts): `bun src/page-check.ts`, and
// `bun run check-skill` runs it too. The snapshot has the values that the calls of a page give, and nothing else of the app.
import { mock } from "bun:test";

function assert(ok: unknown, what: string) {
  if (!ok) throw new Error(`FAIL: ${what}`);
  console.log(`ok: ${what}`);
}
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} } as unknown as Storage;
mock.module("./bridge", () => ({ bridgeFetch: async () => Response.json({}), call: async () => [], callTool: async () => "", onceMore: (f: () => unknown) => f(), phone: true }));
for (const [name, exports] of Object.entries({
  "./phone-config": ["syncPhoneConfig"], "./elsewhere": ["environments", "hostApi", "hosts", "switchEnvironment", "watchHosts"], "./abilities": ["runAbility", "setCalls"], "./dictate": ["dictate"], "./look": ["loadMine", "pickScreen", "rename"], "./Canvas": ["changeCanvas", "goneApp", "holdApp", "showArtifact"],
}))
  mock.module(name, () => ({ ...Object.fromEntries(exports.map((e) => [e, () => {}])), DEFAULT: "yonder", SAMPLES: {}, KEYS: [] }));
const { attach, snapshot, yonder } = await import("./api");

// An agent with each kind of field that a page does not get.
const agent = { id: "w1", num: 1, name: "Hero", project: "site", task: "t", status: "waiting", updatedAt: 1, path: "/private/path", sessionId: "private-session", queue: ["private queue"], runs: ["private-run"], result: "private result", ask: { id: "a1", title: "Deploy?", text: "Deploy?", tool: "private tool", input: "private input" } };
attach({ workers: () => [agent, { ...agent, id: "w2", num: 2, status: "closed", ask: undefined }], call: () => ({ phase: "idle", muted: false }) } as never);
const usage = { plan: { limits: [{ name: "Week", percent: 40, resets_at: null }] }, account: "private account" };
const s = snapshot({ projects: [], usage, environment: [], counts: { agents: 0 }, theme: "dark", phone: true });
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
assert(same(s.workers, await yonder.mice.list()) && same(s.closed, await yonder.mice.closed()) && s.workers.length === 1, "the agents of the snapshot are those of yonder.mice");
assert(same(s.approvals, await yonder.approvals.list()) && s.approvals.length === 1, "the approvals are those of yonder.approvals");
assert(s.usage.week === 40 && Object.keys(s.usage).join() === "week,session,limits", "the usage is that of yonder.usage");
assert(!JSON.stringify(s).includes("private"), "the snapshot has no path, no session, no queue, no result and no account");
