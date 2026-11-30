# Apple Watch

The watch app is the car screen on the wrist: a Talk button, the call, and the list of the agents. It is plain
SwiftUI, because the watch has no web view. The code: `ios/gen/apple/YonderWatch/`, and `CarCall.swift` and
`WatchLink.swift` in `ios/gen/apple/Sources/yonder-ios/`. The call is the call of the car: see `carplay.md`.

## Rules of Apple that decide the design

- **watchOS opens a WebSocket only during a CallKit call** (TN3135), and the relay and the voice agent both use
  WebSockets. So each call is a CallKit call, and `CarCall` starts only when CallKit activates the audio session.
  Outside a call, the watch cannot reach the computer, and it shows the list of the agents from its last call.
- **The system call screen of watchOS takes no background.** CallKit allows only an icon and a caller name.
- **A failed call shows only "Call Failed" from CallKit, and the app then closes.** So `problem` is in `UserDefaults`.
- **watchOS does not ask for the microphone by itself**, and gives silence with no permission. So `talk()` asks first.
- **`UIBackgroundModes` has `voip`, with no PushKit.** If watchOS or App Review refuses it, try `audio`.

## Traps

- **Most watches are arm64_32, where `Int` has 32 bits.** The milliseconds since 1970 as `Int` stopped the app at
  once, so `CarCall` uses `Int64`. Watch for the same overflow in all code that the watch shares.
- **The watch never calls `setVoiceProcessingEnabled`**, a likely crash there. `.voiceChat` gives the echo cancellation.
- **The microphone can have 3 channels, and the converter to mono gives only silence.** So `tap()` in `CarCall`
  mixes the channels itself. The mix is at most about 0.01 of full scale, so the gain is 4: a gain of 12 clips.
- **The watch has its own path for its key, `/watch-key`.** So an older bridge refuses it and keeps the key of the car.
  The bridge keeps the key as `watch` of the phone, so Revoke of the phone removes the watch too.
- **Each watch call sends its first 15 seconds of sound to `/paste` of the bridge**, to check the microphone.
- **Tauri runs xcodebuild with `-sdk iphoneos`**, which forces the iPhone SDK on the watch target. `ios/bin/xcodebuild`
  replaces it with a destination.
- **`xcodegen` removes a key that is only in an Info.plist.** After it, put back the committed
  `yonder-ios_iOS/Info.plist`. A new Swift file needs `xcodegen`, because `project.pbxproj` lists each file.

## Not tested and not built

- **Not tested:** the call with the wrist down. The simulator always allows WebSockets, so only a real watch tests it.
- **Not built yet:** a complication, an App Intent for Siri and the Action button, and a fresh list before a call.
