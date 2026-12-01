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

1. Tap a theme to see its pictures and what it can do. Tap Light or Dark under
   the pictures to see the theme in that look.
2. Tap **Install**. Yonder shows the theme live, with a bar such as
   "Keep Terminal?".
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
