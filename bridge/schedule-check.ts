// The check of the module of schedules (bridge/schedule.ts) through its interface only: `bun bridge/schedule-check.ts`.
// A fake bridge stands in for main.ts, so it starts no agent, no bridge and no network, and it uses no credits.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { type Bridge, type Reminder, type Run, type Schedule, schedules, type Start } from "./schedule";

const assert = (ok: unknown, what: string) => {
  if (!ok) throw new Error(`FAIL: ${what}`);
  console.log(`ok: ${what}`);
};
const dir = mkdtempSync(join(tmpdir(), "yonder-schedule-"));
const state: { schedules: Schedule[]; reminders: Reminder[] } = { schedules: [], reminders: [] };
const agents: Run[] = [];
const starts: { o: Start; prompt?: string }[] = [];
const pushes: string[] = [];
let route: (req: Request, prefix: string) => Promise<Response> = async () => new Response("", { status: 500 });
let runEnded: (w: Run, status: string, failure: string, failed: boolean | undefined) => boolean = () => false;
const bridge: Bridge<Run> = {
  start: async (o, prompt) => {
    starts.push({ o, prompt });
    const w: Run = { id: `w${agents.length + 1}`, num: agents.length + 1, name: o.name ?? "", status: "running", result: "", unread: false, startedAt: Date.now(), schedule: o.schedule, closeWhenDone: o.closeWhenDone };
    agents.push(w);
    return w;
  },
  onRunEnd: (h) => (runEnded = h),
  route: (h) => (route = h),
  push: (title, text) => void pushes.push(`${title}: ${text}`),
  pushTo: async (title, text) => (pushes.push(`${title}: ${text}`), 1),
  state,
  save: () => {},
  runsLog: join(dir, "schedule-runs.jsonl"),
  agents: () => agents,
  brief: (w) => ({ num: w.num }),
  profile: () => undefined,
  cliName: (id) => id,
  runner: (s, cli, profile) => ({ cli: cli ?? s.cli, profile: profile ?? s.profile, newModel: false }),
  workspace: (ref) => () => ref,
  workspaceName: (key) => basename(key),
  address: () => undefined,
  env: process.env,
  norm: (t) => t.toLowerCase().replace(/[^a-z0-9]/g, ""),
  nameFrom: (t, most = 3) => t.trim().split(/\s+/).slice(0, most).join(" "),
  endOf: (r) => r.trim(),
};
const sched = schedules(bridge);
const settled = () => Bun.sleep(20);
const user = { caller: "" };

