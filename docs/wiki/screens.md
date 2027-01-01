# Screens and styles

A screen of Yonder is the default screen, a style, or an own screen. A style is a JSON file of values for the
default screen. An own screen is a page in a sandboxed frame over the default screen. The code: `src/look.ts`,
`src/OwnScreen.tsx`, `src/api.ts`, `bridge/ui.ts`, `bridge/screen-lint.ts`, `bridge/settings/`, `bridge/sync.ts`,
`themes/`. The guide for an agent that builds a screen, with the API of a page: `bridge/skills/yonder-screens/`.

## A change that the user asks for

- **A change of the look goes to the screen in use, not to the default screen (`SPOKEN` in `bridge/main.ts`).** The
  user sees the screen in use. A change of the default screen reaches a style, because a style only gives it values,
  but it never reaches an own screen. So with an own screen in use, an agent changes that page, or asks first.

## A style

- **A style is data, and the pages that it carries (`themes/<name>/theme.json`).** So it cannot break the app: a value
  that is not valid keeps its default, and a page runs in the frame of an own screen.
- **A style can carry its own pages (`pages`), so the Look list shows one entry.** Before, a page that served only one
  style was a second theme in the list. A tab names a page with `page`, and the page has the grants of the style. A page
  installed on its own stays a theme, and a tab names it with `screen`.
- **`pages` is a list of names, not of paths (`pageNames` in `bridge/ui.ts`).** The page `inbox` is `inbox.html` next to
  theme.json, or in `dist/` of a build. With a path, a theme could put any file of the computer into a page.
- **A style of the Marketplace cannot carry pages.** A page can act on the agents, so an own screen installs only after
  the person reads what it can do, and the iPhone lists none that is not built in. A style asks nothing.
- **Each page of a style goes to the account as a file, as the page of an own screen.** So the backup stays small. A
  bridge of before drops the tab of such a page and keeps the rest of the style.
- **A screen draws its own controls unless it asks for the native ones (`themedOf` in `src/look.ts`).** A style that
  sets `"chrome": "native"` keeps the tab bar, the buttons, the switches, the menus, the alerts and the attach sheet of
  iOS, so a restyle of the default screen keeps the glass of the shell. Every other style draws them itself, in its own
  look, and so does an own screen, because it covers the whole shell. The screen of Yonder is native. The camera and the
  pickers of photos and files stay the ones of iOS.
- **The screen in use loads from localStorage before the first render.** Else a native control of the default screen
  shows for a moment at the start. A screen of the user that got a new version paints from the copy of an older
  version, because the copy is kept by its id and an update changes it. Only the start does this, under the id of that
  older version: a pick, a preview and a way back load the version that they name (`bun src/look-check.ts`).
- **A style keeps the parts of the title bar that it names (`header`).** The user sees one title bar, so a style that
  draws its own top part in a page tab names the parts that stay: `workspace`, `people`, `environment`, `usage` and
  `settings`. No `header` keeps each of them, as the bar of Yonder, so a style of before changes nothing. A name that is
  not one of the five goes, and a value that is not a list keeps the bar. A phone that keeps no part draws no title bar
  over a page, and the page takes the space. The buttons of the
  Mac (a call, a new chat, a new agent) are not one of the five, because they are the ones of the shell, not of a theme.
- **With the glass off, the header of an open agent is solid.** A band of pixels under it needs the native app: the
  page cannot read the pixels under its header. A web-only band failed in the iOS 27 simulator. A copy that a scroll
  handler moves trails the text. With a scroll-driven animation, iOS WebKit drops the SVG filter of the copy.
- **Terminal has no red live color.** Its switches and primary buttons take its green accent, and red means only a
  failure. Else the switches and Connect look like errors.

## The tab bar

- **A tab is a route to a built-in view (`src/routes.ts`).** The `tabs` of a theme gives the routes: `id`, `screen`,
  `title` and `icon`. The app draws the bar, the panels, the counts, the keyboard, the swipes and the words of the voice
  from them. The views are `agents`, `completed`, `saved`, `closed`, `preview` and `search`; `DEFAULT_ROUTES` is the bar
  of the default screen, and its ids are the names of the views, so a saved view and a link open the same tab as before.
