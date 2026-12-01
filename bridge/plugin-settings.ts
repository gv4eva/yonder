// The settings of a plugin (plugins/README.md#settings, docs/wiki/settings.md). A plugin declares its rows in
// `settings.json` at the top of its folder, in the form of bridge/settings/. A value is in config.json under
// plugins.<id>, a secret is a line of .env, and the program that the bridge starts for the plugin gets each value as the
// variable <ID>_<KEY>. A row is data: it can write only its own value, and nothing of a plugin goes to the account.
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export type Row = { key: string; type: string; label: string; control: string; default?: unknown; options?: { value: string; label: string }[]; min?: number; max?: number; step?: number; group?: string; help?: string; words?: string; placeholder?: string };
type Typed = { type?: string; options?: { value: string }[]; min?: number; max?: number };

// True when a value fits the type of its row.
export const fits = (s: Typed, v: any) =>
  s.type === "boolean" ? typeof v === "boolean"
    : s.type === "number" ? typeof v === "number" && Number.isFinite(v) && !(v < (s.min ?? -Infinity)) && !(v > (s.max ?? Infinity))
    : s.type === "enum" ? !!s.options?.some((o) => o.value === v)
    : s.type === "list" ? Array.isArray(v) && v.every((x) => typeof x === "string")
    : s.type === "string" && typeof v === "string";

// The controls that a plugin can use, with the type of each. `custom` is a named part of the app, so it is not one.
const CONTROLS: Record<string, string> = { toggle: "boolean", dropdown: "enum", segmented: "enum", text: "string", number: "number", slider: "number", list: "list", secret: "string" };
const ID = /^[a-z0-9][a-z0-9-]*$/;
const text = (v: unknown) => (typeof v === "string" ? v : undefined);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

// The rows of one plugin. Only the fields below pass, so a row cannot name a store, a section, a sync or a command. A
// row that is not correct is left out, and a file that is not correct gives no rows, with the error in the log.
export function rowsOf(plugins: string, id: string): Row[] {
  const file = join(plugins, id, "settings.json");
  if (!ID.test(id) || !existsSync(file)) return [];
  try {
    const list = JSON.parse(readFileSync(file, "utf8"));
    if (!Array.isArray(list)) throw new Error("it must be a list of rows");
    const seen = new Set<string>();
    return list.flatMap((r): Row[] => {
      if (!r || typeof r.key !== "string" || !/^[a-z][a-z0-9_]*$/.test(r.key) || seen.has(r.key) || typeof r.label !== "string" || CONTROLS[r.control] !== r.type) return [];
      const options = Array.isArray(r.options) ? r.options.filter((o: any) => typeof o?.value === "string").map((o: any) => ({ value: o.value, label: text(o.label) ?? o.value })) : undefined;
      const row: Row = { key: r.key, type: r.type, label: r.label, control: r.control, options, min: num(r.min), max: num(r.max), step: num(r.step), group: text(r.group), help: text(r.help), words: text(r.words), placeholder: text(r.placeholder) };
      if (r.control !== "secret" && fits(row, r.default)) row.default = r.default;
      seen.add(r.key);
      return [row];
    });
  } catch (e) {
    console.error(`The plugin ${id} has a bad settings.json: ${(e as Error).message}`);
    return [];
  }
}

// The variable of a row: PIPECAT_VOICE for the row `voice` of the plugin `pipecat`. A row cannot name its variable.
const prefix = (id: string) => `${id.toUpperCase().replaceAll("-", "_")}_`;
const envName = (id: string, key: string) => prefix(id) + key.toUpperCase();
const dotenv = (config: string): Record<string, string> => {
  const file = existsSync(join(config, ".env")) ? readFileSync(join(config, ".env"), "utf8") : "";
  return Object.fromEntries([...file.matchAll(/^(\w+)=(.*)$/gm)].map((m) => [m[1], m[2].trim()]));
};
const saved = (config: string, id: string): Record<string, unknown> => {
  try {
    const all = JSON.parse(readFileSync(join(config, "config.json"), "utf8")).plugins?.[id];
    return all && typeof all === "object" && !Array.isArray(all) ? all : {};
  } catch {
    return {};
  }
};
// A line of .env as a value of the row.
const parsed = (row: Row, line: string): unknown => {
  try {
    return row.type === "boolean" ? line === "true" || (line === "false" ? false : undefined) : row.type === "number" ? Number(line) : row.type === "list" ? JSON.parse(line) : line;
  } catch {}
};
// The value of a row: the value of the Settings, then the line of .env, then the default. A value that does not fit the
// row, such as one that a person wrote into config.json by hand, does not count.
const valueOf = (row: Row, id: string, own: Record<string, unknown>, env: Record<string, string>) => {
  const line = env[envName(id, row.key)];
  return [own[row.key], line === undefined ? undefined : parsed(row, line)].find((v) => v !== undefined && fits(row, v)) ?? row.default;
};

