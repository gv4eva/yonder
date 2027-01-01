---
name: yonder-screens
description: Build or change a theme of the Yonder app on the phone and the Mac - a style (the colors, the accent, the font, the light and dark look, the words, the tabs) or an own screen (a whole own front end, in plain HTML or in React with Base UI) in ~/.config/yonder/themes/<name>/. Use when a task names a Yonder theme, screen, style, layout or skin, when the working folder is under ~/.config/yonder/themes/ (or its old link ui/), or when the customize tool of Yonder sent the task. Covers the folder, theme.json, the window.yonder API, the theme tokens, the React starter, the parts that each own screen must have, the check, the preview, the sync, Publish to the Marketplace, the rollback, fork and rename.
---

# Yonder themes

Yonder hosts this skill for the agents of each CLI. The source is
`bridge/skills/yonder-screens/` in the Yonder repository, and the bridge
also serves it at `$YONDER_BRIDGE/ui?guide` (`http://127.0.0.1:7787` when
`YONDER_BRIDGE` is not set).

A **theme** is the look of the Yonder app on the phone and the Mac. The
app is a skeleton: the link to the computer, the voice call, the native
parts and the phone abilities. A theme sits on top of it. This skill
calls the same thing a theme everywhere. Old names in the code and the
tools are "screen", "look" and "ui": they mean a theme.

## Pick one of three ways

| The user wants | Make | Read |
|---|---|---|
| Other colors, a font, corners, words or tabs | A **style**: only `theme.json` with values for the default screen. It cannot break the app. | [references/style.md](references/style.md) |
| Another layout, in a few files | An **own screen** in plain HTML: `theme.json` with `"kind": "screen"`, and `index.html`. | [references/api.md](references/api.md), [references/patterns.md](references/patterns.md) |
| Another layout, with components | An **own screen** in React with Base UI: start from the React starter (below), and the computer builds it. | The same, and "The React starter" below |

Start with a style when you are not sure. An own screen replaces the
whole screen, in a sandboxed frame, and reaches the app only through the
API `window.yonder`. It gets no native control of iOS, so it draws each
control itself.

## What a theme can change

| Part | Style | Own screen |
|---|---|---|
| Colors of light and dark, accent, font, corners, density, glass | Yes (`look` in theme.json) | Yes, in its own CSS, with the variables of the theme |
| Words of the screen and the tabs (`copy`, `tabs`) | Yes | Yes |
| The layout: what shows where, new views, own components | No | Yes |
| The talk layout (`talk`) | Yes | Its own call button |
| Tools of Yonder and phone abilities (`tools`, `abilities`) | No | Only the ones that theme.json names. The user says yes to each phone ability. |
| Network, a CDN, a font from the web | No | No: the page has no network. Bundle each file. |

## The folder

Each theme of the user is a folder: `~/.config/yonder/themes/<name>/`. The
name has `a` to `z`, `0` to `9` and `-`.

| File | What it is |
|---|---|
| `theme.json` | The manifest: `name`, `about`, `kind`, the values of a style, `chrome`, `tools` and `abilities`. You change it. An older folder has `screen.json`, the old name of the same file: keep it, or rename it to `theme.json`, which wins when both are there. |
| `index.html` | The page of an own screen, with its local `.js`, `.css`, pictures and fonts. You change it. |
| `package.json` | Optional. With a `build` script, the computer runs `bun run build` and takes `dist/index.html` (or the folder in `"dist"` of theme.json). The React starter has one. |
| `src/` | The source of a build, such as the React starter. You change it. |
| `source/` | Only after an import: the link to the folder of the user, or a Git clone. Change the files there. |
| `1.json`, `1.html`, `2.json` ... | The versions. The computer makes them. Never write or change them. |
| `state.json` | The notes, the bad marks and the hash of the source. The computer makes it. Never change it. |
| `build.log` | The output of the last build, and the reason that a change did not become a version. |
| `CLAUDE.md` | A short note that points to this skill. The computer writes it. |

## How a change gets to the phone

1. Change `theme.json`, `index.html` or `src/` (or the files in
   `source/`).
2. After 2 seconds with no change, the computer runs the build (when
   there is one). It puts each local script, style sheet, picture and
   font into one page. A path to the web stays as it is and shows
   nothing, because the page has no network.
3. The computer runs the check (see "The check"). It saves the page as
   the next version only when the check passes and the page changed.
