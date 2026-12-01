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
