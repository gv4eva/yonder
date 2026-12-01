// The Tools section of the Settings: a short list of tools that let agents do more on this computer. The bridge only
// looks for each tool. It installs one only when the user taps Install, and a tool that is already there stays as it is.
// An install runs on the computer of the bridge, so a tap on the phone installs on the paired Mac, Linux or Windows
// computer.
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { MODELS } from "./recording";
import { locate } from "./runtimes";
// @ts-ignore: a text import, which tsc does not type.
import KOKORO_MD from "../plugins/kokoro/skills/kokoro/SKILL.md" with { type: "text" };

const HOME = homedir();
const WINDOWS = process.platform === "win32";
// The plugins of Yonder (plugins/README.md). A tool with a skill is a plugin there, `<id>/skills/<skill>/SKILL.md`, so
// each CLI finds the skill (bridge/skill.ts). The commands get the folder as $YONDER_PLUGINS. `hostTools` sets it.
let PLUGINS = join(HOME, ".config/yonder/plugins");

type Tool = {
  id: string;
  name: string;
  about: string;
  url: string; // The page of the tool, under its row.
  bins: string[];
  marker?: string | (() => string); // A tool that is a folder, not a CLI: a file in the folder that shows that it is there. Then `bins` is empty.
  project?: boolean; // The folder of the tool becomes a project after the install.
  models?: string[]; // A tool that needs a model file next to its CLI: it is there only when one of these files is.
  // The skills that teach agents the tool: folders in the plugin of the tool, or in ~/.claude/skills when the user has
  // an own copy there. Any one of them counts. None: no skill.
  skills: string[];
  // The commands that install the tool and its skill, and the commands that add only the skill. `win` is PowerShell;
  // with none, the tool does not show on Windows.
  install: { sh: string; win?: string };
  skill?: { sh: string; win?: string };
  text?: string; // The SKILL.md of the tool, when the bridge writes it and no command does.
  update?: boolean; // The whole folder of the plugin comes from the install, so Update can get it again.
};

// The 1Password CLI: the newest version from the update server of 1Password, as the zip for this system, into
// ~/.local/bin. It needs no sudo, also on a Linux server with no package manager that we know.
const OP_VERSION = "https://app-updates.agilebits.com/check/1/0/CLI2/en/2.0.0/N";
const OP_ZIP = "https://cache.agilebits.com/dist/1P/op2/pkg";

// The Mind: a folder of markdown that agents keep as a second brain. It goes to ~/mind as a copy of the template, with
// no link to it, so the folder is the user's own. The name is lowercase, so the folder is the project "mind" on every
// system. The template has its skills in .claude/skills, and `adoptTools` moves them into the plugin the-mind.
const MIND = join(HOME, "mind");
const MIND_ZIP = "https://github.com/heyyonder/the-mind/archive/refs/heads/main";

