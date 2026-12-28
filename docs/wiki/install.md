# Install the app

This part tells how a build of Yonder reaches a computer and a phone: the screen over the air, the Mac app, the
versions, the update server, production and the crash reports. The install steps for users are in `docs/setup/`.
The code: `src/front.ts`, `src/screen.ts`, `src/link.ts`, `version.ts`, `updates/`, `src-tauri/release.ts`.

## The screen over the air

- **The bridge builds and serves the screen, and the apps load it from the bridge.** So a change of the screen
  (`src/`) reaches the Mac and the phones in seconds, with no build of an app and no store.
- **The phone runs the screen of the computer in use.** A switch to another computer on the phone also switches
  the screen, with no tap and no tool. Before, the phone took new screens from one computer only, which the user
  picked at "Screen updates". That pin went: a user who tests a branch on one Mac while another Mac runs `dev` had
  to tap the other computer each time, and an agent could not do it, so the phone waited with `other computer`. The
  checks of `pick` (`src/screen.ts`) still apply after a switch: the needed app, the bad mark and the screen of the
  install. So a switch between two computers with different builds costs one download and one load at a quiet
  moment, and a screen that failed stays marked. A bundle is not signed yet, so each paired computer that the phone
  uses can run its code on the phone (SECURITY.md). A phone with an older screen keeps the old rule until it loads
  a screen with this change once. Limit: the build is the count of the commits, so a branch and `dev` can both
  be `3.0.N` with other code. The phone then keeps the screen that runs after a switch, and a bad mark of one
  also holds the other, until a commit makes the counts differ.
- **A new screen loads only at a quiet moment, so a phone in use can run an old screen for a long time.** The
  phone loads it in the background, and in front only under the native cover, which is on iOS 26 only. A page of
  the Settings, a dialog or a list that is not at its top also holds it, in the background too. So an iPhone on
  iOS 18 that stays in front, or goes to the background with Settings open, keeps the old screen. This hid a new
  screen for more than 40 minutes after a merge.
- **So the phone says that a new screen waits, and tells the bridge why** (`report` in `src/front.ts`). Settings
  shows "N is ready" with Update in place of "Up to date". Each ask of `/front` sends the build that runs, the
  build that waits, and one word for the hold: `call`, `talk`, `in use`, `needs app N`, `failed`, `no room`,
  or `download failed`. A phone with a screen from before the change above can also send `other computer`. The hello of a phone gives only the screen build at its connection. The
  last one also goes in the start record, one time in a page: an iPhone on 3.0.1411 never saved the screen of
  3.0.1419, also through a cold start, and the cause left no trace.
- **`rebuild_app` is the one update command** (by voice, by an agent, by Update, and from another computer). It
  gets the newest commit of the branch with `git merge --ff-only`, builds what changed, restarts the bridge when
  `bridge/` changed, and touches `update-take`. For 10 minutes, `/front` then gives `take`, and each device loads
  the newest screen also in front. A call, a talk and typed text still hold it, because the user can dictate the next
  message right after "update Yonder". The order is a file, because the update can restart the bridge. The fetch
  has a limit of 30 seconds, because it runs in the process of the bridge.
- **`rebuild_app` also orders each device to install its newest native app** (`install` of `/front`, one time for each
  order). The Mac app of a download installs as a click on Update does, and waits until no call is live. On a
  download, `rebuild_app` asks the update server itself, so its answer says if the Mac app is up to date. The bridge
  reads the version of that app from the `Info.plist` of the bundle, because a download has no `version` file.
- **A phone with a connection and no report runs a screen from before the report** (`old screen`). It ignores
  `take`, so it takes the new screen only at its next quiet moment, such as when the user leaves the app.
- **The rebuild of the Mac app waits until no call is live** (`installAfterCall`). It quits Yonder. A voice update
  ends its own call, so the rebuild starts some seconds later.
- **Nothing can install a native phone app from far away.** A screen that needs a newer app waits until the user
  installs it from TestFlight or the store, and `rebuild_app` names it with `needs app N`. A phone that is closed
  gets the order only when the user opens the app.
- **A bundle that does not show the app in 8 seconds gets a bad mark**, so a broken build cannot lock the phone
  out. The 8 seconds count only while the page is in front (`startCheck`, `held`): a page in the background shows
  the app only in front, and iOS can freeze it. Else the next start marks a good screen bad.

## The black screen of the iPhone

The iPhone can show a black screen after a new load of the page. The page still runs and takes the taps, and only a
restart of the app helps. Keep each of these rules:

- **`paint_window` paints only the window of the web view.** It painted each window of the scene, also the
  text-effects window of UIKit, which floats over the app. That covered the app with the color of the page.
- **`still` in `src/link.ts` stops each animation, and the page loads 1.5 seconds later.** A teardown of the page
  while a CSS transform animation runs makes WebKit show only the background of the page, for good.