4. Each phone that shows this theme gets the new version in seconds,
   over the air from the computer. No app update and no store review.

## The React starter

`customize` with `new` and `from: "react"` makes a theme folder from the
React starter. The skill folder has a copy in `starter-react/`: copy it
into a theme folder to start by hand.

- `package.json`: React, Base UI (`@base-ui/react`), Vite and
  `vite-plugin-singlefile`. The computer runs `bun install` the first
  time, then `bun run build` after each change.
- `vite.config.js`: the build to one `dist/index.html`.
- `starter-react/src/App.jsx`: each part that an own screen must have, and a `Menu` of
  Base UI on each agent. Change it, and keep those parts.
- Use any component of Base UI or your own. Import each file, picture
  and font, so the build puts it in the page. Use no dynamic `import()`.
- The classes of the kit (`y-page`, `y-row`, `y-button` ...) work in
  React too, as `className`.

## The sync and the Marketplace

- **The sync.** When the user signs in to the Yonder account on the
  computer, each theme of the user goes to the account: the theme.json,
  the built page of an own screen as a file, and the source of a theme
  with a build (`src/`, `package.json`, pictures and fonts, with no
  `node_modules` and no `dist`). Each other computer of the user gets
  it, with the source in its theme folder, so an agent there changes the
  theme from its source. Its phones get it over the air. The newest
  change wins.
- **Publish.** `marketplace` with `publish`, the theme and `repo` (its
  public repository at GitHub) sends the newest good version to the
  Yonder Marketplace: the theme.json and the built page, nothing else.
  The Yonder team checks it before the Marketplace lists it. A person
  installs a published own screen only with a tap on Install, after the
  page of the entry shows what it can do. The iPhone app lists only
  styles that are not built in.

The page must be 4 MB or less, and 1 MB or less when gzipped. A build
must give one entry script with no dynamic imports. For Vite, use
`vite-plugin-singlefile`.

## The parts that each own screen must have

The user leaves the default screen for your page. So the page must still
do the main jobs of Yonder. Do not remove one of these parts unless the
user asks for it.

1. **`yonder.ready()`**. Call it as soon as the page draws. A page that
   does not call it in 5 seconds, or that throws first, is marked bad.
2. **The tabs Tasks, Done and Closed.** Tasks has the agents with the
   status `running`. Done has `waiting`, `done` and `failed`. Closed has
   the list of `yonder.mice.closed()`. Use `yonder.word` for the word of
   the user, such as "Tasks", never a fixed word.
3. **The project switcher.** Put `<y-projects></y-projects>` of the kit
   in the top bar. It shows the project with two small arrows, and a tap
   opens all the projects over the page, as in the default screen. Show
   only the agents of `yonder.projects.current()`: the path `"*"` is All
   projects. Draw your own only when the user asks for it.
4. **The approval cards.** Show each item of `yonder.approvals.list()`
   with Allow and Deny, and answer with `yonder.approvals.answer()`. A
   agent waits until the user answers.
5. **The call.** A button that starts and ends the voice call
   (`yonder.call.*`), with the state from `yonder.call.on()`. Show it
   only when `available` of the state is not `false`: a computer has no
   calls.
6. **The light and the dark look.** Use only the CSS variables of the
   theme, or rules on `:root[data-theme="dark"]`. Never set fixed colors
   for the text and the background.
7. **Your own components.** A page gets no native control. Draw each
   control with the kit (`y-button`, `y-tabs`, `y-field` ...) or with your
   own HTML and CSS. Give each control a size of 44 px or more. The
   attach menu, the action sheets, the buttons, the pickers and the
   approval cards are yours to draw; each of their actions is a call of
   the API (`yonder.attach.*`, `yonder.mice.*`, `yonder.approvals.*`).
   Only the camera and the pickers of photos and files stay the ones of
   iOS.

On the iPhone, the default screen (`yonder`) and a style with
`"chrome": "native"` have the native controls of iOS: the glass tab bar
and buttons, the switches, the menus, the alerts and the attach sheet. A
style with `"chrome": "page"` or with no `chrome` gets the page forms of
those controls in its own look. A style with `glass: off` gets flat sheets
and boxes with a line, and `font: mono` adds the marks of a terminal (`>`
rows, `*` choices, small letters).
8. **A way back.** Keep a button that calls `yonder.settings.open()`, so
   the user can pick another screen.

