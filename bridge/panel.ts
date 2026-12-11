// A panel of Claude Code in the app, such as /mcp. Claude Code draws a panel on the screen of its session, and it has no
// other door to the live state behind it. So the bridge opens the session in a terminal that nobody sees, types the
// command, reads the screen of the panel as lines, and sends the keys of the app back. docs/wiki/workers.md (Panels).
import { Terminal } from "@xterm/headless";

export type PanelLine = { text: string; on?: boolean };
export type PanelHint = { label: string; keys: string };
export type PanelView = { open: boolean; lines: PanelLine[]; hints: PanelHint[]; input?: boolean };

const CLOSED: PanelView = { open: false, lines: [], hints: [] };
const COLS = 100; // The width of the screen of a panel.
const ESC = "\x1b";
const UP = "\x1b[A";
const DOWN = "\x1b[B";
// A rule from the first column: over and under the prompt box (─), and over a panel (▔).
const RULE = /^[─▔]{20}/;
const MARK = /^(\s*)❯\s/;
// findLastIndex, which the library of this TypeScript does not have.
const last = <T>(list: T[], is: (x: T) => unknown) => {
  for (let i = list.length - 1; i >= 0; i--) if (is(list[i])) return i;
  return -1;
};

// What the screen shows: the prompt box, a panel in its place, or neither yet.
type State = "box" | "panel" | "none";
function stateOf(rows: string[]): State {
  // The prompt box is a line that starts with ❯ under a rule. The lines of a panel start with spaces.
  if (rows.some((l, i) => l.startsWith("❯") && RULE.test(rows[i - 1] ?? ""))) return "box";
  const top = last(rows, (l) => RULE.test(l));
  return top >= 0 && rows.slice(top + 1).some((l) => l.trim()) ? "panel" : "none";
}

const KEYS: Record<string, string> = { enter: "\r", esc: ESC, space: " ", tab: "\t", "shift+tab": "\x1b[Z", "↑": UP, "↓": DOWN, "←": "\x1b[D", "→": "\x1b[C" };
const keyOf = (name: string) => {
  const k = name.toLowerCase();
  const ctrl = k.match(/^ctrl\+([a-z])$/)?.[1];
  return KEYS[k] ?? (ctrl ? String.fromCharCode(ctrl.charCodeAt(0) - 96) : name.length === 1 ? name : undefined);
};
// The last line of a panel names its keys: "↑/↓ to navigate · Enter to view · Esc to close". Each key becomes a button.
// A pair of arrows becomes two buttons with the arrow as the label. A key that has no code here gets no button.
function hintsOf(line: string): PanelHint[] | undefined {
  const parts = line.trim().split(" · ").map((p) => p.match(/^(\S+) to (.+)$/));
  if (!parts.every(Boolean)) return undefined;
  return parts.flatMap((p) => {
    const [, key, what] = p!;
    const pair = key.split("/");
    if (pair.length === 2 && pair.every((k) => KEYS[k])) return pair.map((k) => ({ label: k, keys: KEYS[k] }));
    const keys = keyOf(key);
    // One arrow is its own label, as in a pair: "↓ to navigate" is the button ↓.
    return keys ? [{ label: /^[↑↓←→]$/.test(key) ? key : what[0].toUpperCase() + what.slice(1), keys }] : [];
  });
}

// The panel on a screen, from its rows: the lines under the last rule, the line with ❯ as the chosen one, and the keys.
export function read(rows: string[]): PanelView {
  rows = rows.map((l) => l.trimEnd());
  if (stateOf(rows) !== "panel") return CLOSED;
  const under = rows.slice(last(rows, (l) => RULE.test(l)) + 1);
  // A box for text, or a request to type or paste, also in the line of the keys: the app then shows a field.
  const input = under.some((l) => /^\s*[╭│]|\bpaste\b|Type to /i.test(l));
  // The frame of a box goes, because the app has its own field. The text in the box stays, as a line.
  const framed = under.filter((l) => !/^\s*[╭╰][─╮╯]*$/.test(l)).map((l) => l.replace(/^(\s*)│\s?(.*?)\s*│?$/, "$1$2")).filter((l) => l.trim());
  // A long address, such as the sign-in page of /mcp › Authenticate, wraps over full rows of the screen. Its parts have
  // no space, so they join into one line again, and a tap opens the whole address.
  const body: string[] = [];
  for (let i = 0, wraps = false; i < framed.length; i++) {
    if (wraps && /^\S+$/.test(framed[i].trim())) body[body.length - 1] += framed[i].trim();
    else body.push(framed[i]);
    wraps = framed[i].length >= COLS - 4 && /^\s*https?:\/\/\S+$/.test(body.at(-1)!);
  }
  const hints = hintsOf(body.at(-1)!);
  if (hints) body.pop();
  return {
    open: true,
    lines: body.map((l) => (MARK.test(l) ? { text: l.replace(MARK, "").trim(), on: true } : { text: l.trim() })),
    // A panel that names no key still closes with Esc.
    hints: hints ?? [{ label: "Close", keys: ESC }],
    ...(input && { input }),
  };
}

