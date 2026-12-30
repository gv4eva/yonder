// The check of a style that carries its own pages (bridge/ui.ts, docs/wiki/screens.md): `bun bridge/pages-check.ts`. It
// uses a temporary folder, no network and no bridge.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { install, type Theme } from "./marketplace";
import { fork, lastError, list, pageNames, publish, read, rename, take } from "./ui";

const assert = (ok: unknown, what: string) => {
  if (!ok) throw new Error(`FAIL: ${what}`);
  console.log(`ok: ${what}`);
};
const throws = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return (e as Error).message;
  }
  return "";
};
const top = mkdtempSync(join(tmpdir(), "yonder-pages-"));
const root = join(top, "themes");
const page = (text: string) => `<!doctype html><meta charset="utf-8"><body><p>${text}</p><script>yonder.ready()</script></body>`;
const theme = (name: string, pages: unknown, files: Record<string, string> = {}) => {
  mkdirSync(join(root, name), { recursive: true });
  writeFileSync(join(root, name, "theme.json"), JSON.stringify({ name, kind: "style", pages, tabs: [{ id: "inbox", page: "inbox", title: "Inbox" }, { id: "closed" }] }));
  for (const [f, text] of Object.entries(files)) writeFileSync(join(root, name, f), text);
  return publish(root, name, true);
};
try {
  assert((await theme("mine", ["inbox"], { "inbox.html": page("One") })) === 1, "a style with a page becomes a version");
  const one = read(root, "mine").look;
  assert(one.pages?.inbox.includes("One") && (one.tabs as { page?: string }[])[0].page === "inbox", "the version has the page, and the tab names it");
  assert(JSON.stringify(list(root).map((s) => s.name)) === '["mine"]', "the list shows the style once, and not its page");
  assert((await theme("mine", ["inbox"], { "inbox.html": page("Two") })) === 2 && read(root, "mine", 1).look.pages?.inbox.includes("One") && read(root, "mine").look.pages?.inbox.includes("Two"), "a change of the page is a new version, and the old one stays");
  assert((await publish(root, "mine", true)) === undefined, "no change makes no version");

  // A copy, a new name, and the version on another computer.
  const copy = fork(root, "mine");
  assert(copy.look.pages?.inbox.includes("Two") && readFileSync(join(root, copy.name, "inbox.html"), "utf8").includes("Two"), "a copy has the page, and its file to change");
  await rename(root, "mine", "Renamed");
  assert(read(root, "mine").look.name === "Renamed" && read(root, "mine").look.pages?.inbox.includes("Two"), "a new name keeps the page");
  const other = join(top, "other");
  const sent = read(root, "mine").look;
  take(other, "mine", structuredClone(sent));
  assert(JSON.stringify(read(other, "mine").look) === JSON.stringify(sent), "another computer gets the same theme");

  // A theme reaches no file outside its folder, and names no path.
  writeFileSync(join(top, "secret.html"), "<p>SECRET</p>");
  for (const bad of ["../../secret", "/etc/passwd", "a/b", "index", "3", "Inbox", "", 5]) assert(throws(() => pageNames([bad])).includes("is not the name of a page"), `${JSON.stringify(bad)} is no name of a page`);
  assert(!(await theme("paths", { inbox: "../../secret.html" })) && lastError(root, "paths")?.includes("no page inbox.html"), "a path in place of a name reads nothing");
  mkdirSync(join(root, "linked"), { recursive: true });
  symlinkSync(join(top, "secret.html"), join(root, "linked", "inbox.html"));
  assert(!(await theme("linked", ["inbox"])) && lastError(root, "linked")?.includes("no page inbox.html"), "a link out of the folder reads nothing");
  assert(!(await theme("empty", ["inbox"], { "inbox.html": " " })) && lastError(root, "empty")?.includes("is empty"), "an empty page makes no version");

  // A style of the Marketplace brings no page: the person is not asked about a style.
  for (const pages of [["inbox"], { inbox: "theme.json" }, { inbox: page("x") }]) {
    const text = JSON.stringify({ name: "Nice", kind: "style", about: "<script>yonder.ready()</script>", pages });
    const files = [{ name: "theme.json", url: `https://raw.githubusercontent.com/heyyonder/yonder/${"a".repeat(40)}/themes/nice/theme.json`, sha256: createHash("sha256").update(text).digest("hex") }];
    const entry = { id: "someone/nice", kind: "theme", name: "Nice", lane: "checked", theme: { builtin: "", screen: false, files } } as unknown as Theme;
    for (const byUser of [false, true]) {
      const error = await install(root, entry, (async () => new Response(text)) as unknown as typeof fetch, byUser).then(() => "", (e: Error) => e.message);
      assert(error.includes("cannot bring its own pages") && !list(root).some((s) => s.name === "nice"), `a Marketplace style with pages does not install (${byUser ? "a tap" : "an agent"})`);
    }
  }
  console.log("pages-check: all checks pass");
} finally {
  rmSync(top, { recursive: true, force: true });
}
