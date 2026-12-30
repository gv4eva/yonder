// The tabs of the bar are routes to a built-in view (docs/wiki/screens.md). A theme's `tabs` gives the routes: the
// order of the tabs, the name and the icon of each one, and the `screen` it shows. A theme can show two tabs of the
// same view, and a tab of an older theme gives only its `id`, which is then its view of the same name.
// A `screen` that is no view names an installed screen, which the tab shows as a page (PageTab in src/App.tsx). A route
// with no view and no name of a screen is dropped, and a theme with no route left keeps the default bar, so an older
// phone still draws a bar. The bridge checks the same table (bridge/ui.ts), so the phone and the version
// of a theme agree on the routes.
export const SCREENS = ["agents", "completed", "saved", "closed", "preview", "search"] as const;
export type Screen = (typeof SCREENS)[number];
// A tab of the bar: `id` is its route, `screen` the view that it shows, or the name of an installed screen: a page tab.
// `title` and `icon` come from the theme.
export type ViewRoute = { id: string; screen: Screen; title?: string; icon?: string };
// `page` names a page of the style itself (docs/wiki/screens.md). It has no installed screen, so `screen` is the same name.
export type PageRoute = { id: string; screen: string; page?: string; title?: string; icon?: string };
export type Route = ViewRoute | PageRoute;
export const isScreen = (s: unknown): s is Screen => typeof s === "string" && (SCREENS as readonly string[]).includes(s);
export const isView = (r: Route): r is ViewRoute => isScreen(r.screen);
// The name of an installed screen (NAME in bridge/ui.ts).
const PAGE = /^[a-z0-9][a-z0-9-]{0,40}$/;
// The bar of the default screen, in its order.
export const DEFAULT_ROUTES: ViewRoute[] = SCREENS.map((screen) => ({ id: screen, screen }));
// The views that are not tabs of the bar: the list of workspaces, the calls of the past, the New agent view, and the
// Canvas of an open agent. A theme cannot give their ids to a route.
const RESERVED = ["projects", "calls", "new", "canvas"];
const MAX_TITLE = 20;
const MAX_ROUTES = 8;

// The routes of a theme's `tabs`, in the order of the bar. A value that is not valid keeps its default: a tab with the
// `id` of a view and an unknown `screen` shows that view, and a tab with no view and no page is dropped.
export function routesOf(tabs: unknown): Route[] {
  if (!Array.isArray(tabs) || !tabs.length) return DEFAULT_ROUTES;
  const out: Route[] = [];
  for (const raw of tabs) {
    if (!raw || typeof raw !== "object" || out.length >= MAX_ROUTES) continue;
    const { id, screen, page, title, icon } = raw as Record<string, unknown>;
    if (typeof id !== "string" || !id.trim()) continue;
    const key = id.trim().slice(0, 2 * MAX_TITLE);
    if (RESERVED.includes(key) || out.some((r) => r.id === key)) continue;
    const carried = !isScreen(screen) && typeof page === "string" && PAGE.test(page) ? page : "";
    const view = isScreen(screen) ? screen : isScreen(key) ? key : carried || (typeof screen === "string" && PAGE.test(screen) ? screen : undefined);
    if (!view) continue;
    out.push({
      id: key,
      screen: view,
      ...(carried ? { page: carried } : {}),
      ...(typeof title === "string" && title.trim() ? { title: title.trim().slice(0, MAX_TITLE) } : {}),
      ...(typeof icon === "string" && icon.trim() ? { icon: icon.trim() } : {}),
    });
  }
  return out.length ? out : DEFAULT_ROUTES;
}
// The tab that shows a view: the first route of it. A view that the theme hides opens under its own name, with no tab in
// the bar, so a link, the voice and the search key still reach it.
export const tabFor = (routes: Route[], screen: Screen) => routes.find((r) => r.screen === screen)?.id ?? screen;
// The panels with no tab in the bar that the app opens itself: the list of workspaces and the calls of the past. A theme
// cannot take their ids, and the app keeps them across a start, as it keeps a tab of the bar.
export const PANELS = ["projects", "calls"];
// Home is the first tab of the theme. A page tab counts, so a theme whose first tab is a page opens on the page, and a
// tab that the theme does not carry comes back there, never to the built-in Agents view (docs/wiki/screens.md).
export const homeTab = (routes: Route[]) => routes[0].id;
// The tab that the app shows for an id: a tab of the bar, a panel, or the tab that shows the view that the id names. Any
// other id gives home, so a theme that drops a tab never opens the view of it, also when the app saved it before.
export const tabOfId = (routes: Route[], id: string) => {
  if (routes.some((r) => r.id === id) || PANELS.includes(id)) return id;
  return (isScreen(id) && routes.find((r) => r.screen === id)?.id) || homeTab(routes);
};
