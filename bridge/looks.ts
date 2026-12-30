// The look of each phone (docs/wiki/screens.md, "The look of a phone"). looks.json holds one copy for each phone, by the
// ID of the phone, so a pick on one phone never changes the phone of another person. phone.json keeps the look of the
// window of the computer, and the settings that the phones share, such as the speech models.
// `bun bridge/looks.ts` checks these rules.
import { LOOK_KEYS } from "../src/look-sync";

export type Look = Record<string, unknown>;
export type Looks = Record<string, Look>;

const only = (v: Look, look: boolean): Look => Object.fromEntries(Object.entries(v).filter(([k]) => LOOK_KEYS.includes(k) === look));
// The look of a phone. A phone with no copy yet, such as a new one, starts with the look of the computer.
export const lookOf = (looks: Looks, phone: Look, device: string): Look => (Object.hasOwn(looks, device) ? looks[device] : only(phone, true));
// What a phone reads: its own look, and the shared settings.
export const forPhone = (looks: Looks, phone: Look, device: string): Look => ({ ...only(phone, false), ...lookOf(looks, phone, device) });
// The parts of a change that a phone sends: the look goes to its copy, and the rest to phone.json.
export const split = (patch: Look) => ({ look: only(patch, true), shared: only(patch, false) });
// Sets the keys of a change. null deletes a key.
export function patch(to: Look, change: Look) {
  for (const [k, v] of Object.entries(change)) v === null ? delete to[k] : (to[k] = v);
  return to;
}

if (import.meta.main) {
  const assert = (ok: unknown, what: string) => {
    if (!ok) throw new Error(`looks.ts: ${what}`);
  };
  const phone = { ui: "terminal", theme: "dark", stt: "whisper", onboarded: "on" };
  const looks: Looks = { A: { ui: "dots" } };
  assert(JSON.stringify(forPhone(looks, phone, "A")) === JSON.stringify({ stt: "whisper", onboarded: "on", ui: "dots" }), "a phone reads its own look and the shared settings");
  assert(forPhone(looks, phone, "B").ui === "terminal", "a new phone starts with the look of the computer");
  assert(lookOf(looks, phone, "constructor").ui === "terminal", "an ID is never a property of the object");
  const s = split({ ui: "duet", "sound.ask": "off", stt: "x", push: null });
  assert(Object.keys(s.look).join() === "ui,sound.ask" && Object.keys(s.shared).join() === "stt,push", "a change splits into the look and the shared settings");
  assert(JSON.stringify(patch({ a: 1, b: 2 }, { a: null, c: 3 })) === '{"b":2,"c":3}', "null deletes a key");
  console.log("looks.ts: all checks pass");
}