- **A theme can order, rename and hide the tabs, and show one view twice.** Each route gets its own panel and its own
  scroll. The count of a tab is the count of its view, so two tabs of one view count the same agents.
- **The bridge and the app both check the routes.** A version keeps only the routes that a phone can draw (`withRoutes`
  in `bridge/ui.ts`), because the app of another phone may be older. A tab with no view and no name of a screen goes, and
  a theme with no route left keeps `DEFAULT_ROUTES`. So a theme never leaves the phone with no bar.
- **A tab can show an own screen: a page tab (`PageTab` in `src/App.tsx`).** It is the same frame with the same gates as an
  own screen over the whole screen (`src/OwnScreen.tsx`), and the app keeps the tab bar and the title bar. A page that
  does not start shows the reason in its tab, and no version of it goes bad. Only the open tab has a frame, so 8 page tabs
  cost the memory of one, and a page starts again at each visit. A copy of a page of 200 KB or less shows at once.
- **The page of a tab can draw the chrome of the shell: the title bar and the round buttons (`chrome: "own"`, and
  `yonder.chrome.set`).** The shell draws the title bar above the page, and the round glass buttons (a call, a new chat,
  a new agent) over the composer of a conversation. A page cannot hide either, so a page that opens a chat inside itself
  shows two headers and two Settings buttons. So the page says what it draws: `"chrome": "own"` in its theme.json at the
  first paint, and `yonder.chrome.set({ header: false, buttons: false })` when it opens a chat, which the shell cannot
  see. The shell then hides them, and the tab frame takes the top space to the top inset, with no band left under the
  status bar. The tab bar stays, because it is the way back.
  A page that asks for nothing keeps the shell, as before. A page over the whole screen covers the title bar already, so
  the key is for the page of a tab. On the Mac the strip of 36 px of the traffic lights stays over the page, as under an
  own screen over the whole screen. The call, a new chat and a new agent are in the title bar there, so they go with it.
  Limits: a page of a tab that its style does not carry loads after the first paint, so the title bar shows for a moment
  until the page asks. "Reconnecting…" and "Offline" are in the title bar, so a page that draws it hides them too.
- **The user can always reach the Settings, and so the default screen, from a theme with pages.** A built-in view keeps
  the Settings button, whatever `header` says, and a bar with only pages keeps the Settings over each page, whatever the
  page asks. A theme from another person can forget its own button, Android has no shake, and the shake of the iPhone asks
  for the default screen only over an own screen. A page that fails or goes away gives the title bar back.
- **A page that never gives the thread back stops the app,** in a tab and over the whole screen, because WebKit runs a
  sandboxed frame on the thread of the app. The next start does not open a page tab that did this in its first 10 seconds
  (`pageStart`), and the quick action "Default screen" of the iPhone takes the theme away before anything of it runs.
- **`yonder.context` holds only what a page can read with its own calls (`snapshot` in `src/api.ts`).** So a new field
  needs a call with a gate first. `bun src/page-check.ts` checks it.
- **An own screen over the whole screen has no page tabs under it.** Its `tabs` do not count (`routes` in `src/look.ts`).
- **A view that a theme hides still opens** from a link, the voice and the search key, with no tab in the bar (`tabFor`).
  That open is the only one that keeps a panel with no tab in the bar: every other tab goes through `tabOfId`, which gives
  home for a view that the theme does not carry. An icon that the app does not have keeps the icon of the view.
- **Home is the first tab of the theme (`homeTab`), also when it is a page.** A tab that the theme does not carry comes
  back there: a saved tab at the next start, a close of the workspaces, and the start of a new agent. So a theme that
  drops the Agents tab keeps its own first tab, and the built-in Agents view never shows by itself.
- **The workspaces close on the Agents tab, and with a theme that has none, on the tab that they were opened from**
  (`closePanel`, `barTab`). The close, a pick in the list and a new workspace show the agents of that workspace, as the
  user picks one to work in it. With no Agents tab, the user comes back to their own tab, and to home when the list was
  open at the start. Limit: no control closes the calls, so the bar leaves them, or the back key of the Mac.
- **A theme with no Agents tab starts an agent without opening its chat.** The + shows the Agents view as a panel for the
  words of the task, and the start goes back to the tab of the New agent view. Limit: the chat of such an agent opens only
  from a link or the voice, and the next start comes back to the first tab, because the bar keeps no tab of it.
