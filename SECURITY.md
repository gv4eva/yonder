# Security

Yonder runs coding agents on your computer, so we take security reports
seriously.

## Report a problem

Do not open a public issue for a security problem.

1. Open the **Security** tab of this repository, and click **Report a
   vulnerability**. If that does not work, write to hello@yonder.so.
2. Tell us what the problem is, how to make it happen, and what an
   attacker can do with it.
3. We answer as soon as we can, and we tell you when the fix is out.

## What is in scope

- The bridge: the MCP server on `127.0.0.1` and its HTTP endpoints.
- The pairing and the end-to-end encryption between the phone and the
  computer.
- The relay in [`relay/`](relay/).
- The phone apps and the desktop apps.
- The updater of the apps.

## How Yonder protects you

- The MCP server and the HTTP endpoints of the bridge listen only on
  `127.0.0.1`. They refuse requests from web pages other than the Yonder
  window.
- A request passes only from a program of the same OS user, or with the
  secret `token` of `~/.config/yonder/config.json`.
- Each message between a phone and a computer is end to end encrypted:
  the chats, the pictures, the files and the voice notes. Each frame is
  AES-256-GCM, with keys from an ECDH handshake that only your own devices
  can make. The relay forwards these frames and cannot read them.
- On the same local network, the phone talks to the computer directly, on
  port `7786`. That port takes only private network addresses, and it uses
  the same pairing keys and the same encryption as the relay. A device that
  is not paired gets no answer.
- The text of a push notification is encrypted with a key of the phone,
  so the relay and Apple cannot read it. One exception: a computer with its
  own Apple push key sends clear text to Apple for an app from before the
  push key.
- The apps install only an update that the release key of Yonder signs:
  the Mac app, and the update of Yonder on Linux and Windows.

## Known limits

- The phone runs the screen (the JS and the CSS) that a paired computer
  sends over the air, and these bundles are not signed yet. So the phone
  takes a new screen from only one computer: the first that it uses, or
  the one with "Screen updates" in Settings, Environment. A bad screen
  from that computer can still use the keys of the phone. Signed bundles
  are planned.
- On a Mac, each new pairing code needs Touch ID. Linux and Windows have
  no such prompt, so any program of the user can make a code there. Each
  new pairing sends a push notification to the iPhones that were paired
  before. An Android phone gets no push yet.
- The Claude app connector and the webhooks of a trigger are encrypted in
  transit only (HTTPS), not end to end. Another company sends them, and
  its servers have no key of your devices. So the relay and Cloudflare can
  read the tool calls, their results and the webhook bodies. Both are off
  until you turn them on. A connector needs a one-time code and then a
  token, and a webhook can need the signature of its service.
- An upload from the Claude app is encrypted to your computer, but its key
  comes through the same connector. So a relay that only forwards cannot
  read the file, and a relay that changes the upload script can.
- The first install on Linux and Windows (`curl | bash`, `irm | iex`) and
  `yonder update` trust the download server over HTTPS. Only the update
  that the bridge starts checks the signature.
- The approvals do not hold against a program of your own OS user, such as
  an agent that runs with no permission prompts. It can read the key files
  of Yonder and give a yes itself. See "What it protects, and what it does
  not" in [Agent secrets](docs/wiki/workers.md#what-it-protects-and-what-it-does-not).
- Each program of your OS user can read the token of the bridge, so the
  bridge cannot tell such a program from the Yonder window or an agent.

> [!WARNING]
> By default the agents run with `--dangerously-skip-permissions`, and each
> program of your OS user can call the bridge. Change the permissions of
> the agents in the Permissions row of the Settings.

A short summary is in [How Yonder works](docs/guide.md#security). Why the
bridge checks each request as it does is in [the wiki](docs/wiki/bridge.md).
