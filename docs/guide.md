# How Yonder works

This page gives the picture of Yonder in a few minutes. It is for the
people who read, build or change the source.

- To use the app, read the [user manual](manual/README.md).
- To use Yonder from Claude or another MCP client, read
  [The MCP server](mcp.md).
- For the decisions and the limits of one part, read its file in
  [the wiki](wiki/index.md). For the details, read the code. The code is
  the source of truth.

## The big picture

Yonder has three layers: the **clients** that you use, the **bridge** on
your computer, and the **agents** that the bridge starts.

```mermaid
flowchart LR
  phone["Phone app"] <-->|"encrypted"| relay["Relay"]
  relay <-->|"encrypted"| bridge["Bridge on your computer"]
  desktop["Desktop window"] <-->|"localhost"| bridge
  bridge --> agents["Agents: Claude Code, Codex, ..."]
```

Three facts explain most of the design:

1. **The bridge opens no port to the internet.** It listens only on
   `127.0.0.1`. It reaches the phone through an outbound WebSocket to the
   relay, so your computer needs no open port and no VPN.
2. **The relay sees only encrypted bytes.** The phone and the bridge
   encrypt each message end to end, with the keys of the pairing.
3. **An agent is a normal CLI session.** A Claude Code agent is a real
   `claude --bg` session. You can attach to it in a terminal.

## Words that Yonder uses

Yonder uses each of these words for one meaning only.

| Word | Meaning |
|---|---|
| **Bridge** | The MCP server on your computer. It starts, follows and stops the agents. |
| **Agent** | One coding session that does one task. The code also calls it a *worker*. |
| **CLI** | The program that runs an agent, such as Claude Code or Codex. |
| **Workspace** | A named group of agents, with one home folder or none. |
| **Profile** | A CLI with its own name, login and options, such as "Work". |
| **Environment** | A computer that runs a bridge and that you paired with the phone. |
| **Person** | Someone who uses the computer with their own phone. |
| **Relay** | A small server that passes encrypted bytes between the phone and the bridge. |
| **Voice agent** | The voice model of a call. It hears you, calls the tools, and talks back. |
| **Screen** | The user interface: one React app for each device. |
| **Theme** | A look for the screen: a style, or a whole own screen. |
| **Schedule**, **trigger** | An agent that starts at set times, or when something happens. |
| **Canvas** | The tab for what the agents make: pages, apps, web sites and approvals. |

## The life of a task

You say or type: "In the shop workspace, fix the checkout button."

```mermaid
flowchart LR
  ask["You ask"] --> start["The bridge starts an agent"]
  start --> work["The agent works on your computer"]
  work --> tell["Yonder tells you the result"]
```

1. The client calls the tool `start_worker` of the bridge. The phone sends
   the call through the relay.
2. The bridge picks the workspace, the profile, the model and the effort,
   when the request names none.
3. The bridge starts the agent in the folder of the workspace. The agent
   shows in the list at once.
4. The bridge follows the agent: it reads its status and its transcript
   every 2 seconds.
5. When the agent is done, the screen shows the result. In a call, the
   voice agent tells it to you.

## The parts

Each part has a page for users, a file in the wiki with its decisions and
its limits, and its code.

| Part | For users | Decisions and limits | Code |
|---|---|---|---|
| Agents and CLIs | [Agents](manual/agents.md) | [workers](wiki/workers.md) | [`bridge/main.ts`](../bridge/main.ts), [`bridge/runtimes/`](../bridge/runtimes/) |
| Workspaces | [Workspaces](manual/workspaces.md) | [workspaces](wiki/workspaces.md) | [`bridge/main.ts`](../bridge/main.ts) |
| Profiles | [Profiles](manual/profiles.md) | [workers](wiki/workers.md) | [`bridge/main.ts`](../bridge/main.ts) |
| Environments and people | [Computers](manual/computers.md), [People](manual/people.md) | [phone](wiki/phone.md), [workers](wiki/workers.md) | [`src/elsewhere.ts`](../src/elsewhere.ts), [`bridge/people.ts`](../bridge/people.ts) |
| The phone, the relay and the encryption | [Getting started](manual/getting-started.md) | [phone](wiki/phone.md) | [`src/link.ts`](../src/link.ts), [`bridge/relay.ts`](../bridge/relay.ts), [`relay/`](../relay/README.md) |
| The MCP server | [The MCP server](mcp.md) | [bridge](wiki/bridge.md) | [`bridge/main.ts`](../bridge/main.ts) |
| Voice calls | [Voice](voice/README.md) | [voice-agent](wiki/voice-agent.md) | [`src/voice.ts`](../src/voice.ts), [`bridge/voice-plugins.ts`](../bridge/voice-plugins.ts) |
| Themes and screens | [Look and themes](manual/themes.md) | [screens](wiki/screens.md) | [`themes/`](../themes/README.md), [`bridge/ui.ts`](../bridge/ui.ts) |
| Plugins | [`plugins/README.md`](../plugins/README.md) | [workers](wiki/workers.md) | [`plugins/yonder/`](../plugins/yonder/), [`bridge/mod.ts`](../bridge/mod.ts) |
| Schedules and triggers | [Schedules and triggers](manual/automation.md) | [workers](wiki/workers.md) | [`bridge/main.ts`](../bridge/main.ts) |
| Canvas and Preview | [Canvas and Preview](manual/canvas.md) | [apps](wiki/apps.md), [preview](wiki/preview.md) | [`bridge/canvas.ts`](../bridge/canvas.ts), [`bridge/preview.ts`](../bridge/preview.ts) |
| Install, versions and updates | [Setup](setup/README.md) | [install](wiki/install.md) | [`version.ts`](../version.ts), [`updates/`](../updates/) |

