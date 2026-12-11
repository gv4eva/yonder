# Talking to Yonder

How the user talks to Yonder: the keys, the notch, the voice note, the dictation and the microphone of a call.
The code: `src-tauri/src/main.rs`, `src-tauri/wake/`, `src-tauri/dictate/`, `src/dictate.ts`, `src/voice.ts`.

## Keys

- **The app never starts a call by itself.** Else the voice greets the user after each rebuild of the Mac app.
  An agent can start or end a call on the phone with the `call` ability of the `phone` tool, because then the user
  asked for it. The page has no tap before that start: WKWebView allows it, because wry turns off
  `mediaTypesRequiringUserActionForPlayback`. Not tested on a real phone with the app in the background.
- **The keys need Input Monitoring.** Without it, macOS creates the CGEventTap but never turns it on. So the app
  checks `CGPreflightListenEventAccess` first, and it turns the tap on again each second.
- **`KEYS` has the flag bit of the right key.** Without it, a left key held down hides the release of the right key.
- **The tap only listens.** The front app gets the shortcut too. A ⌘ shortcut of the menu of Yonder does its menu
  item while the button records it, so the user writes that shortcut in `keybindings.json`.
- **`hit` in `src/Settings.tsx` matches a key by its place or its letter.** So ⌘W stays the key with W on each layout.
- **⌘Z undoes the last close or complete at once, with no question.** The shake of the phone asks first, because a
  shake can come by accident. ⌘Z keeps the other limits of the shake: only on the lists and the Canvas tab, and only
  for agents that moved to another tab. A focused text field keeps ⌘Z for its own text, also when it is empty.
- **One key, the voice note, and no key for the notch of a new agent.** In another app it writes the words there.
  In Yonder it talks to the open agent, or to a new one. Two keys for two kinds of talk were hard to remember. The
  cost: a key no longer starts an agent from another app. The helper keeps the notch for `open_notch` and the wake
  word. The screen gives the shell `"off"` for the notch, so an older Mac app gets one key too.
- **A Mac with no voice note key took the key of the notch once (`oneKey`).** The old `keybindings.json` holds
  `"off"` for a voice note that nobody chose, so the screen writes the new key over it at the first start.
- **The voice note is on by default, so macOS asks for Accessibility at the first tap in another app.** In Yonder
  the key needs no Accessibility.
- **A modifier key alone of the voice note acts after 250 ms (`WAIT`) or at its tap.** At the press, each right ⌘
  shortcut, such as ⌘C, would open the microphone and the notch for a moment. A shortcut key acts at its press.
  Another key after the start drops the note: it was a shortcut.

## Notch, voice note and wake word

- **The wake word is off, with no switch.** The Mac keeps the microphone of dictation open for 5 minutes, and
  "Hey Yonder" would hear "Yonder" in the words. The code of the helper stays.
- **On the Mac, only "hey yonder" wakes, not "yonder" alone.** Else talk to an agent on a phone near the Mac opens
  the notch. The recognition stays on the Mac (`requiresOnDeviceRecognition`), so no audio leaves it.
- **Limits of the wake word.** macOS shows the orange microphone dot all the time, and no API turns it off. A
  recognition task ends after silence, so the helper starts a new task each minute. The words in the same breath as
  "Hey Yonder" are lost: they need the sound from before the wake word.
- **Android (`Wake.kt`) listens only while the app is on the screen.** The screen-off case needs a foreground
  service with a notification, and is not built. Some phones play a short tone at each new recognition.
- **With Default, the helper records from the built-in microphone, with `AVCaptureSession`.** AirPods with an open
  microphone play all sound in the low quality of a phone call. The input node of `AVAudioEngine` records from an
  aggregate of the input and the output of macOS, so it takes the AirPods again.
