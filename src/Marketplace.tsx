// Settings › Marketplace (docs/wiki/marketplace.md): the themes and the packs of sounds of the list of yonder.so, as
// rows on the phone and as a grid on the computer, with a tab for each kind when both kinds have entries. A tap on an
// entry opens its page: the pictures in a slider, the author, the descriptions, a play button for each sound of a pack,
// what the entry can do, and Install, Tell your agent and View on GitHub. Install shows a theme live with "Keep X?", as
// Settings › Appearance does (PreviewBar in src/Looks.tsx). Install of a pack uses it at once with "Keep X?", and Back
// goes back to the sounds before it. A yonder://marketplace link opens the page of an entry (`entry`), and never
// installs.
import { useEffect, useRef, useState } from "react";
import type { Entry, Sounds } from "../bridge/marketplace";
import { yonder } from "./api";
import { useSwipeBack } from "./App";
import { android, loadSoundPacks, openLink, phone, playSound, soundPacks, warmSounds } from "./bridge";
import { Icon } from "./icons";
import { installPack, installTheme, loadMarket, lookId, pickScreen, preview, SAMPLES, useLook, type Market } from "./look";
import { colorsOf, Swatch } from "./Looks";
import { syncPhoneConfig } from "./phone-config";
import { BUILTIN, EVENTS, fileFor, packInUse, usePack } from "./sounds";

