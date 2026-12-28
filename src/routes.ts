// The route table of the tab bar (docs/wiki/screens.md). A style lists the tabs it wants, in its order, with its
// titles and icons. A tab is a route: its `id` is the tab, and its `screen` is what the tab shows. The screen is a
// built-in view (agents, completed, saved, closed, preview, search) or an installed screen, which the shell renders in
// the content area. A built-in view is one tab: its id is the view, so a style cannot show it twice. A page route needs
// its own id, and it cannot take the id of a built-in view. An unknown id with no `screen` is ignored, and a style with
// no valid route keeps the default bar.
import { swap } from "./names";

export type Route = { id: string; screen: string; title?: string; icon?: string };
export const BUILTIN_TABS = ["agents", "completed", "saved", "closed", "preview", "search"] as const;
// The views that have no tab in the bar, so a page route cannot take their names.
const RESERVED = ["projects", "calls"];

type Tab = { id?: string; screen?: string; title?: string; icon?: string };

export const routesOf = (tabs: Tab[] | undefined): Route[] => {
  const wanted: Tab[] = Array.isArray(tabs) && tabs.length ? tabs : BUILTIN_TABS.map((id) => ({ id, screen: id }));
  const out: Route[] = [];
  const seen = new Set<string>();
  for (const t of wanted) {
    const id = typeof t?.id === "string" ? t.id.trim() : "";
    const explicit = typeof t?.screen === "string" && t.screen.trim() ? t.screen.trim() : "";
    const screen = explicit || id;
    if (!screen) continue;
    const builtin = (BUILTIN_TABS as readonly string[]).includes(screen);
    // An unknown id with no screen is a typo, not a page: keep the default bar.
    if (!builtin && !explicit) continue;
    // A built-in view is one tab, and its id is the view. A page route keeps its own id, but not the id of a view.
    const rid = builtin ? screen : id;
    if (!rid || seen.has(rid) || (!builtin && ((BUILTIN_TABS as readonly string[]).includes(rid) || RESERVED.includes(rid)))) continue;
    seen.add(rid);
    out.push({
      id: rid,
      screen,
      ...(typeof t?.title === "string" && t.title.trim() ? { title: swap(t.title.slice(0, 20)) } : {}),
      ...(typeof t?.icon === "string" ? { icon: t.icon } : {}),
    });
  }
  return out.length ? out : BUILTIN_TABS.map((id) => ({ id, screen: id }));
};
