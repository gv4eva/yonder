// A list of the Marketplace in the form that yonder.so gives (bridge/marketplace.ts), for the checks: each built-in
// theme with its files of themes/ at a commit, and one entry of a kind that this app does not know.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SAMPLES } from "../ui";

export const RAW = "https://raw.githubusercontent.com/heyyonder/yonder";
export const sha256 = (bytes: string | Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const THEMES = join(import.meta.dir, "../../themes");
const SHOTS = ["agents-light", "chat-light", "approval-light", "agents-dark", "chat-dark", "approval-dark"];

export function marketList(commit = "0".repeat(40)) {
  const at = `${RAW}/${commit}/themes`;
  const entries = Object.entries(SAMPLES).map(([id, sample]) => {
    const look = sample();
    const screen = look.kind === "screen";
    return {
      id: `heyyonder/${id}`,
      kind: "theme",
      name: look.name,
      about: look.about,
      long: look.about,
      author: { name: "Yonder", picture: "https://yonder.so/logo.svg", official: true },
      source: `https://github.com/heyyonder/yonder/tree/${commit}/themes/${id}`,
      repo: null,
      stars: null,
      pictures: SHOTS.map((s) => `${at}/${id}/shots/${s}.webp`),
      lane: "checked",
      can: [screen ? "Draws its own screen" : "Changes the colors, the font and the words"],
      version: "1",
      theme: { builtin: id, screen, files: ["theme.json", ...(screen ? ["page.html"] : [])].map((name) => ({ name, url: `${at}/${id}/${name}`, sha256: sha256(readFileSync(join(THEMES, id, name))) })) },
    };
  });
  return { v: 1, entries: [...entries, { id: "heyyonder/chime", kind: "sound", name: "Chime" }] };
}
