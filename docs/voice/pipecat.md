# Voice with Pipecat

[Pipecat](https://github.com/pipecat-ai/pipecat) is an open-source Python
framework for voice agents. The Pipecat call keeps the sound on your
computer:

- **Hear:** the speech to text of the bridge, Parakeet by default.
- **Think:** the brain of the Claude call, with the tools of Yonder.
- **Speak:** Kokoro, on the CPU of your computer.
- **Turns:** Silero VAD and Smart Turn v3 find the end of each turn from
  the sound.

Pipecat is a voice plugin: it is not part of Yonder, and you install it
when you want it. Its code is in
[heyyonder/pipecat-yonder](https://github.com/heyyonder/pipecat-yonder).

## Set it up

1. Open Settings › Plugins › Pipecat, and tap Install. The install
   gets uv when the computer has none, and the Python packages of Pipecat
   (about 200 MB).
2. Open Settings › Voice, and pick Pipecat in Voice calls.
3. Tap the call button.

To change the voice, the speech to text or the brain, open Settings ›
Plugins › Pipecat. In Brain, pick the model that thinks: Haiku answers
sooner, and Opus gives better answers. Sonnet is the default. A Pipecat
from before the page has no rows: tap Update there. The lines
`PIPECAT_VOICE` and `PIPECAT_STT` of `~/.config/yonder/.env` still work.
The
[README of the plugin](https://github.com/heyyonder/pipecat-yonder#settings)
tells each value.

## Make your own

A voice plugin is a folder with a `voice.json`. You can change Pipecat, or
write a plugin with another framework.
[Voice plugins](../../plugins/README.md#voice-plugins) tells the format.
