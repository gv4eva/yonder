// The skills of Yonder. Yonder hosts them in its own config folder, and an agent CLI only points to them:
//   skills/<name>/                    Yonder's own skills (bridge/skills/, written at each start), and the skills of the user
//   plugins/<plugin>/skills/<name>/   the skills of each plugin (plugins/README.md)
//   skills/INDEX.md                   the list of all of them: the name, when to use it, and the file
// An agent that Yonder starts gets the list in its prompt (`index`). Claude Code loads the skills itself: the plugins
// with --plugin-dir, and Yonder's own through the link mod/skills. A session that the user starts in a terminal finds
// them through a pointer, one small skill "yonder" in the skills folder of its CLI (`pointer`).
// `bun bridge/skill-check.ts` checks yonder-screens against the real API, and checks this file.
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";
import SKILL from "./skills/yonder-screens/SKILL.md" with { type: "text" };
import API from "./skills/yonder-screens/references/api.md" with { type: "text" };
import STYLE from "./skills/yonder-screens/references/style.md" with { type: "text" };
import PATTERNS from "./skills/yonder-screens/references/patterns.md" with { type: "text" };
import PAGE from "./skills/yonder-page/SKILL.md" with { type: "text" };
import { REACT_STARTER } from "./starter-react";

export const SKILL_NAME = "yonder-screens";
export const FILES: Record<string, string> = {
  "SKILL.md": SKILL,
  "references/api.md": API,
  "references/style.md": STYLE,
  "references/patterns.md": PATTERNS,
  ...Object.fromEntries(Object.entries(REACT_STARTER).map(([path, text]) => [`starter-react/${path}`, text])),
};
// The whole skill as one page, for the agents and the old CLAUDE.md files that read /ui?guide: the documents, not the
// files of the starter.
export const GUIDE = Object.entries(FILES)
  .filter(([path]) => path.endsWith(".md"))
  .map(([, text]) => text)
  .join("\n\n---\n\n");
// Yonder's own skills, the built-in ones. The imports are text, so the compiled bridge contains them. The bridge writes
// them again at each start, and an update removes a skill or a file that is no longer here (`installSkills`). So an
// agent never changes one: a change that the user asks for is a new skill with a new name (`rule`).
const OWN: Record<string, Record<string, string>> = { [SKILL_NAME]: FILES, "yonder-page": { "SKILL.md": PAGE } };
// The files of the built-in skills that the bridge wrote, in the skills folder: what the next update can remove.
const WRITTEN = ".built-in.json";

