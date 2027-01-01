import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { WIRE, bridgeFetch, callTool, phone, type Project, type Worker } from "./bridge";
import { guardedPost, linkFetch, loadPairing, loadPairings, macName, PEER_READ_MS, pickMac, renamePairing, switchPairing, type Pairing } from "./link";

// The agents of the other computers of the phone, with no switch: the phone asks each other paired computer for
// list_workers, through a relay link and an MCP client of its own. Each bridge has list_workers, also an old one. The
// links are not those of src/bridge.ts, so the push token and the keys of CarPlay and the watch stay with the computer
// in use.
export type Elsewhere = { mac: string; name: string; workers?: Worker[] };
// The computers that this device does not show (their public keys), from the Show list of the Settings (Environment):
// their agents and apps stay off the lists, and Grok gets no agents of them. The computers still reach each other. Each
// device keeps its own list.
export const hidden = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem("hiddenComputers") ?? "[]");
  } catch {
    return [];
  }
};
export const setHidden = (macs: string[]) => localStorage.setItem("hiddenComputers", JSON.stringify(macs));

const links = new Map<string, { fetch: ReturnType<typeof linkFetch>; client: () => Promise<Client> }>();
const drop = (mac: string) => (links.get(mac)?.fetch.close(), links.delete(mac));

// The Mac reaches another computer through its own bridge (`/peer` in bridge/main.ts), with the fetch of a link. So the
// chat of an agent of another computer opens on the Mac as on the phone.
const viaPeer = (name: string): ReturnType<typeof linkFetch> =>
  Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = new Request(input, init);
      const url = new URL(req.url);
      const body = req.method === "GET" || req.method === "HEAD" ? undefined : await req.arrayBuffer();
      return bridgeFetch(`/peer?${new URLSearchParams({ computer: name, path: url.pathname + url.search })}`, { method: req.method, headers: req.headers, body });
    },
    { close: () => undefined, via: () => undefined, check: () => undefined },
  );

function linkOf(p: Pairing) {
  let l = links.get(p.mac);
  if (!l) {
    const fetch = phone ? linkFetch(p) : viaPeer(p.mac);
    // The MCP session opens at the first tool call. If a fetch only, such as /logins, opens it too, nothing catches its
    // failure when that computer is offline (Sentry YONDER-M).
    let client: Promise<Client> | undefined;
    const c = new Client({ name: "yonder-elsewhere", version: "0.1.0" });
    l = { fetch, client: () => (client ??= c.connect(new StreamableHTTPClientTransport(new URL(`${WIRE}/mcp`), { fetch })).then(() => c)) };
    links.set(p.mac, l);
  }
  return l;
}

// The Mac has no pairings. Its bridge reaches the computers that a phone introduced (other_computer in bridge/main.ts),
// so the Mac asks them through its own bridge, and the name of a computer is its key. Thus each Mac shows the other
// environments too, not only the phone.
const viaBridge = (args: Record<string, unknown>) => callTool("other_computer", args).then((t) => JSON.parse(t));
const within = <T,>(p: Promise<T>) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error("timeout")), PEER_READ_MS))]);

// The other computers of this device, for the environment dropdown of the title bar. `all` also gives the hidden ones.
export async function computers(all = false): Promise<{ mac: string; name: string }[]> {
  const list = phone
    ? await Promise.all([loadPairing().catch(() => undefined), loadPairings().catch(() => [] as Pairing[])]).then(([current, ps]) =>
        ps.filter((p) => p.mac !== current?.mac).map((p) => ({ mac: p.mac, name: macName(p) })),
      )
    : await viaBridge({}).then((r: { computers?: string[] }) => (r.computers ?? []).map((name) => ({ mac: name, name })), () => []);
  return list.filter((c) => all || !hidden().includes(c.mac));
}

