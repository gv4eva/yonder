# Apps

The Canvas tab shows what the agents make and ask: the pages (artifacts), the web sites of the computers, and the
approvals. The code: `src/Canvas.tsx`, `bridge/canvas.ts`, `bridge/shot.ts`, and the tools `show_app`, `build_app`,
`change_app`, `remove_app` and `ask_user` in `bridge/main.ts`. The checks: `bridge/canvas-check.ts`,
`bridge/canvas-e2e.ts`. For the tunnel of a site, see `preview.md`.

## A page in a frame

- **A page shows in `<iframe sandbox="allow-scripts" srcdoc>`, with the origin `null`.** It cannot read the app, its
  storage, its keys or the other pages. It gets no native ability (App Review Guideline 4.7.2). It cannot call a
  command of Tauri, because Tauri gives its commands only to the main frame. `bridge/canvas-e2e.ts` checks this.
- **`/media` serves a page with `content-security-policy: sandbox allow-scripts`.** So the sandbox also holds when a
  page opens as an address.
- **A page sends data to its computer only with `yonderSend`.** The viewer posts it for the page. The bridge writes it
  as a file of 10 KB or less, only into the `inbox/` folder of that app. The page still cannot call the bridge.
- **A page never opens by itself.** A page of an agent, or of another program on the Mac, shows in the chat and in
  the Canvas tab. Else the page covers the work of the user in Yonder. A page of the voice agent opens in the call.
- **The card of a page in a chat shows a still, not the live page.** An app opens only on a tap, as a document, for
  the App Store. The bridge draws the still with headless Google Chrome (`bridge/shot.ts`). There, the rule
  `connect-src 'none'` stops each call to the bridge or to a server. With no Chrome, the card shows the icon.
- **The pages go through the encrypted link of the relay, not through the tunnel.** So Cloudflare never sees a page.
- **A page is one HTML file of 1 MB or less.** A larger page must run as a site.
- **An icon from an agent is an SVG of 20 KB or less, and the app shows it as `<img>`.** So its scripts never run. An
  uploaded icon is 64 KB or less, because each load of the list on the phones has the icons.
- **On iOS, a text field of a page tells the app that it has the focus (`TYPING` in `src/Canvas.tsx`).** The app then
  runs its own keyboard code, so a sheet at the bottom of a page sits on the keyboard.

## The list of the apps

- **An app that the user removed stays removed (`dropped` in `canvas/state.json`).** A new version of an archived
  page stays in the archive, does not open and sends no push. Else the archived apps of the agents come back.
- **`/canvas` gives the archive only with `?all`.** Else a phone with an older screen, which knows no `archived`, puts
  the archived apps back in the list.
- **A delete forever keeps the files in `canvas/.trash` until the next delete.** So `undo` can bring the page back.
- **Only some sites show: an open tunnel, a starred site, an added address, or the site of an open agent.** Else the
  list fills with many tunnels that nobody can identify. So a site has no switch, and it goes when its agent closes.
- **A folder that an agent moved into counts for its sites only when it is a git worktree (`sitesOf`).** Else an
  agent in a parent folder of many projects gets each server in it as its site.
- **On the Mac, a site opens in a frame of localhost, with no tunnel.** A site that refuses a frame (`framable` in
  `bridge/preview.ts`) opens in the browser of the Mac. On the phone, a site opens in the browser inside Yonder.
- **The tab shows a dot, not a count, while approvals wait.** "1 Apps" reads as one app. The tab of an agent is "App"
  or "Apps" for the same reason: "Canvas 1" reads as a name.
- **The search is the first part of the list, sticky at its top.** Above the list, it pushes the tab bar under the
  round corners of an iPhone.
- **The old tool names `show_artifact` and `build_artifact` still work (`renamed` in `bridge/main.ts`).** So a client
  with an old list of the tools does not break. The descriptions still say "artifact", so a search finds them.
- **No built-in style has a rail of the starred projects.** It keeps the screen simple. An own style can turn it on.

## Approvals

- **Yonder never keeps or charges a card, and an agent never clicks Pay.** A payment needs the `link` of its payment
  page. Pay only opens that page, and the user pays there. So an agent cannot pay with a yes of its own.
- **A yes to an ask with Face ID counts only from a paired phone (`fromPhone`), or on the Mac after Touch ID.** The
  bridge asks for Touch ID itself (`ownerCheck`). Only terms and 1Password ask for Face ID.
- **`approvals.jsonl` has each answer, but never a code, a password or a card.**
- **The sheet waits while the user types a message** (`typingNow` in `src/App.tsx`): a text field has the focus and
  holds text. A sheet that opens then takes the focus, the keys of the phone close, and the next tap lands on Allow or
  Deny. The sheet comes when the field empties or loses the focus. Limit: while the sheet waits, only the sound and
  "Needs you" of the Canvas tab show the ask, so an ask can expire under a long draft. A text field of an own screen
  (a frame) does not hold the sheet.
- **An ask waits 10 minutes at most, and 5 for a payment.** So the agents get the yonder server with a timeout of 30
  minutes, and `/mcp` has no idle timeout. Else Bun ends a request with no answer after 10 seconds.
- **Not built:** computer use for native apps.
