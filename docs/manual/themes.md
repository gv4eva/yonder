# Look and themes

Open **Settings › Appearance › Themes** for the gallery of themes. Tap a
theme to see it live, then keep it or go back.

A theme is one of two kinds:

- **A style** changes the colors, the font, the shapes, the density and
  the words of the default screen.
- **An own screen** replaces the whole screen with a page that an agent
  writes for you.

## Get a theme from the Marketplace

Open **Settings › Marketplace**, or the Marketplace row at the end of
the gallery. It lists the themes of [yonder.so/marketplace](https://yonder.so/marketplace/).
Type in **Search** to find an entry of each kind by its name or its
description.

1. Tap a theme to see its pictures and what it can do. Swipe the
   pictures, or click the arrows on the computer. Tap Light or Dark under
   the pictures to see the theme in that look.
2. Tap **Install**, or **Use** for a theme that your app has. Yonder
   shows the theme live, with a bar such as "Keep Terminal?".
3. Tap **Keep**. Back, or 30 seconds with no answer, goes back.

**Tell your agent** starts an agent that installs the theme for you.
**View on GitHub** opens the source of the theme.

Install on yonder.so opens the same page in the app. A link never
installs a theme: you tap Install in the app.

A theme that your app does not have comes from the repository of Yonder
on GitHub. The computer checks the hash of each file before it saves the
theme. Such a theme shows under **Custom themes** in Settings ›
Appearance, with its versions.

You can also ask an agent: "find me a darker theme in the Marketplace".

## Sounds

Open **Settings › Sounds**. It has one row for each sound:

| Row | When it plays | By default |
|---|---|---|
| New agent | You start an agent. | The swish |
| Voice note | You send a voice note to an agent. | The swish |
| Done | You mark an agent as done. | The drip |
| Finished | An agent finishes, while the app is open. | Off |
| Needs you | An agent needs you, while the app is open. | Off |
| Call starts | The microphone opens for a call or a dictation. | Two notes up |
| Call ends | The microphone closes. | Two notes down |

- Tap a row to hear its sound.
- Pick a pack or **Off** in the menu of a row. The menu lists each pack
  on your computer that has a sound for that row.
- During a call, only Call starts and Call ends play.

The phones of a computer share the sounds, as they share the theme. A
change in the Mac window stays in the Mac window.

The notch of the Mac plays the sounds of the Mac window. On the iPhone, a
push of a finished agent plays the Finished sound when you pick a pack for
it. With Finished Off, a push plays the sound of your phone. The iPhone gets
a new sound when Yonder opens on it.

### Get a pack of sounds

Open **Settings › Marketplace**, then the tab **Sounds**.

1. Tap a pack, and tap the play button of a row to hear it.
2. Tap **Install**. Yonder uses the pack at once, with a bar such as
   "Keep Bells?".
3. Tap **Keep**. Back, or 30 seconds with no answer, goes back.

A row that is Off stays Off. Your computer checks each file of a pack
before it saves the pack in `~/.config/yonder/sounds/`.

You can also ask an agent: "turn off the sound when I mark an agent as
done".

## The orb

The orb is the ring of the talk button. Open **Settings › Appearance**,
and pick an orb in the row **Orb**:

- **Rings**: two rings, a glow and small dots of light. The default.
- **Calm**: one ring, with no glow and no dots. It moves little, and it
  is fast on an older phone.

The orb takes the colors of your theme and of **Color**. The phones of a
computer share the orb, as they share the theme. A change in the Mac
window stays in the Mac window.

### Get an orb

Open **Settings › Marketplace**, then the tab **Orbs**.

1. Tap an orb. Its page shows the orb move.
2. Tap **Install**, or **Use** for an orb that your app has. Yonder uses
   the orb at once, with a bar such as "Keep Calm?".
3. Tap **Keep**. Back, or 30 seconds with no answer, goes back.

An orb is a file of values, not code. Your computer checks the file
before it saves the orb in `~/.config/yonder/orbs/`.

You can also ask an agent: "use the calm orb".

## Build your own

Tell an agent what you want: "make me a screen with big buttons and a
dark terminal look". The agent builds it on your computer, and the phone
gets each new version in seconds. Your themes are in
`~/.config/yonder/themes/<name>/`.

To see a look with each kind of agent, open **Settings › Appearance › Try
the demo**. To see a theme of your computer in a browser, open
`http://127.0.0.1:7787/?playground&screen=<name>` on the computer. The
demo has sample agents in each state, sub-agents, the usage of the week
and an approval, and nothing runs.

## Go back

On the phone, shake it. Yonder asks "Undo the screen change?", and on an
own screen "Use the default screen?". So a screen that hides its own
buttons cannot lock you out.

To share a theme with everyone, read [themes/README.md](../../themes/README.md).
