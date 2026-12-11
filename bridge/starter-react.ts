// The React starter of an own screen (bridge/skills/yonder-screens/starter-react/): React, Base UI and a build to one
// page. The imports are text, so the compiled bridge contains the files. `customize` with new and from "react" writes
// them into a new theme folder (starter in bridge/ui.ts), and the skill folder has them too (bridge/skill.ts).
// @ts-expect-error: a .jsx or .js file as text has no type; Bun gives the text.
import APP from "./skills/yonder-screens/starter-react/src/App.jsx" with { type: "text" };
import CSS from "./skills/yonder-screens/starter-react/src/app.css" with { type: "text" };
// @ts-expect-error: a .jsx or .js file as text has no type; Bun gives the text.
import MAIN from "./skills/yonder-screens/starter-react/src/main.jsx" with { type: "text" };
import HTML from "./skills/yonder-screens/starter-react/index.html" with { type: "text" };
import PKG from "./skills/yonder-screens/starter-react/package.json" with { type: "text" };
import THEME from "./skills/yonder-screens/starter-react/theme.json" with { type: "text" };
// @ts-expect-error: a .jsx or .js file as text has no type; Bun gives the text.
import VITE from "./skills/yonder-screens/starter-react/vite.config.js" with { type: "text" };

export const REACT_STARTER: Record<string, string> = {
  "theme.json": THEME as unknown as string,
  "package.json": PKG as unknown as string,
  "vite.config.js": VITE as unknown as string,
  "index.html": HTML as unknown as string,
  "src/main.jsx": MAIN as unknown as string,
  "src/App.jsx": APP as unknown as string,
  "src/app.css": CSS as unknown as string,
};
