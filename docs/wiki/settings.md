# Settings

The layout of the Settings: the sections, the words, and the place of each row. The code: `bridge/settings/`,
`src/Settings.tsx`, `src/Backup.tsx`, `src/Looks.tsx`, `src/Profiles.tsx`. The schema and the sync are in
[Screens and styles](screens.md#settings-and-sync).

## The list

- **The list has three boxes under the account card (`group` in `bridge/settings/`).** The first box is what does the
  work: Runtimes, Automations and Plugins. The second box is the app itself: its look, its voice and its keys
  (Appearance, Voice and Keys). The third box is the computers and the rest: Environments and General. One box of nine rows had no order that a user
  can learn.
- **A section is a list of things or a list of values, not both.** Runtimes, Automations, Plugins and Environments
  list things, and each thing opens its own page. Appearance, Voice, Keys and General hold values. A page that mixes
  both gets longer with each feature.
- **The settings of one thing are on the page of that thing.** The Advisor is a setting of Claude Code, so it is on
  the page of Claude Code: the rows of the schema with `"store": "claude"`. A theme that brings its own settings
  shows them on its own page, never in General (issue #93).
- **Each plugin has a page, and its settings are there.** A row of the schema with `"plugin": "<id>"` shows on the
  page of that plugin and not in its section. The Vault row is on the page of 1Password. An older screen does not
  know the key, and keeps the row in its section. Install is on the page too: a row that opens a page cannot hold a
  second button.
- **The Mods stay under the list of Plugins.** They are a setting of all the plugins, not of one.
- **Whisper file and Brain stay in Voice.** Whisper file has the note of the Walkie-talkie box, and Brain is a
  setting of the call, not of one plugin.
- **No plugin gives its own rows yet.** The bridge reads no file of a plugin. The rows of the user in
  `~/.config/yonder/settings.json` can have `plugin`. A row that a plugin gives could sync, so that step waits for
  its own design (issue #93).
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