- **A kill of the helper waits for its end.** So its microphone is closed before a call or a dictation opens one.
- **`NSSpeechRecognitionUsageDescription` stays in `src-tauri/Info.plist`.** Yonder starts the helper, so macOS asks
  for the permission of Yonder. Without the key, macOS kills the helper (a TCC crash).
- **An agent can open the notch with `open_notch`, but it only opens (`show` of the helper).** A second ask must not
  send half a sentence, as a second tap of the key does. It goes to the window on its `/show` poll, then to
  `open_notch` of `main.rs`. It refuses during a call, and when no key runs the helper. The close after 8 s of
  silence stays, so a notch that nobody uses does not listen to the room.
- **The notch is a `nonactivatingPanel`.** A click does not activate Yonder, so the app of the user keeps the keyboard.
- **The notch of a call is a panel of its own (`callPanel`).** A panel that once ignored the mouse keeps the clicks
  on its clear parts after it stops ignoring it.
- **The notch goes on the active screen (`NSScreen.main`).** Else it shows on the MacBook, not on the monitor in use.
- **"Send it" sends only when no new word comes for 0.7 s.** So "send it to the server" inside a task does not send.
- **Nothing of the shape fades: the closed shape has the size of the notch (`closedSize`).** Else its curves stay on
  the menu bar and fade with the panel, because macOS fades a panel at `orderOut`.
- **The voice note goes to the window that had the focus at the first tap, read through Accessibility.** A second
  window of the same app is the usual interruption. If it does not come back in 1.2 s, the words stay on the clipboard.
- **The paste borrows the clipboard and posts ⌘V, then puts back the old clipboard.** A paste is faster than typed
  keys, and it gives the right letters on each keyboard layout.
- **Not tested: the Accessibility permission of the helper.** The permission of Yonder should apply, because Yonder
  starts the helper. **Not built:** a filter for words that a model makes up in a silence.

## The microphone of a call

- **A call on the Mac has echo cancellation, with no setting (`getMic` in `src/voice.ts`).** WebKit then uses the
  voice processing of macOS. It keeps the voice of Yonder out of the microphone, so the user can interrupt.
- **Echo cancellation off was tried, and the start was worse.** WebKit prepares a voice processing unit anyway and
  throws it away after about 3 s, which restarts the audio devices (WebKit bug 272964).
- **The default output of macOS decides if the built-in microphone works.** The voice processing uses it as the
  echo reference. With an external monitor as the output, a generic tuning turns the microphone down by about
  40 dB. So the call shows a notice. A 48 kHz monitor does not help.
- **macOS needs about 2.2 s after `getUserMedia` before the microphone sends sound.** So `openMic` opens it at the
  click, and `startCall` makes the AudioContext after it. The call is live only when the microphone is steady. Else
  the first seconds of each call do not hear the user.
- **The chime uses the AudioContext of the microphone.** A tone on a second one is not heard while the microphone opens.
- **A media pause suspends the AudioContext of a call: the page is the "Now Playing" app of macOS.** So the call
  resumes it at once (`ctx.onstatechange`). The Media Session API does not help: action handlers do not stop WebKit.
- **`hush` pauses the media of other apps, and plays it 1.5 s after the microphone closes.** AirPods are then back
  in high quality. It needs `media-control` (Homebrew). It never pauses the page of Yonder.
- **The helper gets the microphone by name (`--mic`).** It knows the devices of macOS by name, not by the id of WebKit.
- **`caffeinate -i` runs during a call.** Else the Mac sleeps when the screen locks. A call on the phone sends
  `POST /awake` each minute, and each ping keeps the Mac awake for 2 minutes only.

## Dictation

- **The phone makes the words itself (`dictateOnPhone`), so the sound does not go to the computer.** The bridge
  makes them for the Mac, and for Parakeet, Whisper, Soniox and Deepgram, which only the bridge has.
- **A phone can choose to send its sound to the computer (`mac`, "Apple on the Mac").** It is opt-in, for a user
  who wants one model for each device, or a better model than the phone has. The default stays on the phone: the
  bridge path waits for the relay on each part, and it has the bug of the background below.