// The computers that this device knows, for a page (docs/wiki/screens.md): the pairings of this phone, never the union of
// the relay peers, so a second person's computer does not show up in someone else's inbox; on a Mac, the list of its
// bridge, as the environment filter of the title bar. The computer in use stays, and `current` marks it. A computer
// hidden in the Show list of the Settings is left out, as in that list. A Mac is not in its own list: its page reads this
// computer's agents with `yonder.mice`, and the list is the other computers.
export async function hosts(): Promise<{ name: string; current: boolean }[]> {
  if (!phone) return (await computers()).map(({ name }) => ({ name, current: false }));
  const [current, all] = await Promise.all([loadPairing().catch(() => undefined), loadPairings().catch(() => [] as Pairing[])]);
  return all
    .filter((p) => p.mac === current?.mac || !hidden().includes(p.mac))
    .map((p) => ({ name: macName(p), current: p.mac === current?.mac }));
}

// The environments of the phone for a screen of the user (docs/wiki/screens.md): the computers that this phone is
// paired with, and a switch to one of them. A page has no pairings of its own, so it reaches them only through
// `yonder.environment` (src/api.ts), which is the list of `hosts` that a page reads with `yonder.hosts`: the computer
// in use stays, as in the Show list of the Settings, and a computer hidden there is left out. A computer shows its
// environments as a filter and cannot switch, so its list is empty.
export const environments = async (): Promise<{ name: string; current: boolean }[]> => (phone ? hosts() : []);

// Moves the phone to another computer: the same path as the environment dropdown of the title bar, the voice
// (`switch_environment`) and the one-time `environment` order of phone.json (src/phone-config.ts). `restart` is true when
// the page cannot load again safely, so the user closes and opens the app.
export async function switchEnvironment(name: string): Promise<{ switched: true; restart: boolean }> {
  if (!phone) throw new Error("Only the phone switches environments.");
  const to = pickMac(name, await loadPairing().catch(() => undefined), await loadPairings().catch(() => [] as Pairing[]));
  if (typeof to === "string") throw new Error(to);
  return { switched: true, restart: await switchPairing(to) };
}

// One tool on each other computer that shows, at the same time. `data` is undefined for a computer that gives no answer
// in 8 seconds, such as a Mac with the lid closed. `all` also asks the hidden computers (the Environment section).
// On the Mac, each ask of a sleeping computer holds a connection of WebKit to the bridge for 8 seconds (mcpFetch in
// src/bridge.ts), and with three sleeping computers on the Projects tab the polls held all 6 of them. So the Mac asks
// one computer one thing at a time (`asking`), and a computer that gave no answer in 8 seconds rests for a minute: the
// polls do not ask it until then. A quick "offline" answer costs nothing, so it does not rest.
const resting = new Map<string, number>();
const asking = new Map<string, Promise<unknown>>();
// `only` asks one computer, for the looks of `hosts.on` (watchHosts below), so a computer that does not answer holds no
// other one back.
async function askOthers(tool: string, all = false, args: Record<string, unknown> = {}, only?: string): Promise<{ mac: string; name: string; data?: unknown }[]> {
  if (!phone)
    return Promise.all((await computers(all)).filter((c) => !only || c.mac === only).map((c) => {
      // Each ask waits for the ask before it to the same computer.
      const turn = (asking.get(c.name) ?? Promise.resolve()).then(async () => {
        if ((resting.get(c.name) ?? 0) > Date.now()) return c;
        const at = Date.now();
        try {
          return { ...c, data: await within(viaBridge({ computer: c.name, tool, arguments: args })) };
        } catch {
          if (Date.now() - at >= PEER_READ_MS - 1000) resting.set(c.name, Date.now() + 60_000);
          return c;
        }
      });
      asking.set(c.name, turn);
      void turn.then(() => asking.get(c.name) === turn && asking.delete(c.name));
      return turn;
    }));
  const [current, pairings] = await Promise.all([loadPairing().catch(() => undefined), loadPairings().catch(() => [] as Pairing[])]);
  // After a switch, the computer in use talks through src/bridge.ts, so its link here closes.
  if (current) drop(current.mac);
  const others = pairings.filter((p) => p.mac !== current?.mac && (all || !hidden().includes(p.mac)) && (!only || p.mac === only));
  if (!all && !only) for (const mac of links.keys()) if (!others.some((p) => p.mac === mac)) drop(mac);
  return Promise.all(
    others.map(async (p) => {
      const base = { mac: p.mac, name: macName(p) };
      try {
        const ask = linkOf(p).client().then((c) => c.callTool({ name: tool, arguments: args }));
        const res = await within(ask);
        const text = (res.content as { text?: string }[]).map((c) => c.text ?? "").join("");
        if (res.isError) throw new Error(text);
        return { ...base, data: JSON.parse(text) };
      } catch {
        drop(p.mac);
        return base;
      }
    }),
  );
}

