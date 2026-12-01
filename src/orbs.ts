// The orbs of the talk button (docs/wiki/marketplace.md "The orbs"): an orb is a file of values that src/Orb.tsx draws,
// not a page, so it cannot run code (#114). No imports but the built-in files, so the bridge and the check use this
// file too.
import rings from "../orbs/rings/orb.json";
import calm from "../orbs/calm/orb.json";

export type Wave = [count: number, size: number, speed: number];
export type OrbValues = { rings: 1 | 2; glow: number; dots: boolean; waves: Wave[] };
// An orb on this computer: its name (the folder, or the name of a built-in orb), its title, and its values.
export type OrbFile = { name: string; title: string; values: OrbValues };

// The orb of today, the default for each key that a file does not give.
const ROUND = rings as OrbValues;
const clamp = (v: unknown, min: number, max: number, whole = false) => {
  const n = typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : undefined;
  return n !== undefined && whole ? Math.round(n) : n;
};
// The values of a file: each value clamped to its range, and each key that this reader does not know ignored. A key
// with no value or a wrong type takes the value of the orb of today, so an old or a new file draws an orb. A wave count
// is whole, else the ring does not close.
export function readOrb(doc: unknown): OrbValues {
  const d = (doc && typeof doc === "object" ? doc : {}) as Record<string, unknown>;
  const waves = (Array.isArray(d.waves) ? d.waves : [])
    .map((w): Wave | undefined => {
      const [n, size, speed] = Array.isArray(w) ? [clamp(w[0], 1, 8, true), clamp(w[1], 0, 6), clamp(w[2], -3, 3)] : [];
      return n === undefined || size === undefined || speed === undefined ? undefined : [n, size, speed];
    })
    .filter((w) => w !== undefined)
    .slice(0, 4);
  return {
    rings: (clamp(d.rings, 1, 2, true) ?? ROUND.rings) as 1 | 2,
    glow: clamp(d.glow, 0, 3, true) ?? ROUND.glow,
    dots: typeof d.dots === "boolean" ? d.dots : ROUND.dots,
    waves: waves.length ? waves : ROUND.waves,
  };
}
// The bridge saves a downloaded file only when each key that this reader knows has the right type, so a file with an
// error does not install as the orb of today. A value out of its range clamps.
export function badOrb(doc: unknown): string | undefined {
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return "it is not an object";
  const d = doc as Record<string, unknown>;
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  if ("rings" in d && !num(d.rings)) return "rings is not a number";
  if ("glow" in d && !num(d.glow)) return "glow is not a number";
  if ("dots" in d && typeof d.dots !== "boolean") return "dots is not true or false";
  if ("waves" in d && !(Array.isArray(d.waves) && d.waves.length > 0 && d.waves.every((w) => Array.isArray(w) && w.length === 3 && w.every(num))))
    return "waves is not a list of [count, size, speed]";
  return undefined;
}

// The built-in orbs, from orbs/ of this repository: the one copy, compiled in.
export const BUILTIN: Record<string, OrbFile> = {
  rings: { name: "rings", title: "Rings", values: readOrb(rings) },
  calm: { name: "calm", title: "Calm", values: readOrb(calm) },
};
export const DEFAULT_ORB = "rings";

// The orb of the choice (`orb` in phone.json): the chosen orb when this computer has it, else the orb of today, so a
// choice from another computer or of a removed orb draws the default.
export const orbFor = (value: string | null, orbs: OrbFile[]): OrbFile => orbs.find((o) => o.name === (value || DEFAULT_ORB)) ?? BUILTIN[DEFAULT_ORB];
