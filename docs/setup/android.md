# Set up Yonder on Android

The Android app needs Android 7 or later.

## Install

1. Install Yonder on a computer first: [macOS](macos.md),
   [Windows](windows.md) or [Linux](linux.md).
2. Download [Yonder.apk](https://download.yonder.so/Yonder.apk) on the
   phone, and install it.
3. Open the app, and scan the QR code of your computer.

The app updates itself. The first time, tap Update in Settings › General,
and allow Yonder to install apps. Each later update installs by itself
when the app is in the background.

## Build from the source

The Android app runs the same React code in `src/` as the iPhone app, in
its own Tauri shell in `android/`.

### Set up

1. Install Android Studio. Its Java (JBR 21) runs Gradle. Gradle does not
   run on Java 8.
2. Install the NDK with the SDK manager of Android Studio, or run
   `sdkmanager "ndk;29.0.14206865"`.
3. Run `rustup target add aarch64-linux-android`.

`bun run android ...` sets `JAVA_HOME`, `ANDROID_HOME` and `NDK_HOME` when
they are not set, and runs the Tauri CLI with `TAURI_APP_PATH=android`.

### Commands

- `bun run emu` builds the debug APK for arm64, starts the emulator when it
  is off, and installs and opens the app. Set `EMU` to the name of an
  emulator. Make one in the Device Manager of Android Studio.
- `bun run install-android` installs the debug APK on a phone on the USB
  cable. Turn on USB debugging on the phone first.
- The APK is
  `android/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk`.
- In a worktree, set `CARGO_TARGET_DIR` to the `android/target` of the main
  checkout. The first build compiles all of Tauri for Android.

### After a new `tauri android init`

`tauri android init` writes `android/gen/android` again. Put these edits
back with `git diff`:

- `MainActivity.kt` and `CallService.kt` in
  `app/src/main/java/com/vladartym/yonder`.
- `app/src/main/res/drawable/ic_call.xml`: the white bird in the
  notification of a live call.
- `app/src/main/AndroidManifest.xml`: the permissions for the microphone,
  the foreground service and the wake lock, the `CallService` entry,
  `adjustResize`, and no TV launcher.
- The icons: run
  `TAURI_APP_PATH=android bunx tauri icon android/icons/icons.json`. Then
  delete the desktop and iOS icons that the command writes in
  `android/icons`.
- `app/build.gradle.kts` and `app/proguard-rules.pro`: the release signing
  and the keep rule.

### Test in the emulator

1. Run `bun run emu`.
2. Make a pairing code: `curl -X POST http://127.0.0.1:7787/relay`, and
   approve it.
3. Tap "Scan the code", allow the camera, then press back
   (`adb shell input keyevent 4`). The field for the link shows. The
   camera of the emulator shows only a test image.
4. Put the link in the field through the DevTools of the web view: open
   `chrome://inspect` in Chrome on the computer. Do not type the link with
   `adb shell input text`, because the link has `%`, `&` and `?`.
5. Take a screenshot with `adb exec-out screencap -p > shot.png`. Tap with
   `adb shell input tap <x> <y>`, in pixels.
6. Remove the pairing of the emulator when you are done
   (`DELETE /relay?phone=<public key>`).

The decisions and the limits of the phone apps are in [the wiki](../wiki/phone.md).
