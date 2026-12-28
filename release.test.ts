import { afterAll, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { choose } from "./release";

// A server and a clone: main at v3.0.1, dev at v3.0.3, and v3.0.9 on a branch that never merged.
const dir = mkdtempSync(join(tmpdir(), "yonder-release-test-"));
const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: dir, stdio: "pipe" }).toString().trim();
git("init", "-qb", "dev");
const commit = (tag: string) => (git("commit", "-q", "--allow-empty", "-m", tag), git("tag", tag));
commit("v3.0.1"), git("update-ref", "refs/remotes/origin/main", "HEAD");
commit("v3.0.2"), commit("v3.0.3"), git("update-ref", "refs/remotes/origin/dev", "HEAD");
git("checkout", "-qb", "side", "v3.0.1"), commit("v3.0.9");
afterAll(() => rmSync(dir, { recursive: true }));

test("the newest version of dev, or the one that you name", () => {
  expect(choose(dir)).toMatchObject({ tag: "v3.0.3", done: false });
  expect(choose(dir, "3.0.2")).toMatchObject({ tag: "v3.0.2", done: false });
  expect(choose(dir, "3.0.1").done).toBe(true);
});
test("no commit outside dev, no unknown version and no other text", () => {
  expect(() => choose(dir, "3.0.9")).toThrow("not a version of dev");
  expect(() => choose(dir, "3.0.5")).toThrow();
  expect(() => choose(dir, "--force")).toThrow("not a version");
});
test("main never moves back or sideways", () => {
  git("update-ref", "refs/remotes/origin/main", "v3.0.9");
  expect(() => choose(dir, "3.0.2")).toThrow("cannot move forward");
});
