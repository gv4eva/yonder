// The app side of the Pipecat call (voice/pipecat/README.md). The app sends the sound of the microphone to the bridge
// (POST /pipecat), and the bot of the call hears it, finds the end of each turn, asks the brain and speaks with Kokoro.
// The app plays the sound of the bot (GET /pipecat) and does the tools of the screen, as in the Claude call
// (src/brain.ts). It has the same parts as brainCall, so src/voice.ts uses the two in the same way.
import type { BrainEvent } from "../../src/brain";
import { downsample, join } from "../../src/pcm";

// An event of GET /pipecat: the sound of the bot (PCM16 at 24 kHz, base64), "interrupt" when the user speaks over the
// bot, "heard" with the words of a turn of the user, "hangup" after the last sound of a call that the brain ended,
// "error", or an event of the brain (bridge/brain.ts).
export type PipecatEvent = { n: number; type: BrainEvent["type"] | "audio" | "interrupt" | "heard" | "hangup" | "error"; text?: string; audio?: string };
export type PipecatIO = {
  rate: number; // The rate of the frames of the microphone.
  send(pcm: Int16Array<ArrayBuffer>): Promise<unknown>; // POST /pipecat with 100 ms of sound, PCM16 at 16 kHz.
  poll(after: number): Promise<PipecatEvent[]>; // GET /pipecat
  tell(text: string): void; // A note of the app (POST /pipecat with note). The bot gives it to the brain in a pause.
  end(): void; // POST /pipecat with end.
  play(pcm: ArrayBuffer): void;
  hush(): void;
  playing(): boolean;
  heard(text: string): void;
  spoke(text: string): void;
  note(event: PipecatEvent): void;
  log(text: string): void;
  app(name: string, input: Record<string, string>): void;
  hangUp(): void;
  fail(message: string): void;
};
// While the bot speaks, a frame needs this loudness to reach the bot, as in the Claude call (SPEECH_OVER_VOICE in
// src/brain.ts). A softer frame goes as silence, so that the echo of the voice does not stop it.
// shortcut: a fixed level, from the Claude call; tune it from call.log if the bot stops itself or never stops.
const OVER_VOICE = 0.15;
const PART = 1600; // 100 ms at 16 kHz.

const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;

export function pipecatCall(io: PipecatIO) {
  let live = true;
  let parts: Int16Array[] = [];
  let size = 0;
  // One POST at a time, in order. shortcut: a slow network makes the queue grow; drop old sound if calls lag.
  let sending: Promise<unknown> = Promise.resolve();

  void (async () => {
    let after = 0;
    while (live) {
      const events = await io.poll(after).catch((e: Error) => (io.log(`poll failed: ${e.message}`), new Promise<PipecatEvent[]>((r) => setTimeout(() => r([]), 1000))));
      for (const e of events) {
        after = Math.max(after, e.n);
        if (!live) break;
        if (e.type === "audio") io.play(bytes(e.audio!));
        else if (e.type === "interrupt") io.hush();
        else if (e.type === "heard") io.heard(e.text!);
        else if (e.type === "error") (live = false), io.fail(`The call ended: ${e.text}`);
        // end_call of the brain: the bot sent its last sound, and the call ends when it played. The bot stops, so the
        // polls stop too. Else the next poll got "This Pipecat call has ended." and ended the call with an error (YONDER-1K).
        else if (e.type === "hangup") (live = false), io.hangUp();
        else {
          io.note(e);
          if (e.type === "text") io.spoke(e.text!);
          if (e.type === "app") {
            const { name, input } = JSON.parse(e.text!);
            io.app(name, input);
          }
        }
      }
    }
  })();

  return {
    talking: () => io.playing(),
    // One frame of the microphone, PCM16 at the rate of the device.
    frame(pcm: Int16Array) {
      if (!live) return;
      let top = 0;
      for (const s of pcm) top = Math.max(top, Math.abs(s));
      const part = downsample(io.playing() && top < OVER_VOICE * 0x8000 ? new Int16Array(pcm.length) : pcm, io.rate);
      parts.push(part);
      size += part.length;
      if (size < PART) return;
      const sound = join(parts) as Int16Array<ArrayBuffer>;
      parts = [];
      size = 0;
      sending = sending.then(() => io.send(sound)).catch((e: Error) => io.log(`send failed: ${e.message}`));
    },
    tell: (text: string) => io.tell(text),
    end() {
      live = false;
      io.end();
    },
  };
}
