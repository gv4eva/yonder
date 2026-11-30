# Local speech

You can keep your voice on your own devices.

## Dictation

Dictation turns speech into the text of a chat message. It works with no
cloud service:

| Device | Speech to text |
|---|---|
| iPhone and Android | The speech recognizer of the phone. The sound stays on the phone. |
| Mac | The speech model of Apple, on the Mac. The notch: tap the right ⌘ key, talk, and tap again to send. |
| Linux | Voxtype. The installer adds it. |
| Windows | Windows + H in the prompt box. |

A video that you attach or record gets its words from `whisper-cli`
(`brew install whisper-cpp`) on your computer.

## Local voice calls

The [Pipecat](pipecat.md) plugin gives a call with local speech in the
browser of your Mac: Parakeet hears, the Claude brain of Yonder thinks, and
Kokoro speaks. A local call from the phone app is not built yet. The plan
is [#32](https://github.com/heyyonder/yonder/issues/32).

Also, [your own system](custom.md) can do it: any local voice agent
that speaks MCP can drive Yonder.