try {
  // A schedule fires at its time and starts a worker with its schedule, its owner and closeWhenDone.
  const daily = (await sched.schedule({ action: "save", name: "Daily check", workspace: dir, task: "Check the sales", every: 24 }, { caller: "", owner: "anna" })) as { id: string; next: number };
  assert(daily.next > Date.now() && !starts.length, "a new schedule starts one period after the save");
  state.schedules[0].next = Date.now() - 1;
  sched.check();
  await settled();
  assert(starts.length === 1 && starts[0].o.schedule === daily.id && starts[0].o.owner === "anna" && starts[0].o.closeWhenDone && starts[0].o.task === "Check the sales", "a schedule that is due starts a worker");
  assert(state.schedules[0].next > Date.now() + 23 * 3_600_000, "the next start counts from this start");
  // A running agent holds sleep off with caffeinate on a Mac, so the check runs with no running agent.
  agents[0].status = "done";
  sched.check();
  await settled();
  assert(starts.length === 1, "a schedule that is not due does not start again");
  agents[0].status = "running";

  // A run that ends: a failed turn continues with a retry, until the retries of the schedule are used.
  const run = agents[0];
  assert(runEnded(run, "failed", "The session stopped before the end of the task.", undefined) && run.tries === 1 && /not done yet: the session stopped/.test(run.queue![0]), "a failed run continues with a retry in its queue");
  run.queue = [];
  assert(runEnded(run, "done", "", true) && run.tries === 2, "a run that Clef judges not done uses the second retry");
  run.queue = [];
  assert(runEnded(run, "failed", "API Error: 500", undefined) && run.tries === 2 && !run.queue.length, "a run with no retry left goes bad, with no retry");
  const sleep = "API Error: Your computer went to sleep mid-response. The response above may be incomplete.";
  assert(runEnded(run, "failed", sleep, undefined) && run.tries === 2 && /slept during the run/.test(run.queue[0]), "a run cut by a sleep gets a free retry");
  run.queue = [];
  assert(!runEnded(run, "done", "", false), "a run that ended well is not bad");
  run.result = "Posted.";
  runEnded(run, "done", "", false);
  const log = readFileSync(bridge.runsLog, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert(log.length === 2 && log[1].schedule === daily.id && log[1].result === "Posted.", "a run that ended well goes into the log");
  const listed = ((await sched.schedule({ action: "list" }, user)) as { schedules: { id: string; ok: unknown[]; runs: unknown[] }[] }).schedules[0];
  assert(listed.ok.length === 2 && listed.runs.length === 1, "the list shows the runs and the runs that ended well");
  assert(!runEnded({ ...run, schedule: undefined }, "failed", "x", undefined), "an agent of no schedule is never bad here");
  run.status = "done";

  // A trigger from a web request: only the user turns it on, never in Bypass, and one agent runs at a time.
  const asAgent = await sched.schedule({ action: "save", name: "Fix errors", workspace: dir, task: "Fix the error", event: "a new error", webhook: true, paused: false }, { caller: "w9" }).then(() => "", (e) => (e as Error).message);
  assert(/Only the user can turn a schedule or a trigger on/.test(asAgent), "an agent cannot turn a trigger on");
  // The user approves each automation: a schedule with a timing that an agent saves stays off too.
  const timedByAgent = (await sched.schedule({ action: "save", name: "Agent run", workspace: dir, task: "Say hi", every: 24 }, { caller: "w9" })) as { id: string; paused?: boolean; note?: string };
  const timedOn = await sched.schedule({ action: "save", id: timedByAgent.id, paused: false }, { caller: "w9" }).then(() => "", (e) => (e as Error).message);
  assert(timedByAgent.paused === true && /Tell the user/.test(timedByAgent.note ?? "") && /Only the user/.test(timedOn), "a schedule that an agent saves stays off, and an agent cannot turn it on");
  const timedByUser = (await sched.schedule({ action: "save", id: timedByAgent.id, paused: false }, user)) as { paused?: boolean; note?: string };
  assert(!timedByUser.paused && !timedByUser.note, "the user turns it on");
  await sched.schedule({ action: "remove", id: timedByAgent.id }, user);
  const bypass = await sched.schedule({ action: "save", name: "Fix errors", workspace: dir, task: "Fix the error", event: "a new error", webhook: true, mode: "bypassPermissions" }, user).then(() => "", (e) => (e as Error).message);
  assert(/cannot run in Bypass/.test(bypass), "a trigger refuses Bypass");
  const trigger = (await sched.schedule({ action: "save", name: "Fix errors", workspace: dir, task: "Fix the error", event: "a new error", webhook: true }, user)) as { hook: string; mode: string; when: string };
  assert(/^[0-9a-f]{32}$/.test(trigger.hook) && trigger.mode === "auto" && trigger.when === "Webhook", "a trigger has a hook and runs in Auto");
  const hook = (key: string, init?: RequestInit) => route(new Request(`http://127.0.0.1/hook/${key}`, init), "/hook/");
  assert((await hook("0".repeat(32), { method: "POST" })).status === 404 && (await hook(trigger.hook)).status === 405, "a wrong hook is a 404, and a GET is a 405");
  const fired = await hook(trigger.hook, { method: "POST", body: '{"title":"TypeError"}' });
  await settled();
  assert(fired.status === 202 && (await fired.text()) === "Started." && starts.length === 2 && starts[1].o.mode === "auto" && /<event-\w+>\n\{"title":"TypeError"\}/.test(starts[1].prompt ?? ""), "a web request starts a worker, with the body as data");
  const queued = await hook(trigger.hook, { method: "POST", body: "{}" });
  assert(queued.status === 202 && (await queued.text()) === "Agent 2 gets it when its turn ends." && starts.length === 2 && agents[1].queue?.length === 1, "a request while the agent runs waits in its queue");

  // A reminder that is due goes to the phones as a push, and leaves the list.
  await sched.remind({ action: "save", text: "Call Anna", minutes: 1 }, "anna");
  state.reminders[0].at = Date.now() - 1;
  agents[1].status = "done";
  sched.check();
  await settled();
  assert(pushes.includes("Reminder: Call Anna") && !state.reminders.length, "a reminder that is due goes as a push");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
