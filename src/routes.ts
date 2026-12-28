// The tabs of the bar are routes to a built-in view (docs/wiki/screens.md). A theme's `tabs` gives the routes: the
// order of the tabs, the name and the icon of each one, and the `screen` it shows. A theme can show two tabs of the
// same view, and a tab of an older theme gives only its `id`, which is then its view of the same name.
// A route that shows a view the app does not have is dropped, and a theme with no route left keeps the default bar,
// so an older phone still draws a bar. The bridge checks the same table (bridge/ui.ts), so the phone and the version
// of a theme agree on the routes.
export const SCREENS = ["agents", "completed", "saved", "closed", "preview", "search"] as const;
export type Screen = (typeof SCREENS)[number];
// A tab of the bar: `id` is its route, `screen` the view that it shows. `title` and `icon` come from the theme.
export type Route = { id: string; screen: Screen; title?: string; icon?: string };
export const isScreen = (s: unknown): s is Screen => typeof s === "string" && (SCREENS as readonly string[]).includes(s);
// The bar of the default screen, in its order.
export const DEFAULT_ROUTES: Route[] = SCREENS.map((screen) => ({ id: screen, screen }));
// The views that are not tabs of the bar: the list of workspaces, the calls of the past, the New agent view, and the
// Canvas of an open agent. A theme cannot give their ids to a route.
const RESERVED = ["projects", "calls", "new", "canvas"];
const MAX_TITLE = 20;
const MAX_ROUTES = 8;

// The routes of a theme's `tabs`, in the order of the bar. A value that is not valid keeps its default: an unknown
// `screen` gives the view of the same name as the `id`, and a tab with neither is dropped.
export function routesOf(tabs: unknown): Route[] {
  if (!Array.isArray(tabs) || !tabs.length) return DEFAULT_ROUTES;
  const out: Route[] = [];
  for (const raw of tabs) {
    if (!raw || typeof raw !== "object" || out.length >= MAX_ROUTES) continue;
    const { id, screen, title, icon } = raw as Record<string, unknown>;
    if (typeof id !== "string" || !id.trim()) continue;
    const key = id.trim().slice(0, 2 * MAX_TITLE);
    if (RESERVED.includes(key) || out.some((r) => r.id === key)) continue;
    const view = isScreen(screen) ? screen : isScreen(key) ? key : undefined;
    if (!view) continue;
    out.push({
      id: key,
      screen: view,
      ...(typeof title === "string" && title.trim() ? { title: title.trim().slice(0, MAX_TITLE) } : {}),
      ...(typeof icon === "string" && icon.trim() ? { icon: icon.trim() } : {}),
    });
  }
  return out.length ? out : DEFAULT_ROUTES;
}