// The agents that a yonder://agent link opened (openLinked in App.tsx) stay in the list also when they are closed, so
// that a link opens a closed agent of another computer, as it does one of this computer (Sentry YONDER-W).
export const linkedAgents = new Set<string>();
// The agents of each other computer that are not closed, with no sub-agents. `workers` is undefined for a computer
// with no answer.
export const elsewhere = (all = false): Promise<Elsewhere[]> =>
  // `full`: the whole record of each agent. An older bridge gives it with no arguments too.
  askOthers("list_workers", all, { full: true }).then((os) =>
    os.map(({ data, ...o }) => (data ? { ...o, workers: (data as Worker[]).filter((w) => !w.parent && (w.status !== "closed" || linkedAgents.has(w.id))) } : o)),
  );

// The projects of each other computer that shows, for the Projects tab, under the name of that computer, split by
// computer.
export type FarProjects = { mac: string; name: string; projects?: Project[] };
export const elsewhereProjects = (): Promise<FarProjects[]> =>
  askOthers("list_projects").then((os) => os.map(({ data, ...o }) => (data ? { ...o, projects: data as Project[] } : o)));

// The calls of the agents of the computer in use to the other computers (the other_computer tool of the bridge): the
// phone gives the bridge the names of its other computers and the results of the last calls, takes the new calls, and
// runs each on its computer. A bridge reaches the other computers itself (`introduce`), so the phone carries only the calls of an older bridge, or to an older bridge.
type Call = { id: number; computer: string; tool: string; arguments: Record<string, unknown> };
let results: { id: number; text: string; error?: boolean }[] = [];
let polling = false;
export async function carry() {
  if (polling) return;
  polling = true;
  try {
    const [current, all] = await Promise.all([loadPairing().catch(() => undefined), loadPairings().catch(() => [] as Pairing[])]);
    introduce(current, all);
    const sent = results;
    results = [];
    const r = await bridgeFetch("/elsewhere", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ computers: all.filter((p) => p.mac !== current?.mac).map(macName), results: sent }),
    }).catch(() => undefined);
    if (!r?.ok) return void results.push(...sent); // An old bridge, or no link: send them again.
    const { calls } = (await r.json()) as { calls: Call[] };
    for (const c of calls) void run(c, current, all).then((x) => (results.push({ id: c.id, ...x }), carry()));
  } finally {
    polling = false;
  }
}

// Each paired computer gets the other computers of the phone: the name, the relay, the room and the public key of each
// (`/peers` in bridge/relay.ts). Its bridge then reaches them through the relay itself, and they let it in, also while
// this app is closed, in the background or in a call. Thus the link does not need the app on the screen. The phone
// sends each list when it changes and every 10 minutes, so that a computer that updates its bridge later also gets it, and tries a computer with no
// answer again a minute later. An old bridge answers 403, which is an answer too.
const told = new Map<string, { body: string; at: number; ok: boolean }>();
function introduce(current: Pairing | undefined, all: Pairing[]) {
  for (const p of all) {
    const peers = all.filter((o) => o.mac !== p.mac).map((o) => ({ name: macName(o), relay: o.relay, room: o.room, pub: o.mac }));
    const body = JSON.stringify({ peers });
    const last = told.get(p.mac);
    if (last?.body === body && Date.now() - last.at < (last.ok ? 600_000 : 60_000)) continue;
    const sent = { body, at: Date.now(), ok: false };
    told.set(p.mac, sent);
    // A link of its own, closed after the answer, for a computer that is not in use.
    const link = p.mac === current?.mac ? undefined : linkFetch(p);
    // A newer bridge answers with its name. A new name changes the lists, so the next poll tells each computer. A new
    // computer needs Face ID when the computer has Face ID for the relay (guardedPost).
    void guardedPost((init) => (link ? link(`${WIRE}/peers`, init) : bridgeFetch("/peers", init)), { peers })
      .then(async (r) => ((sent.ok = true), r.ok && renamePairing(p.mac, String((await r.json().catch(() => ({}))).name ?? ""))), () => {})
      .finally(() => link?.close());
  }
}

