// The terminal that shows a command to the user: "Open in <terminal>" of an agent, a built-in slash command, and the
// sign-in of a CLI. The Terminal setting (General) picks one by its id, and "auto" (Default) takes the terminal of the
// system. docs/wiki/bridge.md (The terminal) tells why.
import { existsSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

const HOME = homedir();
const MAC = process.platform === "darwin";
const LINUX = process.platform === "linux";
const WINDOWS = process.platform === "win32";

// Mac: each app with `args` starts as a new copy (`open -na`) with these flags. Ghostty and Terminal get a new tab or
// window through their AppleScript. Each other app gets an executable script, which each of them opens as a shell
// (public.unix-executable, role Shell, in its Info.plist).
// shortcut: only Ghostty, Terminal and Warp were tried. Fix the flags of an app when a user of it says it fails.
type MacTerm = { id: string; name: string; app: string; bundle: string; args?: (cwd: string, argv: string[]) => string[] };
const MAC_TERMS: MacTerm[] = [
  { id: "ghostty", name: "Ghostty", app: "Ghostty.app", bundle: "com.mitchellh.ghostty" },
  { id: "terminal", name: "Terminal", app: "Terminal.app", bundle: "com.apple.Terminal" },
  { id: "iterm", name: "iTerm", app: "iTerm.app", bundle: "com.googlecode.iterm2" },
  { id: "warp", name: "Warp", app: "Warp.app", bundle: "dev.warp.Warp-Stable" },
  { id: "wezterm", name: "WezTerm", app: "WezTerm.app", bundle: "com.github.wez.wezterm", args: (cwd, argv) => ["start", "--cwd", cwd, "--", ...argv] },
  { id: "kitty", name: "kitty", app: "kitty.app", bundle: "net.kovidgoyal.kitty", args: (cwd, argv) => ["--directory", cwd, ...argv] },
  { id: "alacritty", name: "Alacritty", app: "Alacritty.app", bundle: "org.alacritty", args: (cwd, argv) => ["--working-directory", cwd, "-e", ...argv] },
];
const macApp = (t: MacTerm) =>
  ["/Applications", join(HOME, "Applications"), "/System/Applications/Utilities", "/Applications/Utilities"].map((d) => join(d, t.app)).find(existsSync);

// Linux: each program with its flag that runs a command. "auto" is xdg-terminal-exec, the terminal that the user
// picked (Omarchy has it), else the first program of this list.
// shortcut: nobody has tried these flags on each desktop. Add a terminal to the list when a user names one.
const LINUX_TERMS: [string, string[]][] = [["gnome-terminal", ["--"]], ["ptyxis", ["--"]], ["kgx", ["--"]], ["konsole", ["-e"]],
  ["xfce4-terminal", ["-x"]], ["kitty", []], ["alacritty", ["-e"]], ["ghostty", ["-e"]], ["wezterm", ["start", "--"]], ["foot", []], ["x-terminal-emulator", ["-e"]]];

// The terminal of the Mac that the user set as default, as iTerm and Warp do with "Make default terminal": the
// handler of public.unix-executable in Launch Services. Only a terminal of the list counts, because the handler for all
// roles can be an editor.
const LS_FILE = join(HOME, "Library/Preferences/com.apple.LaunchServices/com.apple.launchservices.secure.plist");
let lsCache = { mtime: -1, bundle: "" };
function macDefault(): string {
  let mtime = 0;
  try {
    mtime = statSync(LS_FILE).mtimeMs;
  } catch {}
  if (mtime !== lsCache.mtime) {
    let bundle = "";
    try {
      const out = Bun.spawnSync(["plutil", "-convert", "json", "-o", "-", LS_FILE]).stdout.toString();
      const h = (JSON.parse(out).LSHandlers ?? []).find((x: any) => x?.LSHandlerContentType === "public.unix-executable");
      bundle = String(h?.LSHandlerRoleShell ?? h?.LSHandlerRoleAll ?? "").toLowerCase();
    } catch {}
    lsCache = { mtime, bundle };
  }
  return lsCache.bundle;
}

// The terminals on this computer, for the options of the setting: the id and the name.
export function terminals(): { id: string; name: string }[] {
  if (MAC) return MAC_TERMS.filter(macApp).map(({ id, name }) => ({ id, name }));
  if (LINUX) return LINUX_TERMS.filter(([p]) => Bun.which(p)).map(([p]) => ({ id: p, name: p }));
  if (WINDOWS) return [...(Bun.which("wt") ? [{ id: "wt", name: "Windows Terminal" }] : []), { id: "console", name: "Console window" }];
  return [];
}

// The Mac terminal that a choice gives. "auto", or a terminal that is gone: the default of the system when the user
// set one, else Ghostty, as Yonder did before the setting, else Terminal, which each Mac has.
function macTerm(choice: string): MacTerm {
  const there = MAC_TERMS.filter(macApp);
  const bundle = macDefault();
  return there.find((t) => t.id === choice) ?? there.find((t) => t.bundle.toLowerCase() === bundle) ?? there.find((t) => t.id === "ghostty") ?? MAC_TERMS[1];
}

// The name of the terminal that a choice opens, for "Open in <name>". Empty when only the system knows it.
export function terminalName(choice: string): string {
  if (MAC) return macTerm(choice).name;
  const picked = terminals().find((t) => t.id === choice);
  if (picked) return picked.name;
  if (LINUX) return Bun.which("xdg-terminal-exec") ? "" : (LINUX_TERMS.find(([p]) => Bun.which(p))?.[0] ?? "");
  if (WINDOWS) return terminals()[0].name;
  return "";
}

const q = (a: string) => `'${a.replaceAll("'", `'\\''`)}'`;

// Opens a command in the terminal of `choice`, so that the user sees it, with the folder `cwd`.
export async function inTerminal(cwd: string, argv: string[], title: string, choice: string, env: Record<string, string | undefined>) {
  const quiet = { env, stdio: ["ignore", "ignore", "ignore"] as ["ignore", "ignore", "ignore"] };
  if (WINDOWS) {
    // "auto": Windows Terminal, the default terminal app of Windows 11, else a console window. The window of `start`
    // follows the default terminal app of Windows. `start` takes the first quoted word as the title, so its command
    // line is written here, not quoted by Bun.
    const wt = choice !== "console" && Bun.which("wt");
    const w = (a: string) => (/[\s"]/.test(a) ? `"${a}"` : a);
    if (wt) Bun.spawn([wt, "-d", cwd, "--title", title, ...argv], quiet);
    else Bun.spawn(["cmd", `/c start "${title}" /d "${cwd}" ${argv.map(w).join(" ")}`], { ...quiet, windowsVerbatimArguments: true });
    return;
  }
  if (LINUX) {
    const known = LINUX_TERMS.find(([p]) => p === choice && Bun.which(p)) ?? (Bun.which("xdg-terminal-exec") ? undefined : LINUX_TERMS.find(([p]) => Bun.which(p)));
    const terminal = known ? [known[0], ...known[1], ...argv] : ["xdg-terminal-exec", `--dir=${cwd}`, ...argv];
    // uwsm starts it as Omarchy starts its apps.
    Bun.spawn(Bun.which("uwsm-app") ? ["uwsm-app", "--", ...terminal] : terminal, { ...quiet, cwd });
    return;
  }
  const t = macTerm(choice);
  if (t.id === "terminal") {
    const script = ["on run argv", 'tell application "Terminal"', "activate", "do script (item 1 of argv)", "end tell", "end run"];
    Bun.spawn(["osascript", ...script.flatMap((l) => ["-e", l]), `cd ${q(cwd)} && ${argv.map(q).join(" ")}`], { env });
    return;
  }
  if (t.id === "ghostty") {
    // A new tab in the front window of the running Ghostty, and a new window only when Ghostty has no window. The tab
    // keeps `title`, also when the command sets the terminal title. `open -na` started a second Ghostty, which restored
    // its old windows in front of the new one. That stays the fallback when macOS does not let the bridge control Ghostty.
    const script = ["on run argv", 'tell application "Ghostty"', "activate",
      "set cfg to {initial working directory:item 1 of argv, command:item 2 of argv}",
      "if (count of windows) is 0 then", "set t to selected tab of (new window with configuration cfg)",
      "else", "set t to new tab in front window with configuration cfg", "end if",
      'perform action ("set_tab_title:" & item 3 of argv) on focused terminal of t', "end tell", "end run"];
    const osa = Bun.spawn(["osascript", ...script.flatMap((l) => ["-e", l]), cwd, argv.join(" "), title], { env, stderr: "pipe" });
    if (await osa.exited) Bun.spawn(["open", "-na", "Ghostty.app", "--args", "--window-save-state=never", `--working-directory=${cwd}`, "-e", ...argv], { env });
    return;
  }
  if (t.args) {
    Bun.spawn(["open", "-na", macApp(t) ?? t.app, "--args", ...t.args(cwd, argv)], { env });
    return;
  }
  // iTerm, Warp: a script that deletes itself and runs the command in its folder. The app keeps a shell after it.
  const file = join(tmpdir(), `yonder-${randomBytes(4).toString("hex")}`);
  writeFileSync(file, `#!/bin/sh\nrm -f "$0"\ncd ${q(cwd)} && ${argv.map(q).join(" ")}\n`, { mode: 0o755 });
  Bun.spawn(["open", "-b", t.bundle, file], { env });
}

// The tests of the parts that need no terminal: `bun bridge/terminal.ts`.
if (import.meta.main) {
  const name = terminalName("auto");
  console.assert(MAC ? !!name : true, "A Mac always has a terminal");
  console.assert(terminalName("no-such-terminal") === name, "A terminal that is gone gives the default");
  if (MAC) console.assert(terminals().some((t) => t.id === "terminal"), "Each Mac has Terminal");
  console.log({ terminals: terminals(), auto: name, macDefault: MAC ? macDefault() || "(none)" : "-" });
}
