// The profiles of the Hermes installation: each folder of <home>/profiles with a config.yaml has its own login, memory and
// settings (docs/wiki/workers.md). bridge/start-check.ts checks this file.
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

// `taken` tells an ID that means something else, such as "claude" or another CLI: a folder with that name gives no
// profile, because an agent or the default that names the CLI would then run Hermes. HERMES_HOME is the way that
// `hermes -p <id>` picks the folder too, and the ACP host gives an agent the variables of its profile, not its flags.
export function hermesProfiles(home: string, taken: (id: string) => boolean) {
  const base = join(home, "profiles");
  let ids: string[] = [];
  try {
    ids = readdirSync(base, { withFileTypes: true })
      .filter((d) => d.isDirectory() && /^[a-z0-9][\w-]*$/i.test(d.name) && !taken(d.name) && existsSync(join(base, d.name, "config.yaml")))
      .map((d) => d.name);
  } catch {}
  return ids.sort().map((id) => ({ id, name: id.charAt(0).toUpperCase() + id.slice(1), cli: "hermes", env: { HERMES_HOME: join(base, id) }, discovered: true }));
}
