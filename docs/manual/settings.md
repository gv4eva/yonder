# Settings files

Yonder keeps its settings in `~/.config/yonder/` on your computer. You or
an agent can edit these files by hand. Yonder reads each change with no
restart.

| File | What it holds |
|---|---|
| `config.json` | The settings of the computer: the workspaces, the profiles, the people, the model range, the permissions, the word for an agent, the name of the computer, the settings of each plugin (`plugins`), and the `port` and `token` of the bridge. |
| `phone.json` | The look of the Mac window, and the settings that the phones of the computer share, such as the speech models. |
| `looks.json` | The look of each phone: the theme, the mode, the fonts, the sounds and the orb. Each phone changes only its own. |
| `.env` | The keys, such as `XAI_API_KEY`, `OPENROUTER_API_KEY` for the speech models from OpenRouter, `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_AI_TOKEN` for Clef, and `YONDER_RELAY` for your own relay. |
| `state.json` | The agents, the stars and the schedules. |
| `keybindings.json` | The keys that you changed in **Settings › Keys** on the Mac, such as `"settingsKey": "cmd+k"`. A value is a shortcut (`ctrl+option+k`, `f13`), several shortcuts with commas, or `off`. |

> [!CAUTION]
> `.env` and `relay.json` hold keys. Do not share them.

Each save keeps the file before it as `<file>.bak`. To copy your setup to
another computer, read [Back up and move](backup.md).

## Fields with no row in the Settings

- `defaultFolder` in `config.json`: the folder of a new agent whose task
  names no workspace, such as `"~/notes"`.
- `fileDays` in `config.json`: Yonder deletes each attachment after this
  many days. The default is 30, and 0 keeps all.

## Rows of the Settings

- **General › Steer** (off by default): a message to a running agent
  stops its turn, and the agent continues at once with the message. An
  agent that shows Monitoring gets the message without a stop, so its
  background work keeps running. A message from another agent does not
  stop the turn.
- **General › Outside sessions** (on by default): off hides the Claude
  Code sessions that you started outside Yonder, and the agents in herdr.
- **General › Agents of agents** (on by default): off hides the agents
  that another agent started. An agent that asks you something still
  shows.
- **General › Open new agents** (on by default): after you send the
  first message of a new agent, its chat opens. Off: the screen goes back
  to where you were before you tapped +. The value is `openNewAgent` in
  `looks.json`.
- **General › Terminal** (Default by default): the terminal that opens
  an agent and a sign-in. Default uses the default terminal of the
  computer. The list shows the terminals that the computer has.
- **General › Updates**: Stable, or Beta for the newest builds first.
- **General › Face ID** (**Fingerprint** on Android) locks the phone app.
  **Ask again** on the iPhone: Immediately, or After 1, 5 or 10 minutes.
- **General › Face ID for the relay** (iPhone): away from the network of
  the computer, the computer answers only after Face ID.
- **Appearance › Summaries** (on by default): off hides the Summary tab, and
  Yonder makes no summaries (`"sumUp": false` in `config.json`). Claude Code
  writes the summaries, so a computer without it gets none.
- **Sounds**: the pack of each sound, as `sound.start`, `sound.send`,
  `sound.done`, `sound.finish`, `sound.ask`, `sound.call-start` and
  `sound.call-end` in `looks.json`. The value is the name of a pack, such
  as `"yonder"`, or `"off"`. No key gives the default.
- **Appearance › Orb**: the orb of the talk button, as `orb` in
  `looks.json`. The value is the name of an orb, such as `"rings"` or
  `"calm"`. No key gives Rings.
- **Voice › Speech to text** and **Voice › Text to speech** (in Talk to an
  agent): the speech model of each slot, as `stt` and `tts` in `phone.json`. No key, or
  `""`, gives the default: Apple speech, and Grok voice. A model on the
  computer has a short name, such as `"whisper"`, `"parakeet-v3"` or
  `"kokoro"`. A model from OpenRouter names its entry, such as
  `"heyyonder/whisper-large-v3@openrouter"`.
- **Runtimes › Default profile**: the profile of each new agent on this
  computer.
- **Runtimes › Claude Code**: **Default model**, and the model range in
  **Minimum** and **Maximum**.
- **Plugins › a plugin**: a plugin that is installed has its own page,
  with its version, its own settings, **Update** and **Remove**. Update
  keeps the folder before it in `~/.config/yonder/plugins-old/`. Remove
  deletes the folder of the plugin and its settings. It does not delete
  a CLI, a model file or your folder of The Mind.
- **Plugins › Mods** (on by default): show what the Claude Code mods of
  each agent draw.
- **Voice › Call history**: the transcripts of your calls
  (`~/.config/yonder/calls/`).
