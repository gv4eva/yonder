# Marketplace

The Marketplace is the public list of yonder.so, with the things that a person adds to Yonder. Its kinds are the theme,
the pack of sounds, the orb and the speech model. The code: `bridge/marketplace.ts`, `src/Marketplace.tsx`, `src/look.ts`, `bridge/marketplace-check.ts`,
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
- **The section has a search, as the page of yonder.so.** It looks in the name and the description of each kind, so a
  search shows the entries of each tab.
- **A slider of pictures has arrows for a mouse, and a touch screen swipes.** The arrows hide on a screen with no
  hover, so the phone keeps the swipe and the dots only.
- **The demo lists the built-in themes, the pack and the orbs with no picture ([playground](playground.md)).** The demo asks no other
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
- **A file of a theme comes only from `raw.githubusercontent.com/heyyonder/yonder/<commit>/themes/`, or from
  `yonder.so/marketplace/files/<sha256>` for a theme that a person published.** Both prefixes are fixed in the code
  (`FILE` and `PUBLISHED`), and no setting replaces them. So a changed list cannot send the bridge to another server. A
  commit never changes, and yonder.so keeps a published file under the sha256 of its bytes, which it makes itself, so a
  file never changes under its hash. The address of a published file must name the same sha256 as the list. The bridge
  tests the address as `fetch` reads it, so a path with `..` does not pass. Until 2026-12-11 a theme came only from the
  repository of the app.
- **A file with a wrong sha256 stops the install, and nothing is saved.** Each check comes before the save.
- **A published theme has only its two files: `theme.json` and, for an own screen, `page.html`, the built page.** No
  build runs on the computer of the person who installs it, so nothing of the theme runs outside its frame.
- **An own screen installs only after a tap on Install on the page of its entry (`byUser`).** Its page gets the whole
  API of a screen: it can send messages to the agents and answer approvals. So the `marketplace` tool of an agent
  refuses it, and the page of the entry shows what it can do (`can`) before the tap. yonder.so makes the `can` lines from
  the `tools` and `abilities` of its theme.json, which the frame enforces (`src/OwnScreen.tsx`), and the person says yes
  to each phone ability.
- **The list, the page file and the theme.json must agree.** A style names no page, an own screen has its page, and a
  theme.json with a `page` key is no theme.
- **Publish (`marketplace` with `publish`) sends the newest good version of a theme of the user to yonder.so**, as the
  files of the account (`sendFile` in `bridge/sync.ts`), with a name, a line about it, and its public repository at
  GitHub. The id of the entry is `<owner of the repository>/<name>`. The entry waits in the lane `pending`, which no
  list shows, until the Yonder team checks it and sets the lane to `checked`. A new publish is a new version, which
  waits again. Publish needs the sign-in of the computer to the account.
- **The iPhone lists a theme that is not built in only when it is a style.** An app of the App Store downloads no page.
- **Only the checked lane installs.** The reviewed lane needs a card and the owner, which this step does not have.
- **A downloaded theme is a theme of the user, in `themes/<name>/`, with the id of its entry in `from`.** So Settings ›
  Appearance lists it, each older version stays, and a rollback is a pick of an older number. Limit: the folder has
  the name of the entry with no owner. So an entry with the name of a theme that is there already, or of a built-in
  theme, is refused.
- **Install shows the theme live with "Keep X?", as Settings › Appearance does.**
- **An entry that the computer has says Use, also a built-in theme, pack or orb.** Install tells a person that a thing
  downloads, and for a built-in entry nothing downloads. Use of a built-in entry still shows it with "Keep X?", because
  the app keeps no list of the built-in entries that a person kept one time. Use of a downloaded entry needs no
  question.

## The sounds

The code: `src/sounds.ts`, `play` and `soundBuffer` in `src/bridge.ts`, `Sounds` in `src/Settings.tsx`,
`bridge/settings/sounds.json`, and `installSounds` in `bridge/marketplace.ts`.

- **Each place that played a sound calls `play(event)`, and plays the file of the pack of its choice.** No place was
  added, except `finish` and `ask`. So the default of each event is the sound of before, and a person hears no change.
- **`finish` and `ask` start as Off.** A sound for each turn of each agent is too much as a default. They play when the
  poll sees a top agent go from running to another state, while the page is in front and no call runs. `ask` wins over
  `finish`, and one poll plays one sound. The first poll plays nothing, so a start of the app does not play for old
  turns.