const own = (e: Entry) => (e.kind === "theme" ? Object.hasOwn(SAMPLES, e.theme.builtin) : Object.hasOwn(BUILTIN, e.sounds.builtin));
// The iPhone lists a theme that is not built in only when it is a style: an app of the App Store downloads no page.
const listed = (e: Entry) => e.kind === "sounds" || own(e) || android || !phone || !(e.theme.screen || e.theme.files.some((f) => f.name === "page.html"));
const KINDS = { theme: "Themes", sounds: "Sounds" };
const value = (key: string) => localStorage.getItem(key);
// Sets the sound of each key, or the default for null, and gives the values before, for Back. A pack on trial does not
// go to phone.json until Keep.
function setSounds(values: Record<string, string | null>, sync = true) {
  const before = Object.fromEntries(Object.keys(values).map((k) => [k, value(k)]));
  for (const [k, v] of Object.entries(values)) v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v);
  if (sync) syncPhoneConfig();
  warmSounds();
  return before;
}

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
// A pack with no picture shows a speaker.
function Shot({ e, src }: { e: Entry; src?: string }) {
  if (!src && e.kind === "sounds") return <Icon name="volume" size={phone ? 24 : 40} />;
  if (!src) return e.kind === "theme" && own(e) ? <Swatch colors={colorsOf(SAMPLES[e.theme.builtin])} dark={appLook() === "dark"} /> : null;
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
  const [kind, setKind] = useState<Entry["kind"]>("theme");
  // The pack that an install uses now, with the sounds before it, until Keep, Back or 30 seconds.
  const [keep, setKeep] = useState<{ name: string; before: Record<string, string | null> }>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The look of the pictures of an entry: first the look of the app, and the person can show the other look.
  const [look, setLook] = useState(appLook);
  const slides = useRef<HTMLDivElement>(null);
  const edge = useSwipeBack(() => setOpen(""));
  const fail = (e: unknown) => setError((e as Error).message);
  useEffect(() => void loadMarket().then(setMarket, fail), []);
  useEffect(() => (setTold(false), setAt(0), setError(""), setLook(appLook())), [open]);

  const inUse = lookId().split("@")[0];
  const screenOf = (e: Entry) => (e.kind === "sounds" ? (own(e) ? e.sounds.builtin : market?.here[e.id]) : own(e) ? e.theme.builtin : market?.here[e.id]);
  const packOf = (name?: string) => soundPacks().find((p) => p.name === name);
  const ends = (back: boolean) => {
    clearTimeout(timer.current);
    if (back && keep) setSounds(keep.before);
    else syncPhoneConfig();
    setKeep(undefined);
  };
  // A pack on trial goes back when the page closes with no answer, as after 30 seconds.
  const trial = useRef(keep);
  trial.current = keep;
  useEffect(() => () => (clearTimeout(timer.current), void (trial.current && setSounds(trial.current.before))), []);
  // A pack uses its sounds at once. Install shows "Keep X?", and Use of a pack that is here needs no question, as for a
  // theme.
  const usePackOf = (e: Sounds, name: string, ask: boolean) => {
    const pack = packOf(name);
    if (!pack) throw new Error(`${e.name} is not on this computer.`);
    const before = setSounds(usePack(pack, value), !ask);
    if (!ask) return setMarket((m) => m && { ...m });
    clearTimeout(timer.current);
    setKeep({ name: e.name, before });
    timer.current = setTimeout(() => (setSounds(before), setKeep(undefined)), 30_000);
  };
  const getPack = (e: Sounds) => {
    const name = screenOf(e);
    if (name && !own(e)) return void usePackOf(e, name, false);
    setError("");
    setBusy(e.id);
    void (name ? Promise.resolve(name) : installPack(e.id))
      .then(async (n) => (setMarket((m) => m && { ...m, here: { ...m.here, [e.id]: n } }), await loadSoundPacks(), usePackOf(e, n, true)))
      .catch(fail)
      .finally(() => setBusy(""));
  };
  // The play button of a sound: the file on this computer, else the file through the bridge, with the checks of an
  // install and no save.
  const listen = (e: Sounds, event: string) => {
    const file = fileFor(e.sounds, event)!.name;
    const name = screenOf(e);
    playSound(name ? `/sounds/${name}/${file}` : `/marketplace?play=${encodeURIComponent(e.id)}&file=${file}`);
  };
  // Install shows the theme live, and Keep of the bar uses it. A theme that the app does not have comes from the bridge
  // first, which checks each file. Use shows a theme that is already on the computer at once.
  const get = (e: Entry) => {
    if (e.kind === "sounds") return getPack(e);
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
    const pack = e.kind === "sounds" && packOf(screen);
    const on = pack ? packInUse(pack, value, soundPacks()) : e.kind === "theme" && screen === inUse;
    return (
      <button className={on ? "market-get" : "market-get primary"} disabled={on || !!busy} onClick={() => get(e)}>
        {busy === e.id ? "…" : on ? "In use" : screen && !own(e) ? "Use" : "Install"}
      </button>
    );
  };
  // The task names the entry only by its id, which has no free text, so a list cannot put its own words into a task.
  const tell = (e: Entry) => {
    setTold(true);
    yonder.mice.start(`Install the ${e.kind === "sounds" ? "sound pack" : "theme"} ${e.id} from the Yonder Marketplace with the marketplace tool of Yonder, and use it.`).catch((x) => (setTold(false), fail(x)));
  };

  const all = (market?.entries ?? []).filter(listed);
  const kinds = (Object.keys(KINDS) as Entry["kind"][]).filter((k) => all.some((e) => e.kind === k));
  const list = all.filter((e) => e.kind === (kinds.includes(kind) ? kind : kinds[0]));
  const one = all.find((x) => x.id === open);
  return (
    <div className="settings-panel">
      {kinds.length > 1 && (
        <div className="seg market-kinds">
          {kinds.map((k) => (
            <button key={k} className={list[0]?.kind === k ? "on" : undefined} onClick={() => setKind(k)}>
              {KINDS[k]}
            </button>
          ))}
        </div>
      )}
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
                {one.kind === "sounds" && (
                  <ul className="market-sounds">
                    {EVENTS.filter((ev) => fileFor(one.sounds, ev.id)).map((ev) => (
                      <li key={ev.id}>
                        {ev.row}
                        <button className="market-play" aria-label={`Play ${ev.row}`} onClick={() => listen(one, ev.id)}>
                          <Icon name="play" size={14} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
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
      {keep && (
        <div className="keep-bar market-keep" role="dialog" aria-label={`Keep ${keep.name}?`}>
          <span>
            Keep {keep.name}?
            <small>Back by itself in 30 s</small>
          </span>
          <button onClick={() => ends(true)}>Back</button>
          <button className="go" onClick={() => ends(false)}>
            Keep
          </button>
        </div>
      )}
    </div>
  );
}
