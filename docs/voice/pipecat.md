# Voice with Pipecat

[Pipecat](https://github.com/pipecat-ai/pipecat) is an open-source Python
framework for voice agents. The Pipecat call of Yonder keeps the sound on
your computer:

- **Hear:** the speech to text of the bridge, Parakeet by default.
- **Think:** the brain of the Claude call, with the tools of Yonder.
- **Speak:** Kokoro, on the CPU of your computer.
- **Turns:** Silero VAD and Smart Turn v3 find the end of each turn from
  the sound.

## Set it up

1. Install [uv](https://docs.astral.sh/uv/) on the computer that runs
   Yonder.
2. On the phone, open Settings › Voice, and pick Pipecat in Model.
3. Tap the call button. The first call installs Pipecat (about 200 MB),
   and asks you to start the call again in a minute.

To change the voice or the speech to text, put `PIPECAT_VOICE` or
`PIPECAT_STT` in `~/.config/yonder/.env`. The
[README of the setup](../../voice/pipecat/README.md) tells each value.
