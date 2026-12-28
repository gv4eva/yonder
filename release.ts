// The release to production: `bun run release [version]`. It moves `main` forward to the commit of a version that the
// testers have: the newest `v*` tag of dev, or the version that you name. The push starts the promotion. It never moves
// main back, and it takes only a commit of dev.
// Only an SSH key can move main (a deploy key of the repository), and no account can. The key is YONDER_RELEASE_KEY, else
// ~/.config/yonder/release-key. With no key, the push uses the login of git, for a repository whose main is open.
// --dry-run prints the version and the commit, and pushes nothing.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const HERE = import.meta.dir;
const REPO = "git@github.com:heyyonder/yonder.git";

export function choose(cwd: string, version?: string) {
  const git = (...args: string[]) => execFileSync("git", args, { cwd, stdio: ["ignore", "pipe", "pipe"] }).toString().trim();
  const holds = (a: string, b: string) => { try { git("merge-base", "--is-ancestor", a, b); return true; } catch { return false; } };
  if (version && !/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`${version} is not a version.`);
  const tag = version ? `v${version}` : git("describe", "--tags", "--abbrev=0", "--match", "v*", "origin/dev");
  const commit = git("rev-list", "-n", "1", `refs/tags/${tag}`);
  if (!holds(commit, "origin/dev")) throw new Error(`${tag} is not a version of dev.`);
  if (holds(commit, "origin/main")) return { tag, commit, done: true };
  if (!holds("origin/main", commit)) throw new Error(`main cannot move forward to ${tag}.`);
  return { tag, commit, done: false };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const run = (...a: string[]) => execFileSync("git", a, { cwd: HERE, stdio: "inherit", env });
  const own = join(homedir(), ".config/yonder/release-key");
  const key = process.env.YONDER_RELEASE_KEY || (existsSync(own) ? own : undefined);
  const env = key ? { ...process.env, GIT_SSH_COMMAND: `ssh -i '${key.replaceAll("'", "'\\''")}' -o IdentitiesOnly=yes` } : process.env;
  run("fetch", "-q", "origin", "dev", "main", "--tags");
  const { tag, commit, done } = choose(HERE, args.find((a) => !a.startsWith("--")));
  if (done) console.log(`${tag} is in production already`);
  else if (args.includes("--dry-run")) console.log(`Would move main to ${tag} (${commit.slice(0, 7)}) with ${key ? "the release key" : "the login of git"}`);
  else {
    run("push", key ? REPO : "origin", `${commit}:refs/heads/main`);
    console.log(`Releasing ${tag} to production`);
  }
}
