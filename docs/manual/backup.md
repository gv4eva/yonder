# Back up and move your setup

Your setup stays in `~/.config/yonder/` on your computer. An update, a new
install or a delete of the app does not touch it.

## Safe saves

Yonder saves its settings files through a copy, so a crash never leaves
half a file. The file before each save stays as `<file>.bak`. When a file
is broken, Yonder reads its `.bak`.

## Two backups

Open **Settings**, and tap the card at the top. The Account page has both
backups:

| Backup | What it holds | How |
|---|---|---|
| **Sync**, to your Yonder account | Your settings, the look and your themes | By itself, on each device |
| **Backup file** | The whole setup of one computer | By hand, with **Export** and **Import** |

A Yonder account is optional. The backup file needs none.

## Sync

Sign in, and **Sync** is on. Your settings and your look then follow you
to each computer and each phone. The look of a phone belongs to that phone:
it goes to the account that is signed in on the phone, and it stays the
same when the phone switches to another computer. Sync never holds a key, a login or a
folder path. [The data that Yonder keeps](../data.md) has the details.

## Export and Import

On the Account page, tap **Export**. The file goes to the Downloads
folder of the computer, also when you tap it on the phone.

The export holds your workspaces, profiles, settings, schedules,
reminders, own screens, skills and plugins. It does not hold the agents and their chats,
because those stay in the folders of each CLI.

- With **Include keys** off (the default), the export leaves out the keys, the
  pairing of your phones and the variables of your profiles. It is safe
  to keep anywhere.
- With **Include keys** on, it also holds them. Anyone with that file can use your
  computer, so keep it private.

To move to a new computer, install Yonder there, open the Account page
of the Settings, and tap **Import**. Import merges the file with what is there.
Before it writes, it copies the current files to
`~/.config/yonder/backups/before-import-<time>/`, so you can undo it.

The look of each phone is not in the file: it stays on the phone.

An agent can do both for you: "export my Yonder setup" or "import the
setup in my Downloads folder".
