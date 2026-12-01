// The look button of the demo (docs/wiki/playground.md): a glass circle at the bottom right, and a card with each
// built-in look and Light, Dark and System. A tap on a look uses it at once on the sample agents, and the card has no
// scrim, so the demo under it still takes taps. The Look step of the setup opens the demo with the card open, and
// Continue goes back to the setup.
import { useState } from "react";
import { Icon } from "./icons";
import { pickScreen, SAMPLES, useLook } from "./look";
import { colorsOf, Swatch } from "./Looks";
import { leavePlayground, setupLook } from "./playground";

const THEMES = [
  ["light", "Light"],
  ["dark", "Dark"],
  ["system", "System"],
] as const;

export function LookBubble({ theme, setTheme }: { theme: string; setTheme: (t: string) => void }) {
  const look = useLook();
  const [open, setOpen] = useState(setupLook);
  const id = look.id.split("@")[0];
  const dark = document.documentElement.dataset.theme === "dark";
  return (
    <>
      {open && (
        <div className="look-card" role="dialog" aria-label="Look">
          <div className="look-grid">
            {Object.entries(SAMPLES).map(([l, sample]) => (
              <button key={l} className={id === l ? "on" : undefined} aria-pressed={id === l} onClick={() => void pickScreen(l).catch(() => {})}>
                <Swatch colors={colorsOf(sample)} dark={dark} />
                <span className="look-name">{sample.name}</span>
              </button>
            ))}
          </div>
          <div className="look-themes">
            {THEMES.map(([t, name]) => (
              <button key={t} className={theme === t ? "on" : undefined} aria-pressed={theme === t} onClick={() => setTheme(t)}>
                {name}
              </button>
            ))}
          </div>
          {setupLook && (
            <button className="look-go" onClick={leavePlayground}>
              Continue
            </button>
          )}
        </div>
      )}
      <button className="icon look-bubble" data-native="look-bubble" data-icon="palette" data-glyph="20" aria-label="Look" aria-expanded={open} title="Look" onClick={() => setOpen(!open)}>
        <Icon name="palette" />
      </button>
    </>
  );
}
