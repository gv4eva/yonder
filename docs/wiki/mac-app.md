# Mac app

Tauri wraps a React web app with Base UI. The phone app shows the same front end. The code: `src/App.tsx`,
`src/Settings.tsx`, `src/app.css`, `src/Setup.tsx`, `src-tauri/src/main.rs`, `src-tauri/owner.m`.

## The window

- **The close button only hides the window.** The bridge, the menu bar icon, the keys and "Hey Yonder" must keep
  running. Only ⌘Q quits.
- **The menu has no Close Window item.** `main.rs` removes it. The close key (`closeKey`) closes the open agent, never
  the window.
- **The page itself does not scroll on the Mac.** Else a second scroll bar shows next to the scroll bar of the chat.
- **Reload (⌘⇧R) runs in Rust, not in the page.** `main.rs` calls `reload` of the window, so the key also works when
  a bug stops the screen. ⌘R stays Rename agent.
- **The app gives back and forward itself.** The web view has no mouse buttons 3 and 4, no ⌘[ and ⌘], and no
  navigation swipe. The driver app of some mice sends that swipe for its back button, so `yonder_watch_swipes` in
  `src-tauri/owner.m` reads it. A swipe with two fingers is a scroll.
- **A link has no `target="_blank"`.** It does nothing in the window of Tauri, so `open_link` of the bridge opens the
  link. On the phone, the capabilities allow the browser inside Yonder only for yonder.so.
- **Each tap, click and open changes the screen at once** (`CLAUDE.md`, `pending`). Face lock, pairing, sign-in and
  the tunnel switch wait, because each needs a yes or a check first.

## The limits of WebKit and Base UI

- **A font-size transition on the call button stops its height transition.** So the text is in a `span` with its own
  transition.
- **The chat renders 400 ms after a conversation opens** (`shrunk`), and then only when its turns change. A render
  blocks the main thread for 100 to 230 ms, and the height of the call button jumps.
- **`html[data-keys]` shows the focus ring.** The WebKit of macOS can skip `:focus-visible` on a focus by a key.
- **`fitField` sets the width of the name field and the Find field.** WebKit makes a field 1 or 2 px narrower than
  its text, and cuts the first letter: "Wireframe" shows as "Nireframe".
- **A video needs `#t=0.1` and Range headers.** WebKit draws no frame with `preload="metadata"`, and it plays a video
  only with ranges (`/media`).
- **A closed video in the viewer drops its file (`Player`).** WebKit keeps a removed video while a script holds it.
  When its media process restarts, as after the display sleeps, WebKit loads each video again, and `autoPlay` started
  the closed ones. Two hidden copies of one video played at once, with no control to stop them.
- **The pinch of two fingers reads the touch events.** The pointer events zoom in Chrome but not on the iPhone. The
  "Phone pinch" trace in `call.log` stays until the pinch works on the iPhone.
- **Only a mouse shows the hover fill** (`@media (hover: hover)`). A touch screen keeps `:hover` on the touched row.
- **The text of the prompt box stays 16 px on the phone.** Else iOS zooms the page.
- **The iPhone puts a real switch of iOS over each switch** (`NativeToggle.swift`, `data-toggle`). The `switch`
  checkbox of WebKit keeps its knob white under the finger. Headless Chrome shows no native switch of iOS.
- **Android has no share sheet in its web view.** The save button of the viewer does nothing there.
- **The old tab panel goes at once** (`.panel[inert]`). Base UI keeps it until its animations end, and then both
  panels show at half height.
- **Only `.attach-sheet` counts as a sheet for the keys** (`topLayer`). Other dialogs must not take the keys of a page.
- **The last menu of the New agent view shrinks with `:last-of-type`, not `:last-child`.** Base UI puts a hidden input
  after the button of each select.

## The first run

- **The setup asks no question that the computer can answer.** It shows only the steps that are not done. The phone
  asks for the microphone, the photos and the location at their first use.
