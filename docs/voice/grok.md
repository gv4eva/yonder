# Voice with Grok

Grok realtime from xAI is the voice agent that Yonder uses by default. You
use your own xAI key, and xAI bills you for your calls.

## Set it up

1. Get an API key at <https://console.x.ai>.
2. On the computer that runs Yonder, put the key in
   `~/.config/yonder/.env`:

   ```sh
   XAI_API_KEY=xai-...
   ```

3. Start a call from the phone app.

## How it works

```mermaid
sequenceDiagram
  participant P as Phone
  participant B as Bridge
  participant X as xAI
  P->>B: ask for a short-lived token
  B-->>P: token, the key stays on the computer
  P->>X: open the call with the token
  X->>P: a tool call, such as list_workers
  P->>B: the same tool, through the relay
  B-->>P: the result
  P->>X: the result
```

- The bridge gives the phone an ephemeral token, so your API key never
  leaves your computer.
- The audio goes from the phone straight to xAI. Only the tool calls go
  through your computer.
- With headphones, or with the echo cancellation of a newer iPhone, you
  can talk over the voice of Grok. On the speaker of another phone, the
  microphone is closed while the voice talks.

## Cost

xAI bills the whole time that a call is open, not only the speech. The
prices are at <https://docs.x.ai>.

To hear your real spend of the month and the credit that is left, put a
management key in `~/.config/yonder/.env`, then ask in a call:

```sh
XAI_MANAGEMENT_KEY=...
```

Make it in the xAI console, in Settings › Management Keys. It is not the
API key.

## Choose a voice

Grok has many voices, such as Ara, Eve, Leo and Liora (`GROK_VOICES` in
`src/voice.ts`). The default voice is Liora.