- **`projects`, `calls`, `new` and `canvas` are not tabs.** They are views of the app with no tab in the bar, so a theme
  cannot take their ids.
- **The native tab bar of iOS mirrors the routes** of a style that keeps it (`chrome: "native"`), with the names, the counts and the icons of the theme, in the order
  of the bar (`src/chrome.ts`).

## An own screen

- **An own screen runs in a sandboxed frame (`sandbox="allow-scripts"` in `src/OwnScreen.tsx`).** It has no network,
  no keys and no storage of the app. So an error in a page never breaks the call, the Settings or the shake.
- **A page reaches Yonder only through `window.yonder`.** Each call goes to the host with `postMessage`, and the host
  passes it to `yonder` of `src/api.ts`, with the gates of a page.
- **The gates:** a page uses a tool only when `tools` of its `theme.json` names it. It uses a phone ability only when
  `abilities` names it and the user says yes on the phone. A new pick of the screen asks again.
- **A page reaches a call that the named calls do not cover only through `yonder.api`.** It names each call in `calls`
  of its theme.json, and the host runs the same op, with its gates and its questions. So a new call reaches a page with
  no new build, and no page skips a gate.
- **A page gets only the pictures that belong to a chat (`ofChat` in `bridge/media.ts`).** They are the pictures that an
  agent made since it started, and the ones that the user attached. `yonder.media.get` loads only what
  `yonder.chat.get` gave to that page (`src/page-pictures.ts`). Limit: an older picture that an agent names, a web
  address, a video and a PDF stay text in a page. The default screen shows them.
- **A page changes only the settings of the phone, never a setting of the computer, such as the permission mode.**
- **A page switches the phone's computer only through `yonder.environment`.** The page has no pairings of its own
  (`src/elsewhere.ts`), so the app switches as the environment dropdown of the title bar does (`switchPairing`): a live
  call goes on, and the page of the new computer loads. A page on a computer gets an empty list, because a computer
  shows the environments as a filter and cannot switch.
  A key that is no setting of the phone (`KEYS` in `src/phone-config.ts`) fails, also a key for the data of the page: the
  settings go to the computer and to the account. An op that throws at once still answers the page with its error, else the call
  of the page waits forever and the error goes to Sentry as an error of the app.
- **A page reads the other computers of the user through `yonder.hosts` and `yonder.host`.** The list is the device's
  own: the pairings of a phone, else the computers of a Mac's bridge. So a second person's computer never shows up in
  someone else's inbox, and a computer hidden in the Show list shows nothing either. `yonder.host(name).api(path, args)`
  reaches that computer as the Mac already opens the chat of a far agent (`/peer` through the relay, `viaPeer` in
  `src/elsewhere.ts`), and a phone through its own link, because the relay lets a phone reach only `PATHS` and `/peer`
  is not one of them. The path is one of `HOST_PATHS`, which hold the agents and their chats: the link of a phone
  also reaches paths with keys and files, such as `/token` and `/media`, and no page may read them. A path of `/mcp` runs
  a tool there: a page reads `list_workers` of another computer, and names the path in `calls` and the
  tool in `tools`. Limit: a Mac's list has no computer in use, because no path of a bridge that a page may reach gives
  the name of the computer itself, so its page reads this computer with `yonder.mice`.
- **A page that shows every computer follows their rows with `yonder.hosts.on`, and the app asks each computer for
  `list_workers` while it listens.** No bridge has a stream of the changes of its agents: `/events` says only that a
  window on Linux or Windows is open, and a relay link carries neither it nor a change of a row. So a push needs a new
  stream in each bridge and in the relay, and a poll of about 3 seconds is the v1 (`watchHosts` in `src/elsewhere.ts`).
  That is the pace of the app's own list of agents, which is a poll too: 3 s on a phone and 1 s on a Mac, in `src/App.tsx`.
  Limit: a row of another computer arrives up to 3 seconds late, and each other computer gets one `list_workers` every
  3 seconds while a page listens. Each computer is asked on its own turn, so one that does not answer, such as a Mac with
  the lid closed, does not slow the others. A page that never calls `hosts.on` asks nothing, so it behaves as before, and the
  computer in use is never asked, because its rows come from `yonder.mice`.