- **A screen before a system alert has one button, Continue, and no Skip.** This is a rule of Apple (HIG, "Accessing
  private data"). The camera alert gives its own reason, so no screen comes before it.
- **A call from CarPlay or the Apple Watch cannot show the microphone alert.** The user allows the microphone at the
  first call or dictation on the phone.
- **The computer does not wait for the phone.** A phone app from before this setup opens no setup after its pairing.
  The device that is second leaves out the Agent and the Look steps (`onboarded`).
- **`moveTo.mac` starts the setup after `movePhone`.** The request of the setup needs the link of the phone. Before,
  the setup opened only at the next start of the app.
- **The bridge sets `onboarded` at each start when `phone.json` or agents exist.** So existing users see no setup.
- **On Android, the scanner stops itself on the back button** (`src/Pair.tsx`). The back handler of `src/App.tsx` does
  nothing then, else it also sent the app to the back.
- **The Look step is the demo with the look card** ([playground](playground.md)). The card shows the built-in looks of
  the app, not the Marketplace list, because the demo has no bridge and a built-in look shows at once with no network.
- **The guide of "Customize Yonder" is a file** (`bridge/setup-guide.md`, `GET /setup-guide`), not a skill of Claude
  Code. It must work in each CLI. `typed` in `bridge/main.ts` takes the `<guide>` block out of the bubble of the user.

## The demo

- **The demo is the playground ([playground](playground.md)), a mode of the whole page.** The list of a real computer
  shows only the offer "Try the demo", never sample rows. So the poll, the actions and the voice read only the real
  agents. The first real task ends the offer (`demoDone`).

## The lists

- **A new step, result or status does not move a row.** Else the rows change places all the time.
- **A row keeps the key of its first ID** (`keyOf`). A new agent gets its session ID later. Else the row grows in
  again, and the list jumps.
- **There is no Review tab.** An agent on the Done tab can still need a push, so the line on its row says the next step.
- **`tabOf` is in `src/App.tsx` and in `bridge/main.ts`.** Keep them the same, so the groups of Grok are the tabs.
- **`get_screen` gives the count of each tab.** Else Grok counts the lines of the list, and gives a wrong count.
- **The search of the settings is local** (`find` in `src/find.ts`), with no call to Clef: the settings have about 40
  rows. Add each new row to `INDEX` in `src/Settings.tsx`, or the search does not find it.
- **A new Claude model needs no release of Yonder.** Each 10 minutes and at its start, the bridge reads the binary of Claude
  Code, which updates itself, and moves `LATEST` in `bridge/main.ts` to the newest model of each family whose id and
  name both are there (`newestModels` in `bridge/runtimes/claude.ts`). `/clis` sends `LATEST`, and `MODELS` in
  `src/App.tsx` takes the names from it. A test prompt keeps out only a model that Claude Code refuses ("There's an
  issue with the selected model"). Another error, such as an expired login, does not keep it out. The ids in `LATEST`
  are only the floor. `state.json` keeps the models that the bridge found (`latest`), else each restart shows the floor
  until the next read of the binary. A new family needs a new alias in both.

## A new agent

- **A CLI that is not on the computer is not offered.** Claude Code answers `on: true` in `/clis` even when it is not
  installed, because `cliOn` also picks the default CLI of the bridge (`fine`). So the New agent view, the profile menu
  of an agent and the Default profile row of the Settings ask for `path` too: the binary of the CLI, or the program of a
  profile (`runnable` in `src/App.tsx`), and a menu keeps the value it has. A default that cannot run gives the New agent
  view the first CLI that can run, and the start names that CLI, so the bridge does not use the default. Settings ›
  Agents still lists Claude Code, for its install and its sign-in.
- **The chat of a new agent opens after the send** (Open new agents, on by default). The user wants to stay with the
  agent that got the message, and goes back with the back button. It opens on the poll 300 ms after the send, with the
  short ID `new…`, and follows the new ID by the number of the agent, because the other CLIs give no `startId`. A
  user who opened something else in the meantime stays there. A start that ends after 10 seconds with no row seen
  opens nothing, because some CLIs end the start only with the first turn. A new agent of another computer does not
  open yet.
- **Clef has 10 seconds for the pick of the project** (`START_CLEF`). The pick takes 2.6 to 8.6 seconds. With a shorter
  limit most picks time out, and the task starts in the busiest project.
- **A task that names no project stays in the project of the user, when Clef picks a quiet project.** Else Clef sends a
  task about dictation in Yonder to a dictation app.
- **When Clef fails, only the names of the latest projects count.** Names such as "app" and "phone" are plain words.
- **The titles run on the account of the user.** `titleOf` asks Haiku through a hidden `claude -p`.
- **An agent of Hermes gets its title from Hermes, with no model call** (`titleIn` in `bridge/runtimes/hermes.ts`). The
  bridge reads the title of the session in the state database of Hermes, which Hermes writes by itself: first a quick one
  from the first message, then a better one from a small model. Its `ask` with `-z` stays for the name of a task about a
  pull request (`prName`), which no CLI titles: `-z` allows each tool with no question, so the run gets only the toolset
  `todo`: no file, no shell, no network.
- **A title takes the place of the first words of the task only.** A name that the user typed, or renamed, stays, and the
  bridge reads the title of Hermes a few times in the first minute, because the better one comes seconds after the turn
  starts.
- **The summaries, the briefs and `review_workers` stay on Haiku for each CLI.** They run on each answer, and a key of
  Hermes can pay for each token.
- **`titleOf` refuses an answer with braces.** A small local model can write a tool call as JSON.
- **GitHub does not run `bun run check-clis`.** Run it by hand after a change to the titles or the setup guide.

## The conversation

- **The bridge gives the full input and result of a tool call only on a tap** (`/tool`). The app reads the conversation
  every 3 seconds, and each `/tool` call reads the whole transcript. So Verbose opens no full result by itself.
- **`/memory`, `/login` and `/logout` open the session in the terminal** (the Terminal setting, Ghostty by default).
  Each opens a dialog on the screen of Claude Code, and the agent waits. In `claude -p`, `/login` says "isn't
  available". Each other built-in command with a dialog shows in a card of the app ([workers](workers.md), "A panel
  of Claude Code").
- **The bridge sets an interrupted agent to waiting.** Claude Code can list it as working with an idle process for good.
- **"No response requested." is a line of Claude Code, not of the agent.** It comes when the safety classifier of
  Anthropic stops a reply, or when a turn ends with no text. The bridge replaces or hides it (`unstopped`, `visible`),
  and `SPOKEN` tells the agent not to name it. After a classifier stop, a new message does not help.
- **Claude Code saves no thinking text for most sessions.** Then no "Thinking" row shows.
- **The bridge writes "ultra think" as "ultrathink"** (`withContext`). Speech to text can split the word, and Claude
  Code tests `/\bultrathink\b/i` on each prompt.
- **The token count of a call is an estimate.** xAI sends no token counts in `response.done`. The app divides the
  characters by 4, and audio tokens and the tool schemas do not count.

## Media and files

- **`/media` serves only the files that a conversation shows.** Each file gets a `sandbox` policy, because an SVG that
  opens as an address runs on the origin of the bridge.
- **`/save` opens only a PDF.** `open` also starts an app or a script.
- **A URL saves through the bridge.** A server can give no CORS headers.
- **A picture opens in the viewer of the page, not in Quick Look.** Quick Look has no swipe to close.
- **"Show in Finder" shows only for a file of this computer, on a computer.** The phone has no Finder, and a file of
  another computer has no path here. A picture and a video have it in the viewer; a sound and a PDF have no viewer, so
  their button sits after them in the chat.

## Icons and fonts

- **iOS rounds the corners of an icon, and macOS does not.** So the Mac icon follows the macOS icon grid, and the PNGs
  of the iPhone icon are full squares with no alpha channel. `bunx tauri icon` adds one, so remove it after each run.
- **`ios/icons/icon.png` must be RGBA.** Else `tauri::generate_context!` stops the build with "icon ... is not RGBA",
  and the phone keeps the old icon.
- **Line icons replace the text symbols** (`src/icons.tsx`). iOS showed some symbols as color emoji.
- **The empty state pictures go into the JS as SVG text** (`?raw`), inline in the page. The phone gets only the JS
  and the CSS of a new front end, and the CSS must color their paths.
- **Windows, Android and Linux get Inter, not SF Pro.** Apple allows SF Pro only on its own systems.