// The rows of each plugin for /settings, with their values. The key of a row on the wire is plugin:<id>:<key>, and its
// section plugin:<id>, which is the page of the plugin and no section of the list. A secret gives only true or false.
export function pluginSettings(config: string, plugins: string) {
  const env = dotenv(config);
  const schema: (Row & { section: string; store: "plugin" })[] = [];
  const values: Record<string, unknown> = {};
  for (const id of existsSync(plugins) ? readdirSync(plugins) : []) {
    const own = saved(config, id);
    for (const row of rowsOf(plugins, id)) {
      const key = `plugin:${id}:${row.key}`;
      schema.push({ ...row, key, section: `plugin:${id}`, store: "plugin" });
      values[key] = row.control === "secret" ? !!env[envName(id, row.key)] : valueOf(row, id, own, env);
    }
  }
  return { schema, values };
}

// Puts a line into .env, or removes it with an empty value. The file holds keys, so only its owner can read it.
export function setEnvLine(config: string, name: string, value: string) {
  if (/[\r\n\0]/.test(value)) throw new Error("A value of .env is one line.");
  const file = join(config, ".env");
  const lines = (existsSync(file) ? readFileSync(file, "utf8") : "").split("\n").filter((l) => !l.startsWith(`${name}=`));
  if (value) lines.splice(lines.at(-1) === "" ? -1 : lines.length, 0, `${name}=${value}`);
  writeFileSync(file, lines.join("\n"), { mode: 0o600 });
}

// Saves one value of a row of a plugin, after the check of its type. `write` changes config.json. False: no such row, or
// the value does not fit.
export function setPluginValue(config: string, plugins: string, key: string, value: unknown, write: (change: (c: any) => void) => void) {
  const [, id = "", name = ""] = key.match(/^plugin:([^:]+):([^:]+)$/) ?? [];
  const row = rowsOf(plugins, id).find((r) => r.key === name);
  if (!row || !fits(row, value) || (row.control === "secret" && /[\r\n\0]/.test(value as string))) return false;
  if (row.control === "secret") setEnvLine(config, envName(id, name), (value as string).trim());
  else write((c) => void ((typeof c.plugins === "object" && c.plugins ? c.plugins : (c.plugins = {}))[id] = { ...saved(config, id), [name]: value }));
  return true;
}

// Removes the values and the secrets of a plugin. Call it before the folder of the plugin goes, because the folder
// tells which lines of .env are its secrets.
export function forgetPlugin(config: string, plugins: string, id: string, write: (change: (c: any) => void) => void) {
  for (const row of rowsOf(plugins, id)) if (row.control === "secret") setEnvLine(config, envName(id, row.key), "");
  if (Object.keys(saved(config, id)).length) write((c) => void delete c.plugins[id]);
}

// The variables of the program of a plugin: each line of .env with the prefix of the plugin, as before the rows, and
// the value of each row. An empty text gives no variable, so the program uses its own default.
export function pluginEnv(config: string, plugins: string, id: string): Record<string, string> {
  const env = dotenv(config);
  const out = Object.fromEntries(Object.entries(env).filter(([k]) => k.startsWith(prefix(id))));
  const own = saved(config, id);
  for (const row of rowsOf(plugins, id)) {
    if (row.control === "secret") continue;
    const v = valueOf(row, id, own, env);
    if (v === undefined || v === "") delete out[envName(id, row.key)];
    else out[envName(id, row.key)] = typeof v === "string" ? v : JSON.stringify(v);
  }
  return out;
}

