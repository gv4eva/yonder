# Projects

A project is the older word for a workspace with a folder (`workspaces.md`). This page has the decisions on the
folders, the config files in `~/.config/yonder`, and the backup. The code: `bridge/main.ts`, `bridge/backup.ts`,
`src/phone-config.ts`, `src/names.ts`, `src/Backup.tsx`.

## Folders

- **An agent never starts in the home folder** (`notHome` in `bridge/main.ts`). Claude Code trusts the home folder for
  one session at a time, so `claude --bg` refuses it: "Workspace not trusted". The bridge saves no trust for the home
  folder, because a trust also counts for each folder under it that is not a repository.
- **macOS asks once for a protected folder**, such as Desktop or iCloud Drive, and the read waits for the answer. So
  `list_folders` stops after 5 seconds and tells the phone to click Allow on the Mac.

## Config files

- **The settings are plain files** (`config.json`, `keybindings.json`, `phone.json`, `looks.json`). So the user or an agent can
  change each setting by hand, from each device: each agent runs on the computer of the bridge.
- **`hiddenComputers` stays on each device and never syncs** (`"store": "device"` in `bridge/settings/`). Else the
  Isolate switch of one phone reaches each phone, each phone tells each computer to forget the others, and
  `other_computer` finds no computer.
- **Face lock and the microphone are not in `phone.json`.** Face lock needs an unlock on the phone first. The value
  of the microphone is the ID of one device.
- **Only a phone with a pairing syncs `phone.json`.** Else a fake iPhone of a test, on the bridge of the user, writes
  its test settings into the file. The real phone then loses its theme.
- **The Mac window follows `phone.json`, and never writes the file.** So a pick on the Mac stays on the Mac, and
  `customize` with `use` also switches the Mac. The look of each phone is in `looks.json`
  ([Screens and styles](screens.md#the-look-of-a-phone)).

## The word for an agent

- **`agentName` changes only the texts for people.** The code, the tool names, the tab values, the paths, the links
  and the words in backticks keep "agent". Else a tool gets a value such as "tasks (running)", which no tool takes.
  The task, the result, a name and a path of a tool result also keep their words: a client can give them back.
- **The page draws the icon of `agentName` as a CSS mask** (`src/icons.tsx`). So a script in the SVG markup never runs.
- **Not changed:** the native CarPlay screen (`CarPlay.swift`) still says "Agents". The referral text of the Settings
  still says "agents", because it goes to other people.

## Backup

- **The setup must not get lost on the computer.** A user without a Yonder account has no copy of it on yonder.so. So
  an update, a new install and an uninstall do not touch `~/.config/yonder`.
- **A save goes through a copy and a rename** (`writeSafe` in `bridge/backup.ts`). So a crash never leaves half a file.
- **The file before each save stays as `<file>.bak`.** The bridge reads it when the file is broken. It is a hard link,
  so it costs nothing, also for a `state.json` of some MB that the bridge saves often.
- **A broken `state.json` moves to `state.json.broken-<time>`** (`readSafe`). Else it stops the bridge at each start,
  and the next save makes the broken file the `.bak`.
- **A read never moves a broken `phone.json`.** An editor can be in the middle of its save. The next save moves it.
- **A broken `config.json` stays in place**, because the user edits it by hand. The bridge does not write over it
  until it is valid again, and an import refuses for the same reason.
- **Export leaves out the agents and their chats.** The chats are in the folders of Claude Code.
- **Export without keys, the default, leaves out each key, token and pairing** (`stripKeys`, `KEY_FILES`). The `port`
  belongs to one OS user on one computer, so a copy to another computer could collide.
- **Anyone with an export with keys can use the computer.** So the switch shows a warning, and the file is 0600.
- **Without keys, an import never changes a key, a token, the port or a pairing**, also when the file holds them.
- **An import with keys writes the key files to `import-keys/` and restarts the bridge.** The new bridge puts them in
  place before it reads them (`applyPending`). Else the bridge that ran writes its old pairing over them.
- **Import the keys only to replace a computer, not beside it.** A copy of `relay.json` makes this computer the same
  computer on the relay as the computer of the export.
- **An import merges, and it copies the current files first** to `backups/before-import-<time>/`. A schedule or a
  reminder that is here already keeps its own times, so a restore never starts it twice.
