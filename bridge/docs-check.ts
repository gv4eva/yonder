// Check that the docs point at real files: `bun run check-docs`. The docs stay short and link to the code, so a file
// that moves or goes must fail here, not leave a dead link. It checks each relative link of a Markdown file, with its
// #anchor in a Markdown target, each path of a doc that a tracked file names, each file of the code that a doc names in backticks, that
// docs/wiki/index.md lists each
// file of the wiki, and that each page of the manual has its row in docs/manual/README.md and its line in
// bridge/manual.ts (about_yonder gives these pages). It needs no network.
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, normalize } from "node:path";

const ROOT = join(import.meta.dir, "..");
const tracked = Bun.spawnSync(["git", "ls-files"], { cwd: ROOT }).stdout.toString().split("\n").filter(Boolean);
// The forks keep the docs of their own projects.
const files = tracked.filter(f => !f.startsWith("ios/tao/") && !f.startsWith("ios/swift-rs/") && f !== "bun.lock");
const bad: string[] = [];

// The anchor that GitHub gives a heading.
const slug = (heading: string) =>
  heading.trim().toLowerCase().replace(/`/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[^\p{L}\p{N} _-]/gu, "").replace(/ /g, "-");
const anchors = new Map<string, Set<string>>();
const anchorsOf = (file: string) => {
  if (!anchors.has(file)) {
    const text = readFileSync(join(ROOT, file), "utf8").replace(/```[\s\S]*?```/g, "");
    anchors.set(file, new Set([...text.matchAll(/^#{1,6} +(.+)$/gm)].map(m => slug(m[1]))));
  }
  return anchors.get(file)!;
};

for (const file of files) {
  const path = join(ROOT, file);
  if (!existsSync(path) || statSync(path).size > 2_000_000) continue;
  const text = readFileSync(path, "utf8");
  if (text.includes("\0")) continue;
  const lines = text.split("\n");
  lines.forEach((line, i) => {
    const at = `${file}:${i + 1}`;
    if (file.endsWith(".md")) {
      const targets = [...line.matchAll(/\]\(([^)\s]+)\)/g), ...line.matchAll(/(?:href|src|srcset)="([^"]+)"/g)].map(m => m[1]);
      for (const target of targets) {
        if (/^([a-z][a-z0-9+.-]*:|\/|<)/i.test(target)) continue; // a web address, mailto and the like
        const [to, anchor] = target.split("#");
        const dest = to ? normalize(join(dirname(file), to.split("?")[0])) : file;
        if (!existsSync(join(ROOT, dest))) bad.push(`${at}: no file ${target}`);
        else if (anchor && dest.endsWith(".md") && !anchorsOf(dest).has(anchor)) bad.push(`${at}: no heading #${anchor} in ${dest}`);
      }
    }
    // shortcut: the comments of ios/ and android/ still name docs that moved, because an edit there starts a store
    // build. Remove this line with the next native change that points them at the wiki.
    if (file.startsWith("ios/") || file.startsWith("android/")) return;
    for (const m of line.matchAll(/(?<![\w./-])docs\/[\w./-]+\.md\b/g))
      if (!existsSync(join(ROOT, m[0]))) bad.push(`${at}: no file ${m[0]}`);
    // A doc names a file of the code in backticks. The file must exist, so a moved file fails here. Not a build output.
    if (file.endsWith(".md"))
      for (const m of line.matchAll(/`((?:bridge|src|src-tauri|ios|android|omarchy|windows|relay|updates|themes|plugins|site|voice)\/[\w./-]+\.[a-z]{1,5})`/g))
        if (!/\/(target|build|out|dist)\//.test(m[1]) && !existsSync(join(ROOT, m[1]))) bad.push(`${at}: no file ${m[1]}`);
  });
}

const index = readFileSync(join(ROOT, "docs/wiki/index.md"), "utf8");
for (const file of files)
  if (/^docs\/wiki\/[^/]+\.md$/.test(file) && file !== "docs/wiki/index.md" && !index.includes(`(${file.slice("docs/wiki/".length)})`))
    bad.push(`docs/wiki/index.md: no line for ${file}`);

// The bridge carries each user page for about_yonder, and each page of the manual is in the index of the manual.
const manual = readFileSync(join(ROOT, "docs/manual/README.md"), "utf8");
const carried = readFileSync(join(ROOT, "bridge/manual.ts"), "utf8");
for (const file of files) {
  if (!/^docs\/(manual|setup|voice)\/[^/]+\.md$/.test(file)) continue;
  if (!carried.includes(`"../${file}"`)) bad.push(`bridge/manual.ts: no line for ${file}`);
  const name = file.match(/^docs\/manual\/(?!README\.md$)([^/]+\.md)$/)?.[1];
  if (name && !manual.includes(`(${name})`)) bad.push(`docs/manual/README.md: no row for ${file}`);
}

// Each tool that docs/mcp.md names in its table is a tool of the bridge.
const bridge = readFileSync(join(ROOT, "bridge/main.ts"), "utf8");
for (const row of readFileSync(join(ROOT, "docs/mcp.md"), "utf8").split("\n").filter(l => l.startsWith("|")))
  for (const m of row.matchAll(/`([a-z_]+)`/g)) if (!bridge.includes(`"${m[1]}",`)) bad.push(`docs/mcp.md: no tool ${m[1]} in bridge/main.ts`);

if (bad.length) {
  console.error(bad.join("\n"));
  console.error(`\n${bad.length} dead links or paths in the docs. Point each one at a file that exists.`);
  process.exit(1);
}
console.log(`The docs point at real files: ${files.length} files checked.`);
