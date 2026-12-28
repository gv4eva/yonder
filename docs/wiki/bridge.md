# Bridge

The bridge is the MCP server of Yonder on a computer, and the only process that starts workers. The voice agent, the
screen and each agent are its MCP clients. The code: `bridge/main.ts` (each `registerTool` call is one tool),
`bridge/peer.ts`, `bridge/relay.ts`, `bridge/watchdog.sh`. The user page of the tools is `docs/mcp.md`.

## The tools

- **Each worker gets the MCP server `yonder` with `--mcp-config`.** So a new computer needs no change to the settings
  of Claude Code. Yonder does not add the server for the other sessions by itself: that changes the settings of the
  user, and gives each session tools that start and remove agents.
- **A download hides `restart_bridge` (`HIDDEN`).** A user of a download does not change the bridge. `rebuild_app`
  stays in the list, because the voice and the agents of a download must be able to update it too.
- **Nothing opens by itself.** No tool opens a pop-up card, and `preview` opens no site for an agent. Else a site
  opens while the user does something else. The chat already shows the results and the links.
- **`list_workers` gives a short list unless `full` is true.** The whole list of 274 agents was 485 KB, about 113K
  tokens, and a voice call refused it. `get_worker` gives the gist: else the voice agent reads a whole result aloud.
- **The `full` list cuts the text of each closed agent.** The phone polls the list every 3 seconds, and the relay
  cannot compress an encrypted answer. A list of 876 KB left the phone on "Reconnecting…".
- **`review_workers` uses Sonnet, not Haiku.** Haiku is faster, but on 24 agents Sonnet found work that another agent
  did already. Sonnet takes about 18 seconds for 24 agents.

## The agents