// The name and the description in the front matter of a SKILL.md or a command file.
export function front(file: string) {
  let text: string;
  try {
    text = readFileSync(file, "utf8").slice(0, 4000);
  } catch {
    return;
  }
  const head = text.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? "";
  // A description can go on the next lines (`description: |` or `>`), indented.
  const raw = head.match(/^description:[ \t]*(.*(?:\n[ \t]+.*)*)/m)?.[1] ?? "";
  return { name: head.match(/^name:\s*["']?([^"'\n]+)/m)?.[1].trim(), description: raw.replace(/^[|>][-+]?/, "").replace(/\s+/g, " ").replace(/^["']|["']$/g, "").trim() };
}

const folders = (dir: string) => {
  try {
    return readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() || d.isSymbolicLink()).map((d) => d.name).sort();
  } catch {
    return [];
  }
};

// Each skill that Yonder hosts, with the name that Claude Code gives it: `yonder:<name>` and `<plugin>:<name>`.
export type Skill = { name: string; description: string; file: string; builtIn?: boolean };
export function skills(config: string): Skill[] {
  const of = (root: string, plugin: string, own = false) =>
    folders(root).flatMap((d) => {
      const file = join(root, d, "SKILL.md");
      const f = front(file);
      return f ? [{ name: `${plugin}:${f.name || d}`, description: f.description, file, ...(own && d in OWN && { builtIn: true }) }] : [];
    });
  const plugins = join(config, "plugins");
  return [
    ...of(join(config, "skills"), "yonder", true),
    ...folders(plugins).flatMap((p) => {
      let name = p;
      try {
        name = JSON.parse(readFileSync(join(plugins, p, ".claude-plugin/plugin.json"), "utf8")).name || p;
      } catch {}
      return of(join(plugins, p, "skills"), name);
    }),
  ];
}

// Where a new skill goes, and which skills an agent never changes. Each agent gets these sentences, so no agent writes a
// skill of Yonder into the folder of its CLI, and no agent changes a built-in skill, which the next start writes again.
export const rule = (config: string) =>
  `Yonder hosts its own skills in ${join(config, "skills")}, and the skills of each plugin in ${join(config, "plugins", "<plugin>", "skills")}. ` +
  `To make a new skill for Yonder, write ${join(config, "skills", "<name>", "SKILL.md")}, with \`name\` and \`description\` in its front matter. ` +
  "Never write a skill of Yonder into the skills folder of a CLI, such as ~/.claude/skills. " +
  `The skills ${Object.keys(OWN).join(", ")} are built in: Yonder writes them again at each start, and an update can remove one. ` +
  "Never change, move or delete a built-in skill or a file in its folder, and never give a new skill the name of one. " +
  "When the user asks to change what a built-in skill does, make a new skill with a new name that holds the change, and say in its description when to use it in place of the built-in one. " +
  `${join(config, "skills", "INDEX.md")} lists each skill, and tells how to give the sessions of a CLI in a terminal a pointer to them.`;

// The list of the skills, which is INDEX.md and the part of the prompt for a CLI that does not load the skills itself.
// It writes INDEX.md again when the list changed, so a new skill of the user is in it at the next agent.
export function index(config: string) {
  const text =
    "# The skills of Yonder\n\n" +
    "Yonder hosts these skills for each agent, in each CLI. Each line gives the name of a skill, when to use it, and its file. " +
    "Before a task that a skill covers, read its file, and follow it.\n\n" +
    skills(config).map((s) => `- \`${s.name}\`${s.builtIn ? " (built in)" : ""}: ${s.description} File: ${s.file}`).join("\n") +
    `\n\n${rule(config)}\n\n` +
    "A session that the user starts in a terminal finds these skills through a pointer, one skill `yonder` in the skills folder of its CLI. " +
    'When the user asks for it, send `curl -s -X POST "${YONDER_BRIDGE:-http://127.0.0.1:7787}/skills" -d \'{"cli":"<id>"}\'`, ' +
    'with the id of the CLI, such as `claude`, `codex` or `hermes`. `{"cli":"<id>","on":false}` removes it.\n';
  const file = join(config, "skills/INDEX.md");
  try {
    if (!existsSync(file) || readFileSync(file, "utf8") !== text) mkdirSync(dirname(file), { recursive: true }), writeFileSync(file, text);
  } catch {}
  return text;
}

// A prompt that starts with the name of a skill, such as "/yonder:yonder-page a page about tea", for a CLI that cannot
// run the skill itself: the name becomes the order to read the file.
export function expand(config: string, prompt: string) {
  const name = prompt.match(/^\/([\w-]+:[\w-]+)(?=\s|$)/)?.[1];
  const skill = name && skills(config).find((s) => s.name === name);
  return skill ? `Use the skill "${skill.name}" of Yonder: read ${skill.file} first, and follow it.${prompt.slice(skill.name.length + 1)}` : prompt;
}

// The pointer for the sessions that the user starts in a terminal: one skill "yonder" in the skills folder of the CLI.
// Claude Code and Hermes have their own folder. Each other CLI gets the shared folder ~/.agents/skills, which Codex
// reads. A CLI picks a skill by its description, so the description names each skill of Yonder: `installSkills` writes
// it again at each start.
const pointerFile = (home: string, cli: string) =>
  join(cli === "claude" ? join(home, ".claude") : cli === "hermes" ? process.env.HERMES_HOME || join(home, ".hermes") : join(home, ".agents"), "skills/yonder/SKILL.md");
export const hasPointer = (home: string, cli: string) => existsSync(pointerFile(home, cli));
export function pointer(config: string, home: string, cli: string, on: boolean) {
  const file = pointerFile(home, cli);
  if (!on) return rmSync(dirname(file), { recursive: true, force: true });
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(
    file,
    "---\nname: yonder\n" +
      "description: Find and use the skills of Yonder, the app that runs coding agents by voice. Use when a task names Yonder, or a screen, a theme, a page, a plugin or a skill of Yonder, when the user asks for a new skill for Yonder, " +
      `and when a task fits one of these skills - ${skills(config).map((s) => s.name).join(", ").slice(0, 600)}.\n` +
      "---\n\n# The skills of Yonder\n\n" +
      "Yonder writes this file. Yonder keeps its skills in its own folder, not in the folder of this CLI.\n\n" +
      `1. Read ${join(config, "skills/INDEX.md")}. It lists each skill: the name, when to use it, and its file.\n` +
      "2. Read the file of the skill that fits the task, and follow it.\n\n" +
      `${rule(config)}\n`,
  );
}

// Writes Yonder's own skills over the copy of an older bridge, and never changes a skill that the bridge did not
// write. A file that an older bridge wrote and this one does not have goes, with its folder when that is empty, so an
// update removes a skill. A file of the user stays, also in the folder of a built-in skill. `move` also moves an
// install of an older bridge, and gives each pointer the text of today: a check bridge on the real home folder leaves
// the folders of the CLIs as they are. A failure only costs the skills, so it does not stop the bridge. `own` is for the
// check.
export function installSkills(config: string, home: string, move = true, own = OWN) {
  try {
    const root = join(config, "skills");
    const now = Object.entries(own).flatMap(([name, files]) => Object.keys(files).map((path) => `${name}/${path}`));
    let before: unknown = [];
    try {
      before = JSON.parse(readFileSync(join(root, WRITTEN), "utf8"));
    } catch {}
    // The list is a file that a person can change, so a path that leaves the skills folder is not a file of a skill.
    for (const path of Array.isArray(before) ? before : []) {
      if (typeof path !== "string" || now.includes(path) || isAbsolute(path) || path.split(/[\\/]/).includes("..")) continue;
      // rmSync refuses a folder, and rmdirSync refuses a folder that is not empty: both then stay.
      try {
        rmSync(join(root, path), { force: true });
        for (let dir = dirname(join(root, path)); dir.length > root.length; dir = dirname(dir)) rmdirSync(dir);
      } catch {}
    }
    for (const [name, files] of Object.entries(own))
      for (const [path, text] of Object.entries(files)) {
        const file = join(root, name, path);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, text);
      }
    writeFileSync(join(root, WRITTEN), `${JSON.stringify(now, null, 2)}\n`);
    // Claude Code loads the folder as the skills of Yonder's own plugin (bridge/mod.ts). The link is a junction on Windows.
    const link = join(config, "mod/skills");
    mkdirSync(dirname(link), { recursive: true });
    if (!lstatSync(link, { throwIfNoEntry: false })) symlinkSync(root, link, "junction");
    if (move) {
      // An older bridge wrote yonder-screens into the skills folder of Claude Code. The pointer takes its place.
      const old = join(home, ".claude/skills", SKILL_NAME);
      if (existsSync(join(old, "SKILL.md"))) rmSync(old, { recursive: true, force: true }), pointer(config, home, "claude", true);
      for (const cli of ["claude", "hermes", "codex"]) if (hasPointer(home, cli)) pointer(config, home, cli, true);
    }
    index(config);
  } catch (e) {
    console.error(`The skills of Yonder were not installed: ${(e as Error).message}`);
  }
}