// Kokoro: a free text to speech model of 82M parameters that runs on the CPU. The kokoro-tts CLI reads the model files
// (337 MB) from KOKORO, and the skill (plugins/kokoro/) tells agents where they are.
export const KOKORO = join(HOME, ".local/share/kokoro");
const KOKORO_FILES = "https://github.com/nazdridoy/kokoro-tts/releases/download/v1.0.0";
// Whisper: a speech to text model on this computer, for dictation and Walkie-talkie (bridge/dictate.ts). whisper-cli of
// whisper.cpp, from Homebrew, runs the model. The model is large-v3-turbo, quantized to about 550 MB, in the first path of
// MODELS. A model that another app downloaded counts too. A phone that picks Whisper sends its sound to this computer.
// shortcut: the 5 minutes of `installTool` can end a slow download; the next tap starts it again.
const WHISPER_MODEL = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin";
// Pipecat: the first voice plugin (bridge/voice-plugins.ts), from its own repository into the plugins of Yonder. uv
// installs its Python packages (about 200 MB) at once, so the first call does not wait for them.
const PIPECAT_ZIP = "https://github.com/heyyonder/pipecat-yonder/archive/refs/heads/main.tar.gz";
export const TOOLS: Tool[] = [
  {
    id: "browser-harness",
    name: "Browser Harness",
    about: "Lets agents click, type and read pages in your Chrome",
    url: "https://github.com/browser-use/browser-harness",
    bins: ["browser-harness", "browser-harness.exe"],
    skills: ["browser-harness", "browser-use"],
    install: {
      sh: 'command -v uv >/dev/null || curl -LsSf https://astral.sh/uv/install.sh | sh; "$(command -v uv || echo "$HOME/.local/bin/uv")" tool install --python 3.12 browser-harness',
      win: 'if (-not (Get-Command uv -ErrorAction SilentlyContinue)) { irm https://astral.sh/uv/install.ps1 | iex }; $uv = (Get-Command uv -ErrorAction SilentlyContinue).Source; if (-not $uv) { $uv = "$HOME\\.local\\bin\\uv.exe" }; & $uv tool install --python 3.12 browser-harness',
    },
    skill: {
      sh: 'd="$YONDER_PLUGINS/browser-harness/skills/browser-harness"; mkdir -p "$d" && "$(command -v browser-harness || echo "$HOME/.local/bin/browser-harness")" skill > "$d/SKILL.md"',
      // Out-File would write a byte-order mark before the front matter of the skill.
      win: '$d = "$env:YONDER_PLUGINS\\browser-harness\\skills\\browser-harness"; New-Item -ItemType Directory -Force $d | Out-Null; $bh = (Get-Command browser-harness -ErrorAction SilentlyContinue).Source; if (-not $bh) { $bh = "$HOME\\.local\\bin\\browser-harness.exe" }; [IO.File]::WriteAllText("$d\\SKILL.md", (& $bh skill | Out-String))',
    },
  },
  {
    id: "op",
    name: "1Password",
    about: "Lets agents get passwords and keys from 1Password",
    url: "https://developer.1password.com/docs/cli",
    bins: ["op", "op.exe"],
    skills: [],
    install: {
      sh: `v=$(curl -fsSL ${OP_VERSION} | sed -n 's/.*"version":"\\([^"]*\\)".*/\\1/p'); os=$(uname -s | tr A-Z a-z); case $(uname -m) in x86_64) arch=amd64 ;; aarch64|arm64) arch=arm64 ;; *) arch=$(uname -m) ;; esac; t=$(mktemp -d); curl -fsSL "${OP_ZIP}/v$v/op_\${os}_\${arch}_v$v.zip" -o "$t/op.zip" && (unzip -q "$t/op.zip" -d "$t" || python3 -m zipfile -e "$t/op.zip" "$t") && mkdir -p "$HOME/.local/bin" && mv "$t/op" "$HOME/.local/bin/op" && chmod +x "$HOME/.local/bin/op"`,
      win: `$v = (irm ${OP_VERSION}).version; $t = Join-Path $env:TEMP "op-$v"; iwr "${OP_ZIP}/v$v/op_windows_amd64_v$v.zip" -OutFile "$t.zip"; Expand-Archive -Force "$t.zip" $t; New-Item -ItemType Directory -Force "$HOME\\.local\\bin" | Out-Null; Copy-Item -Force "$t\\op.exe" "$HOME\\.local\\bin\\op.exe"`,
    },
  },
  {
    id: "kokoro",
    name: "Kokoro",
    about: "Lets agents speak text aloud for free, on this computer",
    url: "https://huggingface.co/hexgrad/Kokoro-82M",
    bins: ["kokoro-tts"],
    skills: ["kokoro"],
    install: {
      sh: 'command -v uv >/dev/null || curl -LsSf https://astral.sh/uv/install.sh | sh; "$(command -v uv || echo "$HOME/.local/bin/uv")" tool install --python 3.12 kokoro-tts',
    },
    // The model files come with the skill, so a second tap gets them again when a download failed.
    skill: {
      sh: `mkdir -p '${KOKORO}' && for f in kokoro-v1.0.onnx voices-v1.0.bin; do [ -s '${KOKORO}'/$f ] || { curl -fsSL ${KOKORO_FILES}/$f -o '${KOKORO}'/$f.part && mv '${KOKORO}'/$f.part '${KOKORO}'/$f; } || exit 1; done`,
    },
    text: (KOKORO_MD as unknown as string).replaceAll("{kokoro}", KOKORO),
  },
  {
    id: "whisper",
    name: "Whisper",
    about: "Turns your speech into text on this computer, also for the phone",
    url: "https://github.com/ggml-org/whisper.cpp",
    bins: ["whisper-cli"],
    models: MODELS,
    skills: [],
    install: {
      sh: `command -v whisper-cli >/dev/null || { command -v brew >/dev/null || { echo 'Whisper needs Homebrew, or whisper-cli of whisper.cpp' >&2; exit 1; }; brew install whisper-cpp; } && { ${MODELS.map((m) => `[ -s '${m}' ]`).join(" || ")} || { mkdir -p '${dirname(MODELS[0])}' && curl -fsSL ${WHISPER_MODEL} -o '${MODELS[0]}.part' && mv '${MODELS[0]}.part' '${MODELS[0]}'; }; }`,
    },
  },
  {
    id: "the-mind",
    name: "The Mind",
    about: "A second brain that agents keep for you: notes, sources and to-dos",
    url: "https://github.com/heyyonder/the-mind",
    bins: [],
    marker: join(MIND, "MIND.md"),
    project: true,
    skills: [],
    install: {
      sh: `[ -e '${MIND}' ] && { echo 'There is a folder at ${MIND} already' >&2; exit 1; }; t=$(mktemp -d) && curl -fsSL ${MIND_ZIP}.tar.gz | tar -xz -C "$t" && mv "$t/the-mind-main" '${MIND}' && (git -C '${MIND}' init -q 2>/dev/null || true)`,
      win: `if (Test-Path '${MIND}') { throw 'There is a folder at ${MIND} already' }; $t = Join-Path $env:TEMP "the-mind-$(Get-Random)"; iwr ${MIND_ZIP}.zip -OutFile "$t.zip"; Expand-Archive -Force "$t.zip" $t; Move-Item "$t\\the-mind-main" '${MIND}'; git -C '${MIND}' init -q`,
    },
  },
  {
    id: "pipecat",
    name: "Pipecat",
    about: "Voice calls with speech on this computer: Parakeet hears, Kokoro speaks",
    url: "https://github.com/heyyonder/pipecat-yonder",
    bins: [],
    marker: () => join(PLUGINS, "pipecat", "voice.json"),
    skills: [],
    update: true,
    install: {
      sh: `d="$YONDER_PLUGINS/pipecat"; [ -e "$d" ] && { echo "There is a folder at $d already" >&2; exit 1; }; command -v uv >/dev/null || curl -LsSf https://astral.sh/uv/install.sh | sh; t=$(mktemp -d) && curl -fsSL ${PIPECAT_ZIP} | tar -xz -C "$t" && mkdir -p "$YONDER_PLUGINS" && mv "$t/pipecat-yonder-main" "$d" && "$(command -v uv || echo "$HOME/.local/bin/uv")" sync --frozen --project "$d"`,
    },
  },
];