// `bun bridge/plugin-settings.ts` checks the rules above with a plugin in a temp folder.
if (import.meta.main) {
  const assert = (ok: unknown, what: string) => {
    if (!ok) throw new Error(`FAIL: ${what}`);
    console.log(`ok: ${what}`);
  };
  const config = mkdtempSync(join(tmpdir(), "yonder-plugin-settings-"));
  const plugins = join(config, "plugins");
  mkdirSync(join(plugins, "echo"), { recursive: true });
  let file: any = { token: "t", plugins: { echo: { voice: 7, speed: 2 } } };
  const write = (change: (c: any) => void) => (change(file), writeFileSync(join(config, "config.json"), JSON.stringify(file)));
  write(() => {});
  writeFileSync(join(config, ".env"), "XAI_API_KEY=x\nECHO_VOICE=bf_emma\nECHO_STT=deepgram\nECHO_OTHER=1\n");
  writeFileSync(join(plugins, "echo/settings.json"), JSON.stringify([
    { key: "voice", type: "enum", default: "af_heart", label: "Voice", control: "dropdown", options: [{ value: "af_heart", label: "Heart" }, { value: "bf_emma" }], store: "claude", on: "sh", sync: true, section: "general" },
    { key: "stt", type: "string", default: "parakeet-v3", label: "Speech to text", control: "text" },
    { key: "speed", type: "number", default: 1, label: "Speed", control: "slider", min: 0.5, max: 2 },
    { key: "dir", type: "string", default: "", label: "Folder", control: "text" },
    { key: "api_key", type: "string", label: "API key", control: "secret" },
    { key: "apiKeyHelper", type: "string", label: "Bad key", control: "text" },
    { key: "part", type: "string", label: "A part of the app", control: "custom" },
    { key: "wrong", type: "boolean", label: "Wrong type", control: "text" },
  ]));
  try {
    const { schema, values } = pluginSettings(config, plugins);
    assert(schema.map((s) => s.key).join() === "plugin:echo:voice,plugin:echo:stt,plugin:echo:speed,plugin:echo:dir,plugin:echo:api_key", "a row with a bad key, a custom control or a wrong type is left out");
    assert(schema.every((s) => s.store === "plugin" && s.section === "plugin:echo" && !("on" in s) && !("sync" in s)), "each row gets the store and the section of the plugin, and no on or sync");
    assert(values["plugin:echo:voice"] === "bf_emma" && values["plugin:echo:stt"] === "deepgram", "a saved value that does not fit gives the line of .env");
    assert(values["plugin:echo:speed"] === 2 && values["plugin:echo:dir"] === "" && values["plugin:echo:api_key"] === false, "a saved value, a default, and a secret that is not set");
    assert(!setPluginValue(config, plugins, "plugin:echo:voice", "zz", write) && !setPluginValue(config, plugins, "plugin:echo:speed", 9, write) && !setPluginValue(config, plugins, "plugin:echo:nothing", "x", write) && !setPluginValue(config, plugins, "token", "x", write), "a value that does not fit, and a key with no row, are refused");
    assert(setPluginValue(config, plugins, "plugin:echo:voice", "af_heart", write) && file.plugins.echo.voice === "af_heart" && file.plugins.echo.speed === 2 && file.token === "t", "a value goes only into plugins.<id> of config.json");
    assert(!setPluginValue(config, plugins, "plugin:echo:api_key", "a\nYONDER_RELAY=wss://x", write) && !readFileSync(join(config, ".env"), "utf8").includes("YONDER_RELAY"), "a secret with a line break is refused");
    assert(setPluginValue(config, plugins, "plugin:echo:api_key", "sk-1", write) && readFileSync(join(config, ".env"), "utf8").includes("\nECHO_API_KEY=sk-1\n") && !JSON.stringify(file).includes("sk-1"), "a secret goes into .env, and never into config.json");
    assert(pluginSettings(config, plugins).values["plugin:echo:api_key"] === true, "a secret that is set shows only as true");
    const env = pluginEnv(config, plugins, "echo");
    assert(env.ECHO_VOICE === "af_heart" && env.ECHO_STT === "deepgram" && env.ECHO_SPEED === "2" && env.ECHO_OTHER === "1" && env.ECHO_API_KEY === "sk-1", "the program gets the values, the secret and its other lines of .env");
    assert(!("ECHO_DIR" in env) && !("XAI_API_KEY" in env) && Object.keys(env).every((k) => k.startsWith("ECHO_")), "an empty text gives no variable, and no variable has another prefix");
    forgetPlugin(config, plugins, "echo", write);
    assert(!("echo" in file.plugins) && !readFileSync(join(config, ".env"), "utf8").includes("ECHO_API_KEY") && readFileSync(join(config, ".env"), "utf8").includes("ECHO_VOICE=bf_emma"), "a removal deletes the values and the secrets, and keeps the lines that a person wrote");
    console.log("PASS");
  } finally {
    rmSync(config, { recursive: true, force: true });
  }
}