// `command` is the slash command that waits for the prompt box.
type Live = { proc: Bun.Subprocess; term: Terminal; idle?: Timer; queue: Promise<unknown>; command?: string };
const lives = new Map<string, Live>();
// A panel with no request for a minute closes: the app asks every 2 seconds while it shows one.
const IDLE = 60_000;

// The screen now. xterm parses in the background, and an empty write ends after the bytes before it.
async function rowsOf(term: Terminal) {
  await new Promise<void>((done) => term.write("", done));
  return Array.from({ length: term.rows }, (_, i) => term.buffer.active.getLine(i)?.translateToString(true).trimEnd() ?? "");
}
// True when the rows of a screen show the prompt box.
export const promptBox = (rows: string[]) => stateOf(rows.map((l) => l.trimEnd())) === "box";
// A screen for the bytes of a terminal that is not a panel: typeIn in main.ts types a message into a session, and it
// waits for the prompt box as this file knows it.
export function watchScreen(cols: number, rows: number) {
  const term = new Terminal({ cols, rows, scrollback: 0, allowProposedApi: true });
  return { write: (bytes: Uint8Array) => term.write(bytes), box: async () => promptBox(await rowsOf(term)), end: () => term.dispose() };
}
async function snap(live: Live) {
  const rows = await rowsOf(live.term);
  const view = read(rows);
  return { state: stateOf(rows), view, key: JSON.stringify(view) };
}
// The screen after its panel stops to change: two reads with the same panel, 150 ms apart, and 3 seconds at most. The
// rest of the screen does not count, because a running agent draws there all the time.
async function stable(live: Live) {
  let last = await snap(live);
  for (const end = Date.now() + 3000; Date.now() < end; ) {
    await Bun.sleep(150);
    const now = await snap(live);
    if (now.key === last.key && now.state === last.state) return now;
    last = now;
  }
  return last;
}
// Sends keys, and waits until the panel changes, 2 seconds at most. `changed` false: the keys did nothing.
async function press(live: Live, keys: string) {
  const before = await stable(live);
  live.proc.terminal!.write(keys);
  for (const end = Date.now() + 2000; Date.now() < end; await Bun.sleep(40)) {
    const now = await snap(live);
    if (now.key !== before.key || now.state !== before.state) return { ...(await stable(live)), changed: true };
  }
  return { ...before, changed: false };
}
// One step of the choice, Up or Down, with no wait for a calm panel: it ends at the first screen with the choice on
// another line. A tap on a line that is 20 lines away then takes one second, not seven.
async function nudge(live: Live, key: string) {
  const before = await snap(live);
  live.proc.terminal!.write(key);
  for (const end = Date.now() + 1000; Date.now() < end; await Bun.sleep(20)) {
    const now = await snap(live);
    // A screen in the middle of a draw can have no chosen line.
    if (now.key !== before.key && (!now.view.open || now.view.lines.some((l) => l.on))) return { ...now, changed: true };
  }
  return { ...before, changed: false };
}
function end(id: string) {
  const live = lives.get(id);
  if (!live) return;
  clearTimeout(live.idle);
  live.proc.kill();
  live.term.dispose();
  lives.delete(id);
}
// Claude Code takes a larger piece as pasted text (typeIn in main.ts), so the text goes 4 characters at a time.
async function type(live: Live, text: string) {
  for (let i = 0; i < text.length; i += 4) {
    live.proc.terminal!.write(text.slice(i, i + 4));
    await Bun.sleep(4);
  }
}
// Each step of one panel runs after the step before it, so two taps do not mix their keys.
function step<T>(id: string, run: (live: Live) => Promise<T>, none: T): Promise<T> {
  const live = lives.get(id);
  if (!live) return Promise.resolve(none);
  clearTimeout(live.idle);
  live.idle = setTimeout(() => void closePanel(id), IDLE);
  const next = live.queue.then(() => (lives.get(id) === live ? run(live) : none));
  live.queue = next.catch(() => {});
  return next;
}
// Types the command when the prompt box shows, one time, and gives the view for the app. A session that opens with
// another panel first, such as a question of Claude Code at a resume, gets the command after the user answered it.
// A screen with the prompt box and no command to type has no panel, so the terminal ends.
async function done(id: string, live: Live) {
  let now = await stable(live);
  if (now.state === "box" && live.command) {
    const command = live.command;
    live.command = undefined;
    await Bun.sleep(300);
    // The space closes the menu of the commands, so Enter runs this command and not the first of the menu.
    await type(live, `${command} `);
    await Bun.sleep(300);
    live.proc.terminal!.write("\r");
    // No panel after 5 seconds: the command answered as text.
    for (const end = Date.now() + 5000; (await snap(live)).state !== "panel" && Date.now() < end; ) await Bun.sleep(100);
    now = await stable(live);
  }
  if (!now.view.open) end(id);
  return now.view;
}

