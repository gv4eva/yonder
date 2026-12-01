# Marketplace

The Marketplace is the public list of yonder.so, with the things that a person adds to Yonder. Its first kind is the
theme. The code: `bridge/marketplace.ts`, `src/Marketplace.tsx`, `src/look.ts`, `bridge/marketplace-check.ts`,
`bridge/marketplace-e2e.ts`. The install saves a theme with the code of the screens (`bridge/ui.ts`,
[screens](screens.md)).

## The list

- **yonder.so serves one JSON document, and the bridge reads it, not the screen (`LIST`).** So the phone, the computer
  and the `marketplace` tool see the same list, and a phone needs no second server. `YONDER_SITE` gives another site.
- **The bridge sends nothing about the user for the list.** The request has no account, no install ID and no version.
- **A reader ignores a key and a `kind` that it does not know (`clean`).** So a later list adds kinds and keys with no
  new version of the document, and an older app shows only what it can install.
- **Only an `https` picture and a `source` at github.com pass.** The page loads each picture, and it gives `source` to
  the system to open.
- **An entry has 6 pictures at most, 3 of each look, and a picture whose name ends in `-dark` shows the dark look.**
  So the page of an entry shows the pictures of the look of the app first, and Light and Dark show the other look with
  no new key in the list. An older app takes the first 5, and misses only the dark approval.
- **The demo lists the built-in themes with no picture ([playground](playground.md)).** The demo asks no other
  server, and the build of the screen holds no picture of a theme.
- **The list stays in memory for 10 minutes, and the last good list stays when yonder.so gives no answer.** Limit: a
  bridge that starts with no network has no list.

## The install

- **A link never installs.** Any web page can open `yonder://marketplace?entry=<owner>/<name>`. So the link only opens
  the page of that entry, and only a tap on Install, or a tool call of an agent, installs.
- **The page takes the link, not the bridge (`marketLink` in `src/look.ts`).** The bridge answers "blocked a link" for
  a kind of link that it does not know, and this link starts no task. A browser can put a slash before the `?`, so the
  page parses the link.
- **An app that has the theme built in downloads nothing (`theme.builtin`).** It uses its own copy, so the install of
  an official theme needs no request to GitHub.
- **A file comes only from `raw.githubusercontent.com/heyyonder/yonder/<commit>/themes/`.** The prefix is fixed in the
  code, and no setting replaces it. So a changed list cannot send the bridge to another server or repository. A commit
  never changes, so a file never changes under its sha256. The bridge tests the address as `fetch` reads it, so a path
  with `..` does not pass.
- **A file with a wrong sha256 stops the install, and nothing is saved.** Each check comes before the save.
- **Only a style downloads.** A style is data, so it cannot break the app or read a thing. A downloaded page would get
  the whole API of a screen. The bridge refuses an own screen three times: by `theme.screen` of the list, by a
  `page.html` file, and by `kind` or `page` in the downloaded `theme.json`.
- **The iPhone lists a theme that is not built in only when it is a style.** An app of the App Store downloads no page.
- **Only the checked lane installs.** The reviewed lane needs a card and the owner, which this step does not have.
- **A downloaded theme is a theme of the user, in `themes/<name>/`, with the id of its entry in `from`.** So Settings ›
  Appearance lists it, each older version stays, and a rollback is a pick of an older number. Limit: the folder has
  the name of the entry with no owner. So an entry with the name of a theme that is there already, or of a built-in
  theme, is refused.
- **Install shows the theme live with "Keep X?", as Settings › Appearance does.** A built-in theme that is not in use
  says Install too: the app keeps no list of the built-in themes that a person kept one time.

## The shells

- **The Mac app and the iPhone app pass each `yonder://` link to the page.** So the new link needed no native change.
  Limit: the Android app, and the windows on Linux and on Windows, register no `yonder://` link. There a person opens
  Settings › Marketplace by hand.
