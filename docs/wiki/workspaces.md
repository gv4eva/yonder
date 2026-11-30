# Workspaces

A workspace is a named group of agents, with one home folder or none. It is the only group of agents in Yonder. The
code: `bridge/main.ts` (the type `Project`, which keeps the old name) and `bridge/workspaces-check.ts`. The format of
`workspaces` in `config.json` is in `docs/manual/workspaces.md`.

## Decisions

- **A workspace has an id, not a path, as its identity.** A workspace can have no folder, such as one for a Hermes
  agent that works across the computer. Each agent keeps the id of its workspace, so the id never changes, and the
  name and the folder can change.
- **The config file is the source of the workspaces.** So an agent can see, add, change and remove a workspace by an
  edit of the file, with no click of the user.
- **`workspaces` does not sync to other computers.** The folders are of this computer.
- **The bridge never writes over an entry that it left out.** It also writes nothing to a file that is not valid
  JSON. So the edit of the user or of an agent is not lost.
- **A workspace with no folder needs a description.** The bridge reads it when it picks the workspace of a new task.
- **The old names still work** (`RENAMED` in `bridge/main.ts`): the `project` argument and the old tool names, such as
  `list_projects`. The app still calls the old names, so a new app works with an older bridge. `other_computer` sends
  both `workspace` and `project`.
- **The move from the projects leaves the old keys as they were**: `starred`, `extra`, `hidden` and `abouts` of
  `state.json`, and `projectProfiles` of `config.json`. So an older bridge still reads its projects after a rollback.

## Limits

- **Not built yet:** a workspace with more than one repository, a workspace on more than one computer, and a screen
  for each workspace.
- The check is `bun bridge/workspaces-check.ts`. It needs no network.
