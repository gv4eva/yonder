# Voice

Voice is an optional module of Yonder. Without it, you chat with your
agents. With it, you also talk to them in a call: a voice agent hears the
task, starts an agent, and tells you the result.

A call starts only on the phone. A computer has no call button. The
iPhone also has Talk buttons outside the app. The control "Talk to
Yonder" is for Control Center and the Action button (iOS 18). A round
widget is for the Lock Screen. Siri starts a call with "Talk to Yonder".

`~/.config/yonder/talk.md` holds how the voice talks. To change it, ask
in a call, such as "talk shorter", or edit the file.

The voice module is pluggable. You choose where the speech runs and which
model talks: a model in the cloud with your own key, models on your own
computer, or a voice system that you build yourself.

## How a voice module connects

Each voice module does the same three jobs: it hears you, it calls the
tools of the bridge, and it talks back. The bridge does not change.

```mermaid
flowchart LR
  you["🎙️ You"] <--> voice["Voice module<br/>any provider"]
  voice <-->|"MCP tools"| bridge["Bridge"]
  bridge --> agents["Your agents"]
```

- The voice module gets the tools of the bridge, such as `start_worker`
  and `list_workers`, as its function tools.
- The state of the agents goes into the prompt of the voice agent, so it
  can answer a question at once.
- The audio does not go through your computer when the provider is in the
  cloud. Only the tool calls do.

## Choose a voice module

| Option | Where it runs | Status | Guide |
|---|---|---|---|
| Grok realtime (xAI) | xAI cloud, with your own key | Built | [Grok](grok.md) |
| OpenAI, ElevenLabs, Claude | Their cloud, with your own key | Built | [Other cloud models](cloud.md) |
| Speech on your own computer | Your Mac, Linux PC or phone | Dictation built, local calls planned | [Local speech](local.md) |
| Pipecat, or another voice plugin | Your own computer | Built: install it in Settings › Plugins | [Pipecat](pipecat.md) |
| Your own voice system | Anywhere | Built: any MCP client | [Your own system](custom.md) |

## Speech to text without a call

You do not need a call to use your voice. Dictation turns your words into
the text of a message, and you send it as a chat:

- On the phone, the speech recognizer of iOS or Android, or a model of
  the computer (Settings › Voice › Speech to text).
- On a Mac, the speech model of Apple.
- On a Mac, the right ⌘ key: tap it, talk, and tap again. In Yonder, the
  words go to the open agent, or to a new agent. In another app, they go
  where you were.
- On Linux, Voxtype. On Windows, Windows + H.
- More models, on the computer or from OpenRouter, in Settings ›
  Marketplace › Speech ([Speech models](../manual/themes.md#speech-models)).

[Local speech](local.md) tells more.
