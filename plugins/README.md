# Plugins

This is the guide for people who build for Yonder. A Yonder plugin is a
Claude Code plugin. Yonder adds no new format for the agents, and two
small files for its own parts: `voice.json` and `settings.json`.

## What you can build

| Kind | What it is | Which program runs it | Where it goes |
| --- | --- | --- | --- |
| Agent plugin | Skills, commands, hooks, MCP servers and subagents for the agents | Claude Code, inside each agent | `~/.config/yonder/plugins/<name>/` |
| Voice plugin | The voice of a call: it hears, finds the turns and speaks | The bridge starts your program for each call | The same folder, with a `voice.json` |
| Settings | Rows on the page of your plugin in Settings › Plugins | The bridge reads them, and gives the values to your program | The same folder, with a `settings.json` |
| Theme | A look of the app: a style, or an own screen | The app | `~/.config/yonder/themes/<name>/` |

- To teach the agents a tool or a task, make an agent plugin with a skill.
- To change how a call hears and speaks, make a voice plugin.
- To change how the app looks, make a [theme](#themes).
- One folder can be an agent plugin and a voice plugin at the same time.
  [Pipecat](https://github.com/heyyonder/pipecat-yonder) is one.

## Where the plugins are

| Folder | What it holds |
| --- | --- |
| `plugins/yonder/` | Yonder's own mod. It sends what the other mods of an agent draw to the bridge (`POST /mods`), and the screen shows it (`src/Mods.tsx`). |
| `plugins/kokoro/` | The skill of the plugin Kokoro. Settings › Plugins installs it. |
| `~/.config/yonder/plugins/<name>/` | Your plugins, one folder for each. A tool with a skill, such as Kokoro, Browser Harness or The Mind, is a plugin here too. |

The bridge writes Yonder's own mod to `~/.config/yonder/mod/` at each
start (`bridge/mod.ts`). It makes `~/.config/yonder/plugins/` at start
too. Each Claude Code agent gets both folders with `--plugin-dir`, and
Claude Code loads each plugin in the folder of your plugins. An empty
folder loads nothing.

Settings › Plugins lists each folder of `~/.config/yonder/plugins/`. A row
opens the page of the plugin, with its version, its
[settings](#settings), Update and Remove.

## Make an agent plugin

1. Make the folder `~/.config/yonder/plugins/<name>/`. The name has `a`
   to `z`, `0` to `9` and `-`.
2. Add `.claude-plugin/plugin.json` with the `name`, the `version` and
   the `description` of the plugin.
3. Add the parts of the plugin, such as `skills/<skill>/SKILL.md`,
   `commands/`, `agents/` or `hooks/hooks.json`. The
   [plugin docs of Claude Code](https://code.claude.com/docs/en/plugins)
   tell the format of each part.
4. Start a new agent. Each new Claude Code agent loads the plugin.

This is a plugin with one skill:

```
~/.config/yonder/plugins/weather/
  .claude-plugin/plugin.json
  skills/weather/SKILL.md
```

```json
{ "name": "weather", "version": "0.1.0", "description": "Tells the weather of a city." }
```

```markdown
---
name: weather
description: Get the weather of a city. Use when the user asks for the weather or a forecast.
---

Run `curl -s "wttr.in/<city>?format=3"`, and tell the user the answer.
```

To check it:

1. Run `claude plugin validate ~/.config/yonder/plugins/weather`.
2. Start a new agent in Yonder, and type "/" in the prompt box. The list
   shows the skill as `weather:weather`.
3. Ask the agent for the weather of a city.

`plugins/yonder/` is an example with hooks:

```
plugins/yonder/
  .claude-plugin/plugin.json   the name, the version and the description
  hooks/hooks.json             the hooks module: ./register.js
  hooks/register.js            the module, with the types of Claude Code in comments
```

A plugin is a Claude Code plugin, so the same folder also works in
Claude Code with no Yonder: `claude --plugin-dir <folder>`. When a plugin
draws a mod (a band above the prompt, a pane, a status line or a toast),
Yonder shows it in the chat of the agent.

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
| `name` | The name in Settings › Voice › Model. |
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
token in `YONDER_TOKEN`. It gets its [settings](#settings) as variables
too, such as `PIPECAT_VOICE` for the plugin `pipecat`. Its log is
`~/.config/yonder/<id>.log`.

### The smallest voice plugin

This plugin plays a tone, shows one sentence in the transcript and ends
the call. It needs only Bun.

`~/.config/yonder/plugins/hello/voice.json`:

```json
{ "name": "Hello", "needs": ["bun"], "start": ["bun", "hello.ts", "{port}", "{call}"] }
```

`~/.config/yonder/plugins/hello/hello.ts`:

```ts
const [port] = process.argv.slice(2);
Bun.serve({
  hostname: "127.0.0.1",
  port: Number(port),
  fetch: (req, server) => (server.upgrade(req) ? undefined : new Response("", { status: 426 })),
  websocket: {
    open(ws) {
      // One second of a tone: PCM16, mono, 24 kHz.
      const tone = Int16Array.from({ length: 24000 }, (_, i) => Math.sin((i / 24000) * 2 * Math.PI * 440) * 8000);
      ws.send(JSON.stringify({ type: "text", text: "Hello from a voice plugin." }));
      ws.send(new Uint8Array(tone.buffer));
      ws.send(JSON.stringify({ type: "hangup" }));
    },
    message() {}, // The microphone comes here: binary frames of PCM16, mono, 16 kHz.
  },
});
console.log("ready");
```

Pick Hello in Settings › Voice › Model, and tap the call button.

### The speech to text and the brain of Yonder

A voice plugin can bring its own models. It can also use the speech to
text and the brain of the bridge. Send the token of `YONDER_TOKEN` in the
header `x-yonder-token` with each request to `YONDER_BRIDGE`.

**`POST /dictate?id=<id>&end&stt=<model>`** makes text from sound.

- The body is the sound of one turn: PCM16, mono, 16 kHz.
- `id` is a new name for each turn: 8 to 40 small letters and digits.
- `stt` is a speech to text model of the computer, such as `parakeet-v3`,
  `whisper` or `deepgram`. With none, the default model of the computer
  hears.
- The answer is `{"text": "..."}`.

**`POST /brain`** talks to the brain: a Claude Code session with the tools
of Yonder. The body is JSON:

| Field | What it does |
| --- | --- |
| `call` | The call ID from the `start` command. Each request needs it. |
| `model` | `haiku`, `sonnet` or `opus`. It counts only in the request that starts the brain. |
| `text` | The words of the user, or a note of the app. |
| `stop` | `true` stops the turn that runs, when the user speaks over the answer. |
| `end` | `true` ends the brain. |

The first request for a call starts the brain. Send one with no `text`
when your program starts, so the first answer does not wait.

**`GET /brain?call=<id>&after=<n>`** gives the events after the number
`n`, and waits up to 8 seconds for one. Each event has `n`, `type` and
`text`:

| Type | What to do |
| --- | --- |
| `text` | Speak the text. |
| `tool`, `app` | Send the event to the app as a JSON text frame. The app shows the tool, or does the action on the screen. |
| `done` | The turn of the brain ended. Send it to the app. |
| `end` | The brain ended the call. Speak the last words, send the event, then send `hangup`. |

`bun bridge/voice-plugin-check.ts <id>` checks a plugin in a real call
with a spoken question. Run it in a checkout of Yonder. It fails when the
plugin does not answer, or speaks over the user. `PLUGIN_DIR=<folder>`
checks a folder that is not installed. The check uses the brain, so it
costs a few short turns of your Claude plan.

## Settings

A plugin can have settings of its own. They show on the page of the
plugin in Settings › Plugins, on the phone and on the computer. Declare
them in `settings.json` at the top of the folder of the plugin:

```json
[
  {"key": "voice", "type": "enum", "default": "af_heart", "label": "Voice", "control": "dropdown",
   "options": [{"value": "af_heart", "label": "Heart"}, {"value": "bf_emma", "label": "Emma"}]},
  {"key": "stt", "type": "string", "default": "parakeet-v3", "label": "Speech to text", "control": "text",
   "help": "A speech to text model of the computer, such as parakeet-v3 or whisper."},
  {"key": "api_key", "type": "string", "label": "API key", "control": "secret"}
]
```

The file is a list of rows. Each row is one line of the page:

| Field | What it is |
| --- | --- |
| `key` | The name of the value: small letters, digits and `_`, with a letter first. |
| `label` | The text of the row. |
| `control` and `type` | The control, and the type of its value. See the table below. |
| `default` | The value before the user changes the row. |
| `options` | For a dropdown or a segmented control: a list of `value` and `label`. |
| `min`, `max`, `step` | For a number or a slider. |
| `help` | A line of text under the row. |
| `group` | Rows with the same group share one box. |
| `words` | More words for the search of the Settings. |

| `control` | `type` | What the user sees |
| --- | --- | --- |
| `toggle` | `boolean` | A switch |
| `dropdown` | `enum` | A menu of the `options` |
| `segmented` | `enum` | The `options` side by side. Use it for two to four short words. |
| `text` | `string` | A text field |
| `number` | `number` | A number field |
| `slider` | `number` | A slider from `min` to `max` |
| `list` | `list` | A list of texts, with commas between them |
| `secret` | `string` | A field for a key or a password. It shows only that a value is set. |

### How your program reads a value

The bridge gives each value to the program that it starts for the plugin,
as a variable of the environment. The name is the ID of the plugin and
the key, in capitals: `PIPECAT_VOICE` for the row `voice` of the plugin
`pipecat`. A `-` in the ID is a `_` in the name.

- A switch is `true` or `false`. A number is its text. A list is JSON.
- An empty text gives no variable. Use the default of your program then.
- The program gets the values at its start. For a voice plugin, the next
  call uses a change.

### Where the values are

- A value is in `~/.config/yonder/config.json`, under `plugins.<id>`. It
  is not in the folder of the plugin, so an update of the plugin keeps it.
- A secret is a line of `~/.config/yonder/.env`, such as
  `MYVOICE_API_KEY=...`. It is never in `config.json`.
- A person can also write a line such as `PIPECAT_VOICE=bf_emma` into
  `.env`. The order for one row is: the value of the Settings, then the
  line of `.env`, then the `default`.
- Remove deletes the values and the secrets of the plugin.

### The limits of a row

A row is data. It is never a command.

- A row can change only its own value. It cannot change another setting
  of Yonder or of a runtime.
- A row cannot name its variable, and it cannot use a part of the app as
  its control.
- A row with a field that is not correct does not show. The log of the
  bridge names a file that is not correct.
- Nothing of a plugin goes to the Yonder account.
- Only a program that the bridge starts gets the values: today, the
  program of a voice plugin. A skill, a hook or an MCP server of a plugin
  runs inside an agent, and cannot read a row yet.

## Themes

A theme changes how the app looks. It is not a plugin: its folder is
`~/.config/yonder/themes/<name>/`, and an agent of Yonder builds it for
you.

- [themes/README.md](../themes/README.md) tells how to make and share a
  theme.
- The skill
  [`yonder-screens`](../bridge/skills/yonder-screens/SKILL.md) tells the
  format, the tokens of a style and the SDK of an own screen.

## The Marketplace

The Marketplace is the list of yonder.so in Settings › Marketplace. It
lists themes only.

- A theme gets into the list through this repository: open a pull request
  with your theme, as [Share a theme](../themes/README.md#share-a-theme)
  tells.
- Plugins are not in the list yet
  ([issue 80](https://github.com/heyyonder/yonder/issues/80)). Share a
  plugin as a repository.

## Share a plugin

1. Put the folder of the plugin into a public repository. Name it
   `<name>-yonder`, and give it the GitHub topic `yonder-plugin`, so
   people can find it.
2. Add a `README.md` and a `LICENSE`.
3. Tell the install in the README:

   ```sh
   git clone https://github.com/<you>/<name>-yonder ~/.config/yonder/plugins/<name>
   ```

4. Run `claude plugin validate <folder>` before each release, and raise
   the `version` in `plugin.json`.

Settings › Plugins shows Update only for a plugin that Yonder installed
itself. A person who installed with `git clone` updates with `git pull`.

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
