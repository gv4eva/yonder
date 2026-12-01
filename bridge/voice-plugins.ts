// The host of the voice plugins (plugins/README.md#voice-plugins). A voice plugin is a folder in the plugins of Yonder
// with a voice.json. For each call, the bridge starts the program of the plugin, and passes the sound between the app
// and the program: POST /voice sends the microphone, and GET /voice gives the sound, the words and the events of the
// brain. The plugin decides how it hears, thinks and speaks. Pipecat is the first one (heyyonder/pipecat-yonder).
import { closeSync, existsSync, openSync, readdirSync, readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import type { Subprocess } from "bun";
import { locate } from "./runtimes";

// The sound of the bot is PCM16 at 24 kHz. One answer of GET carries 10 s at most, so it stays under the 1 MiB of a
// frame of the relay in base64.
const MAX_AUDIO = 480_000;
// The providers in the app (VOICE_PROVIDERS in src/voice.ts). A plugin cannot take their names.
const BUILT_IN = new Set(["grok", "openai", "elevenlabs", "claude"]);

// voice.json: `name` for the Settings, `start` the command of one call, with {port} and {call} in its words, and
// `needs` the programs that must be on this computer, such as uv.
export type VoicePlugin = { id: string; name: string; dir: string; start: string[]; needs: string[] };

// The voice plugins in the folder of the plugins, with each program that they need. A folder with a broken voice.json
// is left out, with its error in the log of the bridge.
export function voicePlugins(plugins: string): VoicePlugin[] {
  const out: VoicePlugin[] = [];
  for (const id of existsSync(plugins) ? readdirSync(plugins) : []) {
    const file = join(plugins, id, "voice.json");
    if (!existsSync(file) || !/^[a-z0-9][a-z0-9-]*$/.test(id) || BUILT_IN.has(id)) continue;
    try {
      const m = JSON.parse(readFileSync(file, "utf8"));
      const words = (v: unknown) => Array.isArray(v) && v.every((w) => typeof w === "string");
      if (typeof m.name !== "string" || !words(m.start) || !m.start.length || (m.needs !== undefined && !words(m.needs))) throw new Error("it needs a name and a start command");
      const p: VoicePlugin = { id, name: m.name, dir: join(plugins, id), start: m.start, needs: m.needs ?? [] };
      if (p.needs.every((n) => locate(n))) out.push(p);
    } catch (e) {
      console.error(`The voice plugin ${id} has a bad voice.json: ${(e as Error).message}`);
    }
  }
  return out;
}

type Event = { n: number; type: string; text?: string; audio?: Uint8Array };
type Session = { call: string; proc: Subprocess; ws?: WebSocket; events: Event[]; wake: (() => void)[]; usedAt: number; hungUp?: boolean };
// shortcut: one call for the bridge, as one brain (bridge/brain.ts). A second call takes it over.
let session: Session | undefined;
let seq = 0;

function push(s: Session, type: string, text?: string, audio?: Uint8Array) {
  s.events.push({ n: ++seq, type, text, audio });
  s.wake.splice(0).forEach((w) => w());
}

function close(s: Session) {
  if (session === s) session = undefined;
  s.ws?.close();
  s.proc.kill();
  s.wake.splice(0).forEach((w) => w());
}

async function start(call: string, p: VoicePlugin, env: Record<string, string | undefined>, log: string) {
  const free = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data() {} } });
  const port = free.port;
  free.stop(true);
  const fd = openSync(log, "a");
  const [bin, ...args] = p.start.map((w) => w.replaceAll("{port}", String(port)).replaceAll("{call}", call));
  const proc = Bun.spawn([isAbsolute(bin) ? bin : (locate(bin) ?? bin), ...args], {
    cwd: p.dir,
    env,
    stdout: "pipe",
    stderr: fd,
  });
  closeSync(fd);
  const s: Session = { call, proc, events: [], wake: [], usedAt: Date.now() };
  // The program prints "ready" when its WebSocket listens. A warm start of Pipecat takes about 1.2 s on an M3 Max.
  const ready = (async () => {
    let out = "";
    for await (const chunk of proc.stdout.pipeThrough(new TextDecoderStream())) {
      out += chunk;
      if (/^ready$/m.test(out)) return true;
    }
    return false;
  })();
  const ok = await Promise.race([ready, Bun.sleep(30_000).then(() => false)]);
  if (!ok) {
    proc.kill();
    throw new Error(`${p.name} did not start. Its log is ${log}.`);
  }
  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
  ws.binaryType = "arraybuffer";
  await new Promise<void>((resolve, reject) => {
    ws.onopen = () => resolve();
    ws.onerror = () => reject(new Error(`The bridge could not connect to ${p.name}.`));
  });
  ws.onmessage = (m) => {
    if (typeof m.data !== "string") return push(s, "audio", undefined, new Uint8Array(m.data as ArrayBuffer));
    const e = JSON.parse(m.data) as { type: string; text?: string };
    if (e.type === "hangup") s.hungUp = true;
    push(s, e.type, e.text);
  };
  // The session stays after the bot stops, so the app still gets the last sound and the hangup or the error. The end of
  // the call, a new call or 30 s with no request removes it.
  ws.onclose = () => {
    if (session === s && !s.hungUp) push(s, "error", `${p.name} stopped.`);
    s.proc.kill();
  };
  s.ws = ws;
  return s;
}

