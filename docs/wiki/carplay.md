# CarPlay

CarPlay is one app with a car mode. The phone keeps the full React app. The car gets only the CarPlay screen and a
call in Swift. The code: `CarPlay.swift`, `CarCall.swift`, `CarLink.swift` and `CarStore.swift` in
`ios/gen/apple/Sources/yonder-ios/`, `ios/tao`, and `CAR_TOOLS` and `/car` in `bridge/main.ts`.

## Decisions

- **All of the car is plain Swift.** CarPlay can start Yonder with no phone screen, and Tauri then does not start.
  WebKit also starts a microphone only in a web view that is on the screen, and in the car the iPhone is often locked.
- **The rules of the car are on the bridge** (`GET /car`). So a change needs no new app and no App Review.
- **The car tools are an allow list** (`CAR_TOOLS`). A new tool stays off in the car until somebody adds it.
- **The car call has its own key.** The web view keeps the key of the phone in IndexedDB, where Swift cannot read it.
  The bridge keeps the public key as `car` of that phone, so Revoke of the phone also removes the key of the car.
- **The Keychain items use `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`**, so a call can start on a locked iPhone.
- **`ios/tao` is tao 0.37.1 with two patches.** One is for the car (`declared_configuration`): tao gives its own scene
  delegate to each scene, so else CarPlay never calls `YonderCarScene`.

## Rules of Apple that decide the design

- **The voice control template cannot be a tab.** The CarPlay Developer Guide of June 2026 allows only grid,
  information, list and point of interest templates in a tab bar. Another template is an exception at runtime.
- **The microphone is allowed in the car only while the voice control template shows.** So the audio starts after it.
- **Voice is the first mode of the app, a rule of CarPlay.** So a call starts when the car first shows Yonder.
- **The entitlement `com.apple.developer.carplay-voice-based-conversation` waits for Apple.** It is only in
  `simulator.entitlements`. In a device build, the profile must have it, or the signing fails.

## Limits

- **Four guards of `CarCall` must stay.** The tool calls run on the main actor, else two threads change the words of
  the call. The end handler does not hold the call, else each call stays in memory. A failed start closes the audio
  session, else the music of the car stays paused. A microphone of 0 Hz ends the call, else the app crashes.
- **The car screen and the car call are not tested.** `ios/carplay-sim.m` turns on the CarPlay screen of a simulator,
  but `simctl io screenshot` times out on that screen, and no tool can tap it.
- **Not in the car call yet:** the checks of `voice.ts` for a busy agent, a request in parts and wrong fixed words.
