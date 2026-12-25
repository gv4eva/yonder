// Checks when the bridge makes summaries, with a stand-in for Claude Code: `bun run check-bridge` runs it. It uses no
// network and no credits. A computer with no Claude Code, such as one with only Hermes, makes none. A signed-out Claude
// Code pauses the summaries of all the agents, and the first answer starts them again.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

function assert(ok: unknown, what: string) {
  if (!ok) throw new Error(`FAIL: ${what}`);
  console.log(`ok: ${what}`);
}

const AGENTS = 8;
// A bridge with finished agents and no summaries. `claude`: with the stand-in, which is signed out until `signedIn` exists.
async function check(claude: boolean, run: (b: { get: (id: string) => Promise<string>; list: () => Promise<{ summary?: string }[]>; runs: () => number; errors: () => string; signIn: () => void }) => Promise<void>) {
  const free = Bun.serve({ port: 0, fetch: () => new Response() });
  const PORT = free.port;
  free.stop();
  const home = realpathSync(mkdtempSync(join(tmpdir(), "yonder-summary-")));
  const work = join(home, "work");
  const chats = join(home, ".claude/projects", work.replace(/[^a-zA-Z0-9]/g, "-"));
  const config = join(home, `.config/yonder-${PORT}`);
  const bin = join(home, ".local/bin");
  for (const dir of [work, chats, config, bin]) mkdirSync(dir, { recursive: true });
  // Only Bun and the system are on the PATH, so the bridge never finds the real Claude Code.
  symlinkSync(process.execPath, join(bin, "bun"));
  if (claude)
    writeFileSync(
      join(bin, "claude"),
      `#!/bin/sh
case "$1" in
  agents) echo '[]' ;;
  -p) echo x >> "$HOME/runs"
    if [ -f "$HOME/signedIn" ]; then printf '%s' '{"result":"- It works.\\nNext: Done"}'; else echo '{"is_error":true,"result":"Not logged in"}'; exit 1; fi ;;
esac
`,
      { mode: 0o755 },
    );
  const session = (i: number) => `00000000-0000-4000-8000-00000000000${i}`;
  writeFileSync(join(config, "config.json"), JSON.stringify({ textUp: false }));
  writeFileSync(join(config, "state.json"), JSON.stringify({ workers: Array.from({ length: AGENTS }, (_, i) => ({ id: `w${i}`, num: i + 1, sessionId: session(i), name: `w${i}`, project: "work", path: work, task: "t", status: "done", activity: "", result: `r${i}`, unread: false, startedAt: 1, updatedAt: i + 1 })) }));
  for (let i = 0; i < AGENTS; i++)
    writeFileSync(join(chats, `${session(i)}.jsonl`), [{ type: "user", message: { role: "user", content: "Q" } }, { type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "A" }] } }].map((e) => JSON.stringify({ ...e, sessionId: session(i), cwd: work }) + "\n").join(""));
  const { CLAUDE_CONFIG_DIR: _, OPENROUTER_API_KEY: __, ...parent } = process.env;
  const log = join(home, "errors");
  const bridge = Bun.spawn([process.execPath, join(import.meta.dir, "main.ts")], { env: { ...parent, HOME: home, YONDER_PORT: String(PORT), YONDER_OWNER_CHECK: "no", YONDER_SITE: "http://127.0.0.1:9", PATH: `${bin}:/usr/bin:/bin` }, stdout: "ignore", stderr: Bun.file(log) });
  const at = `http://127.0.0.1:${PORT}`;
  try {
    let up = false;
    for (let i = 0; i < 150 && !up && bridge.exitCode === null; i++) (up = await fetch(at).then(() => true, () => false)) || (await Bun.sleep(100));
    assert(up, `the bridge starts ${claude ? "with a signed-out" : "with no"} Claude Code`);
    await run({
      get: async (id) => (await (await fetch(`${at}/summary?worker=${id}`)).json()).summary,
      list: async () => Object.values(JSON.parse(readFileSync(join(config, "state.json"), "utf8")).summaries ?? {}),
      runs: () => (existsSync(join(home, "runs")) ? readFileSync(join(home, "runs"), "utf8").trim().split("\n").length : 0),
      errors: () => readFileSync(log, "utf8"),
      signIn: () => writeFileSync(join(home, "signedIn"), ""),
    });
  } finally {
    bridge.kill();
    await bridge.exited;
    rmSync(home, { recursive: true, force: true });
  }
}

await check(false, async (b) => {
  assert((await b.get("w0")) === "", "with no Claude Code, /summary answers with no text and no error");
  await Bun.sleep(7000);
  assert(!b.errors().includes("Cannot sum up"), "with no Claude Code, the bridge tries no summary");
});

await check(true, async (b) => {
  await Bun.sleep(12_000);
  // Three agents at a time, with two runs each: the summary and the spoken brief.
  const tried = b.runs();
  assert(tried > 0 && tried <= 6, `a signed-out Claude Code stops the summaries after the first agents, not after all ${AGENTS} (${tried} runs)`);
  b.signIn();
  assert((await b.get("w0")) === "- It works.", "a summary that the user asks for still runs in the pause, and it works after the sign-in");
  for (let i = 0; i < 300 && (await b.list()).length < AGENTS - 3; i++) await Bun.sleep(100);
  const done = (await b.list()).length;
  assert(done >= AGENTS - 3, `that answer ends the pause, so the other agents get their summaries (${done} of ${AGENTS})`);
});
