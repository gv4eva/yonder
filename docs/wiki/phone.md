# Phone

The phone app is a Tauri shell for iOS and one for Android around the React code of the Mac app. It reaches the bridge
through a relay, with QR pairing and end-to-end encryption. The code: `src/link.ts`, `bridge/relay.ts`, `relay/main.ts`,
`src/elsewhere.ts`, `src/chrome.ts`, `bridge/push.ts`, `ios/`, `android/`.

## The relay and the link

- **The bridge connects out to the relay.** So the computer needs no open port.
- **The relay cannot read or change a frame.** `relay/README.md` lists what it sees. Its statistics carry the country
  and a short ID of each phone, never the IP address, the city or the device model.
- **The token goes in the header `x-yonder-token`, not in the URL.** So no proxy log keeps it.
- **A phone keeps the relay address of its pairing.** After a change of the relay, each phone must pair again. The
  phone cannot change the relay, because `/relay` is not in `PATHS`.
- **Two computers must not share `relay.json`.** The room is a hash of the token, so the second bridge takes the room
  and the first gets the code 4000. That bridge then makes a new token and a new key, with no phones. A bad relay
  could send this code, so the bridge first copies the file to `relay.json.bak`.
- **The relay takes 1 MiB at most for each request.** It sends a request in one WebSocket frame, and Cloudflare takes
  no more. So a file goes in parts of 768 KB, and a photo goes as a JPEG of 1600 px at most.
- **A large frame tells its size first, so a slow link keeps the bridge on the relay.** A frame arrives only when it is
  complete, and the pings wait behind it. At 15 KB a second, a frame of 750 KB took 45 seconds, so the bridge closed
  its socket after 3 missed pongs, and the relay showed the Mac as offline after 15 seconds with no ping.
  `bufferedAmount` does not show it: in Bun it stayed 0 also with 2 MB that the other side did not read. So the sender of a frame of
  16 KB or more sends `{"next":bytes}` first, and the other side waits for it at 8 KB a second, 2 minutes at most.
  A link slower than that still drops on a large frame. The relay also counts each frame of the bridge, not only a
  ping. An older relay sends no size, so the bridge drops on a large request from the phone until the relay updates.
- **The local network port (`LAN_PORT`) uses the protocol of the relay, and serves no endpoint of the bridge.** It
  takes only a private address, because a cafe or a hotel can give the Mac a public address.
- **Android always uses the relay.** Its release build blocks clear text. The iPhone needs `NSAllowsLocalNetworking`,
  because from iOS 17 App Transport Security blocks an IP address without it.
- **The bridge drops a silent connection after 4 pings with no answer, about 15 seconds.** The relay shows the computer
  as offline after 15 seconds too, so an earlier drop only cost a new connection. A network that stood still for 9 seconds
  closed each open request of the phone. After a sleep one ping with no answer is enough: a Mac that sleeps wakes about
  each 15 minutes and drops each time, which is normal. The log of the bridge has the code of each drop.
- **A connect through the relay has no time limit of its own.** So the connect of the bridge has 10 seconds, a handshake has 10 seconds, and a silent link gets
  a ping. A request under way keeps its 2 minutes, because a large answer can still be on its way.
- **The phone sends again only a call that did not leave the phone.** When the relay closes during a call, the phone
  cannot know if the computer got it. So the call has a key, and the bridge runs a key one time (`replyOnce`).
- **WebKit gives the Mac window 6 connections to the bridge.** A request with no answer holds one. So a silent poll
  makes a new MCP client (`resetClient`), and a read of another computer ends after 8 seconds (`mcpFetch`).

## Encryption and pairing

- **The key exchange is ECDH on P-256, because Bun has no X25519.** A counter on each frame stops a replayed frame.
- **The phone keeps its pairing in IndexedDB.** IndexedDB stores the private key as a non-extractable `CryptoKey`.
  Each read and write tries once more, because iOS can end the storage process of WebKit in the background.
