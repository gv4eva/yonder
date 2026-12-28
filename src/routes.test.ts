import { expect, test } from "bun:test";
import { BUILTIN_TABS, routesOf } from "./routes";

const tabs = (list?: { id: string; title?: string; icon?: string }[]) => list;

test("no tabs keeps the default bar", () => {
  expect(routesOf(tabs()).map((r) => r.id)).toEqual([...BUILTIN_TABS]);
});

test("a style orders and renames the tabs", () => {
  expect(routesOf(tabs([{ id: "closed", title: "Archive" }, { id: "agents", title: "Inbox" }]))).toEqual([
    { id: "closed", title: "Archive" },
    { id: "agents", title: "Inbox" },
  ]);
});

test("an unknown id is ignored", () => {
  expect(routesOf(tabs([{ id: "nope" }, { id: "agents" }])).map((r) => r.id)).toEqual(["agents"]);
});

test("a list with no valid id keeps the default bar", () => {
  expect(routesOf(tabs([{ id: "nope" }])).map((r) => r.id)).toEqual([...BUILTIN_TABS]);
});

test("a duplicate id shows once", () => {
  expect(routesOf(tabs([{ id: "agents" }, { id: "agents", title: "Again" }])).map((r) => r.id)).toEqual(["agents"]);
});

test("an icon is kept", () => {
  expect(routesOf(tabs([{ id: "agents", icon: "layers" }]))[0].icon).toBe("layers");
});
