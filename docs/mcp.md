# The MCP server

Yonder puts one small server on your computer, the **bridge**. The bridge
is an MCP server. Each action of Yonder is one of its tools: start an
agent, list the agents, read a result, send a message.

So each MCP client can use Yonder: the Claude app, Claude Code, Codex, or
your own agent.

```mermaid
flowchart LR
  claude["Claude app"] -->|"connector"| relay["Relay"]
  relay --> bridge["Bridge on your computer"]
  local["A local MCP client"] -->|"localhost"| bridge
  bridge --> agents["Your agents"]
```

## Connect the Claude app

1. In Yonder, open **Settings › Environments › Claude app**. Yonder asks for
   Face ID on the phone, or Touch ID on the Mac.
2. Tap **Add to Claude**. On the Mac, you can also scan the QR code with
   the camera of the phone. Claude opens with the name and the address
   filled in.
3. In Claude, tap **Add**.
4. Type the code of 6 digits that Yonder shows. The code works one time,
   for 5 minutes.

You can also add the connector yourself. Tap **Copy** in Yonder. In
Claude, open **Customize › Connectors › Add › Add custom connector**, and
paste the address. Or tell an agent: "connect Claude".

The address is `https://mcp.yonder.so/<id>`. The `<id>` belongs to your
computer only. The connector works in Claude on the web, on the desktop
and on the phone, also in its voice mode. Try:

- "What are my agents doing?"
- "Start an agent in the shop workspace that fixes the checkout button."
- "What did agent 4 find?"
- "Start a call with Yonder on my phone." An agent can also end the call.
- "Open the notch." Yonder listens on the Mac, and your words start a new agent, with no call.

To disconnect, tell an agent: "disconnect Claude from Yonder".

> [!NOTE]
> The servers of Claude cannot encrypt end to end. So the relay can read
> the requests of a connector. It does not log or keep them. The phone app
> does not have this limit.

## Connect a local client

The address is `http://127.0.0.1:7787/mcp` (Streamable HTTP). The agents
that Yonder starts already have the tools.

For each Claude Code session on your computer:

```sh
claude mcp add --scope user --transport http yonder http://127.0.0.1:7787/mcp
```

For another client:

```json
{ "mcpServers": { "yonder": { "type": "http", "url": "http://127.0.0.1:7787/mcp" } } }
```

- A program of your own OS user needs no key.
- Each other caller sends the `token` of `~/.config/yonder/config.json` in
  the header `x-yonder-token`.
- The port is `port` in the same file, when it is not 7787.

## The tools

| Group | Main tools |
|---|---|
| Agents | `start_worker`, `message_worker`, `list_workers`, `get_worker`, `stop_worker`, `close_worker` |
| Workspaces | `list_workspaces`, `add_workspace`, `edit_workspace`, `remove_workspace` |
| Files and links | `send_file`, `read_file`, `open_link`, `copy_to_clipboard` |
| Canvas and Preview | `show_app`, `build_app`, `preview`, `browser` |
| You and your phone | `ask_user`, `notify`, `remind`, `get_location`, `phone`, `open_notch` |
| Automation | `schedule` |
| Look and settings | `set_theme`, `customize`, `marketplace`, `get_usage`, `export_config`, `import_config` |
| Other computers | `other_computer` |
| Secrets | `use_secret`, `list_secrets` |
| Yonder itself | `about_yonder`, `connect_claude` |

The code is the full list. Each tool is one `registerTool` call in
[`bridge/main.ts`](../bridge/main.ts), with a description of when to use
it. Your MCP client shows the same list.

The tools call an agent a *worker*.

`marketplace` reads the public list of yonder.so/marketplace: the themes,
the packs of sounds, the orbs and the speech models. It has four actions: `search` (with `query`),
`show`, `install` and `use` (each with `entry`, such as
`heyyonder/terminal`). It installs only an entry of the checked lane.
`use` shows an installed theme as `customize` does. For a pack, `use`
plays the pack for each event that is not Off. `use` with `event` (such
as `done`) sets only that event, and `entry` `"off"` turns it off. For
an orb, such as `heyyonder/calm`, `use` sets the orb of the talk button.
For a speech model, such as `heyyonder/kokoro`, `show` gives the state
of each source, `install` installs the program of its local source in
the background, and `use` makes it the model of its slot, with `source`
(`device`, `local`, `openrouter` or `xai`) or its first ready source.
The tool never writes a key: the user types it on the page of the model.

The decisions and the limits of the bridge are in [the wiki](wiki/bridge.md).