- **Do not make the 1.5 seconds shorter without a new test.** The number comes from one test, not from a limit.
- **An update waits while the talk view is open** (`hold.talk`). Its orb moves by script, which `still` cannot stop.
- **A hidden field never holds an update.** The hidden text area that takes ⌘V with no field in focus keeps the
  letters that the user types after it. It held each new screen of the Mac until the app started again.
- **A second cause remains: a new load after a conversation was on the screen can show black, also with `still`.**
  A probable cause is a failed request to the GPU process of WebKit. So the iPhone loads a new page only in the
  background, under the native cover, or when the user accepts it (`accept`, `hold.dirty`).
- **`heal` does not help with this black screen**, because `#root` is not empty.

## The Mac app

- **The signature of an installed app must stay the same.** A new signature makes macOS ask for each permission
  again. So `bun run release-app` never changes `/Applications/Yonder.app`, the app of `bun run install-app`.
- **Only the copy for other Macs has the updater** (`YONDER_RELEASE`). An update of the source app puts a Developer
  ID build in its place: a new signature, and the end of the updates from the source.
- **The copy for other Macs is public, so it must not carry private data.** The compiled bridge does not hold
  `CLAUDE.md` or this wiki. `release.ts` stops when a binary names the folder of the repository or a private name.
- **`release.ts` takes the helpers from `externalBin` of `tauri.conf.json`.** A second list can miss a helper, such
  as `yonder-auth`, and then the Google sign-in does not open.
- **The bundle ID is `so.yonder.mac`, not `so.yonder.app`.** Tauri cannot make the update archive for an ID that
  ends with `.app`. The phone apps keep their older ID: TestFlight, the subscriptions and the push topic use it.
- **Each command of `main.rs` needs a permission** (`AppManifest` in `src-tauri/build.rs`,
  `capabilities/default.json`), because the page runs from the bridge, a remote origin. Without it, Tauri refuses
  `check_update`, the page drops the error, and Check says "Up to date". Such a copy needs the DMG one more time.
- **A native update installs only after a click or `rebuild_app`, and never during a live call.** The bundle on disk changes
  only just before the restart, so the bridge never serves the new screen to the old app.

## Versions

- **The version is "3.0.N", and N counts the commits** (`version.ts`). So each commit gives a higher version, and
  one number tells which of two builds is newer.
- **The "3.0" never changes.** It only makes each version higher than each older "2.B.N" and "1.N.0", for the Mac
  updater, App Store Connect and the Android version code (3000000 + N). Google Play allows 2,100,000,000 at most.
- **The older forms still run.** In "2.B.N", B counted the commits that changed a native shell. `count` in
  `src/screen.ts` and `shellChanged` in `bridge/main.ts` still handle them.
- **One commit gives one N on `dev` and on `main`**, because `main` only moves forward to a commit of `dev`. A pull
  request merges as a squash, so the history stays linear and N stays right. The count needs the full history.
- **A phone app runs a screen only when the app is new enough** (`needs` in `version.ts`, `pick` and `fits` in
  `src/screen.ts`). A screen can call a native function that an older app does not have. `needs` is the N of the
  last change of `ios/` or `android/`. `bun src/screen-check.ts` checks the rules.
- **`Native-Optional: yes` in a commit message takes the commit out of `needs`.** Use it only when each new native
  part has a fallback in the page. Else each later screen waits for the new phone app.
- **A plist, the share extension, the notification extension, the Watch app and `project.yml` do not count.** A
  screen cannot call them. Else each build number in a plist counts, and each older phone gets no new screen.

## Update server

The code: `updates/worker.ts`, `updates/pick.ts`, `updates/state.ts`. The server answers the Mac app, the bridge of
Linux and Windows, and the Android APK.

- **It exists for a slow rollout, a stop switch and a rollback.** The commands change only its state.
- **An install keeps a random ID, and the server hashes it into a bucket from 0 to 99.** So an install stays in or
  out of a rollout. An install with no ID gets a new version only at 100%.
- **The Mac app installs only an update that the release key of Yonder signs** (`plugins.updater` in
  `tauri.conf.json`). So the server and the download cannot give a copy other code (see `SECURITY.md`). Each copy
  trusts only this key: without the private key, no copy can update again.
- **An install takes an older version only with the rollback mark** (`version_comparator` in
  `src-tauri/src/main.rs`, `accept` in `updates/pick.ts`). The Mac can go back only to a version whose signature
  the server has. Android cannot go back to an older APK, so `rollback` refuses Android: use `halt` there.
- **A click on Update asks the server again, and installs the version of that answer.** The Mac downloaded the
  first version that it saw and installed that download at the click, hours later. The restart then showed the next
  update at once: 3.0.1391, then 3.0.1397 on the same click. A newer answer now stops the old download.