- **Only a frame that fails AES-GCM asks the user to pair again.** Else each small failure asks for it.
- **The bridge runs the request of a phone on its own endpoints with `fetch`.** So the request passes the same Host
  and Origin checks. A phone gets only the paths of `PATHS`: it cannot pair more phones or record the screen.
- **One code pairs one phone.** A code works one time, for 5 minutes, and the dialog makes no new code by itself.
- **On a Mac, a new code needs Touch ID or the password (`ownerCheck`).** A new device gets the yes of 1Password and of
  the approvals. Two asks at the same time both fail, so a program cannot use the Touch ID of the user. Linux and
  Windows have no such prompt. Each new pairing sends a push to the other phones, so an unknown pairing shows.
- **The phone never forgets a pairing at a close frame alone.** A close frame is clear text, so the relay or a host on
  the network could send it. A revoke sends an encrypted frame, also to a phone that connects later (`removed`).
- **Face ID for the relay (`GUARD`) protects a pairing key that leaked.** A key in the Secure Enclave (`Guard.swift`)
  signs a challenge of the bridge. It uses `.userPresence`, so a new face does not lock the user out.
- **The car, the watch and the share sheet have keys in Swift with no Face ID.** So they get only `CAR_PATHS`, with no
  yes of an approval or of 1Password. With the guard on, a new such key or a new computer needs the signature.
- **The app opens with no pairing.** So a new user, and App Review, can sign in.
- **The scan of iOS is `windowed`, with the camera under the web view.** Else the scanner covers the page with no
  button, and the user cannot leave it. The app asks for the camera first, else the first scan of iOS fails.
- **The field for the pairing link shows only after a failed scan.** In a simulator, paste the link: the keyboard
  makes the first typed letter a capital.

## Other computers

- **Yonder has one tool, `other_computer`, not a `computer` input on each tool.** The input would go on about 50
  tools, and each check of `runTool` would need a branch for it.
- **The phone stays on the computer in use.** A tap on an agent of another computer, and Grok, do not switch. A switch
  breaks the dictation, for example on Windows. Grok calls `switch_environment` only when the user asks.
- **A row of an agent on another computer has no swipe and no menu.** Its actions would go to the computer in use.
- **The bridges reach each other through the relay, with no phone.** The phone polls only while its page shows, and
  iOS keeps no socket open in the background without audio. No push of iOS answers a tool call in seconds. A silent
  push comes late or never, and a VoIP push must show a CallKit call.
- **The trust between computers comes from the phone (`introduce`).** The phone already controls each computer. A
  computer reaches another one only while a phone of both lists both, and only on `PEER_PATHS`.
- **A blocked computer gets a 403, not a closed connection (`blockedComputers`).** So its bridge knows that the call
  left it, and does not send the call through the phone.
- **`other_computer` uses the queue of the phone only after the `offline` error.** So a call never runs two times.
- **A switch moves only the link to the bridge (`movePhone`), so a live call goes on.** The voice socket goes from the
  phone to the voice provider. The page does not load again, because a new load can show a black screen.
- **A Claude call ends at a switch.** Its brain is a `claude -p` on the old computer. Each computer counts its own
  agents, so the call forgets the agent numbers. Grok keeps the tool list of the first computer.

## Push

- **The pushes are end-to-end encrypted (`bridge/push.ts`).** Apple and the relay see only the device token, a fixed
  text and a sealed blob. The relay keeps no token list and logs nothing.
- **The push key is in the shared Keychain group (`CarStore`).** In the default group of the app, the extension
  `YonderNotify` cannot read the key on a device. The simulator does not check the groups, so only a device shows it.
- **The bridge keeps the push token and the push key with the phone in `relay.json`.** So a revoke stops the pushes.
- **The relay sends 60 pushes in 10 minutes for each pairing.** This stops a bridge that loops. A relay with no APNs
  key answers 501, so its phones get no push.
