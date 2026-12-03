// The made-up data of the playground (docs/wiki/playground.md): one sample of each state that a screen or a theme must
// draw. The types are those of the app, so a new field of an agent or a CLI shows here as a type error. Change this
// file to change what the demo shows, in onboarding and in the theme preview.
import type { Cli, Clis, Project, Site, Worker } from "../bridge";
import type { Schedule } from "../Schedules";
import type { Market } from "../look";
import { THEMES } from "../../themes";
import { BUILTIN } from "../sounds";
import { BUILTIN as ORBS } from "../orbs";

// One turn of a chat, as /conversation gives it (Turn in src/App.tsx).
export type PlayTurn = {
  who: "user" | "assistant" | "tool" | "thinking";
  text: string;
  diff?: { old: number; new: number; lines: string[] }[];
  media?: { src: string; kind: "image" | "video" | "audio" | "pdf" | "page" }[];
  out?: string[];
  running?: true;
};
// An agent with its chat. `live`: the steps that it adds while the demo is open, one every few seconds.
// `subagents`: the sub-agents that it started with the Agent tool, with their own chats.
export type PlayAgent = Partial<Worker> & Pick<Worker, "num" | "name" | "project" | "status" | "task"> & {
  minutes: number;
  turns: PlayTurn[];
  live?: PlayTurn[];
  subagents?: (Pick<Worker, "name" | "status"> & { agent: string; model: string; minutes: number; turns: PlayTurn[] })[];
};

const ws = (name: string, starred = true): Project => ({ id: name, name, path: `~/Sites/${name}`, starred, folder: `~/Sites/${name}` });
export const PROJECTS: Project[] = [ws("storefront"), ws("yonder"), ws("billing"), ws("weather"), ws("maps", false), ws("ops", false)];

const tool = (text: string, out?: string[]): PlayTurn => ({ who: "tool", text, ...(out && { out }) });
const user = (text: string): PlayTurn => ({ who: "user", text });
const say = (text: string): PlayTurn => ({ who: "assistant", text });
const edit = (file: string, at: number, lines: string[]): PlayTurn => ({ who: "tool", text: `Edit ${file}`, diff: [{ old: at, new: at, lines }] });

