# Set up Yonder on macOS

Yonder runs on macOS 26 or later, on Macs with Apple silicon and Intel.

## Install the app

1. Install at least one coding CLI, such as Claude Code, and sign in to it
   once.
2. Download [Yonder.dmg](https://download.yonder.so/Yonder.dmg).
3. Drag Yonder to the Applications folder, and open it.
4. Pair your phone: click **Pair phone** on the first screen, and scan
   the QR code with the phone app. To pair later, open **Settings ›
   Pair a phone**.
5. Follow the first run, on the phone or on the Mac. It finds your CLI
   and lets you pick a look. Your list then proposes a first task,
   **Customize Yonder**. Start it, and the agent sets up the rest with
   you: the look, the workspaces and the settings.

When Yonder starts outside the Applications folders, it asks "Move
Yonder to Applications?". Click **Move to Applications**: only there can
Yonder update itself.

The Mac app downloads each update by itself. It installs the update only
after a click on **Update available**. The click installs the newest
version at that moment, so one click is enough. The app installs only an
update that the release key of Yonder signs.

To stay on one build, type its number in **Settings › General › Build**,
such as 1390. Yonder then installs that build, also an older one, and
keeps it. A number with no Mac release changes nothing. Clear the field
to get each new build again.

## Permissions

macOS asks for these permissions:

- **Input Monitoring**, for the keys, such as right ⌘ for the notch. Turn
  on Yonder in **System Settings › Privacy & Security › Input
  Monitoring**, then quit Yonder and open it again. If the key does
  nothing, read `~/.config/yonder/app.log`. It says "listening for the
  keys" when the keys work.
- **Microphone**, at the first dictation.
- **Screen & System Audio Recording**, at the first click on the record
  button of the prompt box.
- **Accessibility**, when you choose a key for **Voice note** in
  **Settings › Keys**. The voice note is off by default. It listens in
  each app, and a second tap pastes your words where you were.
- **Full Disk Access** is optional. When a Claude Code agent cannot read
  a protected folder, add `~/.local/share/claude/ClaudeCode.app` in
  **System Settings › Privacy & Security › Full Disk Access**.

An attached or recorded video needs `ffmpeg` and `whisper-cli` for its
frames and its words: `brew install ffmpeg whisper-cpp`.

**Settings › Voice › Pause music** pauses the music of other apps while
Yonder uses the microphone. It needs `media-control` from Homebrew.

## Let an agent do the setup

Give this to an agent in a terminal, in any CLI:

```
Set up Yonder for me. First read the guide with
`curl -s http://127.0.0.1:7787/setup-guide`. Then follow it step by step.
```

## Build from the source

1. Install [Bun](https://bun.sh) and [Rust](https://rustup.rs).
2. Clone the repository, and install the packages: `bun install`.
3. Change the signing identity in `bundle.macOS.signingIdentity` of
   `src-tauri/tauri.conf.json` to your own certificate. A stable
   certificate keeps the macOS permissions after each rebuild.
4. Build and install the app: `bun run install-app`. This quits Yonder,
   moves the new build to `/Applications`, and opens it.

For voice calls, set up a [voice module](../voice/README.md).

For the development commands, read [CONTRIBUTING.md](../../CONTRIBUTING.md).
