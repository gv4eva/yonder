# Omarchy

Yonder for Linux: Omarchy (Arch, Hyprland, the Quickshell bar), another Linux desktop, or a server with no screen. The
window is the page of the bridge in a Chromium browser, not a Tauri app. The code: `omarchy/install.sh`,
`omarchy/yonder`, `omarchy/yonder.service`, `omarchy/release.ts`, and `LINUX` in `bridge/main.ts`. The install steps
are in `docs/setup/linux.md`.

## Decisions

- **The bar widget has its own repository** (`heyyonder/omarchy-yonder`). `omarchy plugin add` and the plugin store
  clone a whole repository, and read `manifest.json` at its root.
- **The installer installs no agent.** The first setup must get to the QR code, also for a user who wants another
  agent, such as Hermes, first. A Ctrl+C in a login of Claude Code would end the installer before the QR code.
- **There is no npm package.** The name `yonder` on npm belongs to another package. The installer does the job of an
  npm package with no Node.
- **No call key, no `yonder call` and no right click on the widget.** A call starts only on the phone (`toggleCall` in
  `src/App.tsx`), so they started nothing. The installer removes the key that the installers before bound.
- **A call holds `systemd-inhibit --what=sleep`, not `idle`.** So the screen still locks during a call.
- **The panel rule moves the window with `monitor_w-494`.** `window_w` is not yet the width of the rule when the
  window opens.
- **The bridge adds `full: true` to `list_workers` for an old phone screen** (`oldScreen` in `bridge/main.ts`). Such a
  screen reads the answer as the full array, and each poll failed. That phone can take no newer screen until it gets a
  newer app.

## Updates and security

- **The bridge installs only an archive that the release key signed** (`bridge/signed.ts`). So the download server
  alone cannot run code on the computer. A change of the update must keep this check.
- **The first install and `yonder update` have no such check.** `curl | bash` trusts the download server.
- **A release from before the signatures has no `.sig`.** A rollback to such a version does not install.

## Limits

- **Dictation shows the words only at the end.** The bridge sends the whole sound to `voxtype transcribe` when the
  user stops (`bridge/dictate.ts`).
- **GNOME and KDE on Wayland let no app raise the window of another app.** There `yonder open` shows a notice that
  Yonder is open.
- **No bar widget and no tray icon outside Omarchy.** Omarchy 3 has no plugin commands, so it gets no widget too.
- **A browser from a snap reads no hidden folder of the home folder.** Its window profile is in
  `~/snap/<name>/common/yonder-window`.
- **Only the window on Linux takes the colors of the Omarchy theme.** The Mac and the phones keep the fixed colors of
  the Omarchy style.
- **Some texts still say "Mac" on Linux.** `forHost` in `src/front.ts` changes only the prompt and the tool
  descriptions of the voice agent.
- **The default build of Bun for x64 needs AVX2.** Some virtual servers do not have it, and the bridge stops with
  "Illegal instruction". So the release uses `bun-linux-x64-baseline`.

## Not tested

- A real Linux desktop other than Omarchy: the real `gsettings`, the browsers, the terminals and `wmctrl`. The tests
  used stand-in commands on the Mac. Omarchy 4.5.0 was tested in a VM (aarch64).
- A real update under systemd.
- On a server: a real phone that pairs, real agents, a server with no polkit, and the x64 build.
