# Local speech

You can keep your voice on your own devices.

## Dictation

Dictation turns speech into the text of a chat message. It works with no
cloud service:

| Device | Speech to text |
|---|---|
| iPhone and Android | The speech recognizer of the phone. The sound stays on the phone. |
| Mac | The speech model of Apple, on the Mac. Tap the right ⌘ key, talk, and tap again. |
| Linux | Voxtype. The installer adds it. |
| Windows | Windows + H in the prompt box. |

A video that you attach or record gets its words from `whisper-cli`
(`brew install whisper-cpp`) on your computer.

**Settings › Plugins › Whisper** installs `whisper-cli` and a Whisper
model on the computer. Whisper then shows in **Settings › Voice › Speech
to text**. It gives the words at the end of the dictation, not while you
talk. A Claude call keeps the default model, because a call needs the
words while you talk.

On a Mac that runs Yonder from the source, `swift build -c release` in
`src-tauri/parakeet` adds Parakeet to **Settings › Voice › Speech to
text**.

### Speech to text on the computer, for the phone

On the phone, **Settings › Voice › Speech to text** can pick a model of
the computer in place of **On the phone**. Then the phone makes no words
itself. It sends the sound to the computer, also through the relay, and
the computer sends back the text:

- **Apple on the Mac:** the speech model of Apple on the paired Mac.
- **Parakeet** and **Whisper:** when the computer has them.
- **Soniox** and **Deepgram:** the computer sends the sound to the cloud
  service, with the key in its `.env`.

Each device keeps its own choice.

## Walkie-talkie

With **Settings › Voice › Walkie-talkie** on (`walkieTalkie` in
`config.json`), you talk to an agent and hear its answer, with no call.
Your words go to a whisper.cpp model on the computer, when `whisper-cli`
is installed. **Whisper file** (`speechModel`) is the path of the model
file, and an empty field finds one. Without `whisper-cli`, the speech
model of the computer makes the text.

## Local voice calls

The [Pipecat](pipecat.md) voice plugin keeps the sound on your computer:
Parakeet hears, the Claude brain of Yonder thinks, and Kokoro speaks.
Install it in Settings › Plugins, then pick Pipecat in Settings › Voice ›
Voice calls. Its own settings open from the row under it.

Also, [your own system](custom.md) can do it: any local voice agent
that speaks MCP can drive Yonder.