- **The default screen uses the same API.** So a new feature reaches each front end. `bun src/api-check.ts` counts
  the direct calls left in the default screen. The count is 0, and the check fails when it rises.
- **A page is 4 MB or less, and 1 MB or less when gzipped.** The relay sends one answer in one frame of 1 MiB.
- **A version never changes (`bridge/ui.ts`).** So a rollback is only a pick of an older number.
- **`bridge/screen-lint.ts` opens a new version in headless Chrome before the bridge saves it.** A page that throws,
  does not call `yonder.ready()`, or cuts a text at an edge becomes no version. A computer with no Chrome skips it.
- **On the phone, the frame goes under the home bar, and the page gets that space as `--under`.** Else the tab bar of
  a page stops 34 px over the edge, and the glass bar of the default screen shows under it.
- **On iOS, the frame covers only the part over the keyboard, and a text field in the frame tells the app.** Else iOS
  slides the whole frame up, header and all. An update of the front end waits while the user types in the frame.
- **On the Mac, an own screen starts under the title bar of 36 px.** So no page goes under the traffic lights.
- **The sound of a dictation while the computer is offline is lost in a page.** The default prompt box keeps it.
- **The loudness of a dictation or a call reaches a page as `level` events, 15 times a second.** The page has no
  microphone of its own, so the app sends `{ mic, out }` (`src/OwnScreen.tsx`). 15 Hz is enough for the smoothing of an
  orb. It is not a `dictation` event, because the Dashboard writes each `dictation` event without an error as text.
- **A page keeps its SVG gradients and filters in one block that is always drawn, as Muse and Dots do.** Chromium
  paints no gradient or filter whose element is in a hidden part, such as the list behind a chat, so a picture in the
  chat or a sheet lost its fill.

## The safe floor: what no screen can take away

- **The app marks a page bad when it does not call `yonder.ready()` in 5 seconds, or throws first.** It goes back to
  the newest good version of the screen, else to the default screen.
- **A shake of the phone asks "Use the default screen?" on an own screen.** So an own screen that hides its way out
  still goes away. For 10 minutes after a change, the shake asks "Undo the screen change?".
- **The quick action "Default screen" of the app icon clears `ui`.** So no screen can lock the user out. An app from
  before that native build has no such action.
- **A sample shows live with the bar "Keep Terminal?", and goes back after 30 seconds with no answer.**
- **An own screen must keep the main jobs of Yonder.** The user leaves the default screen for the page. The skill
  lists the parts: the tabs, the project switcher, the approval cards, the call, and the light and dark look.

## The stores

- **The key `ui` of phone.json and looks.json, the route `/ui` and the `ui/` paths of an export keep their old names.** The phone
  apps in the stores and older bridges use them. The folder itself is `themes/` now, and `ui/` is a link to it
  (`screensRoot` in `bridge/ui.ts`), so an agent in the old path keeps working.

## The look of a phone

The code: `src/phone-config.ts`, `src/look-cloud.ts`, `src/look-sync.ts`, `bridge/looks.ts`.

- **The look belongs to the phone, not to the computer (`LOOK_KEYS`).** It is the screen, the mode, the fonts, the
  sounds, the orb and the other rows of the schema with `"store": "phone"`, without `onboarded`. Before, all the phones
  of a computer shared `phone.json`, so a pick of one person changed the phone of another person.
- **The bridge keeps one copy for each phone in `looks.json`, by the ID that the relay gives the phone.** An agent
  can then still change the look, and a new version of a screen reaches the phones that show it. The bridge gives each
  phone its own copy at the old route, `/phone-config`, so a phone app with an older screen also gets its own look.
- **The phone wins on a computer that it comes to.** So the look stays the same after a switch. Limit: an order of an
  agent to a phone that uses another computer at that time is lost.
- **A new phone starts with the look of its first computer, and is on its own from then on.** So a second phone of one
  person needs no setup.
- **A phone that asks for another look changes only itself, and an order of an agent goes to the devices of its person
  (`devicesFor`).** The bridge knows the phone of a voice command, but only the person of an agent. The main person also
  has the window of the computer. Limit: with no `people` in `config.json`, an order goes to each phone of the computer. A pick on a phone
  stays on that phone in each case.
