import { join } from "node:path";
import { acpParse, type Cli, HOME, read, run } from "./common";

// The sign-ins of Hermes, from its auth.json (`providers` and `credential_pool`), by provider ID.
const HERMES_HOME = process.env.HERMES_HOME || join(HOME, ".hermes");
// The keys of .env that pay for a model. The other keys, such as FIRECRAWL_API_KEY, are for tools.
const HERMES_KEYS: Record<string, string> = { OPENROUTER: "OpenRouter", OPENAI: "OpenAI", ANTHROPIC: "Anthropic", GEMINI: "Gemini", GOOGLE: "Gemini", XAI: "xAI", DEEPSEEK: "DeepSeek", MISTRAL: "Mistral", NOUS: "Nous", GLM: "GLM", ZAI: "GLM", KIMI: "Kimi", MINIMAX: "MiniMax", NVIDIA: "NVIDIA", DEEPINFRA: "DeepInfra", FIREWORKS: "Fireworks", OLLAMA: "Ollama Cloud", XIAOMI: "Xiaomi", DASHSCOPE: "Qwen", STEPFUN: "StepFun", ARCEEAI: "Arcee" };
const HERMES_NAMES: Record<string, string> = { nous: "Nous Portal", "openai-codex": "ChatGPT plan", "xai-oauth": "SuperGrok plan", "qwen-oauth": "Qwen plan", "minimax-oauth": "MiniMax plan", copilot: "Copilot plan" };

// Hermes Agent of Nous Research, through its own ACP mode (`hermes acp`). Its session has the options model, effort
// (`reasoning_effort`) and the edit policy, and its modes default, accept_edits and dont_ask. Full access is dont_ask,
// and the ACP host allows each command once. It takes the tools of Yonder as an HTTP MCP server of the session, but
// its capabilities do not say so. It has no flag for a system prompt. Its sign-in is `hermes model`, in a terminal.
export const hermes: Cli = {
  id: "hermes",
  name: "Hermes",
  bins: ["hermes"],
  version: /^Hermes Agent v\d/,
  // The install turns off the borrowed sign-ins of Codex and Claude Code: a refresh by Hermes can sign that CLI out.
  install: "curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash -s -- --non-interactive --skip-browser && ~/.local/bin/hermes config set auth.adopt_external_logins false",
  login: ["model"],
  // The provider of config.yaml: a local server, a sign-in of auth.json, or a key of .env. With none, undefined.
  async account() {
    const model = read(join(HERMES_HOME, "config.yaml")).match(/^model:\n((?:[ \t]+.*\n|[ \t]*\n)*)/m)?.[1] ?? "";
    const provider = model.match(/^[ \t]+provider:[ \t]*"?([\w-]+)/m)?.[1] ?? "auto";
    const url = model.match(/^[ \t]+base_url:[ \t]*"?([^"\s]+)/m)?.[1] ?? "";
    if (/^(custom|ollama|vllm|llamacpp|lmstudio)$/.test(provider)) return provider === "lmstudio" || /localhost|127\.0\.0\.1/.test(url) ? "Local model" : "Own endpoint";
    let auth: Record<string, any> = {};
    try {
      auth = JSON.parse(read(join(HERMES_HOME, "auth.json")) || "{}");
    } catch {}
    const pool = Object.entries(auth.credential_pool ?? {}).filter(([, v]) => Array.isArray(v) && v.length).map(([k]) => k);
    const logins = [...new Set([...Object.keys(auth.providers ?? {}), ...pool])].map((id) => HERMES_NAMES[id] ?? id);
    const keys = [...read(join(HERMES_HOME, ".env")).matchAll(/^([A-Z]+)_API_KEY=\S/gm)].filter((m) => HERMES_KEYS[m[1]]).map((m) => `${HERMES_KEYS[m[1]]} key, pays per token`);
    const all = [...logins, ...keys];
    return all.length ? all.slice(0, 2).join(", ") : undefined;
  },
  modes: { bypassPermissions: { name: "Full access", args: [] } },
  efforts: { low: "low", medium: "medium", high: "high", xhigh: "xhigh", max: "max" },
  spoken: false,
  mcpRun: true,
  acp: {
    modes: { bypassPermissions: "dont_ask" },
    start: (bin, t) => ({ argv: [bin, "acp"], model: t.model, effort: t.effort && hermes.efforts![t.effort], http: true }),
  },
  parse: acpParse,
  terminal: (session) => ["--resume", session],
  // `-z` prints only the answer, and exits with 2 when the model fails. It allows each tool with no question, so the
  // run gets only the toolset `todo`, which reaches no file, no shell and no network, and no rules, memory or skills.
  // The model has the form of the ACP option, such as `custom:llama3.2-64k`. Checked on Hermes 0.23.2.
  ask: (prompt, model) => ["-z", prompt, ...(model ? ["-m", model] : []), "--ignore-rules", "-t", "todo"],
};
