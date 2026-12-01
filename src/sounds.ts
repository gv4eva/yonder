// The sounds of the app (docs/wiki/marketplace.md "The sounds"): seven events, and the pack that plays each one. No
// imports but the schema, so the bridge uses this file too. The screen plays the sounds with `play` in src/bridge.ts.
import section from "../bridge/settings/sounds.json";

export type SoundEvent = "start" | "send" | "done" | "finish" | "ask" | "call-start" | "call-end";
// A pack of sounds: its name (the folder, or the name of a built-in pack), its title, and the events of each file.
export type Pack = { name: string; title: string; files: { name: string; events: string[] }[] };

// The events in the order of Settings › Sounds, from the schema (bridge/settings/sounds.json): the key in localStorage
// and phone.json, the name of the row, and the default, a pack or "off".
export const EVENTS = section.settings.map((s) => ({ id: s.key.slice("sound.".length) as SoundEvent, key: s.key, row: s.label, default: s.default }));
export const SOUND_KEYS = EVENTS.map((e) => e.key);

// The built-in pack, in public/sounds/yonder/, with the events of each file as the list of yonder.so gives them.
export const BUILTIN: Record<string, Pack> = {
  yonder: {
    name: "yonder",
    title: "Yonder",
    files: [
      { name: "whoosh.wav", events: ["start", "send"] },
      { name: "drip.wav", events: ["done", "finish"] },
      { name: "chime-up.wav", events: ["call-start", "ask"] },
      { name: "chime-down.wav", events: ["call-end"] },
    ],
  },
};

// The file of a pack for an event.
export const fileFor = (pack: Pick<Pack, "files"> | undefined, event: string) => pack?.files.find((f) => f.events.includes(event));

// The name of the file of an event in Library/Sounds of the iPhone app: the pack and the file with "_" between them. No
// name of a pack or a file has "_", so two packs never give one name. The push of the bridge names it, and the phone
// saves it (`saveSounds` in src/bridge.ts).
export const phoneSound = (pack: Pick<Pack, "name" | "files">, event: string) => `${pack.name}_${fileFor(pack, event)!.name}`;

// The pack that plays an event, from the value of its key: the chosen pack when this computer has it, else the default
// of the event, so a choice from another computer or of a removed pack plays the sound of today. undefined is Off.
export function packFor(event: SoundEvent, value: string | null, packs: Pack[]): Pack | undefined {
  const def = EVENTS.find((e) => e.id === event)!.default;
  const find = (name: string) => packs.find((p) => p.name === name && fileFor(p, event));
  const choice = value ?? def;
  return choice === "off" ? undefined : find(choice) ?? (def === "off" ? undefined : find(def));
}

// `use` of a pack: each event that the pack has a file for takes it, except an event that is Off. A pack for only events
// that are Off takes them all, so `use` always does a thing.
export function usePack(pack: Pack, value: (key: string) => string | null): Record<string, string> {
  const events = EVENTS.filter((e) => fileFor(pack, e.id));
  const on = events.filter((e) => (value(e.key) ?? e.default) !== "off");
  return Object.fromEntries((on.length ? on : events).map((e) => [e.key, pack.name]));
}

// A pack is in use when each event of it that is not Off plays it.
export function packInUse(pack: Pack, value: (key: string) => string | null, packs: Pack[]): boolean {
  const events = EVENTS.filter((e) => fileFor(pack, e.id) && (value(e.key) ?? e.default) !== "off");
  return events.length > 0 && events.every((e) => packFor(e.id, value(e.key), packs)?.name === pack.name);
}
