# Profiles

A runtime is a program that runs agents, such as Claude Code, Codex or
Hermes. Each agent runs on a profile: a runtime with one sign-in and its
options. Each runtime has one profile from the start, with the name of
the runtime. So "Claude Code" in a menu of profiles is the first profile
of Claude Code, and "Work · Claude Code" is a profile that you added.

Use profiles to:

- keep a work account and a personal account apart,
- give one workspace its own subscription,
- run an agent with extra flags or environment variables.

## Add a profile

1. Open **Settings › Runtimes**, and open the runtime, such as Claude
   Code.
2. Under **Profiles**, tap **Add profile**, and give it a name, such as
   "Work".
3. For Claude Code, turn on **Separate sign-in**, and sign in. The profile
   then has its own login, settings and history.

Your rules and skills of `~/.claude` stay the same in each profile.

- **Default MCP servers** shows for a separate sign-in. On, its agents
  also get the MCP servers of your Claude Code. Off, they get only the
  servers of the folder of the profile.
- A separate sign-in keeps its login in `~/.claude-<id of the profile>`.
  To use a login folder that you have already, set `folder` of the
  profile in `~/.config/yonder/config.json`.
- **Advisor** on the page of Claude Code in **Settings › Runtimes**
  applies to all the profiles of Claude Code: Fable reviews the work of
  each new agent.

## Profiles that already exist

The bridge lists the profiles that the Hermes installation already has:
each folder of `~/.hermes/profiles` with a `config.yaml` is a profile,
`hermes -p <id>`. They show under **Settings › Runtimes › Hermes** with
"Found on this computer", and you can make one the default.

Each profile, also one that you add yourself, stays on its computer: it
keeps its own login, memory and settings, and it does not sync with your
account. Add it on each computer where you want it.

## Which profile an agent gets

1. The profile that your request names, such as "use my work profile".
2. Else the profile of the workspace.
3. Else the default profile of the computer (**Settings › Runtimes**).

When that profile has no usage left, Yonder picks another profile of the
same runtime that has room.

## Move an agent to another profile

Open the agent, and choose another profile in its Profile menu. It keeps
its conversation. The new profile must run the same runtime.
