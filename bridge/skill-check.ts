// Checks the skill yonder-screens (bridge/skill.ts) against the real API, so the two cannot drift: `bun
// bridge/skill-check.ts`, and check.yml runs it. It runs the SDK of a page (src/OwnScreen.tsx) and walks
// `window.yonder`, and it reads the tokens, the kit, the abilities, the tabs, the look keys, the samples, the actions of
// `customize` and the sizes of the check from their source. Each one must be in the skill, and each `yonder.x.y` of the
// skill must be a real call. At the end it checks the folders of the skills: the install, the move of an older install,
// the list and the pointer.
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FILES, expand, hasPointer, index, installSkills, pointer, rule, skills } from "./skill";
import { adoptTools } from "./tools";
import { SAMPLES, tryPage } from "./ui";
import { SIZES } from "./screen-lint";
import { iconFor } from "../src/icons";
import { routesOf, SCREENS, tabFor } from "../src/routes";

const ROOT = join(import.meta.dir, "..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
const skill = Object.values(FILES).join("\n");
const own = read("src/OwnScreen.tsx");
const missing: string[] = [];
const need = (what: string, text: string) => skill.includes(text) || missing.push(`${what} ${text}`);
const match = (path: string, re: RegExp) => {
  const m = re.exec(read(path));
  if (!m) throw new Error(`FAIL: ${re} is not in ${path}. Change this check with the code.`);
  return m[1];
};
const strings = (list: string) => [...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]);

// The calls of a page: the SDK runs with a stand-in parent window, and the walk lists each function and value.
const sdk = match("src/OwnScreen.tsx", /const SDK = `<script>([\s\S]*?)<\/script>`;/)
  .replace("ICONS_JSON", "{}")
  .replace("WORD_JSON", JSON.stringify({ one: "", many: "", One: "", Many: "" }))
  .replace("ROUTE_JSON", JSON.stringify({ id: "", screen: "", mode: "full" }))
  .replace("CONTEXT_JSON", "null");
const win: Record<string, any> = { parent: { postMessage() {} }, addEventListener() {} };
new Function("window", "parent", "addEventListener", sdk)(win, win.parent, win.addEventListener);
// `calls`: each function and each value of the top, which the skill must name. `known`: also the fields of a value,
// such as yonder.word.One, which the skill may name.
const calls = new Set<string>();
const known = new Set<string>();
const walk = (value: any, path: string, top: boolean) => {
  known.add(path);
  if (typeof value === "function" || top) calls.add(path);
  if (value && (typeof value === "object" || typeof value === "function") && !Array.isArray(value))
    for (const key of Object.keys(value)) walk(value[key], `${path}.${key}`, false);
};
for (const key of Object.keys(win.yonder)) walk(win.yonder[key], `yonder.${key}`, true);
for (const c of calls) need("the call", c);
// The stand-in SDK of tryPage (bridge/ui.ts) has each of them too: the check of a new version runs the page on it, and a
// page with a call that it does not have never becomes a version.
const stand: Record<string, any> = { addEventListener() {} };
new Function("window", "document", /<script>([\s\S]*?)<\/script>/.exec(tryPage({} as never))![1])(stand, { title: "" });
for (const path of known) if (path.split(".").slice(1).reduce((v, k) => v?.[k], stand.yonder) === undefined) missing.push(`(not in the stand-in SDK of tryPage) ${path}`);
// The events of `yonder.on(event, fn)`: each event that the SDK listens for.
for (const event of new Set([...sdk.matchAll(/\bon\("([a-z]+)"|subs\.([a-z]+)/g)].map((m) => m[1] ?? m[2]))) need("the event", `yonder.on("${event}"`);
// The space of the home bar, which the host gives each page next to the tokens.
if (own.includes("--under:")) need("the variable", "--under");
// Each call that the skill names must be real (a call of an older API, such as yonder.chat.texts, fails).
for (const m of new Set([...skill.matchAll(/\byonder(?:\.[a-zA-Z]+)+/g)].map((m) => m[0]))) if (!known.has(m)) missing.push(`(not a real call) ${m}`);

for (const t of strings(match("src/OwnScreen.tsx", /const TOKENS = \[([^\]]+)\]/))) need("the token", `--${t}`);
for (const c of new Set(read("src/kit/kit.css").match(/\.y-[a-z-]+/g))) need("the kit class", c.slice(1));
const abilities = match("src/abilities.ts", /const ABILITIES[^\n]*\n([\s\S]*?)\n\};/);
for (const a of [...[...abilities.matchAll(/^ {2}([a-z_]+):/gm)].map((m) => m[1]), ...strings(/Object\.fromEntries\(\[([^\]]+)\]/.exec(abilities)?.[1] ?? "")])
  need("the ability", `\`${a}\``);
