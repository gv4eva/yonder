import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { behind, PRIOR } from "./version";

// A repository of 5 commits. The version of commit N is "3.0.<PRIOR.n + N>".
const dir = mkdtempSync(join(tmpdir(), "yonder-version-"));
const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: dir });
git("init", "-q");
for (const file of ["ios/App.swift", "src/App.tsx", "bridge/main.ts", "ios/store/notes.md", "docs/x"]) {
  mkdirSync(join(dir, dirname(file)), { recursive: true });
  writeFileSync(join(dir, file), file);
  git("add", "-A");
  git("commit", "-qm", file);
}
const build = (n: number) => behind(`3.0.${PRIOR.n + n}`, "HEAD", dir);

test("a build from before a change of the screen is old", () => expect(build(1)).toEqual(["src/App.tsx"]));
test("the bridge, the store texts and the docs are not in the iPhone app", () => expect(build(2)).toEqual([]));
test("a build that this checkout does not know stops the release", () => expect(() => build(9)).toThrow("No commit"));
test("the temp folder goes", () => rmSync(dir, { recursive: true }));