- **The choice of each event is a key of the look (`sound.<event>`), as the screen in use.** So each phone has its own
  ([Screens and styles](screens.md#the-look-of-a-phone)), the Mac window follows a change in phone.json (`follow` in
  `src/phone-config.ts`), the sync of the account carries it, and the `marketplace` tool sets it. The push of a
  finished agent names the sound of each phone. One key for each event, not one object: the sync merges by key and keeps each value as a string. Limit: a pick in the Mac window stays in the Mac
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

## The orbs

The code: `src/orbs.ts`, `src/Orb.tsx`, `orbs/`, `installOrb` in `bridge/marketplace.ts`, and `OrbRow` in
`src/Settings.tsx`.

- **An orb is data, not a page (#114).** An orb is an `orb.json` of values (`rings`, `glow`, `dots`, `waves`) that the
  orb of the app draws. Guideline 2.5.2 of the App Store forbids code that an app downloads and that changes what it
  does, and a file of values that a renderer of the app reads is data. A downloaded page falls under guideline 4.7,
  which asks for a filter, a report and a universal link for each entry, and the Marketplace does not have them yet.
  An interface comes only when two real things need it (#61), and a page in a frame adds a second document and a
  message for each frame to an orb that takes about 27 ms for each frame on a Galaxy S9.
- **The two first orbs are both real.** Rings is the orb of before and the default. Calm has one ring, no glow and no
  dots, so it draws a frame fast on an older phone, and it moves little.
- **The built-in orbs are the files of `orbs/`, compiled in.** So the list, the app and the Marketplace have one copy.
- **A reader clamps each value to its range and ignores each key that it does not know (`readOrb`).** A key with no
  value or a wrong type takes the value of Rings, so an old or a new file draws an orb. A wave count is whole, else the
  ring does not close.
- **With `glow: 0` no blurred layer is in the page.** The rim is a blurred layer too, so it goes with the glow. With no
  rim, the white ring of the light look takes the color of the orb (`.orb.flat`), else it does not show on a light page.
- **The orb gets only the voice level, the state, the colors of the theme and its size, and it calls nothing.** The
  colors stay with the theme and the Accent setting (`--orb`), so a person can use the orb of one entry with the colors
  of another. Reduced motion stops the orb, as before.
- **The choice is the key `orb` of the look, as the screen in use.** So each phone has its own, the Mac window follows
  a change in phone.json, and the sync of the account and the tool reach it. A choice of an orb
  that this computer does not have draws Rings. Limit: a pick in the Mac window stays in the Mac window, as for the
  screen in use.
- **An orb of the list passes only with one file, `orb.json`, with a sha256 (`clean`).**
- **A file comes only from `raw.githubusercontent.com/heyyonder/yonder/<commit>/orbs/`**, with the same reasons and the
  same test as a theme. The file must match its sha256, have 4 KB at most, be JSON, and have a value of the right type
  for each key that the app knows. A value out of its range clamps. The bridge saves the clamped values, with the id of
  the entry, as a new `orb.json` in `orbs/<name>/`, through a temporary folder, so a wrong file saves nothing.
- **The bridge serves the saved orbs with their values at `/orbs`.** A phone that did not install the orb gets only its
  name from its look, so the talk view asks `/orbs` each time it opens, and keeps the answer for a start with no
  computer.
- **The page of an orb shows the real orb with a soft voice.** For an orb that is not installed, the bridge gives its
  values with the checks of an install and no save (`/marketplace?orb=`).
- **Install of an orb uses it at once with "Keep X?",** as a pack does: the page shows the orb already, so the Settings
  stay open.
- **Each phone lists an orb, also the iPhone.** An orb is data.
- Limit: the card of an orb that is not on the computer shows no orb until its page opens, because the list has no
  values. The orb does not show on CarPlay or on the watch, which draw their own call.

## The speech models

The code: `src/speech.ts`, `bridge/speech.ts`, `speechOf` in `bridge/marketplace.ts`, the OpenRouter source in
`bridge/dictate.ts`, `/speak` in `bridge/main.ts`, `Try` in `src/Marketplace.tsx`, the rows Speech to text and Text to
speech in `src/Settings.tsx`, and `bridge/speech-e2e.ts` (#117).

- **The code, not the list, decides where a sound or a text goes and which key it sends (`SERVICES`).** Each source id
  has a fixed address and a fixed key name in the bridge: `openrouter` is `https://openrouter.ai/api/v1` with
  `OPENROUTER_API_KEY`, `xai` is `https://api.x.ai/v1` with `XAI_API_KEY`, and `deepgram` is
  `https://api.deepgram.com/v1` with `DEEPGRAM_API_KEY`. The list gives only a model id: `^[a-z0-9-]+/[a-z0-9.:-]+$` at
  OpenRouter, a nova id at Deepgram. A source with another id or a model id of another form drops. So a changed list cannot
  send a key or a sound to another server.
- **A choice names the entry and the source, never the model (`<entry>@openrouter`).** The bridge takes the model id from
  its own copy of the list. So a page, a phone or an agent cannot send a sound to a model that the list does not have.
- **A local source passes only for an entry whose program the app knows (`LOCAL`).** Whisper large v3 is the Whisper
  tool, Parakeet v3 is `yonder-parakeet`, and Kokoro is the Kokoro tool. The install is the code of the Tools section, so
  no command comes from the list, and the program gets no new rights. Parakeet has no tool: it runs only on a Mac that
  builds its helper, and elsewhere its row says "Not available".
- **A source that is ready is the install.** A local program that is here, or the key of a service in `.env`, makes the
  source ready, and each ready source is a choice of its slot in Settings › Voice. The app keeps no second list of the
  installed speech models, so no list can say "installed" for a program that is gone.
- **The choice of each slot is `stt` and `tts` of phone.json, where `stt` was.** So the phones of a computer share it,
  and the `marketplace` tool sets it. The Mac window follows both keys of the file, as it follows the orb. `""` is the
  default of each slot, Apple speech and Grok voice, as before. A local source keeps its value of before, such as
  `whisper` or `parakeet-v3`, so an older app still knows it, and an older app takes a choice that it does not know as
  the default. The first pull of the Mac window does not take `stt`, because the file can hold the pick of a phone from
  before the Mac followed it. After it, a pick on a phone also changes the Mac window, as for the orb. Limit: a pick in
  the Mac window stays in the Mac window, as for the screen in use.
- **The screen sends the choice with each request**, `&stt=` of a dictation and `tts` of `/speak`, as `stt` did before.
  So a phone that uses its own recognizer knows that a model of the computer is picked, and sends its sound there.
- **The rows of Settings › Voice keep the models of before that the list does not have:** Soniox, Deepgram, Parakeet v2
  and ultra, and "Apple on the Mac" on the phone. So no pick of before is lost.
- **A model from OpenRouter gives the words only at the end.** OpenRouter takes one file for each request, so the bridge
  gathers the parts and sends one WAV, as for whisper.cpp. A call needs the words while the user talks, so a call keeps
  the default, as for whisper. Parakeet v3 is `live` on this Mac, and not from OpenRouter.
- **Deepgram Nova-3 has two sources: OpenRouter (`deepgram/nova-3`) and the key of Deepgram.** OpenRouter is first,
  because one key of OpenRouter serves each speech model of the cloud. It has no stream for Nova-3, so its words come at
  the end. The source `deepgram` streams, as the dictation of Claude does: one WebSocket for each dictation, with
  `interim_results`, `endpointing=300` and `utterance_end_ms=1000`. Each part returns the final text and the text that is
  not final yet, so the words show while the user talks, and a call uses it. Its row says "Live" (`STREAMS`), because
  `live` of the list tells only the first source. The model id of Deepgram goes into the query of the socket, so only
  `^nova-[a-z0-9-]{1,30}$` passes. The choice of before, `deepgram`, uses the same socket code (`STT` in
  `bridge/dictate.ts`), and its row shows only while it is the pick, else Deepgram is in the dropdown two times.
- **yonder.so lists each speech to text model of OpenRouter by itself (`sync_speech` of the site), with the owner
  `openrouter`.** OpenRouter adds models often, and the app needs no change for one: the bridge takes any model id of
  the form. The site tests each new model once with the recording of the samples, and only a model whose text is the
  sentence, with no mark such as `<|speaker:0|>`, gets an entry, because a dictation puts each character into the
  prompt box. The cost of that test gives the price, because OpenRouter gives some prices for each second and others
  for each hour. An official entry, such as Whisper large v3, keeps its model, so its page with more sources stays.
- **Settings › Voice lists an entry of OpenRouter only while it is the choice.** One key of OpenRouter makes more than
  20 of them ready, and the dropdown would be long. The Marketplace is where a person finds one and uses it.
- Limit: a model that fails its test, such as GPT Transcribe while the OpenAI key of the OpenRouter account of
  yonder.so fails, stays out of the list, also when it works with the key of a user.
- **Each request to OpenRouter names Yonder (`OPENROUTER_APP`).** OpenRouter lists an app in openrouter.ai/apps only
  by its attribution headers: the referer `https://yonder.so` makes the page, and the title names it. The headers tell
  only the app, not the user.
- **The request form of OpenRouter is the form that made the samples of yonder.so:** JSON with the sound in base64
  (`input_audio`), and JSON with `input`, `voice` and `response_format: "wav"` for a voice. The pages of the API
  reference answered 404 when this was built.
- **A voice that the bridge does not know fails, and never falls back to xAI.** So a text never goes to a service that
  the user did not pick. The fallback of a staff account to yonder.so (`briefOf`) runs only for the default voice, so
  Kokoro and OpenRouter keep their promise of where the text goes.
- **The key field writes the line with `setEnvLine`, as the secret field of a plugin does.** The page sends the source
  id, and the bridge picks the name of the line, so a page cannot write another line of `.env`. A key of two lines is
  refused. The field shows only "Set", and the bridge never gives a key back. A phone sends the key to the computer
  through the relay, encrypted.
- **The `marketplace` tool never writes a key.** An agent must not handle a secret of the user. It says where the user
  types the key.
- **Use of a speech model needs no "Keep X?".** A slot shows nothing to keep, and Use of the other model goes back.
- **The logo and the sample come only from `yonder.so/marketplace/logos/` and `/samples/`.** A logo or a sample of
  another address drops, and the entry stays, because Kokoro has no logo. The logo is a mask, so it takes the color of
  the text in both looks. The sample plays through the bridge (`/marketplace?sample=`), with 1 MB at most, so the screen
  asks no other server.
- **A maker with no logo gets a dithered orb of its name (`src/dither.ts`).** One of six forms, in the color of the text,
  with an ordered dither. So it fits both looks as a logo does, each maker keeps its own picture, and no file is stored.
  The site yonder.so has a copy of the same code, so the site and the app show the same picture.
- **Try it uses the code of the slot.** Speech to text records with the dictation of the app and the picked source, so
  Try it tests the same path as a voice note. A source that is not ready shows the sample of the list.
- **A voice answers in a form that fits one frame of the relay (1 MiB).** A WAV has 48 KB for each second, so a brief of
  more than about 20 seconds would not reach a phone. Kokoro writes an MP3 (about 8 KB for each second, with no other
  program), and on macOS `afconvert` makes an AAC file of the WAV of OpenRouter (about 9 KB for each second). Each web
  view decodes both. `bridge/speech-e2e.ts` gets a brief of Kokoro of about a minute on a fake phone through the relay.
- **`/speak` and `/dictate` have no idle limit.** Kokoro and OpenRouter make the whole sound before they answer, and
  Kokoro took 11 seconds for a brief of a minute, more than the 10 seconds of the server.
- **A voice of OpenRouter speaks with the voice of its source (`voice`).** Each maker names its voices in its own way,
  such as `george` or `aura-2-thalia-en`, so the list gives one for each model, and yonder.so picks it. Gemini 2.5 Flash
  TTS of before has no voice in the list, so it speaks with Kore. A voice name goes in the JSON of the request, and one of
  another form drops. A provider that makes no WAV, such as ElevenLabs, gives `format: "mp3"`, and the bridge sends that
  MP3 as it comes.
- **The section has two tabs for speech: Speech to text and Voices.** One tab of both slots hid what a model does, and
  each slot has more than 20 models of OpenRouter now.
- Limit: Whisper large v3 on this computer is the Whisper tool, which installs large-v3-turbo of about 0.55 GB, not the
  3.1 GB of the list.
- Limit: OpenRouter gets one file for each voice note, so a very long note can be larger than OpenRouter takes.
- Limit: Kokoro makes the whole sound before it plays, so a long brief waits.
- Limit: on Linux and Windows the voice of OpenRouter stays a WAV, so a brief of more than about 20 seconds reaches only
  the window of the computer there.

## The shells

- **The Mac app and the iPhone app pass each `yonder://` link to the page.** So the new link needed no native change.
  Limit: the Android app, and the windows on Linux and on Windows, register no `yonder://` link. There a person opens
  Settings › Marketplace by hand.
