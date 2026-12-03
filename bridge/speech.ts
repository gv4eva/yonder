// The speech models of the Marketplace in the bridge (docs/wiki/marketplace.md, src/speech.ts): the address and the key
// of each source at a service, the text of a sound from OpenRouter, the voice of the listen button (`speak`), and the
// state of each source on this computer. The code, not the list, decides where a sound or a text goes and which key it
// sends: the list gives only the model id of a source, and the bridge takes it from its own copy of the list.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LOCAL, serviceOf } from "../src/speech";
import type { Source, Speech } from "./marketplace";
import { locate } from "./runtimes/common";

// The address and the key name in .env of each source at a service. No setting and no list replaces them.
export const SERVICES = {
  openrouter: { url: "https://openrouter.ai/api/v1", key: "OPENROUTER_API_KEY" },
  xai: { url: "https://api.x.ai/v1", key: "XAI_API_KEY" },
  deepgram: { url: "https://api.deepgram.com/v1", key: "DEEPGRAM_API_KEY" },
} as const;
// The app attribution of OpenRouter (openrouter.ai/docs/app-attribution): the referer makes the page of Yonder in the
// rankings of openrouter.ai/apps, and the title names it. X-Title is the name of before. They tell only the app.
export const OPENROUTER_APP = { "HTTP-Referer": "https://yonder.so", "X-OpenRouter-Title": "Yonder", "X-Title": "Yonder" };
type Key = (name: string) => string | undefined;
// The source of a choice at a service, from the list of the bridge, with its model id and the voice of a voice model.
// Nothing: the list has no such entry or source.
export type Model = (choice: string) => Promise<Source | undefined>;
const need = (name: string) => new Error(`Put ${name}=... in ~/.config/yonder/.env, or give the key on the page of the model in Settings › Marketplace.`);