const shown = () => TOOLS.filter((t) => !WINDOWS || t.install.win);
const markerOf = (t: Tool) => (typeof t.marker === "function" ? t.marker() : t.marker);
const path = (t: Tool) =>
  t.marker ? (existsSync(markerOf(t)!) ? dirname(markerOf(t)!) : undefined) : t.models && !t.models.some((m) => existsSync(m)) ? undefined : t.bins.map(locate).find(Boolean);
const skilled = (t: Tool) =>
  !t.skills.length || t.skills.some((s) => existsSync(join(PLUGINS, t.id, "skills", s, "SKILL.md")) || existsSync(join(HOME, ".claude/skills", s, "SKILL.md")));

// The manifest of the plugin of a tool, which makes its folder a Claude Code plugin.
const manifest = (plugins: string, id: string) => {
  mkdirSync(join(plugins, id, ".claude-plugin"), { recursive: true });
  const about = TOOLS.find((t) => t.id === id)!.about;
  writeFileSync(join(plugins, id, ".claude-plugin/plugin.json"), `${JSON.stringify({ name: id, version: "1.0.0", description: about }, null, 2)}\n`);
};

// Moves the skills that an older bridge put into the folders of Claude Code into the plugin of their tool. It moves
// only a skill that Yonder wrote: a real folder that holds only SKILL.md, and the skills of The Mind. A skill that is
// in the plugin already stays as it is.
export function adoptTools(plugins: string, home = HOME) {
  const move = (from: string, to: string) => (mkdirSync(dirname(to), { recursive: true }), cpSync(from, to, { recursive: true }), rmSync(from, { recursive: true, force: true }));
  try {
    for (const t of TOOLS.filter((x) => x.skills.length)) {
      const old = join(home, ".claude/skills", t.id);
      const to = join(plugins, t.id, "skills", t.id);
      if (existsSync(to) || !lstatSync(old, { throwIfNoEntry: false })?.isDirectory() || readdirSync(old).join() !== "SKILL.md") continue;
      move(old, to);
      manifest(plugins, t.id);
    }
    const mind = join(home, "mind");
    const to = join(plugins, "the-mind/skills");
    if (!existsSync(to) && lstatSync(join(mind, ".claude/skills"), { throwIfNoEntry: false })?.isDirectory()) {
      move(join(mind, ".claude/skills"), to);
      manifest(plugins, "the-mind");
      // A skill of the plugin also runs in other folders, so each one names the folder of The Mind.
      for (const d of readdirSync(to)) {
        const file = join(to, d, "SKILL.md");
        const text = existsSync(file) ? readFileSync(file, "utf8") : "";
        if (text && !text.includes(mind))
          writeFileSync(file, text.replace(/^(---\n[\s\S]*?\n---\n)?/, (head) => `${head}\nThe Mind is the folder ${mind}. Each path in this skill is in that folder, so work there.\n`));
      }
    }
  } catch (e) {
    console.error(`The skills of the tools were not moved: ${(e as Error).message}`);
  }
}

