# Workers

A worker is one agent: a session of Claude Code or of another CLI that the bridge starts and follows. The code:
`bridge/main.ts`, `bridge/runtimes/` (one file for each CLI, `logins.ts` and `acp/`), `bridge/schedule.ts`.

## Claude Code sessions

- **Each agent is a `claude --bg` session. Do not use the Claude Agent SDK.** The CLI uses the Claude subscription of
  the user. The SDK page says that Anthropic "does not allow third party developers to offer claude.ai login or rate
  limits for their products, including agents built on the Claude Agent SDK".
- **A message is `claude stop`, then `claude --bg --resume` with no other option.** A message to a live session, or an
  option on the resume, starts a copy. `claude stop` returns early, so the resume waits until `daemon/roster.json`
  drops the session. `claude --bg` also ignores `--session-id`, so the bridge reads the short ID from its output.
- **A message to a terminal session starts a copy (`--fork-session`),** because the terminal owns the session. Claude
  Code never takes a message between sessions as the approval of the user.
- **The bridge accepts the folder trust and the bypass disclaimer for the user,** because the phone has no terminal.
  `skipDangerousModePermissionPrompt` works only in the user settings, not in `--settings`.
- **A resume starts in the `cwd` of `~/.claude/jobs/<short id>/state.json`.** When an agent deletes the worktree of
  its session, each start fails with "Workspace not trusted".
- **An agent that another agent started keeps the number of that agent (`startedBy`), not its ID,** as `closedBy`
  does. The badge of the row shows a number, and the bridge knows the caller only from the address in its
  `--mcp-config`. A number goes to a new agent after a close, so an old badge can name a newer agent.
- **Agents of agents off hides an agent with `startedBy` only in the lists of the screen,** not in the bridge, so
  the agent that started it still finds it with `get_worker` and `list_workers`. An agent that waits on an answer
  still shows, else its question waits where no one sees it. Not each agent that needs the user (`needsYou`): a
  finished agent with an unread result counts too, so the switch then hid almost nothing.
- **No agent continues by itself after a restart of the computer:** each turn uses credits while no one watches.
- **The close rules of the voice are in code (`src/names.ts`, `runTool` in `src/voice.ts`),** because a prompt rule
  alone did not stop a voice that closed agents. Limit: the Claude call (`bridge/brain.ts`) skips `runTool`.
- **The bridge decides a `closeWhenDone` close (`keepOpen`):** an agent can write "I close myself now" and stay open.
- **The modes that ask about each action (`manual`, `dontAsk`) are not offered:** no one sees the dialog of a
  background session. A `PermissionRequest` hook (`ASK`) sends each other question to the app, also in Bypass.
- **A `PreCompact` hook (`ASK`) tells the bridge that a compaction starts, and the app says "Compacting…".** Neither
  `claude agents` nor the transcript shows a compaction until its `compact_boundary` marker, a minute or more later.
  Limit: only the agents of Yonder get the hook, so a terminal session shows no "Compacting…".
- **The step of an agent is the first call with no result, not the last call.** Claude Code writes all the calls of a
  step at once, and a command or an edit runs alone. A file read behind a long test then seemed to take minutes, and
  the agent seemed slow. A call behind such a call shows "Waiting…" (`callsWaiting`).
  Limit: two commands that only read can run at the same time, and the second one still shows "Waiting…".
- **The context use after a compaction comes from `postTokens` of the `compact_boundary` marker.** The last answer
  still has the use from before the compaction, so else the app shows the old number until the next answer.
- **A turn of a command that Claude Code runs itself, such as `/compact`, ends at its `<local-command-stdout>`.** It
  writes no `turn_duration`, and `claude agents` keeps it as working, so else the agent runs for good.
- **The bridge answers `ExitPlanMode` with a deny.** Else the session waits for its own dialog, which no one sees.
- **A question that no hook gets (`waitingFor`) needs a terminal.** Auto mode needs Haiku 5.5 or a larger model.
- **A panel of Claude Code shows in the app as a card (`bridge/panel.ts`, `src/Panel.tsx`): `/mcp`, `/config` and each
  other command with `panel` in `BUILTINS`.** Claude Code
  draws a panel on the screen of its session, and no command gives the MCP servers of a live session as data:
  `claude mcp list` makes new connections, and it does not show the servers of `--mcp-config`, such as `yonder`. So the
  bridge opens the session with `claude attach` in a terminal that nobody sees, types the command, reads the screen
  (`@xterm/headless`), and sends the keys of the app back. A finished session opens with `--resume`. Each other panel
  can use the same path: give its command `panel` in `BUILTINS`.