export const AGENTS: PlayAgent[] = [
  {
    num: 14, name: "Port the product page", project: "storefront", status: "running", minutes: 9, task: "Port the product page to server components",
    model: "claude-opus-5-5", effort: "max", mode: "bypassPermissions", context: { used: 182_000, window: 1_000_000 }, activity: "Write components/pdp/Gallery.tsx", avatar: { shape: "cloud", color: "#ff6700" },
    site: { label: "storefront", port: 3000, title: "Storefront — product page" },
    turns: [
      user("Port the product page to server components. Keep the size picker and the cart as they are."),
      tool("Read app/(shop)/t/[slug]/page.tsx"),
      tool('Grep "use client" components/pdp', ["components/pdp/Gallery.tsx", "components/pdp/SizePicker.tsx", "components/pdp/Reviews.tsx"]),
      say("The page has 23 client components, and 17 of them only show data. I split the work in three, so it goes in parallel:\n\n1. An audit of the page now, as the baseline.\n2. The port of the size picker, which keeps its state on the client.\n3. Tests of the cart, so nothing in checkout breaks."),
      tool("Agent Audit the product page"),
      tool("Agent Port the size picker"),
      tool("Agent Test the add to cart flow"),
      edit("app/(shop)/t/[slug]/page.tsx", 1, ["-'use client'", "+import { getProduct } from '@/lib/catalog'", " ", "-export default function ProductPage({ params }) {", "+export default async function ProductPage({ params }) {"]),
    ],
    live: [tool("Write components/pdp/Gallery.tsx"), tool("Bash bun run typecheck", ["✓ No errors"]), tool("Bash bun run build", ["✓ Compiled in 4.1s"]), say("The build passes. The JavaScript of the page is 212 KB now. It was 486 KB. I wait for the tests of 14C.")],
    subagents: [
      { name: "Audit the product page", agent: "Explore", model: "claude-haiku-5-5", status: "done", minutes: 7, turns: [user("Measure the product page before the port."), tool("Bash bunx lighthouse http://localhost:3000/t/runner --preset=perf"), say("Performance is 61 on mobile, and the LCP is 3.8 s. The page loads 486 KB of JavaScript.")] },
      { name: "Port the size picker", agent: "general-purpose", model: "claude-opus-5-5", status: "running", minutes: 4, turns: [user("Make the size picker a client island in the new server page."), tool("Read components/pdp/SizePicker.tsx"), tool("Write components/pdp/SizePicker.client.tsx")] },
      { name: "Test the add to cart flow", agent: "general-purpose", model: "claude-sonnet-5-5", status: "running", minutes: 4, turns: [user("Write tests for add to cart: a size, a sold-out size and the member price."), tool("Write e2e/cart.spec.ts")] },
    ],
  },
  {
    num: 13, name: "Cut the LCP of the home page", project: "storefront", status: "waiting", minutes: 6, task: "Make the home page fast on phones", attention: true,
    model: "claude-opus-5-5", effort: "high", context: { used: 96_000, window: 1_000_000 }, next: "Pick autoplay or poster",
    summary: "- The hero video blocked the first paint of the home page.\n- A poster frame takes the LCP from 4.1 s to 1.3 s.\n- Keep the autoplay on phones, or show the poster?",
    turns: [
      user("The home page is slow on phones. Find out why, and fix it."),
      tool("Bash bunx lighthouse https://localhost:3000 --form-factor=mobile"),
      edit("components/home/HeroVideo.tsx", 28, [" <video", "-  autoPlay muted loop playsInline", "+  muted loop playsInline preload=\"none\"", "+  poster=\"/img/hero-poster.avif\""]),
      say("The hero video was 9.4 MB, and the browser waited for it before the first paint. With a poster frame, the LCP goes from 4.1 s to 1.3 s.\n\nOne decision for you: do I start the video after the page loads, or show only the poster on phones?"),
    ],
  },
  {
    num: 12, name: "Fix the cart badge on Safari", project: "storefront", status: "done", minutes: 21, task: "The cart badge shows 0 on Safari after a reload", unread: true, closable: true,
    cli: "codex", model: "gpt-5.4", effort: "high", context: { used: 41_000, window: 400_000 }, next: "Merge the PR",
    summary: "- Safari read the count before the cookie was set.\n- The badge reads the cookie after the page loads now.\n- PR #4821 is open, and all checks pass.",
    turns: [
      user("The cart badge shows 0 on Safari after a reload. Fix it and open a PR."),
      tool("Read lib/cart/useCartCount.ts"),
      edit("lib/cart/useCartCount.ts", 9, ['-  const [count, setCount] = useState(readCookie("cart_count") ?? 0)', "+  const [count, setCount] = useState<number | null>(null)", '+  useEffect(() => setCount(Number(readCookie("cart_count") ?? 0)), [])']),
      tool("Bash gh pr create --fill", ["https://github.com/example/storefront/pull/4821"]),
      say("Fixed. On Safari, the badge read the cookie during the server render, before the cookie was there. I opened PR #4821, and the 212 checks pass."),
    ],
  },
  {
    num: 11, name: "Add Apple Pay to checkout", project: "storefront", status: "done", minutes: 300, task: "Add Apple Pay to the express checkout", saved: true,
    model: "claude-opus-5-5", effort: "high", context: { used: 134_000, window: 1_000_000 }, next: "Test it later",
    summary: "- Apple Pay shows in the express checkout.\n- It shows only on devices that support it.\n- Tested in the test mode of the payments.",
    turns: [user("Add Apple Pay to the express checkout."), tool("Write app/checkout/ApplePayButton.tsx"), tool("Bash bun test checkout", ["64 pass", "0 fail"]), say("Done. Apple Pay shows in the express checkout on devices that support it. All 64 checkout tests pass.")],
  },
  {
    num: 9, name: "Try a new mega menu", project: "storefront", status: "closed", minutes: 2880, task: "Try a mega menu behind a feature flag", closedBy: "you",
    model: "claude-fable-5-2", effort: "high",
    turns: [user("Try a mega menu with a picture for each category, behind a feature flag."), tool("Write components/nav/MegaMenu.tsx"), say("The mega menu is behind the `mega_menu` flag.")],
  },
  {
    num: 4, name: "Add an interactive demo", project: "yonder", status: "running", minutes: 3, task: "Make a demo of the app that people can click around in",
    model: "claude-opus-5-5", effort: "xhigh", mode: "acceptEdits", context: { used: 64_000, window: 1_000_000 }, activity: "Write src/playground/data.ts", monitoring: "also",
    queue: ["Also add a Leave button"],
    turns: [user("Make a demo of the app for the landing page, so people can click around."), tool("Read src/App.tsx"), say("I read the window and the styles. Now I write the data of the demo."), tool("Write src/playground/data.ts")],
    live: [tool("Bash bun run check", ["✓ No errors"]), say("The check passes. Now I take the pictures of each tab.")],
  },
  {
    num: 5, name: "Draw a hero image", project: "yonder", status: "waiting", minutes: 3, task: "Draw a hero image for the landing page", attention: true, startedBy: 4,
    model: "claude-sonnet-5-5", effort: "medium", context: { used: 23_000, window: 1_000_000 }, next: "Pick a hero image",
    summary: "- A first draft of the hero image.\n- Warmer, or more people?",
    turns: [user("Draw a hero image for the landing page. Someone looks out over yonder."), tool("Bash vsb run image/nano-banana --aspect_ratio 16:9"), say("Here is a first draft. Do you want it warmer, or with more people in it?")],
  },
  {
    num: 3, name: "Pick the iPhone frame", project: "yonder", status: "waiting", minutes: 6, task: "Show the demo in an iPhone too", attention: true, startedBy: 4,
    model: "claude-opus-5-5", effort: "high", context: { used: 41_000, window: 1_000_000 }, next: "Pick a frame",
    turns: [user("Show the demo in an iPhone too."), tool("Read src/styles.css"), say("Which frame do you want?\n\n1. A plain rounded rectangle.\n2. An iPhone with the Dynamic Island.")],
    subagents: [
      { name: "Find iPhone frames", agent: "Explore", model: "claude-haiku-5-5", status: "done", minutes: 5, turns: [user("Find the iPhone frames that the landing page can use."), tool('Grep "iphone" src'), say("Two frames fit, both in `src/styles.css`.")] },
      { name: "Measure the Dynamic Island", agent: "general-purpose", model: "claude-opus-5-5", status: "done", minutes: 4, turns: [user("Find the size of the Dynamic Island."), tool("WebSearch iPhone 17 Dynamic Island size in points"), say("It is 126 by 37 points, 11 points from the top.")] },
    ],
  },
  {
    num: 2, name: "Do not start a call at launch", project: "yonder", status: "done", minutes: 60, task: "Do not start a call when the app opens", unread: true,
    model: "claude-opus-5-5", effort: "high", context: { used: 127_000, window: 1_000_000 }, next: "Test on the phone",
    summary: "- No call when the app opens.\n- Right ⌘ starts each call now.\n- The check passes.",
    turns: [user("Do not start a call when the app opens."), edit("src/App.tsx", 212, [" useEffect(() => {", "-  toggleCall();", "+  // The user starts the call with right ⌘.", " }, []);"]), tool("Bash bun run check"), say("Done. The app opens without a call now. Tap right ⌘ to start one.")],
  },
  {
    num: 8, name: "Check email forwarding", project: "yonder", status: "done", minutes: 70, task: "Which inbox gets the mail to hello@yonder.so?", unread: true, attention: true, answered: true,
    model: "claude-haiku-5-5", effort: "low", context: { used: 19_000, window: 200_000 }, next: "Read the answer",
    summary: "- Mail to hello@yonder.so goes to the main inbox.\n- The rule is on, and the address is verified.",
    turns: [user("Which inbox gets the mail to hello@yonder.so?"), tool("Bash cf email rules yonder.so"), say("It goes to your main inbox. The rule is on, and the address is verified.")],
  },
  {
    num: 7, name: "Try a new tray icon", project: "yonder", status: "closed", minutes: 300, task: "Try a smaller menu bar icon", closedBy: "voice",
    turns: [user("Try a smaller menu bar icon."), say("I made the icon 2 px smaller. You closed this agent before the change was kept.")],
  },
  {
    num: 21, name: "Fix the failing test", project: "billing", status: "done", minutes: 6, task: "Fix the failing test in billing", unread: true,
    model: "claude-sonnet-5-5", effort: "medium", context: { used: 88_000, window: 1_000_000 }, next: "Push it", compacting: undefined,
    summary: "- The total was off by a cent.\n- Fixed the rounding of each line item.\n- All 84 tests pass.",
    turns: [user("Fix the failing test in billing."), tool("Bash bun test", ["83 pass", "1 fail"]), edit("src/invoice.ts", 41, [" const subtotal = items", "-  .map((i) => Math.round(i.price * i.qty))", "+  .map((i) => i.price * i.qty)", "   .reduce((a, b) => a + b, 0);"]), say("Fixed. `subtotal` rounded each line item before the sum. All 84 tests pass now.")],
  },
  {
    num: 22, name: "Add a CSV export", project: "billing", status: "running", minutes: 25, task: "Add a CSV export of the invoices of one month", startedBy: 4,
    model: "claude-opus-5-5", effort: "high", mode: "auto", context: { used: 742_000, window: 1_000_000 }, activity: "Compacting", compacting: Date.now() - 20_000,
    turns: [user("Add a CSV export of the invoices of one month."), tool("Read src/routes/invoices.ts"), say("I add `GET /invoices.csv?month=2026-10`. It uses the same query as the list."), tool("Write src/routes/export.ts")],
  },
  {
    num: 23, name: "Upgrade the SDK", project: "billing", status: "failed", minutes: 180, task: "Upgrade the payments SDK to the latest version",
    profile: "Work", model: "claude-opus-5-5", effort: "high", context: { used: 96_000, window: 1_000_000 }, next: "Fix the SDK types",
    summary: "- The new version broke 12 tests.\n- I put the old version back.\n- Move to the new version?",
    turns: [user("Upgrade the payments SDK to the latest version."), tool("Bash bun add payments@latest"), tool("Bash bun test", ["72 pass", "12 fail"]), say("The upgrade breaks 12 tests. I put the old version back.")],
  },
  {
    num: 31, name: "Rain in the widget", project: "weather", status: "running", minutes: 2, task: "Show the rain of the next hour in the widget",
    cli: "grok", model: "grok-4", context: { used: 30_000, window: 256_000 }, activity: "Bash xcrun simctl launch booted so.weather",
    turns: [user("Show the rain of the next hour in the widget."), tool("Read Widget/RainView.swift"), tool("Bash xcrun simctl launch booted so.weather")],
  },
  {
    num: 32, name: "App Store release", project: "weather", status: "waiting", minutes: 4, task: "Get version 1.4 ready for the App Store", attention: true,
    model: "claude-opus-5-5", effort: "high", context: { used: 51_000, window: 1_000_000 }, next: "Ship version 1.4?",
    turns: [user("Get version 1.4 ready for the App Store."), tool("Bash xcodebuild archive -scheme Weather"), say("Version 1.4 is ready: the widget shows the rain of the next hour. Do I send it to review?")],
  },
  {
    num: 41, name: "Move the map to MapLibre", project: "maps", status: "running", minutes: 11, task: "Move the map of the search page to MapLibre",
    cli: "cursor", model: "composer-2", context: { used: 147_000, window: 200_000 }, activity: "Write src/search/map/Clusters.ts",
    turns: [user("Move the map of the search page to MapLibre. The price pins must look the same."), say("I keep the same `MapAdapter`, so only the adapter moves."), tool("Write src/search/map/MapLibreAdapter.ts")],
  },
  {
    num: 51, name: "Nightly backup", project: "ops", status: "failed", minutes: 1500, task: "Check the nightly backup", schedule: "play-backup",
    model: "claude-haiku-5-5", effort: "low", next: "Free space on the server",
    summary: "- The backup stopped: the disk of the server is full.\n- Free space on the server, then run it again.",
    turns: [user("Check the nightly backup."), tool("Bash ssh backup df -h", ["/dev/sda1  500G  500G  0  100% /"]), say("The backup stopped: the disk of the server is full.")],
  },
];

