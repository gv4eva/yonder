import { expect, test } from "bun:test";
import { BUILTIN_TABS, routesOf } from "./routes";

const tabs = (list?: { id: string; screen?: string; title?: string; icon?: string }[]) => list;

test("no tabs keeps the default bar", () => {
  expect(routesOf(tabs()).map((r) => r.id)).toEqual([...BUILTIN_TABS]);
  expect(routesOf(tabs()).every((r) => r.screen === r.id)).toBe(true);
});

test("a style orders and renames the tabs", () => {
  expect(routesOf(tabs([{ id: "closed", title: "Archive" }, { id: "agents", title: "Inbox" }]))).toEqual([
    { id: "closed", screen: "closed", title: "Archive" },
    { id: "agents", screen: "agents", title: "Inbox" },
  ]);
});

test("an unknown id with no screen is ignored", () => {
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

test("a page route keeps its id and its screen", () => {
  expect(routesOf(tabs([{ id: "inbox", screen: "inbox-page", title: "Inbox" }]))).toEqual([
    { id: "inbox", screen: "inbox-page", title: "Inbox" },
  ]);
});

test("a built-in screen takes the id of the view", () => {
  expect(routesOf(tabs([{ id: "inbox", screen: "agents", title: "Inbox" }]))).toEqual([
    { id: "agents", screen: "agents", title: "Inbox" },
  ]);
});

test("a page route cannot take the id of a built-in view", () => {
  expect(routesOf(tabs([{ id: "agents", screen: "inbox-page" }])).map((r) => r.id)).toEqual([...BUILTIN_TABS]);
});

test("a page route and a built-in route live together", () => {
  expect(routesOf(tabs([{ id: "inbox", screen: "inbox-page" }, { id: "closed", screen: "closed" }]))).toEqual([
    { id: "inbox", screen: "inbox-page" },
    { id: "closed", screen: "closed" },
  ]);
});
