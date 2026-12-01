# Troubleshooting

## The phone shows "Offline"

- Make sure that the computer is on, awake and online.
- Keep a Mac on the charger, or keep its lid open. A closed lid on battery
  puts the Mac to sleep.
- On Linux and Windows, run `yonder restart`.
- A message that you send while the computer is offline waits on the
  phone. It goes when the computer is back.

## Right ⌘ does nothing on the Mac

Turn on Yonder in **System Settings › Privacy & Security › Input
Monitoring**, then quit Yonder and open it again. `~/.config/yonder/app.log`
says "listening for the keys" when the keys work.

## An agent does not start

- Open **Settings › Runtimes**, and make sure that the runtime is
  installed and signed in.
- Read the end of `~/.config/yonder/bridge.log`.
- If the sign-in of Codex says that the device code is not enabled, turn
  it on in ChatGPT, **Settings › Security**.

## The phone shows a black screen after an update

Close the phone app, and open it again. The app then uses the screen
that came with it, until a newer screen comes.

## The phone does not show a new feature

The phone loads a new screen when you leave the app, so it can run an
older screen while you use it. Open **Settings › General**. When it says
"… is ready", tap **Update**. You can also say "update Yonder" to the
voice or to an agent, also when you are away from the computer: the
computer gets the newest version, and each phone loads it at once, unless
a call or a talk is on. The answer names the version of each device.

## Settings says "needs a newer app"

The new screen of the computer needs a newer phone app, and the phone
keeps its screen. Update the phone app when the store has the new one.

## A computer lost its phones after a copy of `~/.config/yonder`

Two computers with one `relay.json` cannot both connect, so one makes a
new identity with no phones. Pair the phones again, or stop Yonder and
copy `relay.json.bak` over `relay.json`.

## You cannot interrupt the voice in a call

On the speaker of some phones, Yonder closes the microphone while the
voice talks. With headphones, you can interrupt the voice.

## The logs

| Log | What it holds |
|---|---|
| `~/.config/yonder/bridge.log` | The bridge and the agents. |
| `~/.config/yonder/call.log` | The voice calls. |
| `~/.config/yonder/app.log` | The desktop app and its keys. |

On Linux and Windows, `yonder logs` shows the log of the bridge.

Still stuck? Open an issue with the steps and the end of the log, with no
keys in it.
