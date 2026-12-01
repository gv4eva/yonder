// A list of the Marketplace in the form that yonder.so gives (bridge/marketplace.ts), for the checks: each built-in
// theme with its files of themes/ at a commit, the built-in pack of sounds with its files of public/sounds/, the built-in
// orbs with their files of orbs/, and one entry of a kind that this app does not know.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BUILTIN } from "../../src/sounds";
import { SAMPLES } from "../ui";

export const RAW = "https://raw.githubusercontent.com/heyyonder/yonder";
export const sha256 = (bytes: string | Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const THEMES = join(import.meta.dir, "../../themes");
const SOUNDS = join(import.meta.dir, "../../public/sounds");
const ORBS = join(import.meta.dir, "../../orbs");
const SHOTS = ["agents-light", "chat-light", "approval-light", "agents-dark", "chat-dark", "approval-dark"];

export function marketList(commit = "0".repeat(40)) {
  const at = `${RAW}/${commit}/themes`;
  const entries = Object.entries(SAMPLES).map(([id, sample]) => {
    const look = sample();
    const screen = look.kind === "screen";
    return {
      id: `heyyonder/${id}`,
      kind: "theme",
      name: look.name,
      about: look.about,
      long: look.about,
      author: { name: "Yonder", picture: "https://yonder.so/logo.svg", official: true },
      source: `https://github.com/heyyonder/yonder/tree/${commit}/themes/${id}`,
      repo: null,
      stars: null,
      pictures: SHOTS.map((s) => `${at}/${id}/shots/${s}.webp`),
      lane: "checked",
      can: [screen ? "Draws its own screen" : "Changes the colors, the font and the words"],
      version: "1",
      theme: { builtin: id, screen, files: ["theme.json", ...(screen ? ["page.html"] : [])].map((name) => ({ name, url: `${at}/${id}/${name}`, sha256: sha256(readFileSync(join(THEMES, id, name))) })) },
    };
  });
  const orbs = [orbEntry("heyyonder/rings", "Rings", commit, "rings"), orbEntry("heyyonder/calm", "Calm", commit, "calm")];
  return { v: 1, entries: [...entries, soundEntry("heyyonder/yonder-sounds", "Yonder", commit, "yonder"), ...orbs, { id: "heyyonder/chime", kind: "sound", name: "Chime" }] };
}

// An orb with the file of a built-in orb (`file`, a folder of orbs/) at a commit. `builtin` null gives an orb that this
// app does not have, so its install downloads the file.
export function orbEntry(id: string, name: string, commit: string, builtin: string | null, file = builtin ?? "calm") {
  return {
    id,
    kind: "orb",
    name,
    about: file === "calm" ? "One ring, with no glow." : "Two rings, three glows and the dots.",
    long: "",
    author: { name: "Yonder", picture: "https://yonder.so/logo.svg", official: true },
    source: `https://github.com/heyyonder/yonder/tree/${commit}/orbs/${file}`,
    repo: null,
    stars: null,
    pictures: [],
    lane: "checked",
    can: ["Draws the talk button", "Gets the voice level"],
    version: "1",
    orb: { builtin, files: [{ name: "orb.json", url: `${RAW}/${commit}/orbs/${file}/orb.json`, sha256: sha256(readFileSync(join(ORBS, file, "orb.json"))) }] },
  };
}

// A pack of sounds with the files of the built-in pack at a commit. `builtin` null gives a pack that this app does not
// have, so its install downloads each file.
export function soundEntry(id: string, name: string, commit: string, builtin: string | null) {
  return {
    id,
    kind: "sounds",
    name,
    about: "A soft swish, a water drip and two notes.",
    long: "",
    author: { name: "Yonder", picture: "https://yonder.so/logo.svg", official: true },
    source: `https://github.com/heyyonder/yonder/tree/${commit}/public/sounds/yonder`,
    repo: null,
    stars: null,
    pictures: [],
    lane: "checked",
    can: ["Plays a sound for 5 events"],
    version: "1",
    sounds: {
      builtin,
      files: BUILTIN.yonder.files.map((f) => ({ ...f, url: `${RAW}/${commit}/public/sounds/yonder/${f.name}`, sha256: sha256(readFileSync(join(SOUNDS, "yonder", f.name))) })),
    },
  };
}

// The seven speech models of the list (heyyonder/yonder#117), in the form that yonder.so gives, with no `long`.
export function speechEntries() {
  const logo = (maker: string) => `https://yonder.so/marketplace/logos/${maker}.svg`;
  const sample = (file: string) => `https://yonder.so/marketplace/samples/${file}`;
  const entry = (id: string, name: string, about: string, speech: object) => ({
    id: `heyyonder/${id}`,
    kind: "speech",
    name,
    about,
    long: "",
    author: { name: "Yonder", picture: "https://yonder.so/logo.svg", official: true },
    source: "https://github.com/heyyonder/yonder/issues/117",
    repo: null,
    stars: null,
    pictures: [],
    lane: "checked",
    can: [(speech as { slot: string }).slot === "stt" ? "Writes the text of your voice notes" : "Speaks the brief of each agent"],
    version: "1",
    speech,
  });
  return [
    entry("apple-speech", "Apple speech", "The speech model of your device.", { slot: "stt", maker: "Apple", logo: logo("apple"), live: true, sources: [{ id: "device" }], sample: sample("apple-speech.txt") }),
    entry("whisper-large-v3", "Whisper large v3", "Open source, in 99 languages.", { slot: "stt", maker: "OpenAI", logo: logo("openai"), live: false, sources: [{ id: "local", gb: 3.1 }, { id: "openrouter", model: "openai/whisper-large-v3" }], sample: sample("whisper-large-v3.txt") }),
    entry("parakeet-v3", "Parakeet v3", "Small and fast, in 25 languages.", { slot: "stt", maker: "NVIDIA", logo: logo("nvidia"), live: true, sources: [{ id: "local", gb: 0.6 }, { id: "openrouter", model: "nvidia/parakeet-tdt-0.6b-v3" }], sample: sample("parakeet-v3.txt") }),
    entry("gpt-4o-transcribe", "GPT-4o Transcribe", "The fewest wrong words, from the cloud.", { slot: "stt", maker: "OpenAI", logo: logo("openai"), live: false, sources: [{ id: "openrouter", model: "openai/gpt-4o-transcribe" }] }),
    entry("grok-voice", "Grok voice", "The voice that Yonder comes with.", { slot: "tts", maker: "xAI", logo: logo("xai"), live: false, sources: [{ id: "xai" }] }),
    entry("kokoro", "Kokoro", "A free voice that runs on your computer.", { slot: "tts", maker: "Hexgrad", live: false, sources: [{ id: "local", gb: 0.34 }], sample: sample("kokoro.mp3") }),
    entry("gemini-flash-tts", "Gemini 2.5 Flash TTS", "Many voices, in many languages.", { slot: "tts", maker: "Google", logo: logo("google"), live: false, sources: [{ id: "openrouter", model: "google/gemini-2.5-flash-tts" }], sample: sample("gemini-flash-tts.mp3") }),
  ];
}