// The text of a WAV file from a model of OpenRouter. OpenRouter takes the whole file in one request and gives the text
// at the end, so the words do not show while the user talks.
export async function openrouterText(wav: Uint8Array, model: string, key: string): Promise<string> {
  const r = await fetch(`${SERVICES.openrouter.url}/audio/transcriptions`, {
    method: "POST",
    headers: { ...OPENROUTER_APP, authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ model, input_audio: { data: Buffer.from(wav).toString("base64"), format: "wav" } }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!r.ok) throw new Error(`OpenRouter refused the sound (${r.status}): ${(await r.text()).slice(0, 300)}`);
  return String(((await r.json()) as { text?: unknown }).text ?? "").trim();
}

// The voice of the listen button for the choice `tts`: "" is the voice of xAI, as before the Marketplace, "kokoro" runs
// Kokoro on this computer, and a choice at OpenRouter sends the text there. A choice that the bridge does not know
// fails, so a text never goes to a service that the user did not pick. `kokoro` is the folder of its model files.
// The voice comes from the source of the list. Gemini 2.5 Flash TTS of before has none, so it speaks with Kore.
export async function speak(choice: string, text: string, voice: string, key: Key, model: Model, kokoro: string): Promise<Response> {
  if (choice === "kokoro") return new Response(await kokoroMp3(text, kokoro), { headers: { "content-type": "audio/mpeg" } });
  const service = serviceOf(choice);
  if (service?.source === "deepgram") throw new Error("Deepgram is speech to text only.");
  if (service) {
    const s = await model(choice);
    if (!s?.model) throw new Error("The Marketplace has no such voice.");
    const k = key(SERVICES.openrouter.key);
    if (!k) throw need(SERVICES.openrouter.key);
    const r = await fetch(`${SERVICES.openrouter.url}/audio/speech`, {
      method: "POST",
      headers: { ...OPENROUTER_APP, authorization: `Bearer ${k}`, "content-type": "application/json" },
      body: JSON.stringify({ model: s.model, input: text, voice: s.voice ?? "Kore", response_format: s.format ?? "wav" }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!r.ok) throw new Error(`OpenRouter refused the speech (${r.status}): ${(await r.text()).slice(0, 300)}`);
    // An MP3 is small already, and each web view plays it.
    if (s.format === "mp3") return new Response(await r.arrayBuffer(), { headers: { "content-type": "audio/mpeg" } });
    return small(new Uint8Array(await r.arrayBuffer()));
  }
  if (choice) throw new Error(`This Yonder does not know the voice ${choice}.`);
  const k = key(SERVICES.xai.key);
  if (!k) throw need(SERVICES.xai.key);
  const r = await fetch(`${SERVICES.xai.url}/tts`, {
    method: "POST",
    headers: { authorization: `Bearer ${k}`, "content-type": "application/json" },
    body: JSON.stringify({ text, voice_id: voice, language: "en" }),
  });
  if (!r.ok) throw new Error(`xAI refused the speech (${r.status}): ${(await r.text()).slice(0, 400)}`);
  return new Response(r.body, { headers: { "content-type": "audio/mpeg" } });
}
// A WAV of OpenRouter has 48 KB for each second, and the relay takes 1 MiB in one frame, so a brief of more than about
// 20 seconds does not reach a phone. afconvert of macOS makes an AAC file of about 9 KB for each second, which each web
// view decodes.
// shortcut: Linux and Windows send the WAV, so a long brief of OpenRouter reaches only the window of the computer there;
// find an encoder for them when a user needs it.
async function small(wav: Uint8Array<ArrayBuffer>): Promise<Response> {
  const as = (bytes: Uint8Array<ArrayBuffer>, type: string) => new Response(bytes, { headers: { "content-type": type } });
  const afconvert = process.platform === "darwin" && Bun.which("afconvert");
  if (!afconvert) return as(wav, "audio/wav");
  const dir = mkdtempSync(join(tmpdir(), "yonder-voice-"));
  try {
    writeFileSync(join(dir, "in.wav"), wav);
    const p = Bun.spawn([afconvert, "-f", "m4af", "-d", "aac", "-b", "64000", join(dir, "in.wav"), join(dir, "out.m4a")], { stdout: "ignore", stderr: "ignore", timeout: 60_000 });
    return (await p.exited) ? as(wav, "audio/wav") : as(await Bun.file(join(dir, "out.m4a")).bytes(), "audio/mp4");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Kokoro speaks the text into an MP3 file, with the voice of its skill (plugins/kokoro/). An MP3 of a brief of a minute
// is about 500 KB, so it fits in one frame of the relay (1 MiB), and a WAV of more than 21 seconds does not. The text
// goes in a file and each value in its own argument, so no shell reads the text.
async function kokoroMp3(text: string, kokoro: string): Promise<Uint8Array<ArrayBuffer>> {
  const bin = locate("kokoro-tts");
  if (!bin) throw new Error("Kokoro is not on this computer. Install it in Settings › Marketplace.");
  const dir = mkdtempSync(join(tmpdir(), "yonder-kokoro-"));
  try {
    writeFileSync(join(dir, "in.txt"), text);
    const cmd = [bin, join(dir, "in.txt"), join(dir, "out.mp3"), "--format", "mp3", "--voice", "af_heart", "--lang", "en-us", "--model", join(kokoro, "kokoro-v1.0.onnx"), "--voices", join(kokoro, "voices-v1.0.bin")];
    const p = Bun.spawn(cmd, { stdout: "ignore", stderr: "pipe", env: { ...process.env, PYTHONWARNINGS: "ignore" }, timeout: 120_000 });
    const [code, error] = await Promise.all([p.exited, new Response(p.stderr).text()]);
    if (code) throw new Error(`Kokoro stopped with code ${code}: ${error.trim().slice(-300)}`);
    return await Bun.file(join(dir, "out.mp3")).bytes();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// The state of each source of a speech model on this computer: "" it runs now, "key" it needs the key of its service,
// "install" a tool installs it, "busy" the tool installs now, and "none" it cannot run here. `tools` are the rows of the
// Tools section (toolsInfo in bridge/tools.ts), `whisper` and `parakeet` tell whether these programs are here.
type ToolRow = { id: string; path?: string; skill: boolean; busy: boolean };
export function states(e: Speech, key: Key, tools: ToolRow[], whisper: boolean, parakeet: boolean): Record<string, string> {
  const local = () => {
    const l = LOCAL[e.id];
    if (l?.value === "whisper" && whisper) return "";
    if (l?.value === "parakeet-v3") return parakeet ? "" : "none";
    const t = tools.find((x) => x.id === l?.tool);
    return !t ? "none" : t.busy ? "busy" : t.path && t.skill && l.value !== "whisper" ? "" : "install";
  };
  return Object.fromEntries(e.speech.sources.map((s) => [s.id, s.id === "device" ? "" : s.id === "local" ? local() : key(SERVICES[s.id].key) ? "" : "key"]));
}
