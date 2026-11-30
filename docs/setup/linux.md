# Set up Yonder on Linux

Yonder runs on Omarchy, GNOME, KDE Plasma, Xfce, and on a server with no
screen that you reach over SSH. The installer needs systemd.

## Install

1. Log in as the user that runs your agents. On a server, log in over SSH.
2. On a server, install the tools of the installer:
   `sudo apt-get install curl jq`.
3. Run the installer:

   ```sh
   curl -fsSL https://download.yonder.so/install.sh | bash
   ```

4. Scan the QR code at the end with the phone app. On a phone that already
   has a computer, use **Settings › Environments › Pair a computer**.
5. On a desktop, open Yonder from the list of apps, or run `yonder open`.
   The window is the page of the bridge in a Chromium browser.

Yonder for Linux is one app, with the same window as the Mac. On Omarchy,
the window is a panel under the bar, in the colors of your Omarchy theme.
The installer also adds the Yonder widget to the bar:

- Left click shows or hides the Yonder panel.
- Right click opens the Yonder window when no window is open. It starts
  no call: a call starts only on the phone.
- Middle click shows the QR code that pairs a phone.

The widget is an Omarchy plugin. It is only the bar part of the app, and
an easy way to install the app. You can also start from the widget:

```sh
omarchy plugin add https://github.com/heyyonder/omarchy-yonder --enable
```

Then click the widget, and press Enter to install Yonder.

On a server, the installer installs no agent. After the pairing, install
Claude Code, Hermes or another CLI from the Agents tab of the phone.

## How it runs

- The bridge runs as the user service `yonder.service`. On a server, it
  starts at boot and keeps running after you log out
  (`loginctl enable-linger`).
- Each hour, Yonder looks for a new version. It does not install it by
  itself. **Settings › General** then says that the version is ready:
  click **Update** there, or run `yonder update`. The **Update** button
  installs only an update that the release key signed.
- To stay on one build, type its number in **Settings › General ›
  Build**, such as 1390. Clear the field to get each new build again.
  `yonder update` always installs the newest version.
- Dictation uses Voxtype. The installer installs it when it is missing.

## The `yonder` command

| Command | What it does |
|---|---|
| `yonder open` | Opens the window. |
| `yonder toggle` | Shows or hides the panel on Omarchy. |
| `yonder pair` | Shows a new QR code to pair a phone. |
| `yonder update` | Installs the newest version now. |
| `yonder restart` | Restarts the bridge. |
| `yonder logs` | Shows the log of the bridge. |
| `yonder uninstall` | Removes Yonder and its bar widget. Voxtype stays. |

## Build from the source

`bun run release-omarchy --no-upload` builds Yonder for Linux (x86_64 and
arm64) into `omarchy/out`. For the development commands, read
[CONTRIBUTING.md](../../CONTRIBUTING.md).
