# Plugins

A Yonder plugin is a Claude Code plugin. Yonder adds no new format. A
plugin can give the agents skills, commands, hooks, MCP servers and
subagents. When a plugin draws a mod (a band above the prompt, a pane, a
status line or a toast), Yonder shows it in the chat of the agent.

## Where the plugins are

| Folder | What it holds |
| --- | --- |
| `plugins/yonder/` | Yonder's own mod. It sends what the other mods of an agent draw to the bridge (`POST /mods`), and the screen shows it (`src/Mods.tsx`). |
| `plugins/kokoro/` | The skill of the tool Kokoro. The Plugins section of the Settings installs it as a plugin. |
| `~/.config/yonder/plugins/<name>/` | Your plugins, one folder for each. A tool with a skill, such as Kokoro, Browser Harness or The Mind, is a plugin here too. |

The bridge writes Yonder's own mod to `~/.config/yonder/mod/` at each
start (`bridge/mod.ts`). It makes `~/.config/yonder/plugins/` at start
too. Each Claude Code agent gets both folders with `--plugin-dir`, and
Claude Code loads each plugin in the folder of your plugins. An empty
folder loads nothing.

## Make a plugin

1. Make the folder `~/.config/yonder/plugins/<name>/`.
2. Add `.claude-plugin/plugin.json` with the `name`, the `version` and
   the `description` of the plugin.
3. Add the parts of the plugin, such as `skills/<skill>/SKILL.md`,
   `commands/`, `agents/` or `hooks/hooks.json`. The plugin docs of
   Claude Code tell the format of each part.
4. Start a new agent. Each new Claude Code agent loads the plugin.

`plugins/yonder/` is an example with hooks:

```
plugins/yonder/
  .claude-plugin/plugin.json   the name, the version and the description
  hooks/hooks.json             the hooks module: ./register.js
  hooks/register.js            the module, with the types of Claude Code in comments
```

A plugin is a Claude Code plugin, so the same folder also works in
Claude Code with no Yonder: `claude --plugin-dir <folder>`.

## Voice plugins

A voice plugin does the voice of a call: it hears, finds the turns and
speaks. The app keeps the microphone, the speaker, the call screen and the
tools of the screen. [Pipecat](https://github.com/heyyonder/pipecat-yonder)
is the first voice plugin.

A voice plugin is a plugin folder with a `voice.json` at its top:

```json
{
  "name": "Pipecat",
  "needs": ["uv"],
  "start": ["uv", "run", "--frozen", "python", "bot.py", "{port}", "{call}"]
}
```

| Field | What it is |
| --- | --- |
| `name` | The name in Settings › Voice › Voice model. |
| `start` | The command of one call. The bridge runs it in the folder of the plugin, and puts the port and the call ID in place of `{port}` and `{call}`. |
| `needs` | The programs that must be on the computer. Without one of them, the plugin is not on offer. |

The folder name is the ID of the plugin. It cannot be `grok`, `openai`,
`elevenlabs` or `claude`.

For each call, the bridge starts the command, and the program:

1. Opens a WebSocket server on `127.0.0.1:<port>`, and then prints the
   line `ready` on its output. The bridge waits 30 seconds for it.
2. Gets the microphone as binary frames: PCM16, mono, 16 kHz.
3. Sends its voice as binary frames: PCM16, mono, 24 kHz.
4. Sends JSON text frames with a `type` and a `text`:
   - `heard`: the words of the user, for the transcript.
   - `text`: the words that it speaks.
   - `interrupt`: the user spoke over it, so the app drops the sound that
     it did not play.
   - `hangup`: the call ends after the last sound.
   - The events of the brain (`tool`, `app`, `done`, `end`), when it uses
     the brain of Yonder.
5. Gets a note of the app as `{"type": "note", "text": "..."}`, such as
   news of the agents. Give it to the brain only in a pause, so the call
   never speaks over the user.
6. Stops when the WebSocket closes.

The program gets the address of the bridge in `YONDER_BRIDGE`, and its
token in `YONDER_TOKEN` (the header `x-yonder-token`). It can use the
speech to text of the bridge (`POST /dictate`) and the brain of Yonder
(`POST` and `GET /brain`), or bring its own models. Its settings are the
lines of `~/.config/yonder/.env` that start with its ID in capitals, such
as `PIPECAT_VOICE` for `pipecat`. Its log is
`~/.config/yonder/<id>.log`.

`bun bridge/voice-plugin-check.ts <id>` checks a plugin in a real call
with a spoken question.

## The limits

- Only the Claude Code agents load the plugins. Codex, OpenCode and the
  agents of the ACP registry do not. They do get the skills of each
  plugin: Yonder lists them in the prompt of each agent
  ([Skills](../docs/manual/skills.md)).
- The voice agent does not get the tools of a plugin. It uses them
  through an agent.
- A plugin runs with all the rights of your user. Install only a plugin
  that you trust.
- The bridge runs one call of a voice plugin at a time.
