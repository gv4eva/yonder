import { expect, test } from "bun:test";
import { DEFAULT_ROUTES, homeTab, isView, routesOf, SCREENS, tabOfId } from "./routes";

test("a theme with no tabs keeps the tabs of the default screen", () => {
  expect(routesOf(undefined)).toBe(DEFAULT_ROUTES);
  expect(routesOf([])).toBe(DEFAULT_ROUTES);
  expect(DEFAULT_ROUTES.map((r) => r.id)).toEqual([...SCREENS]);
  expect(DEFAULT_ROUTES.every((r) => r.id === r.screen)).toBe(true);
});

test("a theme orders, renames and gives an icon to its tabs", () => {
  const routes = routesOf([
    { id: "chat", screen: "agents", title: "Chat" },
    { id: "later", screen: "saved", title: "Later", icon: "bookmark" },
    { id: "apps", screen: "preview", title: "Apps", icon: "<svg></svg>" },
  ]);
  expect(routes).toEqual([
    { id: "chat", screen: "agents", title: "Chat" },
    { id: "later", screen: "saved", title: "Later", icon: "bookmark" },
    { id: "apps", screen: "preview", title: "Apps", icon: "<svg></svg>" },
  ]);
});

test("two tabs can show one view", () => {
  const routes = routesOf([
    { id: "work", screen: "agents", title: "At work" },
    { id: "queue", screen: "agents", title: "Queue" },
    { id: "closed", screen: "closed" },
  ]);
  expect(routes.map((r) => [r.id, r.screen])).toEqual([
    ["work", "agents"],
    ["queue", "agents"],
    ["closed", "closed"],
  ]);
});

test("a tab of an older theme gives only its id, which is its view", () => {
  expect(routesOf([{ id: "agents", title: "Helpers" }, { id: "closed" }])).toEqual([
    { id: "agents", screen: "agents", title: "Helpers" },
    { id: "closed", screen: "closed" },
  ]);
});

test("a screen that is no view is a page, and the id of a view keeps its view", () => {
  const routes = routesOf([
    { id: "inbox", screen: "inbox-page", title: "Inbox" },
    { id: "closed", screen: "preview" },
    { id: "saved", screen: "inbox-page" },
    { id: "ghost" },
  ]);
  expect(routes.map((r) => [r.id, r.screen, isView(r)])).toEqual([["inbox", "inbox-page", false], ["closed", "preview", true], ["saved", "saved", true]]);
  expect(routesOf(routes)).toEqual(routes);
});

test("a theme whose tabs show no view keeps the default bar", () => {
  expect(routesOf([{ id: "ghost" }, { id: "phantom", screen: "../else where" }, null, "inbox", 7])).toBe(DEFAULT_ROUTES);
});

test("a tab takes no id of a view that is not in the bar", () => {
  const routes = routesOf([{ id: "projects", screen: "agents" }, { id: "calls", screen: "closed" }, { id: "new", screen: "agents" }, { id: "preview", screen: "preview" }]);
  expect(routes.map((r) => r.id)).toEqual(["preview"]);
});

test("a tab with the id of another is dropped, and a name keeps its shape", () => {
  const routes = routesOf([
    { id: "work", screen: "agents", title: "  At   work  " },
    { id: "work", screen: "closed", title: "Twice" },
    { id: " closed ", screen: "closed", title: "x".repeat(30) },
    { id: "", screen: "saved" },
    { id: 42, screen: "saved" },
  ]);
  expect(routes).toEqual([
    { id: "work", screen: "agents", title: "At   work" },
    { id: "closed", screen: "closed", title: "x".repeat(20) },
  ]);
});

test("the bar keeps at most 8 tabs", () => {
  const many = Array.from({ length: 12 }, (_, i) => ({ id: `tab-${i}`, screen: "agents" }));
  expect(routesOf(many)).toHaveLength(8);
});

test("a tab shows a page that the theme carries", () => {
  const routes = routesOf([
    { id: "inbox", page: "inbox", title: "Inbox" },
    { id: "closed", title: "Closed" },
    { id: "bad", page: "Not A Name" },
    { id: "sneaky", screen: "agents", page: "inbox" },
  ]);
  expect(routes).toEqual([
    { id: "inbox", screen: "inbox", page: "inbox", title: "Inbox" },
    { id: "closed", screen: "closed", title: "Closed" },
    { id: "sneaky", screen: "agents" },
  ]);
});

test("home is the first tab, and a tab that the theme does not carry comes back to it", () => {
  const routes = routesOf([
    { id: "inbox", page: "inbox", title: "Inbox" },
    { id: "archive", screen: "closed" },
    { id: "apps", screen: "preview" },
  ]);
  expect(homeTab(routes)).toBe("inbox");
  // A saved tab of the Agents view, which this theme does not carry, gives the first tab and not the Agents view.
  expect(tabOfId(routes, "agents")).toBe("inbox");
  expect(tabOfId(routes, "inbox")).toBe("inbox");
  expect(tabOfId(routes, "ghost")).toBe("inbox");
  // A view that the theme carries opens under the id of its own tab, and a panel keeps its id.
  expect(tabOfId(routes, "closed")).toBe("archive");
  expect(tabOfId(routes, "archive")).toBe("archive");
  expect(["projects", "calls"].map((id) => tabOfId(routes, id))).toEqual(["projects", "calls"]);
  // A view that the theme hides, such as the search, comes back to home.
  expect(tabOfId(routes, "search")).toBe("inbox");
  expect(tabOfId(routesOf([{ id: "find", screen: "search" }, { id: "closed" }]), "search")).toBe("find");
  // The default screen keeps its bar, so each view is the tab of the same name.
  expect(homeTab(DEFAULT_ROUTES)).toBe("agents");
  expect(tabOfId(DEFAULT_ROUTES, "closed")).toBe("closed");
  // The Agents view under another id is still the tab of its view, so a return to it lands there.
  expect(tabOfId(routesOf([{ id: "work", screen: "agents" }, { id: "closed" }]), "agents")).toBe("work");
});
