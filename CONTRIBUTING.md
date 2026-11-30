# Contributing to Yonder

Thank you for your help. This page tells how to set up the source, run the
checks and send a pull request.

## Ask first for a large change

- For a bug, open an issue with the steps to make it happen.
- For a new feature or a large change, open an issue or a discussion
  first. Then we agree on the design before you write the code.
- For a security problem, do not open an issue. Read
  [SECURITY.md](SECURITY.md).

## Set up the source

1. Install [Bun](https://bun.sh) and [Rust](https://rustup.rs).
2. Install at least one coding CLI, such as Claude Code, and sign in once.
3. Clone the repository, and install the packages: `bun install`.
4. Start the bridge with a reload on each change: `bun run bridge`.
5. In a second terminal, start the desktop app: `bun tauri dev`.

The setup of each platform is in [docs/setup](docs/setup/README.md). How
the parts fit together is in [How Yonder works](docs/guide.md).

## Run the checks

Before each pull request, run `bun run check`, `bun run build`,
`bun run check-bridge` and `bun run check-relay`. GitHub runs the same
checks (`.github/workflows/check.yml`) on each pull request. What each
command does is in [Develop](docs/guide.md#develop).

## Update the docs

The code is the source of truth. The docs are short, and they link to the
code for the details. Update the docs in the same pull request as the
change, so that they never tell an old story.

| The change | The doc to update |
|---|---|
| What a user sees or does | The page in [`docs/manual/`](docs/manual/README.md), [`docs/setup/`](docs/setup/README.md) or [`docs/voice/`](docs/voice/README.md) |
| A decision or a limit of a part | Its file in [`docs/wiki/`](docs/wiki/index.md), with the reason |
| What leaves the computer of a user | [`docs/data.md`](docs/data.md) |
| A new or changed MCP tool | Its description in `bridge/main.ts`. [`docs/mcp.md`](docs/mcp.md) links to the code. |

- Do not copy a detail of the code into a doc. Link to the file.
- The voice agent answers from the pages of `docs/manual/` (the tool
  `about_yonder`). A new page needs a row in `docs/manual/README.md` and a
  line in `bridge/manual.ts`.
- Do not put a plan, research or an open point in `docs/`. Put it in the
  issue or the pull request.
- `bun run check-docs` fails when a link or a path in the docs points at a
  file that does not exist. GitHub runs it on each pull request.

## Send a pull request

- Open the pull request against `dev`, the default branch. Each merge into
  `dev` goes to the testers, and `main` is the public release.
- Keep a pull request to one change.
- Write what the change does, and why, in the description.
- When a change makes the app look different, add a screenshot.

## Follow the code rules

The rules for the code, the comments, the docs and the wiki are in
[CLAUDE.md](CLAUDE.md). They apply to people and to agents.

## Add a theme or a plugin

- A theme is a folder in `themes/<name>/`: a style in `theme.json`, and
  an own screen adds `page.html`. Read [themes/README.md](themes/README.md).
- A plugin is a Claude Code plugin. Read
  [plugins/README.md](plugins/README.md).
- A voice provider is one entry in the voice code. Read
  [docs/voice](docs/voice/README.md).

## License

By sending a pull request, you agree that your work is under the
[MIT license](LICENSE) of the project.
