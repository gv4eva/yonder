// The connections of Yonder to the agent CLIs. Each CLI other than Claude Code is a row in a file of its own, Claude
// Code is claude.ts, and the agents that the user adds from the ACP registry run in the ACP host (acp/). A new CLI is
// one file here and one key in CLIS.
import { existsSync } from "node:fs";
import type { Added } from "./acp/registry";
import { acpParse, type Cli } from "./common";
import { codex } from "./codex";
import { antigravity } from "./antigravity";
import { opencode } from "./opencode";
import { hermes } from "./hermes";
import { cursor } from "./cursor";
import { grok } from "./grok";
import { copilot } from "./copilot";
export * from "./common";
export { grokLimits } from "./grok";

// An agent that the user added from the ACP registry (acp/registry.ts). It runs in the ACP host with the command of the
// registry, in Full access: Yonder asks no person yet. Its sign-in is its own and has no check, so the agent counts as
// signed in after its first session. Until then Sign in opens the agent in a terminal, and a turn that fails gives the
// way of the agent to sign in.
export function addedCli(a: Added): Cli {
  const found = existsSync(a.command[0]);
  return {
    id: a.id,
    name: a.name,
    bins: [],
    version: /./,
    install: "",
    login: a.login.slice(1),
    account: async () => (a.ready ? "Signed in" : undefined),
    found: async () => (found || existsSync(a.command[0]) ? { path: a.command[0], version: a.version, account: a.ready ? "Signed in" : undefined } : {}),
    modes: { bypassPermissions: { name: "Full access", args: [] } },
    spoken: false,
    mcpRun: true,
    acp: { modes: {}, start: () => ({ argv: a.command, env: a.env }) },
    parse: acpParse,
    terminal: () => [],
  };
}

// The other CLIs by id, in the order of the Agents tab.
export const CLIS: Record<string, Cli> = { codex, antigravity, opencode, hermes, cursor, grok, copilot };
