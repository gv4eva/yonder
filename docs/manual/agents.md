# Agents

An agent is one coding session that does one task. Each agent is a real
session of its CLI on your computer, such as `claude --bg` for Claude
Code.

## Start an agent

- Tap **+**, type or say the task, and send it.
- Name the workspace in your words, such as "In shop, fix the checkout
  button". With no workspace, Yonder picks one from the task.
- Name a CLI or a profile, such as "use Codex" or "use my work profile",
  to choose who does the work. See [Profiles](profiles.md).
- The menu under the box lists the CLIs on your computer, and the
  profiles of each. A CLI that is not installed shows in
  **Settings › Agents**, with its install, and not there.
- Attach files with the paper clip. A video also gets its key frames and
  the words of its sound.
- On the Mac, ⌘V or a drop anywhere in the window attaches a file too.

When you name no model and no effort, Yonder picks them from the task: a
small model for a question, and the strongest model for a large change.

An agent can start other agents. Each agent that another agent started
shows a small badge with a robot and the number of that agent on the
second line of its row.

## The tabs

| Tab | What it shows |
|---|---|
| **Agents** | The agents that run now. |
| **Done** | The agents that finished, failed, or wait for your answer. |
| **Saved** | The agents that you saved for later, also while they run. |
| **Closed** | The agents that you closed. |

A dot on an agent tells its state: an agent that waits for you, or a
result that you did not read yet.

## Follow and answer an agent

- Tap an agent to open its chat. You see its messages and its steps live.
- When an agent asks a question, it shows on the Done tab. Answer in the
  chat.
- When an agent needs your yes, an **approval** card comes up from the
  bottom of the screen. Approve or deny it there.
- An agent that waits on long work in the background shows
  **Monitoring**. Each time it reports progress, the phone gets a push,
  at most one every 15 minutes.
- A sub-agent shows as the number of its agent and a letter, such as
  21B. A message to 21B goes through agent 21.

## Send a message

Type in the chat of the agent. A message to a running agent waits in a
queue until the agent finishes its turn. You can take a message back
before it goes.

- Tap a queued message to stop the turn and send it now. A long press or
  a right-click gives **Send now**, **Edit** and **Delete**.
- Type `/` to list the skills and the commands of the agent.
- `/btw <question>` asks a Claude Code agent a side question, also while
  it runs. The agent does not stop, and the chat does not keep it.
- `/mcp` shows the MCP servers of a Claude Code agent in a card, also
  while the agent runs. Tap a server to see its tools, to reconnect it,
  to sign in, or to turn it off. No terminal opens.
- These commands of Claude Code show in a card in the same way: `/usage`,
  `/status`, `/config`, `/permissions`, `/plugin`, `/skills`, `/hooks`,
  `/tasks`, `/add-dir`, `/export`, `/release-notes`, `/stats` and
  `/help`. Tap a line to pick it. Each key of the panel is a button.
- Change the model and the effort of an agent at the top of its chat,
  not with `/model` and `/effort`.
- The word "ultrathink" asks Claude Code for deeper reasoning on a turn.

A new model, effort or profile for an agent starts a copy of its session
with the same conversation.

### Which agent gets a note

When you tell the voice or the Claude app something and name no agent,
the note goes by the work of each agent:

- It goes only to the agent whose own work it is about. The same project
  is not enough, and neither is an earlier side note.
- A note with parts for different agents is split. Each agent gets only
  its own part.
- A part that no agent works on, such as a business decision for the
  docs, starts a small new agent.
- A note goes to all the agents only when it is a rule for each of them.

To choose the agent yourself, say its number, such as "tell 3 to check
the tests".

## Stop, close and remove

| Action | What it does |
|---|---|
| **Stop** | Stops the turn that runs now. The agent stays. |
| **Close** | Stops the agent and moves it to the Closed tab. A message continues it. |
| **Mark as done** | Closes the agent as completed. |
| **Remove** | Stops the agent and takes it off all the lists. |

By voice, you can name a group, such as "close the completed ones" or
"delete the done ones". "Undo that" brings back the last close or
complete. A shake of the iPhone asks for the same, and ⌘Z on the Mac
does it at once.

## Organize your agents

- **Star** an agent to show it first in its tab.
- **Rename** an agent with a double click on its name. A Claude Code
  agent shows its own title until you rename it.
- **Move** an agent to another workspace. Use **Move to** in the menu of
  its row, or drag the row onto a workspace on the Mac. It keeps its
  conversation, and works in the new folder from its next message.
- **Save** an agent for later, so that it stays on the Saved tab.
- **Copy Link** in its menu gives a link that opens the agent in Yonder.

## Continue in a terminal

Each agent is a normal session of its CLI. To work with a Claude Code
agent in a terminal:

```sh
claude attach <short id>
```

The agent view of Claude Code (`claude agents`) also lists the agents of
Yonder. Your other Claude Code sessions show in Yonder too, marked
"terminal" or "background".

## Agents in herdr

When [herdr-core](https://herdr.dev) runs on the computer, each program
in its terminals that reports its state shows in Yonder, marked "herdr".
Claude Code reports it. Yonder needs no setup for this.

- When the program waits for you, the phone gets a push.
- A message from Yonder goes into the real terminal. While the program
  waits for an answer, Yonder refuses the message. Answer in herdr, or
  use **Open in** your terminal in the menu of the agent on the computer.
- Stop or close the program in herdr.

## Secrets from 1Password

An agent can use a login or a key from 1Password, and never gets its
value. On the phone, open **Settings › Plugins › 1Password**, and paste a
service account token in the **Vault** row. When an agent asks, say yes on
the phone, or with Touch ID on the Mac. A yes lasts 10 minutes by
default, and 60 at most. This needs a bridge that runs from its source.
The limits are in [the wiki](../wiki/workers.md#what-it-protects-and-what-it-does-not).
