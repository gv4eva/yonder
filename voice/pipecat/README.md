# The Pipecat call

A voice call with local speech, built on
[Pipecat](https://github.com/pipecat-ai/pipecat) 1.17. Pick Pipecat in
Settings › Voice › Model, then start a call from the phone.

To test a change to the pipeline at the Mac, use the phone button at the
top right of the Mac app. It shows only for a super user of yonder.so on
a computer with uv, and it always starts a Pipecat call. Press "End call"
to stop it.

```
the microphone of the phone -> POST /pipecat -> the bot on the computer:
    Silero VAD and Smart Turn v3 -> speech to text (/dictate of the bridge)
    -> the brain of the call (/brain of the bridge, with the tools of Yonder)
    -> Kokoro -> GET /pipecat -> the speaker of the phone
```

| File | What it does |
|---|---|
| `client.ts` | The part of the app. It sends 100 ms of sound at 16 kHz in each POST, plays the sound of the bot, and does the tools of the screen. `src/voice.ts` uses it as it uses `brainCall` of the Claude call. |
| `bridge.ts` | The part of the bridge (`/pipecat`). It starts one bot for each call, and passes the sound to it and back over a WebSocket on `127.0.0.1`. |
| `bot.py` | The Pipecat pipeline. |
| `pyproject.toml`, `uv.lock` | The Python packages of the bot (about 200 MB). |
| `check.ts` | The check: `bun voice/pipecat/check.ts`. It also gives news while the user speaks, and fails if the bot speaks over the user. |
| `bridge/maccall-e2e.ts` | The check of the test call button of the Mac: `bun bridge/maccall-e2e.ts`. |

## How it runs

- The compiled bridge contains the files of the bot. At the start of a
  call, the bridge writes them into `~/.config/yonder/voice/pipecat/`.
- The first call installs the packages with `uv sync`, in the
  background. Until the install is done, the call says "Pipecat installs
  now. Start the call again in a minute." The install took 10 s on an M3
  Max with the cache of uv.
- Each call starts `uv run bot.py <port> <call>`. A warm start takes about
  1.2 s. The bot stops when the call ends, or 30 s after the last request
  of the app.
- The bot uses the call ID of the app, so `end_call`, `show_tab` and the
  news of the app work as in the Claude call.
- The log of the bot is `~/.config/yonder/pipecat.log`.
- The bot never speaks over the user. A note of the app, such as "Agent
  12 needs your attention", goes to the bot (`POST /pipecat?note`), and
  the bot gives it to the brain only in a natural pause: the user does
  not talk, the bot does not speak, the brain has no turn, and 2 s
  passed (`PAUSE` in `bot.py`). A text of the brain that comes while the
  user talks waits for the end of the turn. A note that the user did not
  hear goes again in the next pause.

## Settings

Put these lines in `~/.config/yonder/.env`. The next call uses them.

| Line | What it sets | Default |
|---|---|---|
| `PIPECAT_STT` | The speech to text of the bridge: `parakeet-v3`, `parakeet`, `apple`, `whisper`, or a cloud model with its key in `.env`, such as `deepgram` | `parakeet-v3` |
| `PIPECAT_VOICE` | The voice of Kokoro, such as `af_bella`, `am_michael` or `bf_emma` | `af_heart` |

For a bigger change, edit `bot.py`: the pipeline is one list in `main`.
Each part is a Pipecat 1.17 service. Use the 1.17 names
(`PipelineWorker`, `WorkerRunner`), not the old names of most examples on
the web.

## Limits

- The bridge runs one Pipecat call at a time, as it runs one brain.
- The phone sends the sound in HTTP requests, also through the relay. The
  delay through the relay is not measured.
- Pipecat has no echo cancellation on the server. The phone uses the echo
  cancellation of the call, and while the bot speaks, a soft frame goes as
  silence (`OVER_VOICE` in `client.ts`).
