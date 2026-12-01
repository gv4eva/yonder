// Settings › Marketplace (docs/wiki/marketplace.md): the themes of the list of yonder.so, as rows on the phone and as a
// grid on the computer. A tap on an entry opens its page: the pictures in a slider, the author, the descriptions, what
// the theme can do, and Install, Tell your agent and View on GitHub. Install shows the theme live with "Keep X?", as
// Settings › Appearance does (PreviewBar in src/Looks.tsx). A yonder://marketplace link opens the page of an entry
// (`entry`), and never installs.
import { useEffect, useRef, useState } from "react";
import type { Entry } from "../bridge/marketplace";
import { yonder } from "./api";
import { useSwipeBack } from "./App";
import { android, openLink, phone } from "./bridge";
import { Icon } from "./icons";
import { installTheme, loadMarket, lookId, pickScreen, preview, SAMPLES, useLook, type Market } from "./look";
import { colorsOf, Swatch } from "./Looks";

const own = (e: Entry) => Object.hasOwn(SAMPLES, e.theme.builtin);
// The iPhone lists a theme that is not built in only when it is a style: an app of the App Store downloads no page.
const listed = (e: Entry) => own(e) || android || !phone || !(e.theme.screen || e.theme.files.some((f) => f.name === "page.html"));

// The look of the app now, and the pictures of an entry in a look. A picture whose name ends in "-dark" shows the dark
// look (docs/wiki/marketplace.md). An entry with pictures of one look only shows them in both looks.
const appLook = () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");
const isDark = (p: string) => /-dark\.[a-z]+$/.test(p);
const shotsOf = (e: Entry, look: string) => {
  const mine = e.pictures.filter((p) => isDark(p) === (look === "dark"));
  return mine.length ? mine : e.pictures;
};
const bothLooks = (e: Entry) => e.pictures.some(isDark) && e.pictures.some((p) => !isDark(p));

// A picture of a theme has an empty band at its top and its bottom, where the phone draws its own parts. So the status
// bar, the Dynamic Island and the home bar go over it, each sized as a part of the width of the picture (src/app.css).
// An entry with no picture, as in the demo, shows the swatch of its built-in theme.
function Shot({ e, src }: { e: Entry; src?: string }) {
  if (!src) return own(e) ? <Swatch colors={colorsOf(SAMPLES[e.theme.builtin])} dark={appLook() === "dark"} /> : null;
  return (
    <span className="market-shot">
      <img src={src} alt="" loading="lazy" draggable={false} />
      <span className="market-status">
        9:41
        <svg viewBox="0 0 50 12" aria-hidden>
          <path d="M0 8h3v4H0zM5 5.5h3V12H5zM10 3h3v9h-3zM15 0h3v12h-3z" />
          <rect x="27" y="0.5" width="20" height="11" rx="3.2" fill="none" stroke="currentColor" opacity="0.45" />
          <rect x="28.5" y="2" width="17" height="8" rx="2" />
          <path d="M48.5 4v4a2 2 0 0 0 0-4z" opacity="0.45" />
        </svg>
      </span>
      <i className="market-island" />
      <i className="market-home" />
    </span>
  );
}

function Author({ e }: { e: Entry }) {
  return (
    <span className="market-by">
      {e.author.picture && <img src={e.author.picture} alt="" draggable={false} />}
      {e.author.name}
      {e.author.official && <Icon name="check" size={14} />}
    </span>
  );
}