- **The bridge sends a key only while a panel shows, and the next Esc only after the panel changed.** At the prompt
  box, Esc stops the turn of the agent, and text becomes a message. The prompt box is a line that starts with `❯` under
  a rule. A panel is the lines under the last rule. A message to the agent closes its panel first, and a panel with no
  request for a minute closes.
- **A typed message (`typeIn`) waits for the prompt box on the screen, not for the words of the line under it.**
  Claude Code writes "← for agents" there with no other agent, and "← 5 agents" with five. A wait for the words never
  ended with a second agent open: each message to a running agent took 8 seconds and then went to the queue.
- **A tap on a line moves the choice one line at a time, then Enter,** because Claude Code has no key for "go to this
  line". Each key that the last line of a panel names is a button.
- **`/model` and `/effort` have no card, and the app does not send them.** Their panel sets the default of each new
  session, and Yonder gives each agent its model and effort at each turn. A bare command of a panel that goes as a
  message leaves its panel open on the hidden screen of the session.
- **`/memory`, `/login` and `/logout` still open the terminal.** `/memory` opens a file in the editor of the computer,
  and nobody tried the sign-in and the sign-out in a card.
- **Limits of a panel.** The reader follows how Claude Code 2.1.333 draws a panel. A line with a mark of its own, such
  as the tab in use, shows as text only. A command that is not in `BUILTINS` goes as a message. `/mcp` with arguments goes as text.
  Another computer has no `/panel`, and the card then says so. A sign-in to a server opens the browser of the
  computer, not of the phone. The bridge closes each open panel when it stops. A bridge that dies leaves the panel open
  in the session, and the next `/mcp` shows it.
- **Clef, the judge of the bridge, is Claude Haiku at OpenRouter (`bridge/judge.ts`), with no Claude credits.** It
  picks the model, the effort and the project, and judges each result. It was Clef of Cloudflare Workers AI, which
  needed its own account ID and token. OpenRouter already gives the speech models of the Marketplace, so
  `OPENROUTER_API_KEY` is now the one key that Yonder needs. Yonder ships no key. Haiku answers in 1 to 2 seconds,
  also with 250 projects. On 40 recent results its "no" agreed with Clef's cut of 0.75 on 38. Limit: a model that must
  reason, such as Gemini Flash or GPT nano, refuses a call with reasoning off, and Haiku 5.5 takes no temperature.
- **The judge also sets `closable`, and the app shows Close under the last answer.** The rule is the one of
  `closeWhenDone` (`keepOpen`), without the summary, which comes seconds later. So a turn that the judge could not judge
  shows no Close, and the user need not ask the agent if it is safe to close.
- **The mod of Yonder (`plugins/yonder/`, `bridge/mod.ts`) copies what the other mods draw,** because a plugin cannot
  draw the mods of another plugin. It is the first `--plugin-dir`, so it sits above each plugin.

## Many agents at once

- **A message from another agent never stops a turn, also with Steer on.** Steer is for the messages of the user. A
  coordinator that wrote to five agents stopped all of them. In two hours, 21 of 87 restarts cut off a command, and each
  restart loads all the MCP servers again. The message goes in with `typeIn`, and else it waits in the queue. An agent
  can still stop another one with `now`.
- **The mod gives each Claude Code agent the command `heavy` (`plugins/yonder/bin/heavy`), one line for the full
  builds, the tests and the headless browsers of all the agents.** The limit is the CPU and the memory, not a number. A
  limit of two held back six commands behind one hung test, with more than half of the CPU idle. A hung command uses no
  CPU, so now it holds nobody back. Two commands always run, so a busy computer cannot stop the line.
