// The bridge side of the Pipecat call (voice/pipecat/README.md). For each call it starts bot.py with uv, and passes the
// sound between the app and the bot: POST /pipecat sends the microphone, and GET /pipecat gives the sound, the words
// and the events of the brain. The files are text imports, so the compiled bridge contains them. The bridge writes them
// into <config>/voice/pipecat, where uv keeps the Python packages (about 200 MB).
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Subprocess } from "bun";
// @ts-ignore: text imports, which tsc does not type.
import BOT from "./bot.py" with { type: "text" };
// @ts-ignore
import PROJECT from "./pyproject.toml" with { type: "text" };
// @ts-ignore
import LOCK from "./uv.lock" with { type: "text" };

const FILES = { "bot.py": BOT, "pyproject.toml": PROJECT, "uv.lock": LOCK } as unknown as Record<string, string>;
const LOCKED = String(Bun.hash(FILES["uv.lock"]));
// The sound of the bot is PCM16 at 24 kHz. One answer of GET carries 10 s at most, so it stays under the 1 MiB of a
// frame of the relay in base64.
const MAX_AUDIO = 480_000;

type Event = { n: number; type: string; text?: string; audio?: Uint8Array };
type Session = { call: string; proc: Subprocess; ws?: WebSocket; events: Event[]; wake: (() => void)[]; usedAt: number; hungUp?: boolean };
// shortcut: one call for the bridge, as one brain (bridge/brain.ts). A second call takes it over.
let session: Session | undefined;
let seq = 0;
let installing: Promise<void> | undefined;
let installError = "";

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

// Writes the files of the bot when they changed, and installs its packages with uv when uv.lock changed. The install
// runs in the background, so a request never waits minutes for it.
function prepare(dir: string, uv: string) {
  mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries(FILES))
    if (!existsSync(join(dir, name)) || readFileSync(join(dir, name), "utf8") !== text) writeFileSync(join(dir, name), text);
  const mark = join(dir, ".venv", "yonder-lock");
  if (existsSync(mark) && readFileSync(mark, "utf8") === LOCKED) return true;
  installing ??= (async () => {
    installError = "";
    const proc = Bun.spawn([uv, "sync", "--frozen", "--project", dir], { cwd: dir, stdout: "ignore", stderr: "pipe" });
    const [code, err] = await Promise.all([proc.exited, new Response(proc.stderr).text()]);
    if (code) installError = err.trim().split("\n").slice(-3).join(" ") || `uv sync stopped with code ${code}`;
    else writeFileSync(mark, LOCKED);
  })().finally(() => (installing = undefined));
  return false;
}

async function start(call: string, dir: string, uv: string, env: Record<string, string | undefined>, log: string) {
  const free = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data() {} } });
  const port = free.port;
  free.stop(true);
  const fd = openSync(log, "a");
  const proc = Bun.spawn([uv, "run", "--frozen", "--project", dir, "python", join(dir, "bot.py"), String(port), call], {
    cwd: dir,
    env,
    stdout: "pipe",
    stderr: fd,
  });
  closeSync(fd);
  const s: Session = { call, proc, events: [], wake: [], usedAt: Date.now() };
  // The bot prints "ready" when its WebSocket listens. A warm start takes about 1.2 s on an M3 Max.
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
    throw new Error(`The Pipecat bot did not start. Its log is ${log}.`);
  }
  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
  ws.binaryType = "arraybuffer";
  await new Promise<void>((resolve, reject) => {
    ws.onopen = () => resolve();
    ws.onerror = () => reject(new Error("The bridge could not connect to the Pipecat bot."));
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
    if (session === s && !s.hungUp) push(s, "error", "The Pipecat bot stopped.");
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

// POST /pipecat?call=<id> starts the bot of the call, and each POST with a body sends that sound (PCM16, 16 kHz) to it.
// A POST with a body for a call that has no bot answers 410. POST /pipecat?call=<id>&end stops it.
// GET /pipecat?call=<id>&after=<n> gives the events after n, and waits up to 8 s for one. `config` is the folder of Yonder, and `env` the environment of the workers.
export async function pipecatRoute(req: Request, url: URL, config: string, env: Record<string, string | undefined>, uv?: string) {
  const call = url.searchParams.get("call") ?? "";
  if (req.method !== "POST") {
    const s = session;
    if (s?.call !== call) return Bun.sleep(1000).then(() => Response.json([{ n: ++seq, type: "error", text: "This Pipecat call has ended." }]));
    s.usedAt = Date.now();
    const after = Number(url.searchParams.get("after")) || 0;
    if (!s.events.some((e) => e.n > after)) await new Promise<void>((r) => (s.wake.push(r), setTimeout(r, 8000)));
    return Response.json(answer(s, after));
  }
  if (url.searchParams.has("end")) {
    if (session?.call === call) close(session);
    return Response.json({ ok: true });
  }
  // POST /pipecat?call=<id>&note gives the bot a note of the app, such as news of the agents. The bot holds it until
  // a natural pause, so it never speaks over the user.
  if (url.searchParams.has("note")) {
    const text = await req.text();
    if (session?.call !== call || session.ws?.readyState !== WebSocket.OPEN) return new Response("This Pipecat call has ended.", { status: 410 });
    session.ws.send(JSON.stringify({ type: "note", text }));
    return Response.json({ ok: true });
  }
  const sound = await req.arrayBuffer();
  if (session?.call !== call) {
    // Only the first POST of a call has no sound. A late POST of sound after the end of the call started a second bot,
    // which spoke the whole call again to no one.
    if (sound.byteLength) return new Response("This Pipecat call has ended.", { status: 410 });
    if (!uv) return new Response("A Pipecat call needs uv on this computer: https://docs.astral.sh/uv/", { status: 500 });
    const dir = join(config, "voice", "pipecat");
    if (!prepare(dir, uv))
      return installError
        ? new Response(`Pipecat did not install: ${installError}`, { status: 500 })
        : new Response("Pipecat installs now. Start the call again in a minute.", { status: 503 });
    if (session) close(session);
    // The settings of the bot are the PIPECAT_ lines of .env, such as PIPECAT_VOICE=bf_emma.
    const dotenv = existsSync(join(config, ".env")) ? readFileSync(join(config, ".env"), "utf8") : "";
    const own = Object.fromEntries([...dotenv.matchAll(/^(PIPECAT_\w+)=(.*)$/gm)].map((m) => [m[1], m[2].trim()]));
    session = await start(call, dir, uv, { ...env, ...own }, join(config, "pipecat.log"));
  }
  session.usedAt = Date.now();
  if (sound.byteLength && session.ws?.readyState === WebSocket.OPEN) session.ws.send(sound);
  return Response.json({ ok: true });
}

// A call that ends with no POST of end (the app quit or lost the network) leaves its bot. It stops after 30 s with no
// request.
setInterval(() => session && Date.now() - session.usedAt > 30_000 && close(session), 5000).unref();
