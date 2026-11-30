# Voice

The call setups of Yonder, one folder for each setup, as `bridge/runtimes/`
has one file for each agent CLI. A setup has its part
in the app, its part in the bridge, and the files that it runs on the
computer.

| Folder | The setup |
|---|---|
| [`pipecat/`](pipecat/README.md) | The Pipecat call: a Pipecat bot on the computer hears, finds the turns and speaks with Kokoro, and the brain of the Claude call decides. |

The other setups (Grok, OpenAI, ElevenLabs and Claude) are still in
`src/voice.ts`, `src/brain.ts` and `bridge/`. Each one moves here as its
own folder later.

The user picks a setup in Settings › Voice › Model, and the call button
of the phone uses it. The user docs are in
[`docs/voice/`](../docs/voice/README.md).