- **`heavy` measures the CPU for one second and does not read the load average,** because the average is a minute late,
  and all the waiting commands then start together. It closes an input that is a socket: the input of an agent never
  ends, so a question such as "Type 'yes'" waited forever.
- **Limits of `heavy`:** the agent must use it, because only a line in its prompt asks for it. The other CLIs do not get
  it. It needs Python 3. On Windows it starts each command at once.
- **The settings of a session switch the status line off (`ASK`).** Claude Code runs the command of the user again and
  again in each background session, where no one sees it. With ten agents, `npx ccstatusline` used a full core. Limit:
  the status line is also empty when the user opens the session in a terminal.

## Agents in other CLIs

- **All the CLIs have one structure: an agent keeps running when the bridge or the app restarts.** A CLI with ACP runs
  in the ACP host (`bridge/runtimes/acp/host.ts`), a detached process. Each other CLI runs one detached process for each turn.
- **Claude Code stays on `claude --bg`, not ACP,** because its ACP adapter is built on the Agent SDK (see "Claude Code
  sessions"). The ACP registry (`bridge/runtimes/acp/registry.ts`) leaves Claude out for the same reason.
- **"Gemini" means Antigravity,** because Google moved its personal users from Gemini CLI to the Antigravity CLI.
- **A turn of an agent in another CLI carries its times.** The file of the prompt gives its start and the log file its
  end, so a page shows how long each reply took, also for the turns of a past run.
- **Yonder asks no person about a permission of an ACP agent yet.** Full access allows once, and each other mode
  refuses once. "Always" would write a rule into the settings of the CLI.
- **An agent with one process for each turn never waits:** a headless run cannot stop to ask. So Accept edits exists
  only in Claude Code. An open pipe as stdin made Codex and OpenCode wait for good.
- **Hermes.** Its capabilities do not name the HTTP MCP server that it takes, so its row sets `http`. Install sets
  `auth.adopt_external_logins: false`: else Hermes borrows the sign-in of Codex or Claude Code and can sign it out.
- **Hermes titles its own sessions, so the bridge reads that title instead of asking a model** (`titleIn` in
  `bridge/runtimes/hermes.ts`, `Cli.sessionTitle`). It opens the state database of Hermes read-only, because the gateway
  writes it, and a missing database, a lock or a cut of the first message gives no title, so the agent keeps the first
  words of its task. The read is repeated for a minute, because Hermes writes a quick title first and a better one from a
  small model after the turn starts.
- **Cursor has no command for an MCP server of one run.** So its switch writes `yonder` into `~/.cursor/mcp.json`,
  which the Cursor editor shares. The commands and the plugins of Claude Code do nothing in another CLI.
- **A change to a profile of another CLI copies the conversation, not the session** (`bridge/handoff.ts`).
- **Yonder never reads or copies the token of a CLI.** The sign-in of an agent of the registry has no check.
- **Gaps.** Nobody tested the ACP host on Windows (a unix socket) or the `/name` commands of `codex-acp`. `codex login
  status` can say "Logged in using ChatGPT" for a token that does not refresh.
- **The ACP host keeps the `usage_update` of a session, so a worker in another CLI shows the context that it uses and
  the size of its window, as a worker of Claude Code does.** The CLI reports both, the host writes them as a `usage`
  line of the log, and the worker reads the last one. A size of 0 is no window, because a window of 0 is a wrong number
  and not a small one: the worker keeps the tokens and no window, and the app prints the tokens alone. A new session has
  no context before the first API call of its first turn, because a CLI knows the tokens only after a request, so the
  head of a new agent shows nothing for a moment. A later turn keeps the number of the turn before it until the first
  update of the new one.

## herdr-core

`bridge/runtimes/herdr.ts` connects to herdr-core (`hc`), the runtime of the Herdr desktop and phone apps. Each
terminal whose program reports its state with OSC 7501 shows as an agent of the kind `herdr`.

- **The connection ships for all users and turns on only when the socket of herdr-core is there.** The bridge never
  starts `hc`, because the CLI of herdr-core starts a core when it needs one. With no socket, the only cost is one
  check for the file when the bridge reads the sessions (every 2 seconds).
- **The state comes from the reports of the program (OSC 7501), never from the screen.** herdr-core does not read the
  screen either. A program that does not report, such as Codex 0.161, does not show.
- **`hello` gives the methods, and only the action of a missing method turns off.** `rpc.discover` gives the whole
  schema, which the bridge does not need. Another protocol generation than 1 turns the connection off.
- **Two connections: one for the events, one for the calls,** because a connection in plain mode carries only
  notifications after `events.subscribe`.
- **A push goes only when a program changes to blocked,** never for a snapshot. Else each restart of the bridge or of
  herdr-core sends a push again for each agent that waits.
- **The bridge refuses a message to a blocked program, and never sends `force` or keys.** The text could answer the
  question of the program by accident. The user answers in herdr, or opens the terminal from the Mac (`hc attach`).
  No approval card shows, because the phone cannot send the answer.
- **A Claude Code session in a terminal of herdr-core shows once, as its session.** It keeps its transcript, and it
  gets the state and the send of herdr-core in place of a copy. Its pid is the pid of the terminal, or of the
  foreground process when a shell started it.
- **Another program shows the end of its screen as its conversation (80 lines), and gets no summary,** because its
  screen changes all the time.
- **Yonder does not stop or close a program that herdr-core owns.** A Claude Code session closes as a terminal session
  does.
- **Limit: a terminal on another machine (`machine/t7`) does not show,** because a "/" in the ID of an agent means a
  sub-agent in the bridge.
- **Limit: the `socket` setting of the config of herdr-core and the named pipe of Windows are not read.**
- **Limit: a menu that the program does not report as blocked takes the Enter of a message.** Claude Code reports
  `done` while its "Teach auto mode" menu shows, so a message picks an item there.
- **Limit: Herdr TUI is a different server with a different API, and Yonder does not read it.**

## Sign-in and profiles

- **The bridge itself installs and signs in the CLIs:** with an expired login, no agent can run to fix it.
- **A sign-in runs with an `open` that does nothing first on the PATH,** because Cursor runs `open <link>` with no
  check of `BROWSER`. Limit: Grok Build can still open the browser of the Mac.
- **Claude Code has no device sign-in:** the user pastes a code back, and a code fits only the login of its link.
- **`claude auth status` and `codex login status` say "signed in" also for an expired token.** So the errors of the
  turns are the main sign (`SIGNED_OUT_CLAUDE`, `SIGNED_OUT_OTHER`).
- **The output of a sign-in stays in the memory of the bridge,** because the terminal echoes the pasted code into it.
  With Face lock on, a sign-in on the phone asks for Face ID first, because it links an account to the computer.
- **Yonder does not use `claude setup-token`,** because Yonder would have to keep that token.
- **Not done or not checked:** a full sign-in with a real account, Copilot, each provider of OpenCode, Windows, and
  `hold` for another CLI. Another CLI gets no separate folder, and the extra flags do not reach an ACP CLI.
- **A profile with Separate sign-in is the unmodified `claude` in its own config folder (`CLAUDE_CONFIG_DIR`).**
  Yonder does not use CLIProxyAPI, which keeps the OAuth tokens. The terms of Claude Code say that developers "may not
  collect, store, or intermediate Claude.ai credentials or session tokens". Yonder never signs in for the user.
- **Each config folder has its own background service of Claude Code.** So `claude agents`, `stop`, `rm` and `attach`
  run with the environment of the profile (`envOf`). A `claude stop` without the folder stops nothing.
- **The variables of a profile go in the `env` of `--settings` (`settingsOf`),** because a `claude --bg` session gets
  its environment from the background service. The extra flags come first, so a flag of Yonder wins.
- **With an own default profile, no agent uses `~/.claude` (`ownDefault`):** a `/login` in the terminal changes the
  account of that folder. The bridge also reads no usage there, because one account in two folders gets 429.
- **`mcp-default.json` gives the MCP servers of the user to an own folder.** Only the user can read it, because a
  server can have a key in its `env`. Limit: a server with OAuth needs its own sign-in in each folder.
- **A profile stays on its computer, and the Hermes installation finds its own.** Each folder of `~/.hermes/profiles`
  with a `config.yaml` is a profile (`bridge/profiles.ts`), listed read-only with "Found on this computer"; a profile of
  the user with the same id wins. An agent gets the folder as `HERMES_HOME`, because the ACP host gives an agent the
  variables of its profile, not its flags. No profile syncs with the account, because a profile is a home with its own
  login, memory and settings. The variables, `folder`, `program` and `projectProfiles` stay local for the same reason.
- **The account can still have a list of profiles from an older bridge, and the bridge leaves it as it is** (`keepLocal` in
  `bridge/sync.ts`). An older bridge on another computer takes a deleted or a newer list for its own profiles.
- **Limits of Claude Code.** It can refuse each turn while the meter says 94%, so its answer marks the folder full
  (`limitHit`). It refreshes its login only when it runs, so the bridge runs a tiny `claude -p` (`refreshLogin`).

## People

- **The owner of a task is a label, not a lock (`bridge/people.ts`).** Two people or more work on one computer, each
  with their own phone. They share one OS account, the same files and one 1Password vault. The label only sends the
  pushes, the questions and the approvals of a task to the phones of its owner.
- **An agent changes the people with an edit of `people` in `~/.config/yonder/config.json`.** The bridge reads the
  file at each request. The `id` of a person never changes, because each task keeps it in `owner`.
- **A list that is not valid keeps the last good list.** Not valid: two people with one `id`, one device in two lists,
  two main people, a person with no `name`. An edit never pairs or unpairs a phone.

## Schedules and reminders

- **Yonder has its own schedules, and the bridge holds the timer,** because a run needs the CLIs and the logins of the
  computer. The routines of Claude Code run in the cloud, and `CronCreate` lives only in one open session.
- **A dark wake does not count as a wake (`fullWake`).** With the lid closed, the Mac wakes for a minute, and a run
  ends on "API Error: Your computer went to sleep mid-response". `caffeinate -i` does not stop that sleep.
- **A reminder is only a push,** because a schedule starts a whole agent. It needs no full wake.
- **The schedules, the triggers and the reminders are one module (`bridge/schedule.ts`).** It gets one interface
  object from the bridge (`Bridge`), and it imports nothing of `main.ts`. Step 8 of #80 makes it a bridge plugin, and
  a plugin needs five interfaces of the core: start a worker with a profile, a schedule and an owner; the end of a
  run; a web route (`/hook/`, also through the relay); a push; and its own state on disk.
- **The interface has more than these five things today.** The module also reads the agents (the run of a schedule
  and the hold on sleep), and it writes their queue and their retries (an event that waits, a retry). It also reads
  the profile and the runner of a schedule, the workspaces, the relay address, the environment of a script, and three
  text helpers. The bridge keeps the knowledge of profiles, CLIs and workspaces, so a plugin
  needs these answers from the bridge too.
- **The end of a run is a call in `settle`, not an event.** `settle` reads the retry and the "bad" verdict at once,
  for the close and the text of the push. A plugin in its own program must answer before that push.
- **The bridge gives the caller with each call of the `schedule` tool,** because "only the user turns a trigger on"
  reads it. The schemas of the two tools stay in `main.ts`.
- `bridge/schedule-check.ts` calls the module only through its interface, with a fake bridge.

## Notify

- **`notify` sends a push at once, also while the user works on the Mac** (no `hereUntil`), because the agent asked
  for it. An agent uses it only when the user asks for a ping, because the end of a turn sends its own push.
- **`send_feedback` runs only when the user asks for it, with no private data:** its text can become a public issue.

## Triggers and new task links

- **A trigger is a schedule with an `event`, with no kinds.** It starts from a `script` or a webhook (`hook`).
- **A trigger that an agent saves stays off, and an agent cannot turn a trigger on.** An agent can read text that
  anyone wrote, and a script runs each minute with no review.
- **A trigger never runs in Bypass (`runMode`),** because anyone can write the text of an event. So a save fails for a
  CLI with no Auto mode: OpenCode, Cursor, Copilot and the agents of the ACP registry.
- **The event is data (`eventPrompt`).** It goes in a tag with a random part, and the prompt says to obey no
  instruction in it. The bridge cuts it to 12000 characters, because the prompt is one argument of the CLI.
- **One agent of a trigger runs at a time,** so two agents never change the same files. At most 5 events wait.
- **A webhook.** Without a signing secret, anyone with the address can start the task. The signing secret never leaves
  the bridge. Limit: a computer that sleeps gets no request, and the service may not send it again.
- **A `yonder://new` link never starts a task by itself (`bridge/link.ts`),** because any web page can open one. It
  needs the signature of a source of `trustedLinkSources`, a new nonce, the approval card, and Face ID or Touch ID.
  The key of a source never leaves the computer, and the link cannot set the mode or the model.
- **The "Open in Yonder" link of an issue is not signed,** because GitHub drops a `yonder://` link from the text of an
  issue. So it carries only the address of the issue, and the bridge writes the prompt.
- **The page does not know the kinds of task links: it gives each `yonder://` link that it does not handle to the
  bridge (`/link`), and the bridge decides.** The Mac keeps an older screen while a box has text or a call is live,
  and the bridge is never older than the screen. So a new kind of task link needs no newer screen. The page handles
  three kinds itself: an agent link, a pairing link, and a Marketplace link ([marketplace](marketplace.md)).

## Secrets from 1Password

- **Yonder uses a service account of 1Password, with its own yes in front of it (`bridge/vault.ts`).** No feature of
  1Password takes a yes from the phone: `op` and the SDKs ask for Touch ID on the Mac.
- **`vault.json` keeps sealed copies of the token and the names of the items, never the token or a value.** Only a
  phone that connected in the last 3 days gets a seal. The bridge seals the token again after each use.
- **The bridge reads the secrets with the 1Password SDK, with the token in memory,** because `ps -E` shows the
  environment of a running `op`. Limit: the compiled bridge of a downloaded app cannot load the SDK yet.
- **Only a phone can give the token or a yes.** The relay marks each request of a phone with `RELAY_MARK`, a value in
  the memory of the bridge. `x-yonder-device` alone is a header that any program on the Mac can send.
- **Only an agent gets `use_secret`, and a yes covers only the exact command, folder, `env` and `stdin`.** The mask
  hides only the exact value, and a command such as `printf %s "$T" | base64` prints it in another form.
- **`approvals.jsonl` is the record of each request and use, with no value.** On Individual and Families plans,
  1Password shows no record of what a service account read.
- **The yonder server sets `timeout` in `--mcp-config`:** Claude Code drops a call with no answer in 60 seconds.
- **The address of the tools has `&key=`, an HMAC of the agent ID (`mcpUrl`, `callerOf`),** because the ID of an agent
  is public. A session keeps the address of its start, so an agent keeps its first ID as `startId`.

### What it protects, and what it does not

- It protects: the token at rest, so no agent reads the vault with no
  yes. Each value goes to a command or a page, not into the chat of the
  agent, its files or the logs. A fill goes only to the site of the
  item. The Personal and Private vaults stay out of reach.
- It does not protect against a hostile agent during a yes. All agents
  run as the same macOS user. A command gets its value in its
  environment, and other programs of the user can read that while it
  runs (`ps -E`). A filled field can be read from the page. An agent
  that rewrites the bridge could keep the token at the next yes.
- A yes from the Mac needs Touch ID or the password of the Mac, which
  the bridge asks itself. That is a rule of the bridge, not a lock on the
  key. The key of the window is in the IndexedDB of WebKit, as the key of
  a phone is in the IndexedDB of the phone. Code that can use that key,
  such as a script in the screen (`src/`, which updates over the air) or
  a program that reads the key files of WebKit, opens the seal with no
  yes from anyone. The key of the phone has the same weak point.
- The bridge cannot tell the window of Yonder from another program on
  127.0.0.1. So only one window gets in, with the first Touch ID, while a
  1Password card waits. When two requests ask for one card at the same
  time, both fail. To let in another window, paste the token again on
  the phone: that drops the window.
- The upgrade: a key in the Keychain with biometric access, made by the
  signed Mac app (`src-tauri/owner.m`), so that only Touch ID unlocks the
  key itself. It needs a new Mac build.
- No Face ID guards the tap. The
  protection is the phone itself, behind its passcode, and the Face ID
  lock of the app when it is on.
  A key in the Secure Enclave with Face ID comes with the native kit.
