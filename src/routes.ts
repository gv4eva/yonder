// The route table of the tab bar (docs/wiki/screens.md). A style lists the tabs it wants, in its order, with its
// titles and icons. The ids are the built-in views; an unknown id is ignored, and a style with no valid tab keeps the
// default bar. A route is one tab: the id of the view, and the title and icon that the style gives it. The `screen` of
// a tab, which points a tab at another view or at a page, comes with the page tabs.
import { swap } from "./names";

export type Route = { id: string; title?: string; icon?: string };
export const BUILTIN_TABS = ["agents", "completed", "saved", "closed", "preview", "search"] as const;

type Tab = { id?: string; title?: string; icon?: string };

export const routesOf = (tabs: Tab[] | undefined): Route[] => {
  const wanted: Tab[] = Array.isArray(tabs) && tabs.length ? tabs : BUILTIN_TABS.map((id) => ({ id }));
  const out: Route[] = [];
  const seen = new Set<string>();
  for (const t of wanted) {
    const id = typeof t?.id === "string" ? t.id : "";
    if (!(BUILTIN_TABS as readonly string[]).includes(id) || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      ...(typeof t?.title === "string" && t.title.trim() ? { title: swap(t.title.slice(0, 20)) } : {}),
      ...(typeof t?.icon === "string" ? { icon: t.icon } : {}),
    });
  }
  return out.length ? out : BUILTIN_TABS.map((id) => ({ id }));
};
