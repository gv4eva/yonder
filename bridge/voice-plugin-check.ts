// Check of the call of a voice plugin: `bun bridge/voice-plugin-check.ts [plugin]`, Pipecat by default. Install the plugin
// first (Settings › Plugins). As bridge/claude-call-check.ts, it starts a second bridge from this source on a free port,
// with its own folder ~/.config/yonder-<port>, the .env of the live bridge and a link to the plugin in the plugins of the
// live bridge. It runs the part of the app (pluginCall) in this
// process, with a microphone of 100 ms frames at 48 kHz: silence, one question from `say`, then silence. When the
// question is 2 s in, the app gives news of an agent: the bot must hold it until the answer and a pause, and never speak
// over the user. It costs a few short turns of Sonnet on the Claude subscription. The question only reads, so the brain
// starts and messages no agent.
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { pluginCall, type PluginEvent } from "../src/voicePlugin";

const RATE = 48000;
const FRAME = RATE / 10;
const t0 = performance.now();
const at = () => `${String(Math.round(performance.now() - t0)).padStart(6)} ms`;

const free = Bun.serve({ port: 0, fetch: () => new Response() });
const PORT = free.port;
free.stop();
const BRIDGE = `http://127.0.0.1:${PORT}`;
const PLUGIN = process.argv[2] ?? "pipecat";
const live = join(homedir(), ".config/yonder");
const config = join(homedir(), `.config/yonder-${PORT}`);
if (!existsSync(join(live, "plugins", PLUGIN, "voice.json"))) throw new Error(`Install the voice plugin ${PLUGIN} first: ${join(live, "plugins", PLUGIN)} has no voice.json.`);
mkdirSync(join(config, "plugins"), { recursive: true });
symlinkSync(join(live, ".env"), join(config, ".env"));
symlinkSync(join(live, "plugins", PLUGIN), join(config, "plugins", PLUGIN));
const bridge = Bun.spawn(["bun", join(import.meta.dir, "main.ts")], { env: { ...process.env, YONDER_PORT: String(PORT) }, stdout: "ignore", stderr: "inherit" });
const stop = () => {
  bridge.kill();
  rmSync(config, { recursive: true, force: true });
};
process.on("exit", stop);
for (let i = 0; i < 150 && !(await fetch(`${BRIDGE}/mcp`).then(() => true, () => false)); i++) await Bun.sleep(100);

// A long question with no full stop, as a user who thinks aloud. The news comes 2 s into it.
const QUESTION = "I want to know a few things about the work of today, so please tell me how many agents are running right now and which one of them started first and what that one does at the moment";
const NEWS =
  `[Yonder app] News while nobody spoke:\n- Agent 99 "Check" in Test: waits for the user's reply.\n` +
  `In one short sentence, only name the agent and say that it needs the user, for example "Agent 99 in Test needs your attention." Do NOT ask a question and give no details.`;
// The second turn ends the call: the bot says goodbye, sends hangup and stops (YONDER-1K).
const BYE = "Thanks, that is all. Please end the call now.";
const file = join(tmpdir(), "voice-plugin-check.wav");
const record = (text: string) => {
  Bun.spawnSync(["say", "-o", file, `--data-format=LEI16@${RATE}`, text]);
  const wav = readFileSync(file);
  return new Int16Array(wav.buffer.slice(wav.byteOffset + wav.indexOf("data") + 8, wav.byteOffset + wav.length));
};
const speech = record(QUESTION);
const bye = record(BYE);

const call = String(Date.now());
const ok = async (r: Response) => (r.ok ? r : Promise.reject(new Error((await r.text()) || `status ${r.status}`)));
await fetch(`${BRIDGE}/brain`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ call }) }).then(ok);
const plugins = (await fetch(`${BRIDGE}/token?check`).then((r) => r.json())).plugins ?? {};
if (!plugins[PLUGIN]) throw new Error(`The bridge does not offer the voice plugin ${PLUGIN}: ${JSON.stringify(plugins)}`);
const started = await fetch(`${BRIDGE}/voice?plugin=${PLUGIN}&call=${call}`, { method: "POST" });
if (!started.ok) throw new Error(`The plugin did not start: ${await started.text()}`);
console.log(`${at()}  ${plugins[PLUGIN]} runs`);

