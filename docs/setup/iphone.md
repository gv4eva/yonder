# Set up Yonder on the iPhone

The iPhone app needs iOS 17 or later.

## Install

1. Install Yonder on a computer first: [macOS](macos.md),
   [Windows](windows.md) or [Linux](linux.md).
2. Get Yonder from the
   [App Store](https://apps.apple.com/app/yonder-voice-coding-remote/id6818920603).
3. Open the app, and scan the QR code of your computer.

To add another computer later, open **Settings › Environments › Pair a
computer**. The phone stays connected to each computer.

The iPhone app comes with an Apple Watch app: a Talk button, the call and
the list of your agents. Outside a call, the watch shows the list from
its last call. CarPlay is not ready: it waits for an entitlement of
Apple.

## Build from the source

You need a Mac with Xcode.

- `bun run sim` builds the app and opens it in the iOS simulator. Set
  `SIM` to the ID of a simulator.
- `bun run install-ios` installs a debug build on an iPhone on the cable.
  Set `IPHONE` to the ID of the iPhone.

The simulator has no camera. To pair it, make a code on the Mac with
`curl -X POST http://127.0.0.1:7787/relay`, and approve it with Touch ID.
Put the `link` of the answer on the clipboard of the simulator with
`xcrun simctl pbcopy <UDID>`. After a failed scan, the app shows a field:
paste the link there.

A fork must use its own bundle ID and Apple team ID. Change the bundle ID
in the Tauri configs. For pushes to your own phone app, put `APNS_TEAM_ID`,
`APNS_KEY_ID` and `APNS_TOPIC` (the bundle ID) in `~/.config/yonder/.env`,
and the key as `~/.config/yonder/AuthKey_<APNS_KEY_ID>.p8`. The computer
then sends the pushes straight to Apple.

### After a new `tauri ios init`

`tauri ios init` writes `ios/gen/apple` again. Put back the targets and
the settings of `ios/gen/apple/project.yml` with `git diff`, then run
`xcodegen generate` in `ios/gen/apple`. xcodegen needs the folders
`Externals` and `assets`.

The decisions and the limits of the phone apps are in [the wiki](../wiki/phone.md).
