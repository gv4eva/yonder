// The schema of the Settings (docs/wiki/screens.md): one file for each section, as one folder for each page of the
// Settings. Each file gives the id, the name and the icon of its section, `only` ("phone", or "mac" for the Mac app), and
// its settings in the order of the page. This list gives the order of the sections. The layout and its reasons are in
// docs/wiki/settings.md. The bridge serves it at /settings,
// and the screen keeps a copy for a start with no bridge.
import environment from "./environment.json";
import general from "./general.json";
import agents from "./agents.json";
import mcp from "./mcp.json";
import schedules from "./schedules.json";
import triggers from "./triggers.json";
import tools from "./tools.json";
import voice from "./voice.json";
import keys from "./keys.json";
import appearance from "./appearance.json";
import sounds from "./sounds.json";
import marketplace from "./marketplace.json";
import usage from "./usage.json";
import feedback from "./feedback.json";
import account from "./account.json";
import superuser from "./superuser.json";

// `superuser`: the section shows only to a super user of yonder.so (src/Settings.tsx).
// `group`: the box of the section in the list: 1 for what does the work, 2 for the look, the voice and the keys of the
// app, 3 for the computers and the rest. A section with no group goes to the last box.
// `home`: false hides the section from the list. Usage opens from Runtimes, Feedback from General, Claude app (mcp)
// from Environments, and Super user from Voice. The screen shows the triggers in Automations (schedules), and hides
// Triggers from the list itself.
// shortcut: a row that the screen shows in another section (MOVED in src/Settings.tsx) stays in its old file, because
// a phone app with an older screen draws a row only in the section of this schema. Move the rows when no phone app
// in use holds a screen from before MOVED.
export type Section = { id: string; name: string; icon: string; group?: number; only?: "phone" | "mac"; superuser?: boolean; home?: boolean; settings: Record<string, unknown>[] };
export const SECTIONS = [agents, schedules, triggers, tools, marketplace, appearance, sounds, voice, keys, environment, general, account, usage, feedback, mcp, superuser] as Section[];
// Each setting with the id of its section.
export const SCHEMA = SECTIONS.flatMap((s) => s.settings.map((x) => ({ ...x, section: s.id })));
