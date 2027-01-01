# Workspaces

A workspace is a named group of agents, such as "shop" or "Music". It has
one home folder or none.

- A Claude Code agent starts in the home folder of its workspace.
- A workspace with no folder suits an agent that works across your
  computer, such as a Hermes agent.
- Star a workspace to show it first.
- Give a workspace a default profile, so that each new agent there uses
  that account.
- The workspace button in the title bar opens the list of workspaces, and
  closes it again. The app then shows the Agents tab. With a theme that has
  no Agents tab, it goes back to the tab that you opened the list from.

## Add a workspace

- In the app, add a folder, or make a workspace with no folder and a short
  description.
- Or tell an agent: "add a workspace called Music for my songs, with no
  folder".

## Change workspaces by hand

The workspaces are in `~/.config/yonder/config.json`, so you or an agent
can edit them directly:

```json
{
  "workspaces": [
    { "id": "shop", "name": "shop", "folder": "~/Sites/shop", "starred": true },
    { "id": "music", "name": "Music", "description": "Songs and mixes." }
  ]
}
```

Yonder reads the file again when it changes. A workspace with no folder
needs a description, because Yonder reads it to pick the workspace of a
new task. The rules of an entry:

- `id` and `name` are required. An `id` has lowercase letters, digits,
  `-` and `_`, and no other workspace has it. Do not change it later:
  each agent keeps the `id` of its workspace.
- `folder` is a full path, or a path that starts with `~`. A folder is
  the home of one workspace only.
- `profile` is the name or the id of the default profile.
- Yonder leaves out an entry that breaks a rule, and keeps the others.
  Ask an agent why: `list_workspaces` gives the reasons in `errors`.
- A file that is not valid JSON keeps the last good list.
- When you delete an entry, the workspace goes off the list. Its folder
  and its agents stay.

The list shows the starred workspaces first, then the others, each in
the order of the file. A workspace that holds the code of Yonder comes
before them all.