// other_computer for Grok on the phone: the phone runs the call itself through its link, with no switch and no trip
// through the queue of the bridge, so it works also with the screen off during a call. The phone stays on the computer
// in use and only starts the agents on the other computers.
export async function onOther(computer: string, tool: string, args: Record<string, unknown>) {
  const [current, all] = await Promise.all([loadPairing().catch(() => undefined), loadPairings().catch(() => [] as Pairing[])]);
  if (!computer) return { text: JSON.stringify({ computers: all.filter((p) => p.mac !== current?.mac).map(macName) }) };
  return run({ id: 0, computer, tool, arguments: args }, current, all);
}

async function run(c: Call, current: Pairing | undefined, all: Pairing[]) {
  const to = pickMac(c.computer, current, all);
  if (typeof to === "string") return { text: to, error: true };
  // A call of the computer in use that the phone carries (a queued call has an id) keeps the block list of the other
  // computer (`blockedComputers`, bridge/relay.ts). A call of the phone itself has none.
  if (c.id && current && (await blocks(to, current))) return { text: `${macName(to)} does not let ${macName(current)} reach it.`, error: true };
  return callAt(to, c.tool, c.arguments);
}

const blocks = (to: Pairing, from: Pairing) =>
  linkOf(to)
    .fetch(`${WIRE}/settings`)
    .then((r) => r.json())
    .then((s) => ((s.values?.blockedComputers ?? []) as string[]).some((x) => x === from.mac || x.toLowerCase() === macName(from).toLowerCase()), () => false);

async function callAt(p: Pairing, tool: string, args: Record<string, unknown>) {
  try {
    const res = await (await linkOf(p).client()).callTool({ name: tool, arguments: args });
    return { text: (res.content as { text?: string }[]).map((x) => x.text ?? "").join(""), ...(res.isError ? { error: true } : {}) };
  } catch (e) {
    drop(p.mac);
    return { text: `${macName(p)} gave no answer: ${(e as Error).message}`, error: true };
  }
}

// The chat of an agent of another computer, open on the phone (App.tsx), loads and acts through the same link, so the
// phone stays on the computer in use.
// On the Mac, the key of a computer is its name, and the link goes through the bridge of the Mac (viaPeer).
export function reach(mac: string) {
  const to = async () => {
    if (!phone) return { mac, name: mac } as Pairing;
    const p = (await loadPairings()).find((p) => p.mac === mac);
    if (!p) throw new Error("The phone has no link to that computer.");
    return p;
  };
  return {
    fetch: async (path: string, init?: RequestInit) => linkOf(await to()).fetch(`${WIRE}${path}`, init),
    call: async (tool: string, args: Record<string, unknown>) => {
      const r = await callAt(await to(), tool, args);
      if (r.error) throw new Error(r.text);
      return r.text;
    },
  };
}

