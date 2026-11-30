// The demo (docs/wiki/mac-app.md, "The demo"): sample tasks for a phone with no computer, and for a computer with no
// task and no agent that is ready, so a new user does not start on an empty list. The samples are data of the screen.
// They never go into the list of the agents of the app or to the bridge: the list shows them in place of its rows, and
// each of their chats gets its turns from `demoFetch`. A message to a sample fails with `NO_AGENT`.
import type { Worker } from "./bridge";

export const NO_AGENT = "Connect an agent first.";
export const isDemo = (id: string) => id.startsWith("demo-");

type Sample = { name: string; project: string; status: Worker["status"]; minutes: number; task: string; activity?: string; steps: string[]; result?: string };
const SAMPLES: Sample[] = [
  { name: "Landing hero", project: "landing", status: "running", minutes: 1, task: "Make the hero say Talk to your agents", activity: "Edit src/Hero.jsx", steps: ["Read src/Hero.jsx", "Edit src/Hero.jsx"] },
  { name: "Morning brief", project: "news", status: "running", minutes: 2, task: "Write the morning brief", activity: "WebSearch AI agents news", steps: ["WebSearch AI agents news"] },
  {
    name: "App Store release", project: "weather", status: "waiting", minutes: 4, task: "Get version 1.4 ready for the App Store", steps: ["Bash xcodebuild archive", "Read fastlane/metadata/release_notes.txt"],
    result: "Version 1.4 is ready: the widget shows the rain of the next hour, and the build passes. Do I send it to review?",
  },
  { name: "October invoice", project: "time", status: "done", minutes: 180, task: "Send the October invoice", steps: ["Bash invoice total --month october", "Bash invoice send 2026-031"], result: "I sent invoice 2026-031 to Acme for $4,200." },
  { name: "Nightly backup", project: "ops", status: "failed", minutes: 1500, task: "Check the nightly backup", steps: ["Bash ssh backup df -h"], result: "The backup stopped: the disk of the server is full." },
];

// The times count back from the load of the app, so the rows show "1m" and "3h" as real rows do.
const at = Date.now();
export const DEMO: Worker[] = SAMPLES.map((s, i) => ({
  id: `demo-${i + 1}`,
  num: i + 1,
  sessionId: "",
  name: s.name,
  project: s.project,
  path: `demo/${s.project}`,
  task: s.task,
  status: s.status,
  activity: s.activity ?? "",
  result: s.result ?? "",
  unread: s.status === "done",
  attention: s.status === "waiting",
  startedAt: at - s.minutes * 60_000,
  createdAt: at - s.minutes * 60_000,
  updatedAt: at - s.minutes * 60_000,
}));

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
// The bridge of a sample: its chat and its summary. Each other path has no data, as on a bridge that does not know it.
export const demoFetch = async (input: RequestInfo | URL): Promise<Response> => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, "http://demo");
  const s = SAMPLES[Number(url.searchParams.get("worker")?.slice(5)) - 1];
  if (url.pathname === "/conversation" && s)
    return json([{ who: "user", text: s.task }, ...s.steps.map((text) => ({ who: "tool", text })), ...(s.result ? [{ who: "assistant", text: s.result }] : [])]);
  if (url.pathname === "/summary" && s) return json({ summary: s.result ? `- ${s.result}` : "" });
  if (url.pathname === "/commands" || url.pathname === "/subagents") return json([]);
  return json({}, 404);
};