// The events after `after`, with the sound of the events in a row joined into one event in base64. The sound stops at
// MAX_AUDIO, and the rest comes with the next GET.
function answer(s: Session, after: number) {
  s.events = s.events.filter((e) => e.n > after);
  const out: { n: number; type: string; text?: string; audio?: string }[] = [];
  let sound: Uint8Array[] = [];
  let size = 0;
  let last = after;
  const flush = () => {
    if (!sound.length) return;
    out.push({ n: last, type: "audio", audio: Buffer.concat(sound).toString("base64") });
    sound = [];
  };
  for (const e of s.events) {
    if (e.type === "audio") {
      if (size + e.audio!.length > MAX_AUDIO) break;
      sound.push(e.audio!);
      size += e.audio!.length;
    } else {
      flush();
      out.push({ n: e.n, type: e.type, text: e.text });
    }
    last = e.n;
  }
  flush();
  return out;
}

// POST /voice?plugin=<id>&call=<id> starts the program of the plugin for the call, and each POST with a body sends that
// sound (PCM16, 16 kHz) to it. A POST with a body for a call that has no program answers 410. POST /voice?call=<id>&end
// stops it, and POST /voice?call=<id>&note gives it a note of the app, such as news of the agents. GET
// /voice?call=<id>&after=<n> gives the events after n, and waits up to 8 s for one. `config` is the folder of Yonder,
// and `env` the environment of the workers.
export async function voiceRoute(req: Request, url: URL, config: string, plugins: string, env: Record<string, string | undefined>) {
  const call = url.searchParams.get("call") ?? "";
  const ended = "This call has ended.";
  if (req.method !== "POST") {
    const s = session;
    if (s?.call !== call) return Bun.sleep(1000).then(() => Response.json([{ n: ++seq, type: "error", text: ended }]));
    s.usedAt = Date.now();
    const after = Number(url.searchParams.get("after")) || 0;
    if (!s.events.some((e) => e.n > after)) await new Promise<void>((r) => (s.wake.push(r), setTimeout(r, 8000)));
    return Response.json(answer(s, after));
  }
  if (url.searchParams.has("end")) {
    if (session?.call === call) close(session);
    return Response.json({ ok: true });
  }
  // The plugin holds a note until a natural pause, so it never speaks over the user.
  if (url.searchParams.has("note")) {
    const text = await req.text();
    if (session?.call !== call || session.ws?.readyState !== WebSocket.OPEN) return new Response(ended, { status: 410 });
    session.ws.send(JSON.stringify({ type: "note", text }));
    return Response.json({ ok: true });
  }
  const sound = await req.arrayBuffer();
  if (session?.call !== call) {
    // Only the first POST of a call has no sound. A late POST of sound after the end of the call started a second bot,
    // which spoke the whole call again to no one.
    if (sound.byteLength) return new Response(ended, { status: 410 });
    const id = url.searchParams.get("plugin") ?? "";
    const p = voicePlugins(plugins).find((x) => x.id === id);
    if (!p) return new Response(`The voice plugin ${id} is not on this computer. Install it in Settings › Plugins.`, { status: 404 });
    if (session) close(session);
    // The settings of a plugin are its lines of .env: PIPECAT_VOICE=bf_emma for the plugin pipecat.
    const prefix = `${id.toUpperCase().replaceAll("-", "_")}_`;
    const dotenv = existsSync(join(config, ".env")) ? readFileSync(join(config, ".env"), "utf8") : "";
    const own = Object.fromEntries([...dotenv.matchAll(/^(\w+)=(.*)$/gm)].filter((m) => m[1].startsWith(prefix)).map((m) => [m[1], m[2].trim()]));
    session = await start(call, p, { ...env, ...own }, join(config, `${id}.log`));
  }
  session.usedAt = Date.now();
  if (sound.byteLength && session.ws?.readyState === WebSocket.OPEN) session.ws.send(sound);
  return Response.json({ ok: true });
}

// A call that ends with no POST of end (the app quit or lost the network) leaves its bot. It stops after 30 s with no
// request.
setInterval(() => session && Date.now() - session.usedAt > 30_000 && close(session), 5000).unref();
