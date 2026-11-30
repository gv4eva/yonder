# Skills

A skill is a folder with a `SKILL.md` that teaches an agent one task.
Yonder keeps its skills in its own folder, not in the folder of one CLI.
So the agents of each CLI find the same skills: Claude Code, Codex,
Hermes and the others.

## Where the skills are

| Folder | What it holds |
| --- | --- |
| `~/.config/yonder/skills/<name>/` | The skills of Yonder, such as `yonder-screens` and `yonder-page`, and your own skills. |
| `~/.config/yonder/plugins/<plugin>/skills/<name>/` | The skills of each plugin. A tool of the Settings, such as The Mind or Kokoro, is a plugin. |
| `~/.config/yonder/skills/INDEX.md` | The list of all the skills: the name, when to use it, and the file. Yonder writes it. |

The skills of Yonder are built in. Yonder writes them again at each
start, and an update of Yonder can change one or remove one. So do not
change a built-in skill: your change goes at the next start. Yonder never
changes a skill that you made.

## Add your own skill

Ask an agent: "Make a skill for Yonder that …". The agent writes
`~/.config/yonder/skills/<name>/SKILL.md`. You can also write the file
yourself. It starts with the name and when to use the skill:

```
---
name: my-skill
description: What the skill does. Use when the user says …
---

The steps of the task.
```

Each new agent finds the skill. Type "/" in the prompt box to see the
skills, as `yonder:<name>` and `<plugin>:<name>`.

To change what a built-in skill does, ask for it in the same way: "Change
the page skill so that …". The agent does not change the built-in skill.
It makes a new skill with a new name that holds your change.

To give your agents a set of skills with commands, hooks or tools, make a
plugin. Read [the plugins](../../plugins/README.md).

## How an agent finds the skills

- **An agent that Yonder starts.** Claude Code loads the skills itself.
  Each other CLI gets the list in its prompt, and reads the file of the
  skill that fits the task.
- **A session that you start in a terminal.** Yonder is not there, so
  the CLI needs a pointer: one small skill named `yonder` in the skills
  folder of the CLI, which tells the agent to read `INDEX.md`. The setup
  of Yonder offers it. To add it later, ask an agent of Yonder: "Add the
  pointer to the skills of Yonder for Codex." Or send it yourself, with
  the id of the CLI (`on: false` removes it):

  ```sh
  curl -s -X POST http://127.0.0.1:7787/skills -d '{"cli":"codex"}'
  ```

| CLI | The pointer |
| --- | --- |
| Claude Code | `~/.claude/skills/yonder/` |
| Hermes | `~/.hermes/skills/yonder/` |
| Codex and each other CLI | `~/.agents/skills/yonder/`, the folder that the CLIs share |

Codex reads the shared folder. A CLI that does not read it does not see
the pointer in a terminal. Its agents in Yonder still get the skills.

The export of your setup takes your skills and the skills of your plugins
along. The other files of a plugin go only with keys, because a plugin
can hold a key.

## An older Yonder

An older Yonder wrote its skills into `~/.claude/skills/`, and The Mind
had its skills in `~/mind/.claude/skills/`. At its first start, the new
Yonder moves them into the folders above, and puts the pointer for
Claude Code in their place. A skill that you made, or a link to your own
copy, stays where it is.
