// The files of each version go to the release v<version> of the public repository, as a pre-release (staging).
// promote.yml makes it a full release, so releases/latest is the newest production version. download.yonder.so sends
// each download there (updates/worker.ts). GH_TOKEN must be a token with write access to the contents of the
// repository (PUBLIC_REPO_TOKEN in release.yml), so the release never carries the login of this computer.
import { $ } from "bun";
import { existsSync, mkdtempSync, readFileSync, symlinkSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

export const REPO = "heyyonder/yonder";

// Signs an archive of Linux or Windows with the key of the updates (TAURI_SIGNING_PRIVATE_KEY and its password in
// ~/.config/yonder/release.env), as Tauri signs the update of the Mac app. The bridge installs an update only with this
// signature (bridge/signed.ts). It gives the path of the .sig file, and throws with no key, so no archive goes up
// without a signature.
export async function sign(file: string) {
  const env = Object.fromEntries(
    readFileSync(join(homedir(), ".config/yonder/release.env"), "utf8")
      .split("\n")
      .filter((line) => /^TAURI_SIGNING_[A-Z_]+=/.test(line))
      .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1).replace(/^"(.*)"$/, "$1")]),
  );
  const all: Record<string, string | undefined> = { ...process.env, ...env };
  if (!all.TAURI_SIGNING_PRIVATE_KEY && !all.TAURI_SIGNING_PRIVATE_KEY_PATH) throw new Error("The key of the updates is missing in ~/.config/yonder/release.env.");
  // `tauri build` takes the key or the path of its file in TAURI_SIGNING_PRIVATE_KEY. `tauri signer sign` takes only the
  // key there, and the path in TAURI_SIGNING_PRIVATE_KEY_PATH.
  if (all.TAURI_SIGNING_PRIVATE_KEY && existsSync(all.TAURI_SIGNING_PRIVATE_KEY)) {
    all.TAURI_SIGNING_PRIVATE_KEY_PATH = all.TAURI_SIGNING_PRIVATE_KEY;
    delete all.TAURI_SIGNING_PRIVATE_KEY;
  }
  await $`bun tauri signer sign ${file}`.cwd(import.meta.dir).env(all).quiet();
  return `${file}.sig`;
}

// files: [local path, public name]. GitHub names an asset by its file name, so each file gets a link with its public name.
export async function upload(version: string, files: [string, string][]) {
  if (!process.env.GH_TOKEN) throw new Error("GH_TOKEN is not set: give it a token with write access to the contents of heyyonder/yonder.");
  const tag = `v${version}`;
  // The tag goes on this commit, not on the newest commit of main.
  if ((await $`gh release view ${tag} --repo ${REPO}`.quiet().nothrow()).exitCode !== 0) {
    const sha = (await $`git rev-parse HEAD`.text()).trim();
    await $`gh release create ${tag} --repo ${REPO} --target ${sha} --prerelease --title ${tag} --generate-notes`;
  }
  const dir = mkdtempSync(join(tmpdir(), "yonder-release-"));
  const paths = files.map(([file, name]) => (symlinkSync(file, join(dir, name)), join(dir, name)));
  for (let i = 1; ; i++) {
    const r = await $`gh release upload ${tag} ${paths} --repo ${REPO} --clobber`.nothrow();
    if (r.exitCode === 0) break;
    if (i === 3) throw new Error(`The upload to the release ${tag} failed 3 times.`);
  }
  console.log(`https://github.com/${REPO}/releases/tag/${tag}`);
}