- **`phone.json` keeps the look of the window, and what depends on the computer: `stt`, `tts`, the voice and
  `onboarded`.** A speech model is a program or a key of the computer. The window does not follow a pick on a phone,
  unless the phone and the computer use the same account.
- **The phone saves its look to the account itself, with its own sign-in.** A computer has one sign-in, so through the
  bridge the look of a second person would go to the account of the first. It is the same backup with the same merge as
  `bridge/sync.ts`, and the phone sends the other keys back as they came. The Sync switch of the computer in use also
  stops it.
- **With two people or more, only a phone of the main person gives its sign-in to the computer.** Else the settings of
  the computer go to the account of the other person.
- **A screen that the computer does not have comes from the copy on the phone, else from the account
  (`cloudScreen`).** So a person sees their own screen on the computer of another person. Limit: two people with a
  screen of the same name on one computer share that screen, because `themes/` has one folder for each name.
- **The bridge gives the version of a screen (`screenHere`).** Each computer numbers the versions in its own way.
- **A phone leaves the look of a bridge from before alone.** That bridge has one look for all of its phones, and it can
  also serve an older front end, which puts the shared look on the phone. So the phone keeps its own look in `lookOwn`,
  which an older front end does not write, and takes it back at the next computer.
- Limit: a page sends plain JSON to yonder.so, 2 MB at most. A backup with the pages of an older bridge can be larger,
  and the look of the phone then does not go up.

## Settings and sync

- **The Settings come from one schema, `bridge/settings/`.** So the user adds a setting with no new build. The
  layout of the sections is in [Settings](settings.md).
- **The sync reads only the keys with `"sync": true`, never a whole file (`bridge/sync.ts`).** So a key, a token,
  `vault.json`, `relay.json` and `.env` never sync. The server keeps the settings encrypted.
- **The paths, the CLIs, the logins, the permission mode and the Tunnel stay on each device, and never sync.**
- **The newer change wins, key by key, and a delete is a value of null.** So a deleted screen goes from the other
  devices too. The first sync of a device is a restore: the account wins.
- **The bridge syncs the settings and the screens, and each phone syncs its own look.** `sync.json` keeps the sign-in of
  the bridge with mode 600. A phone cannot sign a computer out.
- **The page of an own screen goes as a file of the account, not in the backup (`prepare` in `bridge/sync.ts`).** The
  backup names it by its sha256 (`page: { sha256, size }`), and the bridge sends the page to `/api/app/files` first. The
  bridge of another computer gets the page there and checks its sha256 before it saves the theme. So the backup stays
  small, and a theme of 4 MB syncs. A bridge of before sends the page in the backup itself, and this bridge still takes
  it. A bridge of before that gets a name in place of a page keeps the version that it has. A page that does not come
  keeps its older time in the base, so the next sync tries it again. The body of the backup goes gzipped.
- **An empty page never goes to the account, and never replaces a page that a computer has.** A version of an own screen
  that builds to 0 bytes would arrive at every computer as a blank page, which happened once: a page of 0 bytes went up,
  and the account named it with the sha256 of an empty page. So the sync reads a screen as its newest version that has a
  page (`latest` in `bridge/ui.ts`), so `prepare` sends only a page that is not empty, and a page that arrives empty keeps
  the page that this computer has (`pageHere`). Limit: a screen whose every version has an empty page goes from the
  account as a deleted screen, as one whose every version failed.
- **The source of a theme with a build goes with each version (`<n>.src.json`), and the sync carries it as one more file
  (`bundle` of the look).** So another computer changes the theme from its source, not from the built page. It holds
  only code, styles, pictures and fonts, 4 MB at most, with no `node_modules`, `dist`, lockfile or file of the bridge.
  The other computer writes it into the theme folder and counts the folder as built, so no build runs until the next
  change. An imported folder keeps its source where it is, and does not sync it. A bridge of before puts the key
  `bundle` into theme.json, which does nothing.
- **theme.json is the manifest of a theme folder; screen.json is its old name.** A folder of before keeps screen.json,
  and theme.json wins when a folder has both. A version that the bridge writes from the sync or the Marketplace writes
  theme.json and removes screen.json.