- **A push of a finished agent can play a sound of a pack.** See [the sounds](marketplace.md#the-sounds).
- **An agent with queued messages sends no push.** Its next turn starts at once. iOS shows no push in an open app.
- **The Android app has no push yet.** It needs Firebase.

## The tabs of the phone

- **The web view cannot draw real glass.** Safari paints nothing for an SVG filter in `backdrop-filter`. A filter on a
  panel does not reach a list that scrolls in it, and a new map on each scroll frame is too slow.
- **Check the glass in Safari in the iOS Simulator.** The headless WebKit of Playwright draws no `backdrop-filter`.
  Set the build ID in `vite.config.ts` above the build of the bridge, else the page loads the bundle of the bridge.
- **On iOS 26 the bar is a `UITabBar` alone over the web view.** A SwiftUI glass view has no lens of the system. A
  `TabView` and a `UITabBarController` put an opaque white area behind the bar.
- **Each native button has its own small hosting view.** A hosting view takes the touches of its whole area.
- **The page keeps its own controls in place, hidden (`data-native-on`).** So the layout does not move, and an older
  iOS, an older app and Android show them.
- **A page tab keeps the native tab bar.** The shell draws the tab bar and the page fills the content area, so the
  native chrome follows the shell's `.tablist` and a page tab needs no native control of its own.
- **The native chrome follows the shell, not the id of the screen (`chrome` in `src/look.ts`).** The screen of Yonder has
  the tab bar, the buttons, the switches, the menus, the alerts and the attach sheet of iOS. A style that sets
  `"chrome": "native"` has them too, with the routes, the counts, the badge and the accent of the style; a style with no
  `chrome`, with `"page"`, and an own screen draw all their controls themselves, as every theme did before the key. A
  value that is not valid keeps the controls of the page.
- **A style with `chrome: "native"` and the glass off keeps the flat bar and the flat buttons of the page.** `flat` in
  `src/chrome.ts` sends no bar and no button then, and the page takes no place of the bar of iOS, so its flat bar goes
  edge to edge. Only the switches are those of iOS: a switch of iOS is not glass.
- **A full-screen own screen still hides the native chrome.** It covers the whole screen, and `.own-screen` is one of the
  `SCREENS` of `src/chrome.ts`, so the bar and the buttons hide under it. A page in a tab (`.page-tab`) is not one of
  those screens, so the bar stays over it.
- **`bridge/native-chrome-e2e.ts` checks the policy with a stub of Tauri.** It reads the state that the page sends to
  `native_chrome` at 402 by 812, so a style with the key, a page in its bar, the glass off and an own screen are checked
  with no phone. The bar itself is Swift: only the iPhone shows it, so that part waits for the migration.
- **`native_chrome` returns a version, and the page sends a feature only to a version that has it.** The comment of
  `yonder_native_chrome` in `NativeChrome.swift` lists the versions. -1 means that the native side showed nothing.
- **A native control cannot follow a view that moves.** It hides during a slide, a swipe back and a scroll, and the
  control of the page moves. In the simulator, a native pill was a frame or more behind its row.
- **Model, Effort and Permissions are sections of one native menu.** A submenu opens a second menu over the first.
- **New Swift code goes in `Island.swift` or `NativeChrome.swift`.** A new file must also go in the Xcode project.
- **The blur over a conversation is in the page.** A native view covers the whole web view, also the name and the tabs.
- **The tab swipe starts only on a tab.** Else the swipe up that leaves the app opens the tab over the thumb.
- **The swipe of a row is in the web view (`useSwipeOpen`).** `.swipeActions` of SwiftUI works only on a native `List`.
- **The hidden inputs of the attach sheet are at the top of `<main>`.** An open agent hides the title bar.
- **The dots of the chat are CSS circles, not the ⏺ symbol.** iOS shows the symbol as a color emoji.
- **A message of the user shows all its pictures, and 5 or more stack as a grid with "+N" (`MediaRow`).** A turn of
  the agent gives 8 at most, so a long list of files does not fill the chat. A share of 10 photos showed only 8.
- **The hidden tiles of a stack stay in the page.** The swipe of the viewer reads the pictures of the chat from the page,
  so a tile that is not there cannot be reached. "+N" opens the fourth tile in the viewer, not a bigger grid.
- **The `Phone chrome:` lines of `call.log` are temporary.** Remove them when the `UITabBar` shows on a real iPhone.

## The native shells

- **The shake to undo is native.** The motion events of the web view need a permission prompt.
- **`src/main.tsx` also sets the viewport with no zoom.** An update over the air does not change an old `index.html`.
- **The window keeps the portrait view ("Yonder patch" in `ios/tao`).** The plist lists landscape for the video player.
- **The Face ID lock covers the app in the background (`src/Lock.tsx`).** So the app switcher shows no agents.
- **The lock keeps its state through a new load of the page (`kept`).** Else each update of the screen asks for Face
  ID again. Only a load of the type `reload` or `back_forward` reads it, so a new start always locks.
- **iOS reports a lock of the phone about 10 seconds late.** So the app asks for a background task (`phone_lock`).
- **On iOS, the keyboard covers the web view.** Else WebKit moves the page up, and the user can scroll the whole app.
  On iOS 26 a size check alone misses the keyboard, so a text field with focus counts too.
- **Native code removes the bar over the keyboard (`hideFormBar`).** Else the keyboard is taller, with black around it.
- **The close of the keyboard has a transition (`data-closing`).** `visualViewport` gives the end position at once,
  so else the page jumps. The curve came from a recording of the iOS 27 simulator.
- **The dialog plugin opens the photo library (PHPicker) and the Files app.** A file input first shows a sheet.
- **The web wake lock fails with `Permission was denied`.** So the native `awake` keeps the screen on. Android has none.
- **The phone never starts a call by itself.** iOS needs a tap for the microphone and the sound.
- **iOS can end the microphone track in the background.** The call then gets the microphone again. Nobody tested a
  locked iPhone yet. If the microphone stops there, move the audio to native code.
- **ActivityKit takes 4 KB at most for each update, and the widget cannot load a file.** So the favicon goes as base64.
- **Not tested on a real iPhone: the Now Playing artwork of a call, Control Center and the Action button.**
- **`ios/swift-rs` is swift-rs 1.0.8 with one change, for the link of a release build with Xcode 27.** Delete it when a
  later swift-rs fixes Brendonovich/swift-rs#81.
- **`bun run ios` removes `FORCE_COLOR`.** Else the Xcode build step fails with "3 isn't a known arch".
- **The archive of Tauri is not signed, so the export keeps no entitlement.** `ios/store/entitle.sh` signs it first.
- **The Android app has no Live Activity, no CarPlay, no watch app, no native glass controls and no recent photos.**
- **An Android call keeps a foreground service on (`CallService.kt`).** Else a lock of the screen ends the microphone.
- **The back gesture of Android has its own handler (`onBackButtonPress`).** The default of Tauri ends the app.

## Store rules

- **The phone has no link to buy a plan.** The App Store allows one only in the United States (guideline 3.1.1), and
  Google Play only in its billing choice program.
- **The Photos button of Android uses the photo picker.** Google Play allows the permission to read all photos only
  for apps about photos.
- **The iPhone app is for the iPhone only.** The web view of an iPad sends the user agent of a Mac, so `phone` in
  `src/bridge.ts` is false there. Nobody tested an iPad.
- **`ITSAppUsesNonExemptEncryption` is `false`.** The encryption is the WebCrypto of WebKit, the encryption of iOS.
- **App Store Connect refuses an extension with another version than its app, or with no `CFBundleDisplayName`.**
- **A copy from Google Play does not update a copy of Yonder.apk.** Google Play signs with its own key.
- **Only Yonder.apk updates itself; the Play build has no install permission.** Google Play forbids an app that
  updates itself outside Play. So `REQUEST_INSTALL_PACKAGES` is in `android/gen/android/app/src/apk/AndroidManifest.xml`, which only
  `android/release.ts` adds (`YONDER_APK`), and the page also asks `play()`.
