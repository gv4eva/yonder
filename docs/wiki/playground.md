# Playground

The playground is the whole app with made-up data and no bridge: the demo of onboarding, the preview of a theme, and
the demo of yonder.so. The code: `src/playground/index.ts`, `src/playground/data.ts`, `bridge/playground-check.ts`.
`?playground` in the address opens it, and `&screen=<name>` opens it on a screen.

- **The playground sits behind `toBridge` and `toolText` of `src/bridge.ts`.** All requests of the screen go through
  them, also the requests of an own screen (`src/api.ts`). So each new feature uses the demo data with no extra code.
  A fake bridge at the level of each component would need a copy of each screen.
- **The data lives in the screen, not in a test bridge.** A phone with no computer and yonder.so have no bridge. A test
  bridge with fixtures (`bridge/fixtures/themes-mock.ts`) runs only on a computer with Bun.
- **The data has the types of the app** (`Worker`, `Cli`, `Schedule`). A new required field shows as a type error in
  `src/playground/data.ts`, so the demo does not fall behind the app.
- **Real and made-up agents never mix.** The playground is a mode of the whole page, with the address
  `http://playground.invalid` for the bridge. A request that misses the playground fails, and never reaches the real
  bridge. The samples of the old demo showed in the list of a real computer, and each action on them needed a guard.
- **The one exception is `GET /ui`, on a computer.** It reads the files of the own screens, so a theme shows in the
  demo. It changes nothing. A phone in the demo shows only the samples of the build.
- **The demo opens from each place where a new user decides:** the pairing screen of the phone, the Welcome screen
  of the Mac, the Look step of the setup, the offer on an empty list, and Settings › Appearance.
- **Leave goes back to the place that opened the demo.** The Look step passes `back`, and the setup opens at that step
  again (`backFrom`). The demo is a new load of the page, so without this the setup of the Mac was gone after the demo.
- **The Look step of the setup is the demo, not a page of the wizard.** A look shows best on the whole app, so the step
  opens the demo with the look card open (`src/LookBubble.tsx`), and Continue goes back to the setup. The setup keeps
  the screen before the demo and the picks of the Agent step in `setupCarry`, because the demo is a new load of the page.
  A frame would run a second copy of the app, and on iOS its buttons get native twins over the real screen.
- **The look button shows only in a demo that the app opened** (`tour`), not for `?playground` in the address. The
  theme pictures and the checks use the address, and their pictures must show no button.
- **A pick in the demo is a real pick of the device.** `pickScreen` saves it, and the phone sends it to `phone.json` at
  its next sync after Leave. A second store for the demo would need a step to copy the pick out of it.
- **The look card has no scrim.** The demo under it still takes taps, so a person tries a look on each view.
- **A tap changes the data in memory, and a reload starts again.** A new agent or a message runs for 3 seconds and
  answers with one line. A demo that keeps state between visits would need a store, and a demo needs none.
- **The approval comes 20 seconds after the start** (`ASK_AFTER`). An approval at the start covers the list, and the
  first look of a new user is the list.
- **`bun run check-playground` fails on each request that the playground does not answer** (`misses`), on an error of
  the page, and on a request that leaves the page. So a new path or tool of the bridge gets its demo data before it
  merges. The check runs in CI.
- **The theme check (`tryPage` in `bridge/ui.ts`) takes its agents from the same data.** The check of the surprise
  looks in `bridge/themes-e2e.ts` keeps its own three agents, because it tests their states.
- **The demo of yonder.so is still its own copy** (`Demo.jsx` in the landing repository). It also shows the call, CarPlay
  and the Watch, which the app has no demo for. To use the app there, yonder.so needs a build of the app in its own
  deploy.
