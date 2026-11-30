# Voice with Pipecat

> [!NOTE]
> A first version runs in the browser of your Mac. The phone app does not
> use it yet.

[Pipecat](https://github.com/pipecat-ai/pipecat) is an open-source Python
framework for voice agents. The plugin
[pipecat-yonder](https://github.com/heyyonder/pipecat-yonder) uses it for a
voice call with local speech:

- **Hear:** the speech to text of the bridge (`/dictate`), such as Parakeet
  or the speech model of Apple. The sound stays on your Mac.
- **Think:** the brain of the Claude call (`/brain`), with the tools of
  Yonder.
- **Speak:** Kokoro, on the CPU of your Mac.
- **Turns:** Silero VAD and Smart Turn v3 find the end of each turn from
  the sound.

## Set it up

1. Install [uv](https://docs.astral.sh/uv/).
2. Clone the plugin into the plugins folder of Yonder:
   `git clone https://github.com/heyyonder/pipecat-yonder ~/.config/yonder/plugins/pipecat`.
3. In that folder, run `uv run bot.py`.
4. Open <http://localhost:7860/client>, click Connect, and allow the
   microphone.

The plugin also gives the agents a skill, so you can ask an agent to start
the bot or to change its voice or its speech to text model. The
[README of the plugin](https://github.com/heyyonder/pipecat-yonder#change-it)
tells how to change each part. The plan for local calls in the app is
[#32](https://github.com/heyyonder/yonder/issues/32).
