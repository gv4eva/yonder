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

The [Pipecat](pipecat.md) call keeps the sound on your computer:
Parakeet hears, the Claude brain of Yonder thinks, and Kokoro speaks. Pick
Pipecat in Settings › Voice › Model.

Also, [your own system](custom.md) can do it: any local voice agent
that speaks MCP can drive Yonder.