// The folder of the plugins. `move` is false for a check bridge, which leaves the folders of the user as they are.
let MOVE = false;
export function hostTools(plugins: string, move: boolean) {
  PLUGINS = plugins;
  MOVE = move;
  if (move) adoptTools(plugins);
}

// The install that runs now, and the last error of each tool.
const busy = new Set<string>();
const errors: Record<string, string> = {};

const json = (file: string): Record<string, unknown> => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return {};
  }
};
const word = (v: unknown) => (typeof v === "string" && v ? v : undefined);
// A link to a folder counts, as for a person who builds a plugin in another place. Remove then deletes only the link.
const folder = (id: string) => /^[a-z0-9][a-z0-9-]*$/.test(id) && !!statSync(join(PLUGINS, id), { throwIfNoEntry: false })?.isDirectory();
// A git checkout updates with git, and the bridge does not replace it.
const canUpdate = (id: string) => !!shown().find((t) => t.id === id)?.update && folder(id) && !existsSync(join(PLUGINS, id, ".git"));
// The skills of The Mind have no install that gets them again, so they have no Remove.
const canRemove = (id: string) => folder(id) && !TOOLS.find((t) => t.id === id)?.project;

// The rows of Settings › Plugins: the tools of the list, and each other folder of the plugins, which a person put there
// by hand. `folder` tells the version, the voice and the number of the skills of a plugin that has a folder.
export const toolsInfo = () => {
  const page = (id: string) => {
    if (!folder(id)) return undefined;
    const dir = join(PLUGINS, id);
    const skills = existsSync(join(dir, "skills")) ? readdirSync(join(dir, "skills")).filter((s) => existsSync(join(dir, "skills", s, "SKILL.md"))).length : 0;
    return { version: word(json(join(dir, ".claude-plugin/plugin.json")).version), voice: existsSync(join(dir, "voice.json")), skills, update: canUpdate(id), remove: canRemove(id) };
  };
  const tools = shown().map((t) => ({ id: t.id, name: t.name, about: t.about, url: t.url, path: path(t), skill: skilled(t), busy: busy.has(t.id), error: errors[t.id], folder: page(t.id) }));
  const own = (existsSync(PLUGINS) ? readdirSync(PLUGINS) : []).filter((id) => folder(id) && !TOOLS.some((t) => t.id === id)).map((id) => {
    const dir = join(PLUGINS, id);
    const manifest = json(join(dir, ".claude-plugin/plugin.json"));
    return { id, name: word(json(join(dir, "voice.json")).name) ?? word(manifest.name) ?? id, about: (word(manifest.description) ?? "").replace(/\.$/, ""), url: "", path: dir, skill: true, busy: false, error: undefined as string | undefined, folder: page(id) };
  });
  // The plugins that are installed come first.
  return [...tools, ...own].sort((a, b) => Number(!!b.folder) - Number(!!a.folder));
};

