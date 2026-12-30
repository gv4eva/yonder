import { SOUND_KEYS } from "./sounds";

// The look of one person: the settings that belong to a phone and not to a computer (docs/wiki/screens.md, "The look of a
// phone"). The phone keeps them, each computer keeps one copy for each phone (looks.json, bridge/looks.ts), and the
// phone saves them to the account of its own sign-in (src/look-cloud.ts).
export const LOOK_KEYS = ["ui", "theme", "chatFont", "chatSize", "summaryFont", "summarySize", "usageBar", "startedAgents", "openNewAgent", "appsView", "orb", ...SOUND_KEYS];

// The merge of the backup of the account, for the bridge (bridge/sync.ts) and for the phone (src/look-cloud.ts).
// `bun bridge/sync.ts` checks it.
export type Entry = { v: unknown; at: number };
export type Entries = Record<string, Entry>;

// The order of the keys of an object does not count.
const stable = (v: unknown) =>
  JSON.stringify(v ?? null, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
export const same = (a: unknown, b: unknown) => stable(a) === stable(b);

// The keys of this device, with the time of each change since the last sync. `base` is the state after the last sync.
export function stamp(local: Record<string, unknown>, base: Entries | undefined, now: number): Entries {
  const out: Entries = {};
  for (const k of new Set([...Object.keys(local), ...Object.keys(base ?? {})])) {
    const b = base?.[k];
    out[k] = b && same(local[k], b.v) ? b : { v: local[k] ?? null, at: base ? now : 0 };
  }
  return out;
}

// Key by key, the newer change wins, and the account wins a tie.
export function merge(mine: Entries, theirs: Entries): Entries {
  const out = { ...theirs };
  for (const [k, e] of Object.entries(mine)) if (!theirs[k] || e.at > theirs[k].at) out[k] = e;
  return out;
}