// Opens the session with `argv` (claude attach, or claude --resume) and runs the slash command `command` in it. The
// answer has `open` false when the command showed no panel: its output is then in the conversation, as text.
// A session that shows something other than its prompt box, such as a panel that stayed open, gives that view.
export async function openPanel(id: string, argv: string[], cwd: string, env: Record<string, string>, command: string): Promise<PanelView> {
  await closePanel(id);
  const term = new Terminal({ cols: COLS, rows: 50, scrollback: 0, allowProposedApi: true });
  const proc = Bun.spawn(argv, { cwd, env: { ...env, TERM: "xterm-256color" }, terminal: { cols: COLS, rows: 50, data: (_t, d) => term.write(d) } });
  const live: Live = { proc, term, queue: Promise.resolve(), command };
  lives.set(id, live);
  return step(id, async () => {
    let now = await snap(live);
    for (const end = Date.now() + 20_000; now.state === "none" && Date.now() < end; now = await snap(live)) await Bun.sleep(100);
    if (now.state === "none") {
      end(id);
      throw new Error("The session did not show its prompt.");
    }
    return done(id, live);
  }, CLOSED);
}

// Sends keys, typed text, or a tap on line `pick` to the open panel, and gives the new view. Nothing goes to a session
// that shows its prompt box: there Esc stops the turn of the agent, and text becomes a message.
export function panelStep(id: string, action: { keys?: string; text?: string; pick?: { i: number; text: string } }): Promise<PanelView> {
  return step(id, async (live) => {
    let { view } = await stable(live);
    if (!view.open) return done(id, live);
    if (action.pick) {
      // Claude Code has no key for "go to this line". So the choice moves one line at a time until it is on the line
      // of the tap, then Enter. It stops with no Enter when it passes the line or cannot move: a title, not a choice.
      const { i, text } = action.pick;
      const at = (v: PanelView) => (v.lines[i]?.text === text ? i : v.lines.findIndex((l) => l.text === text));
      for (let n = 0; n < 80; n++) {
        const [on, to] = [last(view.lines, (l) => l.on), at(view)];
        if (on < 0 || to < 0) return view;
        if (on === to) return await press(live, "\r"), done(id, live);
        const moved = await nudge(live, to > on ? DOWN : UP);
        const now = last(moved.view.lines, (l) => l.on);
        // The choice did not move, such as onto a line that keeps its own mark: the line is no choice of this list.
        if (!moved.changed || !moved.view.open || now === on || (to > on ? now > at(moved.view) : now < at(moved.view))) return done(id, live);
        view = moved.view;
      }
      return view;
    }
    // Only text with no control code, and only a key that the panel names: no request can send Esc to the prompt box.
    if (action.text) await type(live, action.text.replace(/[\x00-\x1f\x7f]/g, ""));
    else if (action.keys && view.hints.some((h) => h.keys === action.keys)) await press(live, action.keys);
    return done(id, live);
  }, CLOSED);
}

// Closes the panel with Esc, one level at a time, and ends the terminal. An Esc goes only while a panel shows, and the
// next one only after the panel changed: an Esc at the prompt box stops the turn of the agent.
export async function closePanel(id: string) {
  await step(id, async (live) => {
    for (let n = 0, now = await stable(live); n < 8 && now.state === "panel"; n++) {
      const next = await press(live, ESC);
      if (!next.changed) break;
      now = next;
    }
    end(id);
  }, undefined).catch(() => end(id));
}
// Closes each open panel, before the bridge stops: else the panel stays open on the screen of its session.
export const closePanels = () => Promise.all([...lives.keys()].map(closePanel));

// A check of the whole path with a real session and no bridge: bun bridge/panel.ts <session> [/command]. It opens the
// panel, taps its first line, goes back, and closes. The session keeps running.
if (import.meta.main) {
  const [session, command = "/mcp"] = process.argv.slice(2);
  const show = (name: string, v: PanelView) => console.log(`--- ${name}\n${JSON.stringify(v, null, 1)}`);
  const first = await openPanel("check", ["claude", "attach", session], process.cwd(), process.env as Record<string, string>, command);
  show("open", first);
  const to = first.lines.findIndex((l, i) => i > 1 && !l.on && /^[✔⚠✘◯]/.test(l.text));
  if (to >= 0) show(`pick ${first.lines[to].text}`, await panelStep("check", { pick: { i: to, text: first.lines[to].text } }));
  show("esc", await panelStep("check", { keys: ESC }));
  await closePanel("check");
  console.log("closed:", !lives.size);
  process.exit(0);
}