## Where the data lives

All the data of Yonder stays on your computer, in `~/.config/yonder/`.
[Settings files](manual/settings.md) lists the files. [The data that Yonder
collects](data.md) lists what leaves your computer, and where it goes.

## Security

> [!WARNING]
> By default the agents run with `--dangerously-skip-permissions`. The
> Permissions row of the Settings changes it. Each program of your OS
> user can call the bridge, and each agent can call the tools of Yonder.

- The bridge listens only on `127.0.0.1`. It refuses requests from web
  pages other than the Yonder window.
- A request passes only from a program of the same OS user, or with the
  secret `token` of `config.json`.
- The phone reaches the bridge only through the end-to-end encryption,
  with a key that you paired.
- A plugin runs with all the rights of your user.

The limits and how to report a problem are in
[`SECURITY.md`](../SECURITY.md). Do not open a public issue for a security
problem.

## A map of the repository

Most of the code is the screen and the bridge. The native shells are thin:
they host the one React app on each platform.

| Folder | What it holds |
|---|---|
| [`src/`](../src/) | The screen: one React app for the Mac, the phones, Linux and Windows. |
| [`bridge/`](../bridge/) | The bridge: the MCP server, the agents, the other CLIs and the relay link. |
| [`relay/`](../relay/) | The relay, with its Docker files and its README. |
| [`src-tauri/`](../src-tauri/) | The Mac app, with the notch, the keys and the menu bar. |
| [`ios/`](../ios/), [`android/`](../android/) | The phone apps. `ios/tao/` and `ios/swift-rs/` are forks with their own licenses. |
| [`omarchy/`](../omarchy/), [`windows/`](../windows/) | The installers and the `yonder` command for Linux and Windows. |
| [`themes/`](../themes/), [`plugins/`](../plugins/) | The built-in themes, and Yonder's own plugin. |
| [`updates/`](../updates/) | The update server. |
| [`site/`](../site/) | The facts for yonder.so, such as the FAQ. |
| [`docs/`](./) | These docs, and the wiki of the decisions. |

## Develop

Set up the source as [CONTRIBUTING.md](../CONTRIBUTING.md) tells. The rules
for a change are in [CLAUDE.md](../CLAUDE.md).

| Command | What it does |
|---|---|
| `bun run bridge` | Runs the bridge with a reload on each change. Start it before the app. |
| `bun tauri dev` | Runs the desktop app with a reload of the screen on each change. |
| `bun run check` | Checks the types. |
| `bun run build` | Builds the screen. |
| `bun run check-bridge` | Starts a bridge on a free port, and checks that it serves its tools. It starts no agents. |
| `bun run check-relay` | Checks the relay, the pairing and a fake phone from end to end. |
| `bun run check-docs` | Checks that each link and each path in the docs points at a real file. |
| `bun run check-panel` | Checks how the bridge reads a panel of Claude Code, such as `/mcp`, from a screen. |
| `bun run sim`, `bun run emu` | Open the phone app in the iOS simulator or the Android emulator. |
| `bun run test` | Checks a running bridge from end to end with real agents. |

Each other command is a script in [`package.json`](../package.json).

> [!CAUTION]
> `bun run test` starts six real agents, so it uses credits of your CLI
> plan. Use `check-bridge` for a normal change.

- **A second bridge for a test:** `YONDER_PORT=7799 bun bridge/main.ts`. It
  keeps its data in `~/.config/yonder-7799/`, and it does not connect to
  the relay.
- **To stop the bridge by hand:** `lsof -ti tcp:7787 | xargs kill`.
- **The watchdog** keeps the app and the bridge running when nobody is at
  the Mac. Start it with `zsh bridge/watchdog.sh install`, and stop it with
  `zsh bridge/watchdog.sh uninstall`.
