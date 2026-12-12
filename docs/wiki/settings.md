# Settings

The layout of the Settings: the sections, the words, and the place of each row. The code: `bridge/settings/`,
`src/Settings.tsx`, `src/Backup.tsx`, `src/Looks.tsx`, `src/Profiles.tsx`. The schema and the sync are in
[Screens and styles](screens.md#settings-and-sync).

## The list

- **The list has three boxes under the account card (`group` in `bridge/settings/`).** The first box is what does the
  work: Runtimes, Automations, Plugins and Marketplace. The second box is the app itself: its look, its sounds, its
  voice and its keys (Appearance, Sounds, Voice and Keys). Sounds is its own section, after Appearance, because it has
  one row for each event, and Appearance is long already. The third box is the computers and the rest: Environments and General. One box of nine rows had no order that a user
  can learn.
- **A section is a list of things or a list of values, not both.** Runtimes, Automations, Plugins and Environments
  list things, and each thing opens its own page. Appearance, Sounds, Voice, Keys and General hold values. A page that mixes
  both gets longer with each feature.
- **The settings of one thing are on the page of that thing.** The Advisor is a setting of Claude Code, so it is on
  the page of Claude Code: the rows of the schema with `"store": "claude"`. A theme that brings its own settings
  shows them on its own page, never in General. No theme has one yet.
- **Each plugin has a page, and its settings are there.** A row of the schema with `"plugin": "<id>"` shows on the
  page of that plugin and not in its section. The Vault row is on the page of 1Password. An older screen does not
  know the key, and keeps the row in its section. Install is on the page too: a row that opens a page cannot hold a
  second button.
- **The Mods stay under the list of Plugins.** They are a setting of all the plugins, not of one.
- **Whisper file stays in Voice.** It has the note of the Walkie-talkie box.
- **Voice has two boxes: Voice calls and Talk to an agent.** A call model is the whole call: it hears, thinks and
  speaks. Speech to text and Text to speech are for the voice notes and the listen button. In one box "Speech",
  users read Apple speech and Grok voice as the speech of the call, also with Pipecat picked. The note under Voice
  calls says what the picked model uses: only the Claude call hears with Speech to text. A voice plugin gets a row
  that opens its page, where its own speech to text, brain and voice are.
- **The Brain row of Voice is for the Claude call, which is built in.** The Brain of a voice plugin is a row that the
  plugin declares, on the page of the plugin ([voice-agent](voice-agent.md)). A user reads a row of Voice as a setting
  of each call, and a plugin with its own model has no brain.
- **A plugin gives its own rows in `settings.json` of its folder.** See "The settings of a plugin" below. The rows of
  the user in `~/.config/yonder/settings.json` can have `plugin` too.
- **The list of Runtimes has only runtimes, and the page of a runtime lists each of its profiles.** The first row
  under Profiles is the runtime itself. Before, one list had runtimes and profiles in rows that look the same, and
  the page of Claude Code listed Work and Fast but not Claude Code, which each menu of profiles offers. A new
  profile is now one tap deeper.
- **A row is in the section of its topic.** Default profile is in Runtimes, Pair a phone is in Environments, and
  1Password and the Mods are in Plugins. General keeps what has no other section: how a message reaches an agent,
  this phone, the updates, the config file and Feedback. Before, each new row with no clear place went to General.
- **Schedules and triggers are one section, Automations.** Both start an agent with no tap of the user, and both are
  one type in the code. The section `triggers` stays for an older screen.
- **Usage opens from Runtimes, and Feedback from General.** Usage is the limit of the plan of a runtime. It is no
  number of the Yonder account. Feedback needs no account, and its row in Account showed only after a sign-in.
- **Super user opens from Voice.** Most of its rows are the voice and the cost of the calls.

## The settings of a plugin

The code: `bridge/plugin-settings.ts`, `bridge/tools.ts`. The format: `plugins/README.md#settings`.

- **A plugin declares its rows in `settings.json` of its folder, in the form of `bridge/settings/`.** So `SchemaRows`
  draws them with no new control, and a person who knows the rows of the user knows the rows of a plugin.
- **Not `userConfig` of Claude Code.** Only the parts that Claude Code starts can read it, and its values are in the
  settings of Claude Code. The program of a voice plugin cannot read it, and a user with only Codex has no Claude Code.
- **The values are in `config.json` under `plugins.<id>`, not in the folder of the plugin.** An update replaces that
  folder, and a folder that is a git checkout stays clean. The export of the setup takes them with `config.json`.
- **The program reads a value from its environment, as `<ID>_<KEY>`.** This was the contract before the rows: the
  bridge gave each line of `.env` with the prefix of the plugin. So a plugin reads a row with no new code, and the
  place of the values stays a matter of the bridge.
- **The order for one row is the value of the Settings, then the line of `.env`, then the default.** So a line that
  a person wrote before the rows still applies, and the bridge moves no value.
- **A row of a plugin is data, never a command.** The bridge takes only the known fields of a row, and gives it the
  store `plugin` and the section `plugin:<id>`. So a row cannot write another key of `config.json`, a setting of Claude
  Code or a key binding, cannot name its variable, and cannot use a part of the app as its control. The variables of
  the bridge (`YONDER_BRIDGE`, `YONDER_TOKEN`) come last in the environment.
- **Nothing of a plugin goes to the account.** The sync takes only the rows of the stores `config` and `phone`, and
  the rows of a plugin are no part of that schema. A secret is a line of `.env`, which never syncs, and the Settings
  get only that it is set.
- **A value that does not fit its row does not count.** The bridge checks it at the save and again at each read,
  because a person or an import can write `config.json`.
- **The section of the rows is `plugin:<id>`, which is no section of the list.** So an older screen shows nothing of
  them. A row of the schema with `"plugin": "<id>"` shows in its section on an older screen, and a row of a plugin
  would show there with no value.
- **Settings › Plugins lists each folder of the plugins, also one that a person put there by hand.** Before, only the
  tools of the list in the code had a row.
- **Update keeps the folder before it one time, in `plugins-old/`.** A person can change a file of a plugin, such as
  `bot.py` of Pipecat. Update shows only for a plugin whose whole folder came from the install of Yonder, and not for
  a git checkout. Before, the install refused a folder that was there, so a plugin never got a new version.
- **Remove deletes only the folder in the plugins of Yonder, its values and its secrets.** It never deletes a CLI, a
  model file or the folder of The Mind. The Mind has no Remove, because no install gets its skills again.
- Limit: only a program that the bridge starts gets the values. A skill, a hook or an MCP server of a plugin runs
  inside an agent, and cannot read a row yet.
- Limit: the Settings cannot clear a secret. A new value replaces it, and Remove deletes it.
- Limit: Update has no list of versions. It gets the newest version each time, also when the plugin has it already.

## The words

One word for one thing, on each page.

- **A runtime** is a program that runs agents, such as Claude Code, Codex or Hermes. It is not a "CLI", because a
  gateway such as Hermes is none. It is not an "agent", because an agent is one task.
- **A profile** is one way to start a runtime: a name, a sign-in, flags and variables. An agent runs on a profile,
  and the user picks only profiles. A runtime is what a profile runs.
- **Each runtime has a first profile with its own name.** So "Claude Code" in a menu is a profile. A profile that the
  user added shows with its runtime in each list of several runtimes: "Work · Claude Code" (`profileName` in
  `src/App.tsx`).
- **Account** is only the Yonder account. The login of a runtime is its **sign-in**. With two things named
  "account", a user reads the login of Claude Code as the Yonder account.
- **A plugin** is a thing that the user installs for the agents. The MCP tools of Yonder in a session of a runtime
  are **Yonder tools**.
- **A theme** is each look. **Mode** is light, dark or system. Before, "Theme" was the mode, and a look was a
  "style", a "screen" or a "custom theme" on the same page.
- **An environment** is a computer that runs Yonder, as the picker at the top of the lists names it.

## The account and the backup

- **The account is optional, and the Settings say so.** The card of a user with no account says "Optional. Backs up
  your settings." A call, the agents and the backup file need no account.
- **The card of a user with no account opens the Account page, not the sign-up form.** The page tells what the
  account gives, and it has the backup file. This costs one more tap before a sign-up.
- **The Account page has both backups.** Sync is the backup to the account: automatic, on each device. The backup
  file is Export and Import: by hand, the whole setup of one computer, with no account. Side by side, the user sees
  the difference. Before, Sync was in Account and the file was in General, under two names.
- **The words of the page tell only what Sync does.** Sync has the settings with `"sync": true`, the look and the
  themes of the user. It has no workspace, no schedule, no profile and no key. The backup file has those.
- **The config file stays in General.** It is a way to edit the settings, not a backup.

## The controls

- **One row is one label and one control.** An on and off value is a switch. A choice of two to four short words
  that fit beside the label is a segmented control. Each other choice is a dropdown. An action is a button with a
  verb. A row that opens a page has a chevron.
- **Detail is a segmented control, and Agent names is a dropdown.** The three words of Detail are 266 px wide at
  most in the built-in styles, so they fit a row of 343 px on a phone of 375 px. The three words of Agent names are
  longer, and its label is longer too.
- **The text under a box tells only what the label cannot.** A label that needs a sentence is the wrong label.

## The limits

- **The ids of the sections keep their old names.** `agents` is Runtimes, `tools` is Plugins, `schedules` is
  Automations, `mcp` is Claude app, and `environment` is Environments. The links of the app (`setSettings` in
  `src/App.tsx`) and the keys of the sync use the ids, so a new id breaks an older phone.
- **The screen moves a row to its new section, not the schema (`MOVED` in `src/Settings.tsx`).** Default profile,
  Pair a phone, 1Password, the backup file and the Mods stay in the files of General and Appearance. A phone app can
  hold an older screen, when the new screen needs a newer app. An older screen draws a row only in the section that
  the bridge gives it, so a move in the schema takes the row away from that phone. For the same reason, Triggers has
  no `"home": false`: the screen hides its row itself.
- **An older screen shows the new names on its old layout.** It shows Runtimes, Automations with only the schedules,
  and Triggers. It loses no row.
- **The config file and Feedback are no rows of the schema.** The screen draws them at the end of General.
