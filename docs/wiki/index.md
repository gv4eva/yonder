# The wiki of Yonder

The decisions and the limits of each part: why the code is as it is, and what does not work.

- The code tells what each part does. The wiki does not tell it again.
- The [user manual](../manual/README.md) tells how to use each part.
- The rules for work on the code are in [CLAUDE.md](../../CLAUDE.md).

Each file has the same form: where the code is, then one bullet for each decision or limit, with its reason.

- [install](install.md): Install the app. The updates over the air, the versions, the update server, the production release and the crash reports.
- [architecture](architecture.md): Architecture. Why Grok talks to the workers through the bridge, with no session
  between them.
- [voice-agent](voice-agent.md): Voice agent (Grok). The realtime call, the voice and its volume, the other voice
  models, the Claude call, the voice plugins, and how Grok uses the tools.
- [bridge](bridge.md): Bridge. The MCP server that starts the workers: its tools, its port, the grants of macOS and
  two OS users on one computer.
- [workers](workers.md): Workers. The Claude Code sessions, the agents in other CLIs, herdr-core, profiles, people, schedules,
  reminders, notify, triggers, secrets from 1Password and new task links.
- [mac-app](mac-app.md): Mac app. The window, the tabs, the menu bar icon and the native parts of the Mac.
- [talking](talking.md): Talking to Yonder. The keys, the menu bar, the notch, the wake word, voice notes,
  walkie-talkie, dictation and the microphone.
- [workspaces](workspaces.md): Workspaces. The groups of agents and the config file that holds them.
- [projects](projects.md): Projects. How the workspaces with a folder work, the config file, the backup and the safe
  saves.
- [phone](phone.md): Phone. The relay, the pairing, the iPhone and Android apps, push notifications and the tabs of
  the phone.
- [screens](screens.md): Screens and styles. The default screen, the gallery of screens and the screen that an agent
  builds.
- [settings](settings.md): Settings. The sections, the words, the place of each row, the account and the two backups.
- [marketplace](marketplace.md): Marketplace. The list of yonder.so, the install of a theme, a pack of sounds or an orb with its hash, the speech models and their sources, the sounds of the app, why an orb is data, and why a
  link never installs.
- [carplay](carplay.md): CarPlay. The car mode of the phone app.
- [watch](watch.md): Apple Watch. The watch app: a Talk button, the call and the list of the agents.
- [apps](apps.md): Apps. The Canvas tab: the pages, the sites and the approvals that the agents make.
- [preview](preview.md): Yonder Preview. The web site of an agent at a private HTTPS address, and Yonder in the
  Claude app.
- [omarchy](omarchy.md): Omarchy. Yonder on Omarchy, other Linux desktops and a Linux server.
- [windows](windows.md): Windows. Yonder on Windows 10 and 11.
- [playground](playground.md): Playground. The whole app with made-up data and no bridge: the demo of onboarding and
  the preview of a theme.