- **Claude Code gives the status of each agent (`claude agents --json --all`), and Yonder does not decide it.** A
  terminal session has no `state`, only `busy` or `idle`, so it never shows as waiting, unless it runs in herdr-core
  (see [workers](workers.md#herdr-core)).
- **A background shell or a sub-agent keeps a session `working` after its turn, and the agent shows "Monitoring".**
  A Monitor does not: Claude Code lists that session as `done`, so the agent shows as done.
- **Only an agent can reach its sub-agent, with the SendMessage tool.** So a message to a sub-agent asks its agent to
  pass the text on. A copy of a session cannot reach the sub-agents of the old session.
- **A stop of a session drops what Claude Code holds.** That is each typed message (`untaken`), and the prompt of a
  turn that started a moment ago (`resumed`, `unsaid`). The bridge puts them back in its queue. A notice of Claude Code
  about a background task is in the same queue, and it does not go back: else the next prompt carried its XML, and the
  chat showed it in the bubble of the user.
- **A message to a session with background work goes in with `typeIn`, also with Steer (`keepsWork`).** A stop and a
  resume killed each Monitor and the foreground command, and a background command that outlived the stop reported
  "exit code -1" to the next session, also when it worked. With Steer on, each message did this. Only a failed
  `typeIn` stops the session now. A session that waits on a question does not count, because Enter picks a menu item.
- **The text of a turn that ends while background work runs is a progress report.** The status stays running, so it
  sent no push before, and the user had to ask for news. It now becomes the result, with a push at most every 15
  minutes. The prompt of the agents asks for a Monitor that reports each step on a long job.
- **Limits of Claude Code for background work.** A Monitor stops after 30 minutes at most, and only the agent can arm
  it again. The service of Claude Code retires a session that is idle for 60 minutes. A command with
  `run_in_background` tells only its end. A stop writes "No response requested." as the reply of the stopped turn.
- **A slash command runs only when it starts the prompt.** So a message that starts with "/" goes alone as one turn.
  Else the blocks that the bridge adds become the arguments of the command.

## Summaries

- **A hidden `claude -p` on Haiku writes each summary.** It runs on the Claude subscription, so it costs no money.
  `--bare` cannot work, because it reads only an API key. Thinking is off: on low effort, Haiku thought for 30 seconds.
- **`/summary` never answers with an error, and the screen asks again.** Else one failure, such as the weekly limit
  of Claude, leaves the agent with no summary until the user opens it again.
- **With no Claude Code on the computer, the bridge makes no summary.** It does not use another CLI, because a key of
  that CLI can pay for each token.
- **A failure of Claude Code pauses the summaries of all the agents, not of one.** A signed-out Claude Code fails for
  each agent. Before, each finished agent tried again every 5 minutes, and each try read the chat again.
- **`OPENROUTER_API_KEY` has no part in the summaries.** It is the key of the judge (`bridge/judge.ts`). With no key, the
  judge stops at once and does not try again.

## Start, restart and rebuild

- **`restart_bridge` compiles the source first (`bun build`).** When that fails, the old bridge keeps running. A
  bridge that compiles can still stop at its start, so the watchdog keeps the last bridge that worked.
- **`install-app` has three traps.** It runs `bun install` first, because another agent can install a package only in
  its worktree. It uses `pkill -ax`: without `-a`, `pkill` on macOS skips its own ancestors, and the app is one. It
  stops the bridge before it opens the new app, else the old bridge stays.
- **`rebuild_app` gets the source and tells each device to load the new screen, and its answer names the build of
  each part** ("The screen over the air" in `install.md`). A second call while it builds gives the state, not an
  error. A test bridge never rebuilds the Mac app (`shellChanged`), because `install-app` quits the Yonder of the
  user.
- **A voice update ends the call when the voice agent stops talking.** So xAI does not bill the build time. When
  nothing is new, `rebuild_app` returns `upToDate` and the call stays on.
- **bridge.log names a hang of the bridge.** A bridge that stops answering leaves no crash report, because the watchdog
  kills it. So each line has the time, a sync command of more than 1 second writes its time and its command, and a
  timer that runs more than 3 seconds late writes the gap. Before a kill, the watchdog log names the children of the
  bridge, such as a `git fetch` that blocks it. Limit: a busy loop in JavaScript shows only as the gap, with no cause.
- **The watchdog opens Yonder when the app does not run, and never rebuilds the app.** So stop the watchdog before a
  quit for a longer time. A failed build keeps the old app, and the same source fails again.

## The grants of macOS

- **Full Disk Access: the bridge and the agents get the grants of Yonder.app.** macOS gives the grants of an app to
  each process that the app starts. The app stays the "responsible process" of each child and grandchild, but only
  while the app runs. An agent that runs keeps the responsible process that it had.
- **A process of the watchdog, of a terminal, or of an app that quit gets none of these grants.** Such an agent
  cannot read the `DevToolsActivePort` file of Chrome ("Operation not permitted").
- **So while Yonder runs, only the app starts the bridge.** The watchdog and `restart_bridge` only stop a bridge that
  the app is not responsible for. The new bridge then comes after about 15 seconds, in place of 2.
- **A bridge of the app stops a daemon of Claude Code that the app is not responsible for (`freeDaemon`).** A session
  with no daemon for about a minute dies, so the bridge waits until no session works. It checks only `~/.claude`.
- **Claude Code moves each session with no spare host into `~/.local/share/claude/ClaudeCode.app`.** Such a session
  has only the grants of that app, so the user adds that app to Full Disk Access. A grant to a version path
  (`~/.local/share/claude/versions/<version>`) stops at the next update. The launcher of the bridge
  (`CLAUDE_CODE_PROCESS_WRAPPER`) runs Claude Code from that app, else macOS lists a new entry at each update.

## The terminal

The code: `bridge/terminal.ts`. The Terminal setting in General picks the terminal. Default follows the system.

- **Default on the Mac: the default terminal of macOS, else Ghostty, else Terminal.** macOS has no setting for a
  default terminal. "Make default terminal" in iTerm or Warp sets the handler of `public.unix-executable` in Launch
  Services, so the bridge reads that handler. Most Macs have no such handler. Then Ghostty comes first, because Yonder
  used Ghostty before the setting.
- **Only a terminal from the list counts as the default of the Mac.** The handler for all roles can be an editor.
- **Ghostty and Terminal open through AppleScript.** Ghostty then gets a new tab with the title of the agent.
- **iTerm and Warp open an executable script that deletes itself** (`open -b`). Each one opens
  `public.unix-executable` as a shell, and neither one has a flag that runs a command in a new window.
- **WezTerm, kitty and Alacritty start as a new copy (`open -na`) with their own flags.** The copy
  starts through Launch Services, so it does not depend on the process of the bridge.
- **Default on Windows: Windows Terminal (`wt`), else a console window (`start`).** Windows Terminal is the default
  terminal app of Windows 11. `wt` hands the tab to the app of Windows Terminal, so the tab stays open when the bridge
  restarts. A console window of `start` is a child of the bridge, which can end with the bridge (windows.md).
- **Default on Linux: `xdg-terminal-exec`, else the first terminal of a short list.** Nobody has tried the flags of
  each terminal on each desktop.

## Security

- **The bridge listens only on 127.0.0.1.** No program on another computer can connect. A paired phone comes only
  through the relay or the local network port, with its pairing keys (see `phone.md`).
- **The bridge refuses a foreign Origin and a foreign Host.** A web page in a browser of this computer can call
  127.0.0.1. The Origin check stops the pages of other sites, and the Host check stops DNS rebinding. The dev
  server (`http://localhost:1420`) passes only on the source copy, because any program can serve a page there.
- **The routes with a cost or a change also read `Sec-Fetch-Site` (`BLIND`).** An `<img>` or a link of another page
  sends no Origin, so the Origin check passes it.
- **A file that the user did not write runs no script on the page of the bridge.** That page passes the Origin check.
  So `/media` and `/favicon` send `Content-Security-Policy: sandbox`. Else an SVG of a conversation, opened as an
  address, can start an agent through `/mcp`.
- **A request needs the same OS user or the token.** Else another OS user of the computer can call the bridge. The
  cookie that holds the token is HttpOnly and SameSite=Strict, so a page of another origin never gets it.
- **A phone cannot act as another device.** `bridge/relay.ts` sets `x-yonder-device`, never the phone. Any program on
  this computer can send that header, so only `x-yonder-relay` proves a phone.
- **The config folder has mode 700, and `state.json` has mode 600.** So another OS user cannot read the prompts.
- **These checks do not protect against a program of the same OS user.** Such a program passes with no token, and can
  read the token. So the bridge cannot tell it from the Yonder window or an agent. Windows has no check of the user.

## Two OS users on one computer

Two people can each run their own Yonder on one computer, each in their own OS user account. This is a safety net,
not the plan for more people on one bridge (see `workers.md`). The code: `bridge/peer.ts`.

- **Each bridge needs its own port.** When a program of another user holds the port, the bridge takes the next free
  port and saves it in `config.json`. It never takes 7786 (the phones on the local network) or 7788 (the tunnel).
- **When this user holds the port, the new bridge stops before it joins the relay.** The port alone is no lock: after
  an edit of `port`, the app starts a second bridge. So `bridge.pid` also names the bridge that runs.
- **A phone and another computer always name the bridge `http://127.0.0.1:7787` (`LOCAL`, `WIRE`).** The bridge sends
  such a request to its own port. So a phone needs no new pairing when the port changes.
- **The Mac app gives its permissions to the port of the bridge at run time (`bridge_capability`).** A site of another
  port of 127.0.0.1, such as a dev site in a frame, can never call the commands of the app.
- **A program of this OS user passes with no token.** So each program from before the token still works: an older
  app, `curl`, another CLI, the hooks. The token is the fast way, because the check of the user runs `lsof`.
- **The token is never in the arguments of a process, because another user can read them.** It goes in the `env` of
  the settings file of the session (mode 600). An export of the settings leaves out `token` and `port`.
- **Limits.** Windows never moves the port. A worker from before a change of the port still calls the old port. The
  dev builds of the screen and TestFlight need a bridge from source on port 7787. The page of the bridge sends its
  cookie to each port of 127.0.0.1 that it calls. A program of root needs the token. Not tested with two real accounts.
