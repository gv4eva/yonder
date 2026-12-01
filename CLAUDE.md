# Yonder

These are the rules for work on the code of Yonder. What Yonder does is in the
[README](README.md). How each part works is in [the guide](docs/guide.md).
All the docs are in [docs/README.md](docs/README.md).

## Layout

- `src/`: the screen, one React app for the Mac, the phones, Linux and Windows.
- `bridge/`: the bridge, the MCP server at `http://127.0.0.1:7787/mcp` that
  starts the agents.
- `src-tauri/`, `ios/`, `android/`, `omarchy/`, `windows/`: the thin native shells.
- `relay/`, `updates/`: the relay and the update server.
- `themes/`, `plugins/`: the built-in themes and Yonder's own plugin.
- `docs/`: the docs, and the wiki in `docs/wiki/`.

Each folder in more detail: [A map of the repository](docs/guide.md#a-map-of-the-repository).

## Run and check

- Run `bun install`, then `bun run bridge` and `bun tauri dev`. Each one
  loads each change again.
- Before a pull request, run `bun run check`, `bun run build` and
  `bun run check-bridge`. For a change to the bridge, also call one of its
  tools with `curl`.
- A pull request for a change that you can see on a screen has a screenshot
  or a recording in its description, before and after, for the review.
- Do not run `bun run test` unless the user asks for it. It starts six
  real agents, and each one uses credits.
- A check or a script for pictures starts Chrome for Testing (`CHROME` in
  `bridge/test-chrome.ts`) and stops it with `closeChrome`. Google Chrome
  leaves a copy of its app in the temp folder after each kill.
- A fake phone uses a test bridge and its own config folder, as
  `bridge/themes-e2e.ts` does. Never point it at the bridge of the user on
  port 7787: it syncs `phone.json`, so its test settings reach the real phone.

All the commands are in [Develop](docs/guide.md#develop). The setup of each
platform is in [docs/setup](docs/setup/README.md).

## Code rules

- Each tap, click and open changes the screen at once, and then calls the
  bridge. For agents, use `act` with a patch (`pending` in `src/App.tsx`).
  For other data, set the state first, and load the true value again when
  the call fails. Only a step that needs a yes or a check can wait, such as
  Face lock, pairing or sign-in.
- Use the same controls everywhere:
  - An icon button on the phone is a glass circle of 44 px (`.glass-plus` or
    `.icon`) with `data-native`, `data-icon` and `data-glyph`. On iOS 26 it
    then gets a native twin (`src/chrome.ts`).
  - An on and off setting is `OnOff`, a choice of more than two is a
    segmented control, and a dropdown is `Dropdown` (`src/Settings.tsx`).
    A native button with `data-menu` opens a native menu. Elsewhere a menu
    is `.menu`.
  - An approval or a picker is a card from the bottom (`Approval` and
    `Picker` in `src/Canvas.tsx`). Never make a modal dialog in the middle
    of the screen.
- A comment and a commit message tell what and why, and the wiki tells
  why. They never tell who asked or when, because git keeps that.
- Keep the `shortcut:` comments. Each one marks a known limit.
- Write the docs in plain, short sentences: one instruction in one
  sentence, in the active voice.

## The wiki

[`docs/wiki/`](docs/wiki/index.md) holds the decisions and the limits of
each part: why the code is as it is, and what does not work. The code tells
what Yonder does, so the wiki does not tell it again.

- Before you change a part, read its wiki file. Do not undo a decision
  there without a reason.
- When a change makes a decision, finds a limit or removes one, update the
  wiki file in the same commit, with the reason.
- Do not describe the code in the wiki. When a change adds or changes what
  a user sees or does, update the user page in `docs/`
  ([Update the docs](CONTRIBUTING.md#update-the-docs)).
- A new part needs a line in `docs/wiki/index.md`.

## Tools for Apple and Tauri work

- `sosumi` (MCP) gives Apple's documentation as text. Read the API there
  before you write SwiftUI or UIKit code, because iOS 26 can be newer than
  what you know.
- `xcodebuild` (XcodeBuildMCP) runs the phone app in the simulator. Only
  its screenshots show the native SwiftUI parts.
- `tauri` (MCP) reads the page, the logs and the IPC calls of
  `bun tauri dev`. It does not reach the installed app or the iPhone app.
- The `native-ios` skill lists the native parts of the iPhone app and how
  to add one.

## Commits

- Other agents can work in this folder at the same time. Stage only your
  own files or hunks, never `git add -A`.
- A contributor follows [CONTRIBUTING.md](CONTRIBUTING.md). The maintainers
  keep their release rules in a `CLAUDE.md` outside this repository.

## Before a push

This repository is public. Before each push, read the diff and the commit
messages (`git log -p origin/dev..`) for private data, and remove it:

- home paths such as `/Users/<name>/`; use `~` or a relative path
- emails, except the public ones such as `hello@yonder.so`
- IP addresses and host names of servers and computers
- keys, tokens, passwords and account numbers or IDs
- personal notes, quotes of conversations and the names of private projects

The maintainers' pre-push hook runs gitleaks and a check for private data,
and GitHub secret scanning blocks known key formats. Neither can know each
private note, so the check above is still yours. Skip the hook check only
when a person has read its hits and agrees.