// The CLIs of the Profiles section, each with its usage, and two profiles of the user.
const claudeModes = [{ mode: "bypassPermissions", name: "Bypass permissions" }, { mode: "auto", name: "Auto mode" }, { mode: "acceptEdits", name: "Accept edits" }, { mode: "plan", name: "Plan mode" }];
const limit = (name: string, percent: number, hours: number) => ({ name, percent, resets_at: new Date(Date.now() + hours * 3_600_000).toISOString() });
const claude: Cli = {
  id: "claude", name: "Claude Code", version: "2.4.1", account: "Max plan", on: true, models: ["opus", "fable", "sonnet", "haiku"], efforts: ["low", "medium", "high", "xhigh", "max"],
  modes: claudeModes, model: "opus", effort: "", mode: "bypassPermissions", mcp: true, autoUpdate: true, week: 87, session: 41,
  usage: [limit("Current session", 41, 3), limit("Week, all models", 87, 30), limit("Week, Opus", 64, 30)],
};
export const CLIS: Clis = {
  cli: "claude",
  clis: [
    claude,
    { id: "codex", name: "Codex", version: "0.60.0", account: "ChatGPT plan", on: true, models: ["gpt-5.4", "gpt-5.4-mini"], efforts: ["low", "medium", "high"], modes: [{ mode: "full-auto", name: "Full auto" }], model: "", effort: "", mode: "full-auto", week: 22, usage: [limit("Week", 22, 80)] },
    { id: "grok", name: "Grok", version: "1.2.0", account: "SuperGrok", on: true, models: ["grok-4"], efforts: [], modes: [], model: "", effort: "", mode: "", week: 9 },
    { id: "cursor", name: "Cursor", version: "1.8.0", account: "Pro", on: true, models: ["composer-2"], efforts: [], modes: [], model: "", effort: "", mode: "" },
    { ...claude, id: "work", name: "Work", base: "claude", account: "Team plan", week: 35, session: 12, usage: [limit("Current session", 12, 2), limit("Week, all models", 35, 50)], profile: { own: true, program: "claude", flags: "", env: {} } },
    { ...claude, id: "fast", name: "Fast", base: "claude", model: "sonnet", effort: "low", profile: { own: false, program: "claude", flags: "--model sonnet", env: {} } },
  ],
};
// The usage of Claude Code as /claude-usage gives it: the plan of the default profile.
export const USAGE = { plan: { limits: claude.usage } };

