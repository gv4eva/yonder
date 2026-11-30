import { join } from "node:path";
import { acpParse, type Cli, HOME, read, run } from "./common";

// The sign-ins of OpenCode, from its auth.json: "oauth" is a plan, "api" is a key. Only the names and the types are read.
const OPENCODE_NAMES: Record<string, string> = { openai: "ChatGPT", "github-copilot": "Copilot", xai: "SuperGrok", anthropic: "Anthropic", openrouter: "OpenRouter", google: "Gemini" };

// OpenCode, through its own ACP mode (`opencode acp`). Its session has the options model, effort and mode (build or
// plan), and the ACP host sets them. OPENCODE_CONFIG_CONTENT gives the spoken prompt as a file of `instructions`. With no
// sign-in it has free models.
export const opencode: Cli = {
  id: "opencode",
  name: "OpenCode",
  bins: ["opencode"],
  version: /^\d+\.\d+\.\d+$/,
  install: "curl -fsSL https://opencode.ai/install | bash",
  login: ["providers", "login"],
  async account() {
    const auth = JSON.parse(read(join(HOME, ".local/share/opencode/auth.json")) || "{}");
    const plans = Object.entries(auth).map(([id, a]: [string, any]) => `${OPENCODE_NAMES[id] ?? id} ${a?.type === "oauth" ? "plan" : "key, pays per token"}`);
    return plans.length ? plans.slice(0, 2).join(", ") : "Free models";
  },
  modes: {
    bypassPermissions: { name: "Full access", args: [] },
    plan: { name: "Plan", args: [] },
  },
  // The models of the providers that it can use. A long list, such as all the models of OpenRouter, does not fit a menu.
  async models(bin) {
    const list = (await run([bin, "models"], 20_000)).out.split("\n").filter((l) => /^\S+\/\S+$/.test(l));
    return list.length <= 50 ? list : [];
  },
  spoken: true,
  mcpRun: true,
  acp: {
    modes: { bypassPermissions: "build", plan: "plan" },
    // Plan mode denies the edits, and here also the shell.
    start: (bin, t) => ({
      argv: [bin, "acp"],
      model: t.model,
      env: { OPENCODE_CONFIG_CONTENT: JSON.stringify({ instructions: [t.spokenFile], ...(t.mode === "plan" && { permission: { bash: "deny" } }) }) },
    }),
  },
  parse: acpParse,
  terminal: (session) => ["-s", session],
};