for (const t of SCREENS) need("the tab", `\`${t}\``);
for (const k of [...match("src/look.ts", /export type Look = \{([\s\S]*?)\n\};/).matchAll(/^ {2}([a-z]+)\??:/gm)].map((m) => m[1])) if (k !== "page") need("the key", `\`${k}\``);
for (const k of [...match("src/look.ts", /look\?: \{([^}]+)\}/).matchAll(/([a-z]+)\??:/g)].map((m) => m[1])) need("the look key", `\`look.${k}\``);
for (const f of Object.keys(Object.fromEntries([...match("src/look.ts", /const FONTS[^=]*= \{([\s\S]*?)\n\};/).matchAll(/^ {2}([a-z]+):/gm)].map((m) => [m[1], 1])))) need("the font", `\`${f}\``);
for (const k of new Set([...read("src/App.tsx").matchAll(/\bcopy\("([a-zA-Z]+)"/g)].map((m) => m[1]))) need("the copy key", `\`${k}\``);
for (const s of Object.keys(SAMPLES)) need("the sample", `\`${s}\``);
// Each sample that the skill lists must be real.
for (const m of /The samples are ([\s\S]*?)\.\s/.exec(skill)?.[1].matchAll(/`([a-z][a-z-]*)`/g) ?? []) if (!SAMPLES[m[1]]) missing.push(`(not a sample) ${m[1]}`);
for (const a of strings(match("bridge/main.ts", /"customize",[\s\S]*?action: z\.enum\(\[([^\]]+)\]/))) need("the customize action", `\`${a}\``);
for (const s of SIZES) need("the size of the check", `${s.w} by ${s.h} px`);

if (missing.length) {
  console.error(`FAIL: the skill yonder-screens (bridge/skills/yonder-screens/) does not match the API:\n- ${missing.join("\n- ")}`);
  process.exit(1);
}
console.log(`ok: the skill names each of the ${calls.size} calls of a page, and each call that it names is real`);

// The tabs of a style (src/routes.ts): a value that is not valid never breaks the bar.
const bar = (tabs?: object[]) => routesOf(tabs).map((r) => r.id).join();
const three = routesOf([{ id: "work", screen: "agents" }, { id: "completed" }, { id: "preview" }]);
for (const [got, want, what] of [
  [bar(), SCREENS.join(), "a style with no tabs keeps the bar of the app"],
  [bar([{ id: "nope" }]), SCREENS.join(), "a style with no real tab keeps the bar of the app"],
  [bar([{ id: "search" }, { id: "nope" }, { id: "agents" }, { id: "search" }]), "search,agents", "a style orders and hides the tabs, and an unknown or a second one goes"],
  [routesOf([{ id: "inbox", screen: "inbox" }, { id: "x", screen: "../y" }, { id: "projects", screen: "inbox" }, { id: "saved", screen: "inbox" }]).map((r) => `${r.id}:${r.screen}`).join(), "inbox:inbox,saved:saved", "a tab shows an installed screen, and a name that no screen can have goes"],
  [["agents", "search", "closed"].map((v) => tabFor(three, v as (typeof SCREENS)[number])).join(), "work,search,closed", "a view opens on its tab, and a view that the style hides opens too"],
  [["layers", "nope", "toString", "constructor", ""].map((i) => iconFor(i, "check")).join(), "layers,check,check,check,check", "a tab whose icon the app does not have keeps the icon of the app"],
]) {
  if (got === want) console.log(`ok: ${what}`);
  else (console.error(`FAIL: ${what}: got ${got}, want ${want}`), process.exit(1));
}

// The folders of the skills (bridge/skill.ts, bridge/tools.ts), in a home folder of this check: an install of an older
// bridge, with its skills in the folders of Claude Code and of The Mind, and the skills of the user next to them.
const home = mkdtempSync(join(tmpdir(), "yonder-skills-"));
const config = join(home, ".config/yonder");
const put = (file: string, text: string) => (mkdirSync(join(file, ".."), { recursive: true }), writeFileSync(file, text));
const ok = (pass: unknown, what: string) => {
  if (pass) return;
  console.error(`FAIL: ${what}`);
  process.exit(1);
};
try {
  put(join(home, ".claude/skills/yonder-screens/SKILL.md"), "---\nname: yonder-screens\n---\nold");
  put(join(home, ".claude/skills/kokoro/SKILL.md"), "---\nname: kokoro\ndescription: Speak text.\n---\n");
  put(join(home, ".claude/skills/own/SKILL.md"), "---\nname: own\n---\n");
  put(join(home, "repo/SKILL.md"), "the own copy of the user");
  symlinkSync(join(home, "repo"), join(home, ".claude/skills/browser-harness"));
  put(join(home, "mind/.claude/skills/ingest/SKILL.md"), "---\nname: ingest\ndescription: Ingest a source.\n---\nRead raw/.\n");
  put(join(config, "skills/mine/SKILL.md"), "---\nname: mine\ndescription: A skill of the user.\n---\n");
  // Twice: a second start changes nothing.
  for (let i = 0; i < 2; i++) adoptTools(join(config, "plugins"), home), installSkills(config, home);
  ok(skills(config).map((s) => s.name).join() === "yonder:mine,yonder:yonder-page,yonder:yonder-screens,kokoro:kokoro,the-mind:ingest", `Yonder hosts its own skills and those of each plugin (${skills(config).map((s) => s.name)})`);
  ok(!existsSync(join(home, ".claude/skills/yonder-screens")) && !existsSync(join(home, ".claude/skills/kokoro")) && !existsSync(join(home, "mind/.claude/skills")), "the move takes the skills of Yonder out of the folders of Claude Code and of The Mind");
  ok(
    existsSync(join(home, ".claude/skills/own/SKILL.md")) && lstatSync(join(home, ".claude/skills/browser-harness")).isSymbolicLink() && readFileSync(join(config, "skills/mine/SKILL.md"), "utf8").includes("A skill of the user"),
    "the move and the install leave each skill of the user",
  );
  const ingest = readFileSync(join(config, "plugins/the-mind/skills/ingest/SKILL.md"), "utf8");
  ok(ingest.startsWith("---\nname: ingest") && ingest.split(`\nThe Mind is the folder ${join(home, "mind")}.`).length === 2 && ingest.endsWith("Read raw/.\n"), "a skill of The Mind names its folder, once");
  ok(existsSync(join(config, "mod/skills/yonder-page/SKILL.md")), "Yonder's own plugin links to the skills, for Claude Code");
  ok(hasPointer(home, "claude") && !hasPointer(home, "codex"), "the pointer takes the place of yonder-screens in Claude Code, and no other CLI gets one");
  ok(/^description: .*yonder:mine, .*the-mind:ingest\.$/m.test(readFileSync(join(home, ".claude/skills/yonder/SKILL.md"), "utf8")), "the description of the pointer names each skill, so a CLI in a terminal knows when to use it");
  const list = index(config);
  ok(list.includes("- `the-mind:ingest`: Ingest a source. File: ") && readFileSync(join(config, "skills/INDEX.md"), "utf8") === list, "INDEX.md lists each skill");
  ok(expand(config, "/yonder:mine a page").endsWith("follow it. a page") && expand(config, "/none:x y") === "/none:x y" && expand(config, "see /yonder:mine") === "see /yonder:mine", "a skill name at the start of a prompt becomes the order to read its file");
  pointer(config, home, "codex", true);
  pointer(config, home, "claude", false);
  ok(readFileSync(join(home, ".agents/skills/yonder/SKILL.md"), "utf8").includes(join(config, "skills/INDEX.md")) && !hasPointer(home, "claude"), "a pointer names INDEX.md, and it goes when the user turns it off");
  // The built-in skills: the list marks them, and the rule tells each agent to leave them and to make a new skill.
  ok(list.includes("- `yonder:yonder-page` (built in): ") && list.includes("- `yonder:mine`: ") && rule(config).includes("The skills yonder-screens, yonder-page are built in"), "the list and the rule name the built-in skills");
  // An update: the new bridge has no skill b, no skill c and no file references/x.md of the skill a. The list of the
  // written files also names a path out of the folder and a folder of the user, which a person can write into it.
  const at = (path: string) => join(config, "skills", path);
  installSkills(config, home, false, { a: { "SKILL.md": "---\nname: a\n---\n", "references/x.md": "x" }, b: { "SKILL.md": "b" }, c: { "SKILL.md": "c" } });
  ok(!existsSync(at("yonder-page")) && !existsSync(at("yonder-screens")) && existsSync(at("b/SKILL.md")), "an update removes each built-in skill that the new bridge does not have");
  put(at("c/notes.md"), "of the user");
  put(join(config, "../outside.md"), "of the user");
  writeFileSync(at(".built-in.json"), JSON.stringify([...JSON.parse(readFileSync(at(".built-in.json"), "utf8")), "../../outside.md", "mine", 7]));
  installSkills(config, home, false, { a: { "SKILL.md": "---\nname: a\n---\nnew" } });
  ok(readFileSync(at("a/SKILL.md"), "utf8").endsWith("new") && !existsSync(at("a/references")) && !existsSync(at("b")), "an update writes a built-in skill again, and removes a file and a skill that are gone, with the empty folder");
  ok(!existsSync(at("c/SKILL.md")) && readFileSync(at("c/notes.md"), "utf8") === "of the user", "a file of the user in the folder of a built-in skill stays");
  ok(existsSync(at("mine/SKILL.md")) && existsSync(join(config, "../outside.md")) && readFileSync(at(".built-in.json"), "utf8").trim() === '[\n  "a/SKILL.md"\n]', "the update removes no skill of the user and no file out of the folder");
} finally {
  rmSync(home, { recursive: true, force: true });
}
console.log("ok: Yonder hosts the skills in its own folder, moves an older install, removes a built-in skill with an update, and leaves the skills of the user");