export const SITES: Site[] = [
  { label: "storefront", project: "storefront", path: "~/Sites/storefront", port: 3000, title: "Storefront — product page", name: "Product page", num: 14, open: true },
  { label: "billing", project: "billing", path: "~/Sites/billing", port: 4000, title: "Billing — invoices", name: "Invoice billing", num: 22 },
];

const day = 86_400_000;
export const SCHEDULES: Schedule[] = [
  { id: "play-brief", name: "Morning brief", project: "yonder", path: "~/Sites/yonder", task: "Write the morning brief of AI news", cron: "0 7 * * 1-5", retries: 0, next: Date.now() + 9 * 3_600_000, when: "Weekdays at 7:00", runs: [] },
  { id: "play-backup", name: "Nightly backup", project: "ops", path: "~/Sites/ops", task: "Check the nightly backup", cron: "0 3 * * *", retries: 1, next: Date.now() + 5 * 3_600_000, when: "Daily at 3:00", runs: [{ id: "play-run-1", num: 51, name: "Nightly backup", status: "failed", at: Date.now() - 25 * 3_600_000 }] },
  { id: "play-deps", name: "Dependency check", project: "billing", path: "~/Sites/billing", task: "Check the dependencies for updates", every: 168, retries: 0, next: Date.now() + 3 * day, when: "Every 168 hours", paused: true, runs: [] },
];