// Update: the newest version of a plugin. The folder before it stays one time in plugins-old/, because a person can
// change a file of a plugin, such as bot.py of Pipecat. The values of its settings are not in the folder, so they stay.
export function updateTool(id: string, env: Record<string, string | undefined>) {
  if (!canUpdate(id) || busy.has(id)) return;
  const dir = join(PLUGINS, id);
  const old = join(dirname(PLUGINS), "plugins-old", id);
  rmSync(old, { recursive: true, force: true });
  mkdirSync(dirname(old), { recursive: true });
  renameSync(dir, old);
  // An install that made no folder puts the folder back.
  installTool(id, env, undefined, () => !existsSync(dir) && renameSync(old, dir));
}

// Remove: only the folder of the plugin in the plugins of Yonder. It never deletes a folder of the user such as The
// Mind, a CLI or a model file. `forget` removes the values of its settings first (bridge/plugin-settings.ts).
export function removeTool(id: string, forget: () => void) {
  if (!canRemove(id) || busy.has(id)) return;
  forget();
  rmSync(join(PLUGINS, id), { recursive: true, force: true });
  delete errors[id];
}

// Installs the tool and its skill, or only the skill when the tool is there. It runs in the background, so that it also
// works on a computer with no screen, and the Settings ask again until `busy` ends. `added` gets the folder of a tool that
// is a folder, so that it becomes a project.
export function installTool(id: string, env: Record<string, string | undefined>, added?: (folder: string) => void, failed?: () => void) {
  const t = shown().find((x) => x.id === id);
  if (!t || busy.has(id)) return;
  const skill = t.skill ?? { sh: "true", win: "$null" };
  const cmd = path(t) ? skill : { sh: `${t.install.sh} && ${skill.sh}`, win: t.install.win && skill.win && `${t.install.win}; ${skill.win}` };
  const argv = WINDOWS ? ["powershell", "-NoProfile", "-Command", cmd.win!] : ["/bin/sh", "-c", cmd.sh];
  busy.add(id);
  delete errors[id];
  const run = Bun.spawn(argv, { cwd: HOME, env: { ...env, YONDER_PLUGINS: PLUGINS }, stdout: "pipe", stderr: "pipe", timeout: 300_000 });
  void Promise.all([new Response(run.stdout).text(), new Response(run.stderr).text(), run.exited]).then(([out, err, code]) => {
    if (code === 0)
      try {
        if (t.text) mkdirSync(join(PLUGINS, id, "skills", id), { recursive: true }), writeFileSync(join(PLUGINS, id, "skills", id, "SKILL.md"), t.text);
        if (t.skills.length) manifest(PLUGINS, id);
        // The template of The Mind has its skills in its own folder.
        if (t.project && MOVE) adoptTools(PLUGINS);
      } catch (e) {
        err = (e as Error).message;
      }
    if (code !== 0 || !path(t) || !skilled(t)) {
      failed?.();
      errors[id] = (err.trim() || out.trim()).split("\n").pop()?.slice(-200) || `Exit ${code}`;
    } else if (t.project) added?.(path(t)!);
    busy.delete(id);
  });
}