- **A build that the user picks (`build` in config.json) comes before the rollout, the stop switch and the
  rollback, but not under the minimum.** The user chose it. A pick under the minimum would move the install up and
  down, because the minimum always gives the version out now.
- **A picked Mac version with no signature gets 204, not 404.** On a 404 the Mac asks `latest.json`, the newest
  version. A copy with a pick never asks the static files, for the same reason.
- **A copy built from the source hides the pick.** It updates from its source (`rebuild_app`).
- **Yonder.apk downloads and installs its own update (`Updater.kt`), as TestFlight does.** A tester opened GitHub
  in the browser for each native build, and there were ten in two days. The app downloads the new APK while it is
  open, and installs it when it goes to the background with no call. Android 12 and newer install it with no dialog,
  because the app updates itself (`setRequireUserAction`).
- **The download needs the app in front.** Android freezes an app a few seconds after it goes to the background, and
  the download then stopped with a `SocketException`. So the background install only takes a file that is here.
- **The first update needs one tap on Update.** Android asks once to allow Yonder to install apps, and then drops
  that install. The app starts it again once the user allowed it. Each later update is silent.
- **A tap on Update shows the dialog of Android, and the install ends the app.** Android does not open it again, so
  the user opens Yonder again. The silent install runs only in the background for this reason.
- **A copy older than the self update opens the APK link once more**, because it has no `install` function.
- **The answers carry `Cache-Control: no-store`.** So a browser never gives an old DMG after a release, and a
  release needs no purge of the cache.

## Production

- **Two branches.** `dev` is staging: each pull request merges into `dev`, and each merge releases a build for the
  testers. `main` is production: it only moves forward to a commit of `dev`, and no commit is made on it.
- **The reason: production gets a build that staging ran, with the same version.** One commit has one N on the two
  branches (see "Versions"), and production skips the versions that it does not release.
- **`bun run release` moves `main` to the newest `v*` tag on `dev`, or to an older one that you name.** Only the
  release workflow pushes tags, after a build that uploaded. An older version can go out because each version keeps its
  files on its GitHub release (`filesOf` in `version.ts`), so production can take a version that the testers ran for days. A merge whose build still runs or failed has no tag, so it does not go to production.
- **A bad release reaches each user at once.** `bun run rollback production all` gives the version before back to
  the computers. The stores and Android cannot go back: revert the pull request on `dev`, and release again.
- **The promotion sends Apple no iPhone build that is older than its version** (`behind` in `version.ts`). The iPhone
  app builds only when its native shell changes, so the newest build can hold an older screen, and an approved build
  cannot come back. The App Store step then stops, and it names the files.
- **No MCP tool releases**, because a user of Yonder never releases Yonder. The release workflows and the `release`
  skill of the maintainers are outside this repository. `promote.ts` has the steps of production.

## Crash reports

Errors and panics go to Sentry, so that an agent can fix a crash from its report. `docs/data.md` tells the users
what goes up. The code: `src/main.tsx`, `useReport` in `src/bridge.ts`, `start_sentry` in `src-tauri/src/main.rs`
and `ios/src/lib.rs`.

- **Only an official build sends. A build from source sends nothing.** The DSN is a build-time setting,
  `SENTRY_DSN`, and it is not in the source. A build with no DSN starts no Sentry client. A debug build and the dev
  server send nothing either. A build on a Mac of the maintainers with the DSN in `~/.config/yonder/.env` sends too.
- **The bridge and its agents do not get `SENTRY_DSN`**, because a Sentry SDK of another project reads it too.
- **Only errors and panics go up: no traces and no session replays**, because the screen shows what the user says.
- **A breadcrumb of a request keeps only the method and the status** (`beforeBreadcrumb`). Its address can hold a
  local file path, the install ID or a query string. The breadcrumbs of a dictation hold no words of the user.
  Each event of the Rust code leaves out the host name of the computer (`server_name`).
- **No source code goes up.** The build deletes the source maps after their upload, so the bridge serves none.
- **A test page sends nothing**: a page on a port other than 7787 with no Tauri, and a page that Playwright drives
  (`navigator.webdriver`). Else a probe of an agent sends false errors.
- **The Android app sends nothing from an emulator** (`YonderApp.kt`): Firebase Test Lab, or a first ABI of x86
  that is not a Chromebook. Google Play tests the app on x86_64 emulators with the model name of a phone, and
  their own graphics crash with no frame of the app. The web layer still sends from them.
- **Each expected state of the user gets a pattern in `ignoreErrors`**, such as no microphone permission. An issue
  that an agent only resolves in Sentry comes back on its next event.
- **Not covered: crashes of Swift and Objective-C code** (CarPlay, the Live Activity, the share sheet, the Watch
  app, the plugins of the iPhone). The crash logs of App Store Connect have those.
