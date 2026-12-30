// Checks the command `heavy` of Yonder's mod (plugins/yonder/bin/heavy): `bun bridge/heavy-check.ts`. It uses no credits.
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { installMod } from "./mod";

function assert(ok: unknown, what: string) {
  if (!ok) throw new Error(`FAIL: ${what}`);
  console.log(`ok: ${what}`);
}
if (process.platform === "win32") process.exit(0); // Windows has no line: the command starts at once.

const dir = mkdtempSync(join(tmpdir(), "yonder-heavy-"));
const { YONDER_HEAVY: _, ...parent } = process.env;
const run = (busy: number, ...args: string[]) =>
  Bun.spawn([join(dir, "mod/bin/heavy"), ...args], { env: { ...parent, HEAVY_DIR: join(dir, "line"), HEAVY_BUSY: String(busy) }, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
const seconds = async (busy: number, n: number, sleep: string) => {
  const at = Date.now();
  await Promise.all(Array.from({ length: n }, () => run(busy, "sleep", sleep).exited));
  return (Date.now() - at) / 1000;
};
try {
  installMod(join(dir, "mod"));
  assert(statSync(join(dir, "mod/bin/heavy")).mode & 0o100, "the mod installs heavy as a program");
  const p = run(0, "sh", "-c", "echo out; exit 3");
  assert((await new Response(p.stdout).text()) === "out\n" && (await p.exited) === 3, "heavy gives the output and the exit code of the command");
  const free = await seconds(0, Math.min(4, Math.max(2, navigator.hardwareConcurrency)), "4");
  assert(free < 7.5, `with a free CPU, the commands run at the same time: ${free} s`);
  const full = await seconds(1, 4, "2");
  assert(full >= 4, `with a busy CPU, two run and the others wait: ${full} s`);
  const inner = run(1, join(dir, "mod/bin/heavy"), "true");
  assert((await inner.exited) === 0, "a heavy command in a heavy command keeps its place");
  // A stop of heavy stops its command too, and frees the place.
  const long = run(1, "sleep", "61.7");
  await Bun.sleep(700);
  long.kill("SIGTERM");
  await long.exited;
  assert(!Bun.spawnSync(["pgrep", "-f", "^sleep 61.7"]).stdout.toString(), "a stop also stops the command");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