export function Marketplace({ entry = "", onPreview }: { entry?: string; onPreview: () => void }) {
  useLook();
  const [market, setMarket] = useState<Market>();
  const [error, setError] = useState("");
  const [open, setOpen] = useState(entry);
  const [busy, setBusy] = useState("");
  const [told, setTold] = useState(false);
  const [at, setAt] = useState(0);
  // The look of the pictures of an entry: first the look of the app, and the person can show the other look.
  const [look, setLook] = useState(appLook);
  const slides = useRef<HTMLDivElement>(null);
  const edge = useSwipeBack(() => setOpen(""));
  const fail = (e: unknown) => setError((e as Error).message);
  useEffect(() => void loadMarket().then(setMarket, fail), []);
  useEffect(() => (setTold(false), setAt(0), setError(""), setLook(appLook())), [open]);

  const inUse = lookId().split("@")[0];
  const screenOf = (e: Entry) => (own(e) ? e.theme.builtin : market?.here[e.id]);
  // Install shows the theme live, and Keep of the bar uses it. A theme that the app does not have comes from the bridge
  // first, which checks each file. Use shows a theme that is already on the computer at once.
  const get = (e: Entry) => {
    const screen = screenOf(e);
    if (screen && !own(e)) return void pickScreen(screen).catch(fail);
    setError("");
    setBusy(e.id);
    void (screen ? Promise.resolve(screen) : installTheme(e.id))
      .then((s) => (setMarket((m) => m && { ...m, here: { ...m.here, [e.id]: s } }), preview(s)))
      .then(onPreview, fail)
      .finally(() => setBusy(""));
  };
  const button = (e: Entry) => {
    const screen = screenOf(e);
    const on = screen === inUse;
    return (
      <button className={on ? "market-get" : "market-get primary"} disabled={on || !!busy} onClick={() => get(e)}>
        {busy === e.id ? "…" : on ? "In use" : screen && !own(e) ? "Use" : "Install"}
      </button>
    );
  };
  // The task names the entry only by its id, which has no free text, so a list cannot put its own words into a task.
  const tell = (e: Entry) => {
    setTold(true);
    yonder.mice.start(`Install the theme ${e.id} from the Yonder Marketplace with the marketplace tool of Yonder, and use it.`).catch((x) => (setTold(false), fail(x)));
  };

  const list = (market?.entries ?? []).filter(listed);
  const one = list.find((x) => x.id === open);
  return (
    <div className="settings-panel">
      <div className={phone ? "group" : "market-grid"}>
        {list.map((e) => (
          <div key={e.id} className={phone ? "row market-row" : "market-card"}>
            <button className="market-open" onClick={() => setOpen(e.id)}>
              <span className="market-pv">
                <Shot e={e} src={shotsOf(e, appLook())[0]} />
              </span>
              <span>
                {e.name}
                <small>
                  <Author e={e} />
                </small>
              </span>
            </button>
            {button(e)}
          </div>
        ))}
      </div>
      {!one && error && <p className="page-note">{error}</p>}
      {one && (
        <div className="page">
          <div ref={edge} className="page-body">
            <div className="page-head">
              <button className="icon page-back" data-native="entry-back" data-icon="back" data-glyph="22" onClick={() => setOpen("")} title="Marketplace" aria-label="Back to Marketplace">
                <Icon name="back" />
              </button>
              <h1 className="page-title">{one.name}</h1>
            </div>
            <div className="market-entry">
              {one.pictures.length > 0 && (
                <div className="market-gallery">
                  <div ref={slides} className="market-slides" onScroll={(ev) => setAt(Math.round(ev.currentTarget.scrollLeft / ev.currentTarget.clientWidth))}>
                    {shotsOf(one, look).map((p) => (
                      <span key={p} className="market-pv">
                        <Shot e={one} src={p} />
                      </span>
                    ))}
                  </div>
                  {shotsOf(one, look).length > 1 && (
                    <div className="market-dots">
                      {shotsOf(one, look).map((p, n) => (
                        <button key={p} aria-label={`Picture ${n + 1}`} aria-current={n === at || undefined} onClick={() => slides.current?.scrollTo({ left: n * slides.current.clientWidth, behavior: "smooth" })} />
                      ))}
                    </div>
                  )}
                  {bothLooks(one) && (
                    <div className="seg market-look">
                      {["light", "dark"].map((l) => (
                        <button key={l} className={look === l ? "on" : undefined} aria-pressed={look === l} onClick={() => (setLook(l), setAt(0), slides.current?.scrollTo({ left: 0 }))}>
                          {l === "light" ? "Light" : "Dark"}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <div className="market-info">
                <Author e={one} />
                <p className="market-lead">{one.about}</p>
                <div className="market-acts">
                  {button(one)}
                  <button className="market-get" disabled={told} onClick={() => tell(one)}>
                    {told ? "Agent started" : "Tell your agent"}
                  </button>
                  {one.source && (
                    <button className="market-get" onClick={() => void openLink(one.source)}>
                      View on GitHub
                    </button>
                  )}
                </div>
                {error && <p className="page-note">{error}</p>}
                {one.long && <p>{one.long}</p>}
                {one.can.length > 0 && (
                  <dl>
                    <dt>Can</dt>
                    {one.can.map((line) => (
                      <dd key={line}>{line}</dd>
                    ))}
                  </dl>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
