---
name: kokoro
description: Speak text aloud or make a voice audio file for free on this computer with the kokoro-tts CLI (the Kokoro text to speech model). Use when the user wants text read aloud, a voiceover, narration or a speech file, and no paid voice is asked for.
---

# Kokoro

Kokoro runs on the CPU of this computer, at no cost. Always pass `--model` and `--voices`:

```sh
echo "Hello there" | kokoro-tts - out.wav --voice af_heart --model {kokoro}/kokoro-v1.0.onnx --voices {kokoro}/voices-v1.0.bin
```

- Play it aloud: `--stream` in place of the file name. MP3: `out.mp3 --format mp3`.
- Input: `-` reads stdin; a .txt, .epub or .pdf file also works. Speed: `--speed 1.1`.
- Voices: af_heart, af_bella, af_nicole, am_michael, am_adam (American); bf_emma, bm_george (British). `--help-voices` lists all.
- Other languages: `--lang en-gb|fr-fr|it|ja|cmn` with a voice of that language.
- Blend two voices with `--voice "af_heart:60,am_adam:40"`.
