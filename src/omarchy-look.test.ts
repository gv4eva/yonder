import { expect, mock, test } from "bun:test";

// look.ts loads bridge.ts and phone-config.ts, which need a page, so the test gives stand-ins.
mock.module("./bridge", () => ({ bridgeFetch: () => {}, phone: false }));
mock.module("./phone-config", () => ({ syncPhoneConfig: () => {} }));
const { omarchyTokens } = await import("./look");

test("the colors of an Omarchy theme become the tokens of the Omarchy style", () => {
  const t = omarchyTokens({ background: "#1a1b26", lighter_background: "#24283b", selection: "#292e42", foreground: "#a9b1d6", accent: "#7aa2f7", yellow: "#e0af68", magenta: "#ad8ee6", mode: "dark" });
  expect(t).toMatchObject({ bg: "#1a1b26", page: "#1a1b26", panel: "#24283b", line: "#292e42", text: "#a9b1d6", muted: "#a9b1d6", accent: "#7aa2f7", "accent-text": "#1a1b26", amber: "#e0af68", purple: "#ad8ee6" });
  expect(t.mode).toBeUndefined();
});

test("a key that is not a color and a theme with no keys give no tokens", () => {
  expect(omarchyTokens({ background: "red; x: y", accent: "#7aa2f7" })).toEqual({ accent: "#7aa2f7" });
  expect(omarchyTokens({})).toEqual({});
});