const heard: string[] = [];
const spoken: string[] = [];
let audio = 0;
let firstAudio = 0;
let playUntil = 0;
let failed = "";
let hungUp = 0;
const c = pluginCall({
  rate: RATE,
  send: (pcm) => fetch(`${BRIDGE}/voice?call=${call}`, { method: "POST", body: pcm }).then(ok),
  poll: (after) => fetch(`${BRIDGE}/voice?call=${call}&after=${after}`).then(ok).then((r) => r.json() as Promise<PluginEvent[]>),
  tell: (text) => void fetch(`${BRIDGE}/voice?call=${call}&note`, { method: "POST", body: text }).then(ok),
  end: () => void fetch(`${BRIDGE}/voice?call=${call}&end`, { method: "POST" }),
  play: (pcm) => {
    if (!firstAudio) firstAudio = performance.now();
    audio += pcm.byteLength;
    playUntil = Math.max(playUntil, performance.now()) + (pcm.byteLength / 48000) * 1000;
  },
  hush: () => (playUntil = 0),
  playing: () => performance.now() < playUntil,
  heard: (text) => (heard.push(text), console.log(`${at()}  HEARD: ${text}`)),
  spoke: (text) => (spoken.push(text), console.log(`${at()}  SPOKE: ${text}`)),
  note: (e) => e.type === "tool" && console.log(`${at()}  tool: ${e.text}`),
  log: (text) => console.log(`${at()}  ${text}`),
  app: (name) => console.log(`${at()}  app: ${name}`),
  hangUp: () => ((hungUp = performance.now()), console.log(`${at()}  hang up`)),
  fail: (message) => ((failed = message), console.log(`${at()}  FAIL: ${message}`)),
});

// The microphone, in real time: 1 s of silence, the question, then silence until the answer played.
const frames: Int16Array[] = Array.from({ length: 10 }, () => new Int16Array(FRAME));
for (let i = 0; i < speech.length; i += FRAME) frames.push(new Int16Array(speech.subarray(i, i + FRAME)));
let saidAt = 0;
let overUser = 0;
for (let i = 0; i < 600 && !failed; i++) {
  const f = frames[i] ?? new Int16Array(FRAME);
  c.frame(f);
  if (i === 30) c.tell(NEWS);
  if (i > 10 && !saidAt && audio) overUser = audio;
  if (i === frames.length - 1) {
    saidAt = performance.now();
    console.log(`${at()}  USER SAID: ${QUESTION}`);
  }
  // The answer and the news played, and 1 s of quiet came after them.
  if (audio && spoken.some((t) => /99/.test(t)) && performance.now() > playUntil + 1000) break;
  await Bun.sleep(100);
}

// The goodbye, then silence. The call must end with hangup and no error, also after the bot stopped: before the fix the
// next poll failed with "This call has ended.".
console.log(`${at()}  USER SAID: ${BYE}`);
const byeFrames: Int16Array[] = [];
for (let i = 0; i < bye.length; i += FRAME) byeFrames.push(new Int16Array(bye.subarray(i, i + FRAME)));
for (let i = 0; i < 300 && !failed && !(hungUp && performance.now() > hungUp + 3000); i++) {
  c.frame(byeFrames[i] ?? new Int16Array(FRAME));
  await Bun.sleep(100);
}
c.end();
await Bun.sleep(500);
// A late POST of sound after the end must not start a second bot.
const late = await fetch(`${BRIDGE}/voice?call=${call}`, { method: "POST", body: new Int16Array(1600) });
console.log(`${at()}  late sound: status ${late.status}`);

const wait = firstAudio && saidAt ? ((firstAudio - saidAt) / 1000).toFixed(2) : "none";
console.log(`\nfirst sound ${wait} s after the end of the question, ${(audio / 48000).toFixed(1)} s of sound`);
const news = spoken.findIndex((t) => /99/.test(t));
if (overUser) console.log("the bot spoke over the user");
if (news < 0) console.log("the bot never gave the news");
if (!hungUp) console.log("no hangup after the goodbye");
// The news comes after the answer to the question, not before it.
const pass = !failed && heard.some((t) => /agents/i.test(t)) && news > 0 && audio > 0 && !overUser && !!hungUp && late.status === 410;
console.log(pass ? "PASS" : "FAIL");
if (!pass) console.log(readFileSync(join(config, `${PLUGIN}.log`), "utf8").split("\n").slice(-60).join("\n"));
process.exit(pass ? 0 : 1);
