// The speech models of the Marketplace (docs/wiki/marketplace.md): the sources that this app knows, the program of
// each local source, and the value of the choice of a slot. The screen and the bridge (bridge/speech.ts) share it.
// Speech to text is the choice `stt` and text to speech the choice `tts`, keys of phone.json (src/phone-config.ts).

// The name of each source id. A reader drops a source of another id (`clean` in bridge/marketplace.ts).
export const SOURCES = { device: "This device", local: "This computer", openrouter: "OpenRouter", xai: "xAI", deepgram: "Deepgram" } as const;
export type SourceId = keyof typeof SOURCES;
// The sources at a service. The bridge keeps the address and the key name of each one (SERVICES in bridge/speech.ts).
export const SERVICE: SourceId[] = ["openrouter", "xai", "deepgram"];
// The model id of a source at a service. It is the only value that the list gives to a service. A model of Deepgram,
// such as nova-3, goes into the query of its WebSocket, so it has no "&", "=" or "/".
export const MODEL = /^[a-z0-9-]+\/[a-z0-9.:-]+$/;
const DEEPGRAM_MODEL = /^nova-[a-z0-9-]{1,30}$/;
export const modelOk = (source: string, model: unknown) =>
  typeof model === "string" && (source === "openrouter" ? MODEL : source === "deepgram" ? DEEPGRAM_MODEL : /^$/).test(model);
// The sources that give the words while the user talks, whatever the entry says (`live` is for its first source).
export const STREAMS: SourceId[] = ["deepgram"];
// The program of a local source, by the id of its entry: the value of its choice, and the tool of the Tools section
// (bridge/tools.ts) that installs it. No command comes from the list. Parakeet has no tool: yonder-parakeet is only on
// a Mac that builds it (bridge/dictate.ts).
export const LOCAL: Record<string, { value: string; tool?: string; mac?: boolean }> = {
  "heyyonder/whisper-large-v3": { value: "whisper", tool: "whisper" },
  "heyyonder/parakeet-v3": { value: "parakeet-v3", mac: true },
  "heyyonder/kokoro": { value: "kokoro", tool: "kokoro" },
};

// The value of the choice of a slot for a source of an entry. "" is the default of each slot: the speech model of the
// device for speech to text, and the voice of xAI for text to speech, as before the Marketplace. A local source keeps
// the value of before, such as "whisper", so an older app still knows it. A source at a service names the entry, not
// the model, so the bridge takes the model from its own list.
export const choiceOf = (id: string, source: string): string | undefined =>
  source === "device" || source === "xai" ? "" : source === "local" ? LOCAL[id]?.value : source === "openrouter" || source === "deepgram" ? `${id}@${source}` : undefined;
// The entry and the source of a choice at a service, such as "heyyonder/whisper-large-v3@openrouter" or
// "heyyonder/deepgram-nova-3@deepgram".
export const serviceOf = (choice: string | null | undefined) => {
  const m = (choice ?? "").match(/^([a-z0-9-]+\/[a-z0-9-]+)@(openrouter|deepgram)$/);
  return m ? { id: m[1], source: m[2] as SourceId } : undefined;
};