The shell draws a title bar over the page of a tab, with the workspace, the
environment, the people, the usage and the Settings, and three round glass
buttons over the composer. A page that draws them itself says `"chrome": "own"`
in theme.json, or calls `yonder.chrome.set({ header: false, buttons: false })`
when it opens a chat inside itself, because the shell cannot see that chat.
The shell then hides them, and the page gets the top space. The tab bar stays.
Its tab bar needs one built-in view at least, else the title bar stays.
A style keeps the parts of the title bar that it lists in `header`.

The app keeps each page clear of the traffic lights of the Mac and of the
notch of the phone. Start the page at 0,0. Do not add space at the top,
and do not read a safe area. On the phone the page goes down under the
home bar. The CSS variable `--under` is the height of the home bar (34 px
on an iPhone with Face ID, 0 on the Mac). Put `padding-bottom:
var(--under)` on the last part of the page, such as the tab bar or the
text box. `y-page` of the kit does it for you.

## The check

Before the computer saves a version of an own screen, it opens the page
with made-up agents in headless Google Chrome, at the size of the Mac
window (1000 by 664 px) and of the phone (402 by 812 px). The version
fails when the page:

- throws an error,
- does not call `yonder.ready()` in 5 seconds, or
- cuts a text or a control at the left, the top or the right edge. A part
  in a list that scrolls or clips to the side is not cut.

The reason goes into `build.log`, and `customize` with `use` gives it
too, such as: `the control "Call" goes 24 px past the right edge at 402 by
812 px (the phone)`. Fix the page, and the next change makes the version.

To run the check yourself before you finish (with the build, and with no
new version):

```sh
curl -s -X POST "${YONDER_BRIDGE:-http://127.0.0.1:7787}/ui" -d '{"action":"check","name":"<name>"}'
```

It gives `{"ok":true}`, or `{"ok":false,"error":"..."}`. A computer with no
Google Chrome skips the check. The 5-second `ready()` check of the app
stays there.

## Preview

1. Open the screen in the playground, the whole app with made-up data
   and no agent: one agent of each state, sub-agents, the usage of the
   week, an approval after 20 seconds, schedules and the Canvas tab.
   `${YONDER_BRIDGE:-http://127.0.0.1:7787}/?playground&screen=<name>`
2. Take pictures in headless Chrome at 402 by 874 px with an iPhone user
   agent, and at 1000 by 664 px, in the light and the dark look. Add
   `--force-dark-mode` for the dark look. Look at the pictures.
3. The page alone, with a stand-in API and the same data:
   `curl -s "${YONDER_BRIDGE:-http://127.0.0.1:7787}/ui?name=<name>&try" -o try.html`
4. Show it on the phones: the `customize` tool of Yonder with `use` and
   the name.

## Rollback

- A version never changes. To go back, use an older number:
  `customize` with `use` and `my-chat@2`, or the versions in Settings ›
  Appearance.
- A page that fails on the phone is marked bad. The phone then shows the
  newest good version, else the default screen, with a toast.
- A shake of the phone asks "Undo the screen change?" for 10 minutes
  after a change.
- `customize` with `reset`, the Settings, and the quick action "Default
  screen" of the app icon go back to the default screen.

## Fork and rename

- `customize` with `fork` and a sample or a screen makes a copy that the
  user owns, such as "My Terminal", and uses it. A sample never changes,
  so `customize` with `change` forks a sample first.
- `customize` with `rename` gives a screen the new name in `words`. A
  sample becomes a screen of the user first. The folder name stays, and
  the rename makes a new version. A page can call
  `yonder.screen.rename(id, name)`. You can also change `name` in
  `theme.json`.

The `customize` actions are `list`, `use`, `reset`, `fork`, `versions`,
`new`, `import`, `change`, `rename` and `delete`. The samples are `yonder` (the
default), `dashboard`, `big`, `terminal`, `omarchy`, `playful`, `duet`,
`grok-bot`, `muse` and `dots`. The page of `dashboard` is a good start for an
own screen in plain HTML, and `new` with `from: "react"` is the start of an
own screen in React. `duet`, `grok-bot`, `muse` and `dots` give each agent a picture,
and fit the keyboard of the phone.
`bun bridge/themes-e2e.ts` in the Yonder repository checks them on the phone.

## Finish

1. Run the check, and look at the pictures in the light and the dark
   look.
2. Call the `customize` tool of Yonder with `use` and the name.
3. Tell the user that a shake of the phone, or "use the default
   screen", goes back.
