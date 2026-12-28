// The version of Yonder: "3.0.N". N counts the commits, so each commit gives a higher version: the build number that
// Settings shows, with the channel and the commit. The same commit gives the same N on dev (staging) and on main
// (production). The "3.0" never changes: it only makes each version higher than each "2.B.N" and "1.N.0" before it, for
// the Mac updater, App Store Connect and the Android version code (3000000 + N). See "Versions" in docs/wiki/install.md.
// `bun version.ts` prints it, for the scripts of package.json.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = fileURLToPath(new URL(".", import.meta.url));

// The last N before the first commit of this repository. The count goes on from it. ios and android are the N of the
// last change to each phone app before the first commit (see needs).
export const PRIOR = { n: 1309, ios: 1302, android: 1203 };

const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd }).toString().trim();
const root = (cwd: string) => git(cwd, "rev-list", "--max-parents=0", "HEAD");

export function version(cwd = HERE) {
  return `3.0.${PRIOR.n + Number(git(cwd, "rev-list", "--count", "HEAD"))}`;
}

// The commit of the version with this N, or "" for a version from before this repository.
export function commitOf(n: number, cwd = HERE) {
  if (!(n > PRIOR.n)) return "";
  return git(cwd, "rev-list", "--reverse", "HEAD").split("\n")[n - PRIOR.n - 1] ?? "";
}

// The N of the last commit that changed the native shell of each phone app (ios/, android/, not the store folders). A
// screen runs only in a phone app with at least this N (`fits` in src/front.ts), because it can call a native function
// that an older app does not have. The build writes it to dist/needs.json, and the bridge gives it (/front).
// A commit with the line "Native-Optional: yes" in its message does not count: use it only when the screen works on an
// older app too, because each new native part has a fallback in the page. A change to a plist does not count either:
// it adds no function that a screen can call. The share extension, the notification extension, the Watch app and project.yml do not count, because
// the screen cannot call them. When no commit after the first one changed a phone app, the N of the private history
// stays: the first commit holds the same native code as the last version before it.
export function needs(cwd = HERE) {
  const first = root(cwd);
  const apart = [":!ios/gen/apple/YonderShare", ":!ios/gen/apple/YonderNotify", ":!ios/gen/apple/YonderWatch", ":!ios/gen/apple/project.yml"];
  const last = (path: string, prior: number) => {
    const commit = git(cwd, "log", "-1", "--format=%H", "--invert-grep", "--grep=^Native-Optional: yes$", `${first}..HEAD`, "--", path, `:!${path}/store`, ":!*.plist", ...apart);
    return commit ? PRIOR.n + Number(git(cwd, "rev-list", "--count", commit)) : prior;
  };
  return { ios: last("ios", PRIOR.ios), android: last("android", PRIOR.android) };
}

// The files that make the screen. A change in one of them gives a new dist/ (`buildFront` in bridge/main.ts), and each phone
// app has a copy of the screen inside it.
export const FRONT = ["src", "voice", "themes", "public", "index.html", "vite.config.ts", "version.ts", "channel.json", "package.json", "bun.lock", "bridge/talk.md", "bridge/settings"];

// The files of the iPhone app that changed after an iPhone build ("3.0.N"), up to the commit `to`. An empty list says
// that the build holds the same native code and the same screen. promote.ts sends no other build to Apple, because an
// approved build goes to each iPhone and cannot come back.
export function behind(build: string, to = "HEAD", cwd = HERE) {
  const commit = commitOf(Number(build.split(".")[2]), cwd);
  if (!commit) throw new Error(`No commit of this checkout has the version ${build}.`);
  return git(cwd, "diff", "--name-only", commit, to, "--", "ios", ...FRONT, ":!ios/store", ":!*.test.ts", ":!*-check.ts").split("\n").filter(Boolean);
}

// The files of a version on its GitHub release, for each computer (release-app, release-omarchy and release-windows).
export const filesOf = (platform: "mac" | "linux" | "windows", v: string) =>
  ({
    mac: [`Yonder-${v}.dmg`, `Yonder-${v}.app.tar.gz`],
    linux: ["x64", "arm64"].flatMap((a) => [`yonder-linux-${a}-${v}.tar.gz`, `yonder-linux-${a}-${v}.tar.gz.sig`]),
    windows: [`yonder-windows-x64-${v}.zip`, `yonder-windows-x64-${v}.zip.sig`],
  })[platform];

if (import.meta.main) console.log(version());
