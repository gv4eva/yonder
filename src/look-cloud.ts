import { saved, SITE } from "./account";
import { type Entries, LOOK_KEYS, merge, stamp } from "./look-sync";
import type { Look } from "./look";

// The look of this phone in the Yonder account (docs/wiki/screens.md, "The look of a phone"). The phone saves it with its
// own sign-in, not through the bridge: a computer has one sign-in, and the phone of a second person has another one. It is
// the backup of bridge/sync.ts with the same merge, so the look also reaches the other phones and computers of the
// person. The phone changes only the look in it, and sends each other key back as it came.
type State = { email: string; version: number; base: Entries };
const STATE = "lookCloud";
const EVERY = 600_000;
let checked = 0;
let failed = false;

const name = (key: string) => `phone:${key}`;
// The screen goes with no version, because each computer numbers the versions in its own way.
const bare = (key: string, v: string | null) => (key === "ui" && v ? v.split("@")[0] : v);
const local = () => Object.fromEntries(LOOK_KEYS.flatMap((k) => {
  const v = bare(k, localStorage.getItem(k));
  return v === null ? [] : [[name(k), v]];
}));
const text = (v: unknown) => (v === undefined || v === null ? null : typeof v === "boolean" ? (v ? "on" : "off") : String(v));

async function ask(token: string, path: string, body?: object) {
  // Plain JSON: the CORS rules of yonder.so take no gzip from a page.
  const res = await fetch(`${SITE}/api/app/${path}`, {
    method: body ? "POST" : "GET",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok && res.status !== 409) throw new Error(`yonder.so answered with status ${res.status}.`);
  return res;
}

// One sync. True: a value of the account changed the look of this phone. With no change on the phone, it asks yonder.so
// at most each 10 minutes, and after a failure too. The first sync of a sign-in is a restore: the account wins.
export async function syncLook(now = Date.now()): Promise<boolean> {
  const s = saved();
  if (!s) return false;
  let state: State | undefined;
  try {
    state = JSON.parse(localStorage.getItem(STATE) ?? "null") ?? undefined;
  } catch {}
  if (state?.email !== s.account.email) state = undefined;
  const mine = stamp(local(), state?.base, now);
  const base = state?.base;
  const changed = !base || Object.entries(mine).some(([k, e]) => e !== base[k]);
  if ((!changed || failed) && now - checked < EVERY) return false;
  checked = now;
  failed = true;
  let took = false;
  let res: { version: number; data?: Entries } = await (await ask(s.token, changed ? "sync" : `sync?version=${state!.version}`)).json();
  for (let i = 0; res.data; i++) {
    if (i === 3) throw new Error("The backup changes all the time.");
    const theirs = res.data;
    const merged = merge(mine, theirs);
    // A sign-out, or another sign-in, during the sync: this answer belongs to the old account.
    if (saved()?.token !== s.token) return took;
    const next: Entries = {};
    const here = local();
    for (const key of LOOK_KEYS) {
      const k = name(key);
      const e = merged[k];
      if (!e) continue;
      const v = bare(key, text(e.v));
      // A pick during the sync stays, and the next sync sends it.
      if (v !== (here[k] ?? null) && (here[k] ?? null) === (mine[k]?.v ?? null)) {
        v === null ? localStorage.removeItem(key) : localStorage.setItem(key, v);
        mine[k] = { v, at: e.at };
        took = true;
      }
      next[k] = { v, at: e.at };
    }
    state = { email: s.account.email, version: res.version, base: next };
    if (!Object.keys(merged).some((k) => merged[k] !== theirs[k])) break;
    res = await (await ask(s.token, "sync", { version: res.version, data: merged })).json();
    if (!res.data) state.version = res.version; // Saved. Else another device wrote first: merge with its backup.
  }
  failed = false;
  localStorage.setItem(STATE, JSON.stringify(state));
  return took;
}

// A screen of the person that the computer in use does not have, from the account: the backup names its page by its
// sha256, and the page is a file of the account. So a person sees their own screen also on the computer of another one.
export async function cloudScreen(id: string): Promise<Look | undefined> {
  const s = saved();
  if (!s || localStorage.getItem("lookSync") !== "on") return undefined;
  const { data } = (await (await ask(s.token, "sync")).json()) as { data?: Entries };
  const found = data?.[`screen:${id.split("@")[0]}`]?.v as (Omit<Look, "page" | "pages"> & { page?: string | { sha256: string }; pages?: Record<string, { sha256: string }>; bundle?: unknown }) | null | undefined;
  if (!found) return undefined;
  const { bundle: _, page, pages: refs, ...rest } = found;
  const file = async (sha256: string) => (await ask(s.token, `files/${sha256}`)).text();
  const pages = refs && Object.fromEntries(await Promise.all(Object.entries(refs).map(async ([p, r]) => [p, await file(r.sha256)])));
  const look = { ...rest, ...(pages && { pages }) };
  if (!page || typeof page === "string") return { ...look, ...(page && { page }) } as Look;
  const html = await file(page.sha256);
  return html.trim() ? ({ ...look, page: html } as Look) : undefined; // An older bridge could send an empty page.
}