- **Whisper is not offered for a call (`stt` in `src/bridge.ts`).** It gives the words only at the end, and a call
  needs them while the user talks. The call keeps the default.
- **From iOS 26 the iPhone uses `SpeechAnalyzer`, and iOS asks only for the microphone.** The prompt of
  `SFSpeechRecognizer` says that the speech goes to Apple, also when it stays on the iPhone.
- **From iOS 18 and macOS 26, a task goes on after a pause, but its words start again.** The result at the end of
  an utterance has `speechRecognitionMetadata` and is not final. So `Dictate.swift` and `yonder-dictate` keep the
  words of each utterance. Else a long dictation with pauses loses all but its last utterance.
- **With the recognizer of iOS, the page plays no sound in a dictation.** Else the microphone of iOS gives no sound.
- **The iPhone microphone can read 0 Hz while the route changes, as with AirPods.** So the start tries again for 1 s.
- **The Android manifest queries `android.speech.RecognitionService`.** Else Android 11 and later hide the recognizer.
- **The dictation has no echo cancellation.** So macOS starts no voice processing, and the first words are not lost.
- **A new dictation microphone on the Mac is about 30 dB too quiet for about 5.5 s.** WebKit makes this gap with
  echo cancellation off. Native capture (`AVAudioEngine`) has none, and no constraint of `getUserMedia` removes it.
  Echo cancellation on gives 2.25 s of zeros, which is worse. The words in the gap still reach the speech model, but
  the orb barely moves. A dictation that takes the kept microphone has no gap.
- **Each end tone of the page writes its cause to `call.log` ("chime down: ...").** So an end tone in the middle of a
  dictation names its source. The end tone of the notch helper (`src-tauri/wake/main.swift`) is not in `call.log`.
- **`SpeechAnalyzer` never ends an input with no sound.** So `yonder-dictate` ends a dictation with no sound at once.
- **The bridge path keeps the microphone open after a dictation: 60 s on the phone, 5 minutes on the Mac.** iOS needs
  up to 3.6 s to open one. The cost: the orange dot stays on, and the side buttons of iOS change the call volume.
- **Known bug of the bridge path: no first frame after the iPhone app comes back from the background.** Each later
  dictation fails too. The suspects: an AudioContext that closes when the page hides, and the one of `chime(false)`.
- **A phone can use only the paths in `PATHS` of `bridge/relay.ts`.** A new path of the phone goes in it.

## Speech models, walkie-talkie and the talk rules

- **`yonder-dictate` shows two models.** `SpeechAnalyzer` is right more often, but its words come about 1 s apart.
  `SFSpeechRecognizer` gives a word each 0.25 s with more errors. The last text is `SpeechAnalyzer` only.
- **No `fastResults`.** Its words are less accurate ("write" comes as "right"), and the last text came no sooner.
- **Parakeet is a choice next to Apple.** Of 11 local models, v2 had the fewest wrong words: 1.2 %, Apple 2.6 %.
- **`build.rs` does not build `yonder-parakeet`: it needs a Swift package.** So only a Mac with this repository has it.
- **`webkitSpeechRecognition` shows in the WebView but does not work outside Safari (WebKit bug 239816).**
- **A dictation with no voice gives no text (`stop` in `src/dictate.ts`).** whisper makes up words in a silence, such
  as "We'll be right back". The voice is a bar of `VOICE` over the floor of the room after the chime, as for the orb.
  A very quiet voice under it gives no text.
- **Walkie-talkie: a call keeps its own speech model.** whisper gives no words while the user talks, and a call needs
  them to stop the voice. `holdAudio` holds the audio until the answer plays: iOS starts a sound only near a tap.
- **`talk.md` holds only how the voice talks.** The rules that keep the agents safe stay in the code, such as the
  check of each close in `runTool`. So `change_talk` cannot remove them.
