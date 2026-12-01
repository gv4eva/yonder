# Marketplace

The Marketplace is the public list of yonder.so, with the things that a person adds to Yonder. Its kinds are the theme
and the pack of sounds. The code: `bridge/marketplace.ts`, `src/Marketplace.tsx`, `src/look.ts`, `bridge/marketplace-check.ts`,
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

## The sounds

The code: `src/sounds.ts`, `play` and `soundBuffer` in `src/bridge.ts`, `Sounds` in `src/Settings.tsx`,
`bridge/settings/sounds.json`, and `installSounds` in `bridge/marketplace.ts`.

- **Each place that played a sound calls `play(event)`, and plays the file of the pack of its choice.** No place was
  added, except `finish` and `ask`. So the default of each event is the sound of before, and a person hears no change.
- **`finish` and `ask` start as Off.** A sound for each turn of each agent is too much as a default. They play when the
  poll sees a top agent go from running to another state, while the page is in front and no call runs. `ask` wins over
  `finish`, and one poll plays one sound. The first poll plays nothing, so a start of the app does not play for old
  turns.
- **The choice of each event is a key of phone.json (`sound.<event>`), as the screen in use.** So the phones of a
  computer share it, the Mac window follows a change in the file (`follow` in `src/phone-config.ts`), the backup and the
  sync of the account carry it, and the `marketplace` tool sets it. One key for each event, not one object: the sync
  of phone.json merges by key and keeps each value as a string. Limit: a pick in the Mac window stays in the Mac
  window, as for the screen in use.
- **A choice of a pack that this computer does not have plays the default of the event.** A choice can come from the
  sync of another computer.
- **`use` of a pack leaves an event that is Off as Off.** So the built-in pack is in use by default, and a pack does not
  turn on `finish` and `ask` by itself. A pack for only events that are Off takes them all.
- **The built-in pack is in the app (`public/sounds/yonder/`), and the bridge also serves it.** A phone gets a new
  screen over the air, but not the files of `public/`. A phone app from before the pack has no such file, and its web
  view can answer with the page. So a fetch or a decode that fails asks the bridge (`/sounds/yonder/<file>`).
- **The call sounds are files too.** `chime` plays the decoded file of `call-start` or `call-end` on the AudioContext
  of the call, as the tone did. `bridge/render-sounds.ts` made the two files from the tone.
- **An own screen uses the same choice.** No page of a theme plays a sound of its own. The host plays the call sounds
  and `finish` and `ask` over the page, and the Settings over a page are the same Settings.
- **A pack is wav files only.** A `wav` plays in each web view, in the notch and in an iOS push, so a pack needs no
  second format.
- **A pack of the list passes only whole (`clean`).** Each file needs a name of `^[a-z0-9-]{1,40}\.wav$`, a sha256 and
  events that the app knows, and no event has two files. A reader with no `sounds` ignores the entry.
- **A file comes only from `raw.githubusercontent.com/heyyonder/yonder/<commit>/public/sounds/`**, with the same
  reasons and the same test as a theme. Each file must match its sha256, have 1 MB at most, and be a RIFF/WAVE of 30
  seconds at most. The length comes from the chunks, which the bridge walks, because afconvert puts other chunks before
  the data. Each check comes before the save, and the pack goes to a temporary folder that takes the place of the old
  one, so a wrong file saves nothing.
- **The play button of a pack that is not installed asks the bridge (`/marketplace?play=`).** The bridge downloads that
  one file with the checks of an install and saves nothing, so the screen talks to no other server.
- **The bridge serves a saved file at `/sounds/<pack>/<file>`.** The relay lets a phone reach it only in that form, so
  a path cannot leave the folder.
- **Install of a pack uses it at once with "Keep X?".** A pack has nothing to see, so the Settings stay open, and Back
  sets the sounds of before again.
- **The section shows a tab for each kind only when two kinds have entries.**
- **The notch of the Mac plays the choice of the Mac window (`set_sounds` in `src-tauri/src/main.rs`).** The Mac window
  never writes phone.json, so the page gives the Mac app one line with the file of `start`, `call-start` and
  `call-end`, or Off. The app keeps the line and gives it to each helper that starts. The helper loads each file when
  the line comes, so a sound starts at once. Until the line, and for a file that does not load, it plays the built-in
  pack. The app bundles the three files of the notch from `public/sounds/yonder/` in place of `whoosh.m4a`, so the
  repository keeps one copy of each sound. A file of another pack comes from the bridge.
- **The push of a finished agent names the file of `finish` in its sealed text (`seal` in `bridge/push.ts`).** The
  notification extension sets the sound, so the relay and its fixed payload stay as they are. With `finish` Off, the
  default, the sealed text has no sound, and the push keeps the default sound of the phone. Done, failed and "Closed
  itself" are a finish. "Waits for you", "Kept open" and the other pushes keep the default sound, as `ask` wins over
  `finish` in the app.
- **The iPhone app saves the file in `Library/Sounds` of its container (`save_sound` in `ios/src/lib.rs`).** iOS looks
  there for the sound of a push. A shared app group would need a change of the App ID and of each profile. The page
  saves the files of `finish` and `call-start` after each change of the choice (`nativeSounds` in `src/bridge.ts`). The
  name is the pack and the file with `_` between them (`phoneSound` in `src/sounds.ts`), so the bridge and the phone
  make the same name, and two packs never give one name. A push that names a file that is not there plays the default
  sound.
- **The start tone of an iPhone dictation stays in the audio engine of `Dictate.swift`.** A sound of WebKit stops the
  microphone of iOS. The page sends `chime <file>` or `chime off` before each start. An app from before takes the word
  as a cancel, which does nothing before a start, and plays its own tone, the sound of the built-in pack.
- **An app from before has no new command, and plays the sounds of before.** Each new command has this fallback, so the
  screen needs no new phone app.
- Limit: the phone saves a file only while Yonder runs on it. A pick on the computer reaches the push after the next
  open of Yonder on the phone. Until then the push plays the default sound.
- Limit: a file of an old pick stays in `Library/Sounds`. A file has 1 MB at most.
- Limit: the Android app has no push yet. When it gets one, a channel of Android keeps the sound that it had at its
  start, so a sound of a pack needs a channel for each sound.
- Limit: a `call-start` sound longer than 700 ms can count as the voice in a dictation (`CHIME_MS` in
  `src/dictate.ts`). The built-in sound is 400 ms.

## The shells

- **The Mac app and the iPhone app pass each `yonder://` link to the page.** So the new link needed no native change.
  Limit: the Android app, and the windows on Linux and on Windows, register no `yonder://` link. There a person opens
  Settings › Marketplace by hand.
