# Look and themes

Open **Settings › Appearance › Screen** for the gallery of themes. Tap a
theme to see it live, then keep it or go back.

A theme is one of two kinds:

- **A style** changes the colors, the font, the shapes, the density and
  the words of the default screen.
- **An own screen** replaces the whole screen with a page that an agent
  writes for you.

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
