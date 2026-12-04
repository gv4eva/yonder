// The playground (docs/wiki/playground.md): the whole app with made-up data and no bridge. Each request of the screen
// goes through `toBridge` and `toolText` of src/bridge.ts, and in the playground both come here. So the default screen
// and each own screen (src/api.ts) get the same data, and each new feature uses it with no extra code. The data lives
// in memory: a tap changes it, and a reload starts from src/playground/data.ts again. Nothing leaves the device.
import type { Worker } from "../bridge";
import { SCHEMA } from "../../bridge/settings/index";
import { AGENTS, ASK, ASK_AFTER, CANVAS, CLIS, DICTATED, MARKET, PROJECTS, REPLY, SCHEDULES, SITES, USAGE, type PlayAgent, type PlayTurn } from "./data";
import { BUILTIN as ORBS } from "../orbs";

const KEY = "playground";
// On with ?playground in the address (yonder.so and the theme preview), or after "Try the demo" until "Leave".
export const playground = (() => {
  try {
    return new URLSearchParams(location.search).has(KEY) || sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
})();
// ?playground&screen=<name> opens the demo on that screen, a sample or an own screen of this computer, for theme work
// (the skill yonder-screens). src/look.ts reads "ui" after this module runs, so the screen paints from the start.
if (playground) {
  const screen = new URLSearchParams(location.search).get("screen");
  if (screen) localStorage.setItem("ui", screen);
}
// The files of the own screens come from the bridge of this computer, when a bridge serves the page (the address
// 127.0.0.1): only GET /ui, which reads the screens and changes nothing. The phone app and yonder.so have no bridge in
// the demo, so they show only the samples of the build. A large page comes gzipped (application/gzip).
const local = location.protocol === "http:" && location.hostname === "127.0.0.1";
async function screenFiles(p: string, search: string): Promise<Response> {
  const r = local && !new URLSearchParams(search).has("try") ? await fetch(`${location.origin}${p}${search}`).catch(() => undefined) : undefined;
  return r?.ok && /json|gzip/.test(r.headers.get("content-type") ?? "") ? r : p === "/ui" && !search ? json({ screens: [] }) : new Response("", { status: 404 });
}

// `back`: the step that opened the demo, such as "look" of the setup, which opens again after Leave (`backFrom`).
const BACK = "playgroundBack";
export function enterPlayground(back = "") {
  sessionStorage.setItem(KEY, "1");
  if (back) sessionStorage.setItem(BACK, back);
  else sessionStorage.removeItem(BACK);
  location.reload();
}
// The step to open again after the demo, read once at the start of the app.
export const backFrom = (() => {
  try {
    if (playground) return "";
    const back = sessionStorage.getItem(BACK) ?? "";
    sessionStorage.removeItem(BACK);
    return back;
  } catch {
    return "";
  }
})();
// The look button (src/LookBubble.tsx) shows only in a demo that the app opened, not for ?playground in the address:
// the theme pictures and the checks use the address, and their pictures must show no button. `setupLook`: the Look
// step of the setup opened the demo, so the card opens at once and Continue goes back to the setup.
export const tour = (() => {
  try {
    return playground && sessionStorage.getItem(KEY) === "1" && !new URLSearchParams(location.search).has(KEY);
  } catch {
    return false;
  }
})();
export const setupLook = (() => {
  try {
    return tour && sessionStorage.getItem(BACK) === "look";
  } catch {
    return false;
  }
})();
export function leavePlayground() {
  sessionStorage.removeItem(KEY);
  const url = new URL(location.href);
  url.searchParams.delete(KEY);
  location.replace(url.href);
}

// The paths and the tools that the screen asked for and the playground does not know. The check of the playground
// (bridge/playground-check.ts) fails when it finds one, so a new endpoint gets its data here before it merges.
export const misses = new Set<string>();
(window as { playgroundMisses?: Set<string> }).playgroundMisses = misses;

const at = Date.now();
const path = (project: string) => PROJECTS.find((p) => p.name === project)?.path ?? `~/Sites/${project}`;
const toWorker = (a: PlayAgent): Worker => {
  const { minutes, turns: _, live: __, subagents: ___, ...rest } = a;
  // A running agent started its turn `minutes` ago. Each other one ended its turn then, after a turn of some minutes.
  const t = at - minutes * 60_000;
  const turn = a.status === "running" ? 0 : (2 + (a.num % 9)) * 60_000 + a.num * 7_000;
  return { id: `play-${a.num}`, sessionId: `play-${a.num}`, path: path(a.project), workspace: a.project, activity: "", result: "", unread: false, startedAt: t - turn, createdAt: t - turn - 600_000, updatedAt: t, ...rest };
};
const workers: Worker[] = AGENTS.map(toWorker);
const turns = new Map<string, PlayTurn[]>(AGENTS.map((a) => [`play-${a.num}`, [...a.turns]]));
const subs = new Map<string, Worker[]>();
for (const a of AGENTS) {
  const parent = `play-${a.num}`;
  subs.set(
    parent,
    (a.subagents ?? []).map((s, i) => {
      const id = `${parent}/${i}`;
      turns.set(id, s.turns);
      const t = at - s.minutes * 60_000;
      const last = s.turns.at(-1);
      const end = s.status === "running" ? at : t + 90_000 + i * 40_000;
      return { id, num: a.num, letter: String.fromCharCode(65 + i), parent, sessionId: id, name: s.name, project: a.project, path: path(a.project), task: s.name, status: s.status, agent: s.agent, model: s.model, activity: s.status === "running" ? (last?.text ?? "") : "", result: last?.who === "assistant" ? last.text : "", unread: false, startedAt: t, createdAt: t, updatedAt: end };
    }),
  );
}
const live = new Map<string, PlayTurn[]>(AGENTS.flatMap((a) => (a.live ? [[`play-${a.num}`, [...a.live]]] : [])));
let schedules = [...SCHEDULES];
const values: Record<string, unknown> = {};

const find = (key: unknown) => workers.find((w) => w.id === key || String(w.num) === String(key));
const change = (w: Worker, patch: Partial<Worker>) => Object.assign(w, { updatedAt: Date.now() }, patch);
const say = (w: Worker, text: string) => {
  (turns.get(w.id) ?? turns.set(w.id, []).get(w.id)!).push({ who: "assistant", text });
  change(w, { status: "done", activity: "", result: text, summary: `- ${text}`, unread: true, next: "Done" });
};
// An agent that gets a task or a message runs for a moment, takes one step, and answers with REPLY.
function run(w: Worker, text: string) {
  turns.get(w.id)!.push({ who: "user", text });
  change(w, { status: "running", activity: "Read README.md", startedAt: Date.now(), ask: undefined, attention: false, unread: false });
  setTimeout(() => (turns.get(w.id)!.push({ who: "tool", text: "Read README.md" }), change(w, {})), 1200);
  setTimeout(() => say(w, REPLY), 3000);
}
setTimeout(() => {
  const w = find(ASK.num);
  if (w?.status === "waiting") change(w, { ask: ASK.ask });
}, ASK_AFTER);
// The running agents of the data add one live step every few seconds while the demo is open, so the list moves.
setInterval(() => {
  for (const [id, steps] of live) {
    const w = find(id);
    const step = steps.shift();
    if (!w || w.status !== "running" || !step) continue;
    turns.get(id)!.push(step);
    change(w, { activity: step.who === "tool" ? step.text : w.activity });
  }
}, 5000);

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
const ok = () => json({ ok: true });
const listing = (p?: string) => {
  const at = p || "~";
  const kids: Record<string, string[]> = { "~": ["Desktop", "Documents", "Sites"], "~/Sites": PROJECTS.map((x) => x.name) };
  return { name: at.split("/").pop() || "~", path: at, parent: at === "~" ? undefined : at.split("/").slice(0, -1).join("/") || "~", folders: (kids[at] ?? []).map((n) => ({ name: n, path: `${at}/${n}` })) };
};

// The tools of the bridge that the screen calls. Each answer is the JSON text of the real tool.
export async function playTool(name: string, args: Record<string, unknown> = {}): Promise<string> {
  const w = find(args.worker);
  const out = (v: unknown) => JSON.stringify(v);
  switch (name) {
    case "list_workers":
      return out(workers);
    case "list_projects":
    case "list_workspaces":
      return out(PROJECTS);
    case "list_folders":
      return out(listing(args.path as string | undefined));
    case "start_worker": {
      const num = Math.max(...workers.map((x) => x.num)) + 1;
      const project = PROJECTS.find((p) => p.path === args.project || p.name === args.project)?.name ?? "yonder";
      const task = String(args.task ?? "");
      const nw = toWorker({ num, name: task.split(/\s+/).slice(0, 5).join(" ") || `Task ${num}`, project, status: "running", task, minutes: 0, turns: [] });
      workers.push(nw);
      turns.set(nw.id, []);
      run(nw, task);
      return out({ num, id: nw.id });
    }
    case "message_worker":
      if (!w) throw new Error(`No agent ${String(args.worker)}.`);
      if (args.message !== ".") run(w, String(args.message ?? ""));
      for (const k of ["model", "effort", "mode"] as const) if (typeof args[k] === "string") w[k] = args[k] as string;
      return out({ ok: true });
    case "stop_worker":
      if (w) change(w, { status: "waiting", activity: "" });
      return out({ ok: true });
    case "close_worker":
      if (w) change(w, args.done ? { status: "done", attention: false } : { status: "closed", attention: false, closedBy: "you" });
      return out({ ok: true });
    case "remove_worker":
      for (const x of args.worker ? [w] : workers.filter((x) => x.status === "closed")) if (x) workers.splice(workers.indexOf(x), 1);
      return out({ ok: true });
    case "star_worker":
      if (w) change(w, { saved: args.saved !== false });
      return out({ ok: true });
    case "rename_worker":
      if (w) change(w, { ...(typeof args.name === "string" && { name: args.name }), ...(typeof args.shape === "string" && { avatar: { shape: args.shape, color: String(args.color) } }) });
      return out({ ok: true });
    case "move_worker":
      if (w) change(w, { project: PROJECTS.find((p) => p.path === args.project)?.name ?? w.project });
      return out({ ok: true });
    case "unqueue":
      if (w) change(w, { queue: w.queue?.filter((q) => !q.startsWith(String(args.message))) });
      return out({ ok: true });
    case "schedule":
      if (args.action === "list") return out({ schedules });
      if (args.action === "remove") schedules = schedules.filter((s) => s.id !== args.id);
      if (args.action === "save") {
        // A new schedule has no runs yet, as on the bridge: the page reads `runs` of each schedule.
        const s = { runs: [], ...schedules.find((x) => x.id === args.id), ...(args as object), id: String(args.id ?? `play-${Date.now()}`) } as (typeof schedules)[number];
        schedules = [...schedules.filter((x) => x.id !== s.id), s];
        return out(s);
      }
      return out({ ok: true });
    case "preview":
      return out(args.action === "list" ? SITES : { ok: true });
    case "get_usage":
      return out({ claude_code_usage: (USAGE.plan.limits ?? []).map((l) => `${l.name}: ${l.percent}% used`) });
    case "other_computer":
      return out({ computers: [] });
    case "star_project":
    case "remove_project":
    case "set_project_profile":
    case "copy_to_clipboard":
    case "open_link":
      return out({ ok: true });
  }
  misses.add(`tool ${name}`);
  return out({});
}

// The plugins of the Settings: one that is installed, and three that are not.
const TOOLS = [
  { id: "browser-harness", name: "Browser Harness", about: "Lets agents click, type and read pages in your Chrome", url: "https://github.com/browser-use/browser-harness", path: "/usr/local/bin/browser-harness", skill: true, busy: false },
  { id: "op", name: "1Password", about: "Lets agents get passwords and keys from 1Password", url: "https://developer.1password.com/docs/cli", skill: false, busy: false },
  { id: "kokoro", name: "Kokoro", about: "Lets agents speak text aloud for free, on this computer", url: "https://huggingface.co/hexgrad/Kokoro-82M", skill: false, busy: false },
  { id: "the-mind", name: "The Mind", about: "A second brain that agents keep for you: notes, sources and to-dos", url: "https://github.com/heyyonder/the-mind", skill: false, busy: false },
];
// The paths of the bridge that answer with no data in the playground, as on a computer with nothing there.
const EMPTY: Record<string, unknown> = {
  "/commands": [], "/mods": {}, "/logins": [], "/calls": [], "/show": [], "/front": {}, "/version": "", "/token": {},
  "/people": { people: [], me: null }, "/grok-usage": {}, "/relay": { phones: [] }, "/vault": { connected: false }, "/agents/registry": [],
  "/phone-config": {}, "/sync": {}, "/omarchy-theme": {}, "/clipboard-files": { paths: [] }, "/claude-mcp": { on: true }, "/talk": { text: "" }, "/preview": {},
};
// The favicon of a project of the demo: its first letter on a color of its own, as an SVG data URL.
const COLORS = ["#e5484d", "#3e63dd", "#30a46c", "#f76b15", "#8e4ec6", "#12a594"];
export function playSrc(src: string) {
  const path = new URL(src, "http://playground.invalid").searchParams.get("path") ?? "";
  const i = PROJECTS.findIndex((p) => p.path === path);
  if (!src.startsWith("/favicon") || i < 0) return undefined;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="${COLORS[i % COLORS.length]}"/><text x="16" y="22" font-family="system-ui,sans-serif" font-size="18" font-weight="700" fill="#fff" text-anchor="middle">${PROJECTS[i].name[0].toUpperCase()}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

// Each request that goes to the bridge. A POST that only tells the bridge something gets { ok: true }.
const POSTS = new Set(["/log", "/here", "/awake", "/answer", "/location", "/phone-config", "/image", "/paste", "/file", "/video", "/save", "/record", "/record/stop"]);

export async function playFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, "http://playground.invalid");
  const p = url.pathname;
  const id = url.searchParams.get("worker") ?? "";
  const post = (init?.method ?? "GET") !== "GET";
  const body = post && typeof init?.body === "string" ? (() => { try { return JSON.parse(init.body as string); } catch { return {}; } })() : {};
  if (p === "/conversation") return turns.has(id) ? json(turns.get(id)) : new Response("No such agent.", { status: 404 });
  if (p === "/summary") return json({ summary: [...workers, ...[...subs.values()].flat()].find((w) => w.id === id)?.summary ?? "" });
  if (p === "/gist") return json({ gist: find(id)?.task ?? "" });
  if (p === "/subagents") return json(subs.get(id) ?? []);
  if (p === "/claude-usage") return json(USAGE);
  if (p === "/clis") {
    if (post && typeof body.cli === "string") CLIS.cli = body.cli;
    if (post && typeof body.id === "string") Object.assign(CLIS.clis.find((c) => c.id === body.id) ?? {}, body);
    return json(CLIS);
  }
  if (p === "/settings") {
    if (post) values[body.key] = body.value;
    return json(post ? { ok: true } : { schema: SCHEMA, values });
  }
  if (p === "/ui" && !post) return screenFiles(p, url.search);
  if (p === "/canvas") return json(CANVAS);
  // The demo has only built-in orbs, so the values of an orb come from the page itself.
  if (p === "/marketplace" && url.searchParams.has("orb")) return json({ values: ORBS[String(url.searchParams.get("orb")).split("/")[1]]?.values ?? null });
  if (p === "/marketplace" && !post) return json(MARKET);
  // The demo has no saved pack of sounds and no saved orb. The built-in ones come from the page itself.
  if (p === "/sounds") return json({ packs: [] });
  if (p === "/orbs") return json({ orbs: [] });
  if (p === "/elsewhere") return json({ calls: [] });
  if (p === "/dictate") return json({ text: DICTATED });
  if (p === "/favicon") {
    const src = playSrc(`${p}${url.search}`);
    return src ? new Response(decodeURIComponent(src.slice(src.indexOf(",") + 1)), { headers: { "content-type": "image/svg+xml" } }) : new Response("", { status: 404 });
  }
  if (p === "/agent-name") return json({ one: "agent", many: "agents" });
  if (p === "/permission") {
    const w = workers.find((x) => x.ask?.id === body.id);
    if (w) body.allow ? run(w, body.choice ?? body.value ?? "Yes") : change(w, { ask: undefined, status: "done", attention: false });
    return json({ ok: true });
  }
  if (p === "/tools") return json(TOOLS);
  if (p in EMPTY) return json(EMPTY[p]);
  if (post && POSTS.has(p)) return ok();
  misses.add(`${post ? "POST" : "GET"} ${p}`);
  return new Response("This is the demo.", { status: 404 });
}