// The pages of the Canvas tab. The demo has no file of a page, so a page opens empty.
export const CANVAS = [
  { id: "play-page-1", title: "Release notes 1.4", versions: 3, at: Date.now() - 3_600_000, createdAt: Date.now() - 7_200_000, path: "", worker: "play-32", num: 32, name: "App Store release" },
  { id: "play-page-2", title: "Lighthouse report", versions: 1, at: Date.now() - 600_000, createdAt: Date.now() - 600_000, path: "", worker: "play-14", num: 14, name: "Port the product page" },
];

// The approval that agent 32 asks for, ASK_AFTER ms after the demo opens, so the list shows first.
export const ASK = { num: 32, ask: { id: "play-ask-32", tool: "ask_user", kind: "yes-no" as const, title: "Ship to the App Store?", text: "I upload version 1.4 of Weather for App Review.", rows: [["App", "Weather"], ["Version", "1.4 (52)"]] as [string, string][] } };
export const ASK_AFTER = 20_000;

// The words of each dictation in the demo.
export const DICTATED = "Make the hero one line on the phone";

// The canned answer of a new agent or a message in the demo.
export const REPLY = "This is the demo, so no agent runs. Connect a computer to start real agents.";

// The Marketplace of the demo: the built-in themes, the built-in pack of sounds and the built-in orbs. They have no
// picture, because the demo asks no other server.
export const MARKET: Market = {
  entries: [
    ...Object.entries(THEMES).map(([id, theme]) => ({
      id: `heyyonder/${id}`,
      kind: "theme" as const,
      name: String(theme.name),
      about: String(theme.about ?? ""),
      long: "",
      author: { name: "Yonder", picture: "", official: true },
      source: `https://github.com/heyyonder/yonder/tree/main/themes/${id}`,
      pictures: [],
      lane: "checked",
      can: [theme.kind === "screen" ? "Draws its own screen" : "Changes the colors, the font and the words"],
      version: "1",
      theme: { builtin: id, screen: theme.kind === "screen", files: [] },
    })),
    {
      id: "heyyonder/yonder-sounds",
      kind: "sounds",
      name: "Yonder",
      about: "A soft swish, a water drip and two notes.",
      long: "",
      author: { name: "Yonder", picture: "", official: true },
      source: "https://github.com/heyyonder/yonder/tree/main/public/sounds/yonder",
      pictures: [],
      lane: "checked",
      can: ["Plays a sound for 5 events"],
      version: "1",
      sounds: { builtin: "yonder", files: BUILTIN.yonder.files.map((f) => ({ ...f, url: "", sha256: "" })) },
    },
    ...Object.values(ORBS).map((o) => ({
      id: `heyyonder/${o.name}`,
      kind: "orb" as const,
      name: o.title,
      about: o.values.glow ? "Two rings, three glows and the dots." : "One ring, with no glow.",
      long: "",
      author: { name: "Yonder", picture: "", official: true },
      source: `https://github.com/heyyonder/yonder/tree/main/orbs/${o.name}`,
      pictures: [],
      lane: "checked",
      can: ["Draws the talk button", "Gets the voice level"],
      version: "1",
      orb: { builtin: o.name, files: [{ name: "orb.json", url: "", sha256: "" }] },
    })),
  ],
  here: {},
};