// One call of the bridge API of another computer, for a page (`yonder.host(name).api`, docs/wiki/screens.md). The phone
// reaches it through its own link, a Mac through its bridge (`/peer`), as the chat of a far agent loads. `path` is a path
// of that bridge, such as "/conversation", and `args` go in its query. A path of "/mcp" runs a tool there, with
// `{ tool, args }`, so a page reads the agents of another computer with `list_workers`. The page names the path in
// `calls` of its theme.json, and the tool in `tools`, in src/OwnScreen.tsx. The answer is the value of the bridge, and a
// refusal of the bridge goes to the page as its message.
// Only these paths: the link of a phone also reaches paths that no page may read, such as /token with the key of a voice
// provider, and the files of /media.
const HOST_PATHS = ["/mcp", "/conversation", "/summary", "/commands", "/subagents", "/tool", "/version", "/claude-usage"];
export async function hostApi(name: string, path: string, args: Record<string, unknown> = {}) {
  const p = String(path ?? "");
  if (!HOST_PATHS.includes(p)) throw new Error(`A page cannot call ${p || "this path"} on another computer. It can call ${HOST_PATHS.join(", ")}.`);
  // A Mac names a computer by its key, which is its name (computers). A phone has the pairing of each computer, and a
  // page sees the name of them all.
  const to = async () => {
    if (!phone) return name;
    const one = (await loadPairings()).find((x) => macName(x) === name || x.mac === name);
    if (!one) throw new Error(`This device does not know the computer "${name}".`);
    return one.mac;
  };
  if (p === "/mcp") {
    const tool = String(args.tool ?? "");
    if (!tool) throw new Error(`A call of /mcp on another computer names its tool, as { tool: "list_workers" }.`);
    const given = args.args && typeof args.args === "object" && !Array.isArray(args.args) ? (args.args as Record<string, unknown>) : {};
    const text = String(await within(reach(await to()).call(tool, given)));
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }
  const query = Object.entries(args)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join("&");
  const res = await reach(await to()).fetch(query ? `${p}?${query}` : p);
  const text = await res.text();
  if (!res.ok) throw new Error(text.trim() || `The computer answered ${res.status}.`);
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

// The changes of the agents of each other computer, for a page that shows them all (`yonder.hosts.on`, docs/wiki/screens.md).
// A page asks again today. The bridge of a computer has no stream of the changes of its agents: the only stream, /events,
// says that a window on Linux or Windows is open, and a relay link carries neither it nor a change of a row. So the app
// asks each other computer for `list_workers` while a page listens, and gives the page only the rows that changed. The
// rows are those of that call, so a page puts them where the rows of
// `yonder.host(name).api("/mcp", { tool: "list_workers", args: { full: true } })` go.
export type HostDiff = { added: Worker[]; changed: Worker[]; removed: string[] };
export type HostEvent = { name: string; change: HostDiff };

const listeners = new Set<(e: HostEvent) => void>();
// The rows of each computer at the last look, as the JSON of each record, so a change of any field counts.
let seen = new Map<string, Map<string, string>>();
// The rows that a page has not heard of yet, and the timer of each computer: one event for a computer at most in `gap` ms,
// so a computer that changes a hundred rows at once gives one event.
const pending = new Map<string, { name: string; added: Map<string, Worker>; changed: Map<string, Worker>; removed: Set<string> }>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
// The look of each computer runs at the pace of the app's own list of agents, which is a poll too: 3 s on a phone and 1 s
// on a Mac (`setInterval(tick, phone ? 3000 : 1000)`, src/App.tsx). A page sees a row of another computer as late as the
// app sees one of its own.
let every = 3_000;
let gap = 250;
let timer: ReturnType<typeof setInterval> | undefined;
// The computers whose look is under way, so a look that takes longer than `every` does not pile up on one computer.
const lookingAt = new Set<string>();
// A look that started before the last listener left writes nothing: `stop` moves the generation on.
let generation = 0;

// A page listens, and the first one starts the looks: a screen that never calls `yonder.hosts.on` asks nothing, as before.
// The answer is the function that stops this listener. `every` and `gap` are for a check with a shorter clock.
export function watchHosts(fn: (e: HostEvent) => void, each = 3_000, coalesce = 250): () => void {
  listeners.add(fn);
  if (listeners.size === 1) {
    every = each;
    gap = coalesce;
    void look();
    timer = setInterval(() => void look(), every);
  }
  return () => {
    if (!listeners.delete(fn) || listeners.size) return;
    clearInterval(timer);
    timer = undefined;
    for (const t of timers.values()) clearTimeout(t);
    timers.clear();
    pending.clear();
    seen = new Map();
    generation++;
  };
}

// The computers that a look asks: the ones that `hosts` shows, without the one in use, whose rows come from `yonder.mice`.
async function looked(): Promise<string[]> {
  if (!phone) return (await computers()).map((c) => c.mac);
  const [current, all] = await Promise.all([loadPairing().catch(() => undefined), loadPairings().catch(() => [] as Pairing[])]);
  return all.filter((p) => p.mac !== current?.mac && !hidden().includes(p.mac)).map((p) => p.mac);
}

// One look, at the pace of the app's own list of agents, which is a poll too: 3 s on a phone and 1 s on a Mac
// (`setInterval(tick, phone ? 3000 : 1000)`, src/App.tsx). Each computer is asked on its own turn, so a computer that does
// not answer holds no other one back: a Mac with the lid closed would otherwise set the pace of them all.
async function look() {
  const g = generation;
  let macs: string[];
  try {
    macs = await looked();
  } catch {
    return;
  }
  if (g !== generation) return;
  // A computer that left the list, because the user hid it, unpaired it or switched to it, forgets its rows, closes its
  // link and gives no event.
  const here = new Set(macs);
  for (const mac of [...seen.keys()]) if (!here.has(mac)) (seen.delete(mac), forget(mac), drop(mac));
  for (const mac of macs) void lookAt(mac, g);
}

// One computer's rows now, against the rows of its last look. A computer that gives no answer keeps the rows of its last
// look, so it gives no event and no error, and it delays no other computer. The first look is its baseline: the page read
// the list itself.
async function lookAt(mac: string, g: number) {
  if (lookingAt.has(mac)) return;
  lookingAt.add(mac);
  try {
    const [answer] = await askOthers("list_workers", false, { full: true }, mac);
    if (!answer || !Array.isArray(answer.data) || g !== generation) return;
    const rows = answer.data as Worker[];
    const now = new Map(rows.map((w) => [w.id, JSON.stringify(w)]));
    const was = seen.get(mac);
    seen.set(mac, now);
    if (!was) return;
    const added: Worker[] = [];
    const changed: Worker[] = [];
    const removed: string[] = [];
    for (const w of rows) {
      const before = was.get(w.id);
      if (before === undefined) added.push(w);
      else if (before !== now.get(w.id)) changed.push(w);
    }
    for (const id of was.keys()) if (!now.has(id)) removed.push(id);
    if (added.length || changed.length || removed.length) push(mac, answer.name, { added, changed, removed });
  } catch {
    // A look that fails leaves the rows where they are, and the next one asks again.
  } finally {
    lookingAt.delete(mac);
  }
}

// Adds the rows of one look to the event that waits for that computer, and sends it `gap` ms after its first change. A row
// that went within the gap is gone, and a row that appeared is added, also when it changed again in the same gap.
function push(mac: string, name: string, d: HostDiff) {
  let p = pending.get(mac);
  if (!p) pending.set(mac, (p = { name, added: new Map(), changed: new Map(), removed: new Set() }));
  p.name = name;
  for (const id of d.removed) (p.added.delete(id), p.changed.delete(id), p.removed.add(id));
  for (const w of d.added) (p.removed.delete(w.id), p.changed.delete(w.id), p.added.set(w.id, w));
  for (const w of d.changed) if (!p.removed.has(w.id)) (p.added.has(w.id) ? p.added : p.changed).set(w.id, w);
  if (!timers.has(mac)) timers.set(mac, setTimeout(() => flush(mac), gap));
}

// A page that throws in its listener does not stop the looks, nor the other pages.
function flush(mac: string) {
  clearTimeout(timers.get(mac));
  timers.delete(mac);
  const p = pending.get(mac);
  pending.delete(mac);
  if (!p || (!p.added.size && !p.changed.size && !p.removed.size)) return;
  const event: HostEvent = { name: p.name, change: { added: [...p.added.values()], changed: [...p.changed.values()], removed: [...p.removed] } };
  for (const fn of [...listeners])
    try {
      fn(event);
    } catch (e) {
      console.error(`a page that listens to the changes of ${p.name} threw`, e);
    }
}

// A computer that left the list drops the event that waits for it.
function forget(mac: string) {
  clearTimeout(timers.get(mac));
  timers.delete(mac);
  pending.delete(mac);
}
