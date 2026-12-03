// Settings › Marketplace (docs/wiki/marketplace.md): the themes, the packs of sounds and the orbs of the list of
// yonder.so, as rows on the phone and as a grid on the computer, with a search, and a tab for each kind when two kinds
// have entries. A tap on an entry opens its page: the pictures in a slider (or the orb, which moves), the author, the
// descriptions, a play button for each sound of a pack, what the entry can do, and Install, Tell your agent and View on
// GitHub. Install shows a theme live with "Keep X?", as Settings › Appearance does (PreviewBar in src/Looks.tsx).
// Install of a pack or an orb uses it at once with "Keep X?", and Back goes back to the choice before it. An entry that
// the computer has says Use, also a built-in one: nothing downloads. A yonder://marketplace link opens the page of an
// entry (`entry`), and never installs.
// A speech model shows the logo of its maker, and its page has "Where it runs" (each source, with the key field of a
// service) and "Try it" (src/speech.ts, bridge/speech.ts).
import { useEffect, useRef, useState } from "react";
import type { Entry, Orb as OrbEntry, Sounds, Source, Speech } from "../bridge/marketplace";
import { yonder } from "./api";
import { useSwipeBack } from "./App";
import { android, bridgeFetch, decodeAudio, loadOrbs, loadSoundPacks, openLink, orbs, phone, playSound, say, soundPacks, warmSounds } from "./bridge";
import { dictate, type Dictation } from "./dictate";
import { Icon } from "./icons";
import { installOrb, installPack, installSpeech, installTheme, loadMarket, lookId, orbValues, pickScreen, preview, SAMPLES, setKey, useLook, type Market } from "./look";
import { colorsOf, Swatch } from "./Looks";
import { Orb } from "./Orb";
import { BUILTIN as ORBS, orbFor, type OrbValues } from "./orbs";
import { syncPhoneConfig } from "./phone-config";
import { BUILTIN, EVENTS, fileFor, packInUse, usePack } from "./sounds";
import { DITHER_SIZE, ditherPath } from "./dither";
import { choiceOf, LOCAL, SERVICE, SOURCES, STREAMS } from "./speech";
import { saved } from "./account";

const own = (e: Entry) =>
  e.kind === "theme" ? Object.hasOwn(SAMPLES, e.theme.builtin) : e.kind === "orb" ? Object.hasOwn(ORBS, e.orb.builtin) : e.kind === "sounds" && Object.hasOwn(BUILTIN, e.sounds.builtin);
// The iPhone lists a theme that is not built in only when it is a style: an app of the App Store downloads no page. An
// orb is data, so each phone lists it.
const listed = (e: Entry) => e.kind !== "theme" || own(e) || android || !phone || !(e.theme.screen || e.theme.files.some((f) => f.name === "page.html"));
// The turning icon of an install in progress. The bridge reports no percent, so the icon only shows that it works.
const SPIN = (
  <span className="spin" role="img" aria-label="Installing">
    <Icon name="refresh" size={14} />
  </span>
);
// The tabs of the section. A speech model goes into Speech to text or Voices by its slot, so a person sees at once which
// kind it is.
const KINDS = { theme: "Themes", sounds: "Sounds", orb: "Orbs", stt: "Speech to text", tts: "Voices" };
type Tab = keyof typeof KINDS;
const tabOf = (e: Entry): Tab | undefined => (e.kind === "speech" ? e.speech.slot : (e.kind as Tab));
const value = (key: string) => localStorage.getItem(key);
// Sets each key of a choice (the sounds or the orb), or the default for null, and gives the values before, for Back. A
// pack or an orb on trial does not go to phone.json until Keep.
function setChoice(values: Record<string, string | null>, sync = true) {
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
// A pack with no picture shows a speaker, and an orb shows itself, with a soft voice on its page (`live`).
// A speech model shows the logo of its maker, or the dithered orb of its name.
function Shot({ e, src, orb, live }: { e: Entry; src?: string; orb?: OrbValues; live?: boolean }) {
  if (e.kind === "speech") return e.speech.logo ? <Logo url={e.speech.logo} className="market-model" /> : <Face seed={e.speech.maker} className="market-model" />;
  if (!src && e.kind === "sounds") return <Icon name="volume" size={phone ? 24 : 40} />;
  if (!src && e.kind === "orb") return orb ? <span className="market-orb"><Orb listening={!!live} levels={soft} values={orb} /></span> : null;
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

// A soft voice that comes and goes, for the orb on the page of an orb.
const soft = () => ({ mic: 0.015 + 0.012 * Math.sin(performance.now() / 450) });

// The logo of a maker is a mask, so it takes the color of the text in both looks, as on yonder.so.
const Logo = ({ url, className }: { url: string; className: string }) => <i className={className} style={{ ["--src" as string]: `url("${url}")` }} />;
// The picture of a maker with no logo: a dithered orb in the color of the text (src/dither.ts).
const Face = ({ seed, className }: { seed: string; className: string }) => (
  <svg className={`${className} market-face`} viewBox={`0 0 ${DITHER_SIZE} ${DITHER_SIZE}`} shapeRendering="crispEdges" aria-hidden="true">
    <path d={ditherPath(seed)} fill="currentColor" />
  </svg>
);

// The author of an entry, or the maker of a speech model with its logo.
function Author({ e }: { e: Entry }) {
  if (e.kind === "speech")
    return (
      <span className="market-by">
        {e.speech.logo ? <Logo url={e.speech.logo} className="market-maker" /> : <Face seed={e.speech.maker} className="market-maker" />}
        {e.speech.maker}
      </span>
    );
  return (
    <span className="market-by">
      {e.author.picture && <img src={e.author.picture} alt="" draggable={false} />}
      {e.author.name}
      {e.author.official && <Icon name="check" size={14} />}
    </span>
  );
}

// Try it of a speech model. Speech to text records a sentence with the dictation of the app, and shows the text of the
// picked source. Text to speech speaks the text of the field with the picked source. A source that is not ready shows
// the sample of the list, through the bridge: the text that the model wrote from a recording of SENTENCE, or its sound.
const SENTENCE = "Start an agent in the landing project and make the hero shorter.";
function Try({ e, choice, ready, onError }: { e: Speech; choice: string; ready: boolean; onError: (e: unknown) => void }) {
  const [text, setText] = useState("");
  const [words, setWords] = useState(SENTENCE);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const rec = useRef<Dictation>(undefined);
  const sample = `/marketplace?sample=${encodeURIComponent(e.id)}`;
  useEffect(() => () => rec.current?.cancel(), []);
  useEffect(() => {
    setText("");
    if (!ready && e.speech.slot === "stt" && e.speech.sample) void bridgeFetch(sample).then((r) => (r.ok ? r.text() : "")).then((t) => setText(t.trim()), () => {});
  }, [e.id, choice, ready]);
  if (e.speech.slot === "tts") {
    const speak = async () => {
      const r = ready
        ? await bridgeFetch("/speak", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: words, voice: saved()?.account.voice || "liora", tts: choice }) })
        : await bridgeFetch(sample);
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? `The bridge answered ${r.status}.`);
      say(await decodeAudio(await r.arrayBuffer()), () => {});
    };
    return (
      <div className="market-try">
        <input value={words} readOnly={!ready} onChange={(ev) => setWords(ev.target.value)} aria-label="The text to speak" />
        <button className="market-play" disabled={busy || (!ready && !e.speech.sample) || !words.trim()} aria-label="Speak the text" onClick={() => (setBusy(true), speak().catch(onError).finally(() => setBusy(false)))}>
          <Icon name="play" size={14} />
        </button>
      </div>
    );
  }
  const tap = async () => {
    const now = rec.current;
    rec.current = undefined;
    if (!now) {
      setListening(true);
      rec.current = await dictate((t) => setText(t), (m) => (onError(new Error(m)), (rec.current = undefined), setListening(false)), undefined, choice).catch((x) => (setListening(false), Promise.reject(x)));
      return;
    }
    setListening(false);
    setBusy(true);
    const out = await now.stop().finally(() => setBusy(false));
    setText(typeof out === "string" ? out : "");
  };
  return (
    <div className="market-try">
      <button className="market-play" disabled={!ready || busy} aria-label={listening ? "Stop" : "Say a sentence"} onClick={() => (setText(""), tap().catch(onError))}>
        <Icon name={listening ? "stop" : "mic"} size={14} />
      </button>
      <p>{busy ? "…" : text}</p>
    </div>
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
  const [kind, setKind] = useState<Tab>("theme");
  const [query, setQuery] = useState("");
  // The values of each orb that is not on this computer, from the bridge, after the page of the orb opened.
  // shortcut: the card of such an orb is empty until its page opens, because the list has no values; put the values in
  // the list when orbs of the community come.
  const [seen, setSeen] = useState<Record<string, OrbValues>>({});
  // The pack or the orb that an install uses now, with the choice before it, until Keep, Back or 30 seconds.
  const [keep, setKeep] = useState<{ name: string; before: Record<string, string | null> }>();
  // The source that the person picked on the page of each speech model, and the draft of a key.
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The look of the pictures of an entry: first the look of the app, and the person can show the other look.
  const [look, setLook] = useState(appLook);
  const slides = useRef<HTMLDivElement>(null);
  const edge = useSwipeBack(() => setOpen(""));
  const fail = (e: unknown) => setError((e as Error).message);
  useEffect(() => void loadMarket().then(setMarket, fail), []);
  useEffect(() => (setTold(false), setAt(0), setError(""), setLook(appLook()), setDraft("")), [open]);

  const inUse = lookId().split("@")[0];
  const screenOf = (e: Entry) => (own(e) ? (e.kind === "sounds" ? e.sounds.builtin : e.kind === "orb" ? e.orb.builtin : e.kind === "theme" ? e.theme.builtin : undefined) : market?.here[e.id]);
  const orbOf = (e: Entry) => (e.kind === "orb" ? (orbs().find((o) => o.name === screenOf(e))?.values ?? seen[e.id]) : undefined);
  // The page of an orb that this computer does not have gets its values from the bridge, which checks them.
  useEffect(() => {
    const e = market?.entries.find((x) => x.id === open);
    if (e?.kind === "orb" && !orbOf(e)) orbValues(e.id).then((v) => setSeen((s) => ({ ...s, [e.id]: v })), fail);
  }, [open, market]);
  const packOf = (name?: string) => soundPacks().find((p) => p.name === name);
  const ends = (back: boolean) => {
    clearTimeout(timer.current);
    if (back && keep) setChoice(keep.before);
    else syncPhoneConfig();
    setKeep(undefined);
  };
  // A pack on trial goes back when the page closes with no answer, as after 30 seconds.
  const trial = useRef(keep);
  trial.current = keep;
  useEffect(() => () => (clearTimeout(timer.current), void (trial.current && setChoice(trial.current.before))), []);
  // A pack or an orb is in use at once. Install shows "Keep X?", and Use of an entry that is here needs no question, as
  // for a theme.
  const useChoice = (e: Entry, values: Record<string, string>, ask: boolean) => {
    const before = setChoice(values, !ask);
    if (!ask) return setMarket((m) => m && { ...m });
    clearTimeout(timer.current);
    setKeep({ name: e.name, before });
    timer.current = setTimeout(() => (setChoice(before), setKeep(undefined)), 30_000);
  };
  const usePackOf = (e: Sounds, name: string, ask: boolean) => {
    const pack = packOf(name);
    if (!pack) throw new Error(`${e.name} is not on this computer.`);
    useChoice(e, usePack(pack, value), ask);
  };
  const getOrb = (e: OrbEntry) => {
    const name = screenOf(e);
    if (name && !own(e)) return useChoice(e, { orb: name }, false);
    setError("");
    setBusy(e.id);
    void (name ? Promise.resolve(name) : installOrb(e.id))
      .then(async (n) => (setMarket((m) => m && { ...m, here: { ...m.here, [e.id]: n } }), await loadOrbs(), useChoice(e, { orb: n }, true)))
      .catch(fail)
      .finally(() => setBusy(""));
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
  // A speech model: the state of each source (states in bridge/speech.ts), and the source of the page: the one that the
  // person picked, else the one in use, else the first that is ready, else the first.
  const statesOf = (e: Speech) => market?.speech?.[e.id] ?? {};
  const inUseOf = (e: Speech) => e.speech.sources.find((x) => statesOf(e)[x.id] === "" && choiceOf(e.id, x.id) === (value(e.speech.slot) ?? ""));
  const sourceOf = (e: Speech): Source =>
    e.speech.sources.find((x) => x.id === picked[e.id]) ?? inUseOf(e) ?? e.speech.sources.find((x) => statesOf(e)[x.id] === "") ?? e.speech.sources[0];
  const reload = () => loadMarket().then(setMarket);
  // Use makes the model of the source the choice of its slot at once, with no question: a choice of a slot shows
  // nothing to keep. Install gets the program of the local source with the code of the Tools section, in the
  // background, and uses it when it is ready.
  const useSpeech = (e: Speech) => {
    const choice = choiceOf(e.id, sourceOf(e).id) ?? "";
    setChoice({ [e.speech.slot]: choice });
    setMarket((m) => m && { ...m });
  };
  const getSpeech = (e: Speech) => {
    if (statesOf(e)[sourceOf(e).id] === "") return useSpeech(e);
    setError("");
    setBusy(e.id);
    void installSpeech(e.id)
      .then(async () => {
        for (let n = 0; n < 300; n++) {
          await new Promise((r) => setTimeout(r, 2000));
          const m = await loadMarket();
          setMarket(m);
          const st = m.speech?.[e.id]?.local;
          if (st === "") return useSpeech(e);
          if (st !== "busy") throw new Error(`The install of ${e.name} did not finish. Settings › Plugins shows the error.`);
        }
      })
      .catch(fail)
      .finally(() => setBusy(""));
  };
  const saveKey = (source: string) => {
    if (!draft.trim()) return;
    setDraft("");
    void setKey(source, draft).then(reload).catch(fail);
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
    if (e.kind === "speech") return getSpeech(e);
    if (e.kind === "sounds") return getPack(e);
    if (e.kind === "orb") return getOrb(e);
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
    if (e.kind === "speech") {
      const st = statesOf(e)[sourceOf(e).id];
      const on = st === "" && inUseOf(e) === sourceOf(e);
      return (
        <button className={on ? "market-get" : "market-get primary"} disabled={on || !!busy || (st !== "" && st !== "install")} onClick={() => get(e)}>
          {busy === e.id || st === "busy" ? SPIN : on ? "In use" : st === "install" ? "Install" : "Use"}
        </button>
      );
    }
    const screen = screenOf(e);
    const pack = e.kind === "sounds" && packOf(screen);
    const on = pack ? packInUse(pack, value, soundPacks()) : e.kind === "orb" ? screen === orbFor(value("orb"), orbs()).name : e.kind === "theme" && screen === inUse;
    return (
      <button className={on ? "market-get" : "market-get primary"} disabled={on || !!busy} onClick={() => get(e)}>
        {busy === e.id ? SPIN : on ? "In use" : screen ? "Use" : "Install"}
      </button>
    );
  };
  // The task names the entry only by its id, which has no free text, so a list cannot put its own words into a task.
  const tell = (e: Entry) => {
    setTold(true);
    yonder.mice.start(`Install the ${e.kind === "sounds" ? "sound pack" : e.kind === "orb" ? "orb" : e.kind === "speech" ? (e.speech.slot === "stt" ? "speech to text model" : "voice") : "theme"} ${e.id} from the Yonder Marketplace with the marketplace tool of Yonder, and use it.`).catch((x) => (setTold(false), fail(x)));
  };

  const all = (market?.entries ?? []).filter(listed);
  const kinds = (Object.keys(KINDS) as Tab[]).filter((k) => all.some((e) => tabOf(e) === k));
  const shown = kinds.includes(kind) ? kind : kinds[0];
  // A search looks in the name and the description of each kind, as the page of yonder.so does.
  const words = query.trim().toLowerCase();
  const list = all.filter((e) => (words ? `${e.name} ${e.about}`.toLowerCase().includes(words) : tabOf(e) === shown));
  const one = all.find((x) => x.id === open);
  const pictures = one ? shotsOf(one, look) : [];
  const slide = (n: number) => slides.current?.scrollTo({ left: n * slides.current.clientWidth, behavior: "smooth" });
  return (
    <div className="settings-panel">
      <div className="market-tools">
        {kinds.length > 1 && (
          <div className="seg market-kinds">
            {kinds.map((k) => (
              <button key={k} className={!words && shown === k ? "on" : undefined} onClick={() => (setKind(k), setQuery(""))}>
                {KINDS[k]}
              </button>
            ))}
          </div>
        )}
        <label className="settings-search market-search">
          <Icon name="search" size={16} />
          <input type="search" value={query} onChange={(ev) => setQuery(ev.target.value)} placeholder="Search" aria-label="Search the Marketplace" autoCorrect="off" autoCapitalize="off" spellCheck={false} />
        </label>
      </div>
      <div className={phone ? "group" : "market-grid"}>
        {list.map((e) => (
          <div key={e.id} className={phone ? "row market-row" : "market-card"}>
            <button className="market-open" onClick={() => setOpen(e.id)}>
              <span className="market-pv">
                <Shot e={e} src={shotsOf(e, appLook())[0]} orb={orbOf(e)} />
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
              {(one.kind === "orb" || one.kind === "speech") && one.pictures.length === 0 && (
                <div className="market-gallery">
                  <span className="market-pv">
                    <Shot e={one} orb={orbOf(one)} live />
                  </span>
                </div>
              )}
              {one.pictures.length > 0 && (
                <div className="market-gallery">
                  {/* A finger swipes the pictures. A mouse has the arrows too, which a touch screen hides (app.css). */}
                  <div className="market-stage">
                    <div ref={slides} className="market-slides" onScroll={(ev) => setAt(Math.round(ev.currentTarget.scrollLeft / ev.currentTarget.clientWidth))}>
                      {pictures.map((p) => (
                        <span key={p} className="market-pv">
                          <Shot e={one} src={p} />
                        </span>
                      ))}
                    </div>
                    {pictures.length > 1 && (
                      <>
                        <button className="icon market-arrow prev" disabled={at === 0} onClick={() => slide(at - 1)} title="Picture before" aria-label="Picture before">
                          <Icon name="back" />
                        </button>
                        <button className="icon market-arrow next" disabled={at >= pictures.length - 1} onClick={() => slide(at + 1)} title="Next picture" aria-label="Next picture">
                          <Icon name="forward" />
                        </button>
                      </>
                    )}
                  </div>
                  {pictures.length > 1 && (
                    <div className="market-dots">
                      {pictures.map((p, n) => (
                        <button key={p} aria-label={`Picture ${n + 1}`} aria-current={n === at || undefined} onClick={() => slide(n)} />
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
                {one.kind === "speech" && (
                  <>
                    <h3 className="market-head">Where it runs</h3>
                    <div className="market-sources" role="radiogroup" aria-label="Where it runs">
                      {one.speech.sources.map((x) => {
                        const st = statesOf(one)[x.id];
                        return (
                          <button key={x.id} role="radio" aria-checked={sourceOf(one) === x} onClick={() => (setPicked((p) => ({ ...p, [one.id]: x.id })), setDraft(""))}>
                            <i />
                            {x.id === "local" && LOCAL[one.id]?.mac ? "This Mac" : SOURCES[x.id]}
                            <span>{st === "key" ? "Needs a key" : st === "install" && x.gb ? `${x.gb} GB` : st === "busy" ? "…" : st === "none" ? "Not available" : STREAMS.includes(x.id) ? "Live" : ""}</span>
                          </button>
                        );
                      })}
                      {/* The key of a service goes into .env of the computer. The field shows only whether a key is set. */}
                      {SERVICE.includes(sourceOf(one).id) && (
                        <input
                          className="market-key"
                          type="password"
                          value={draft}
                          placeholder={statesOf(one)[sourceOf(one).id] === "key" ? `${SOURCES[sourceOf(one).id]} key` : "Set"}
                          aria-label={`${SOURCES[sourceOf(one).id]} key`}
                          autoComplete="off"
                          onChange={(ev) => setDraft(ev.target.value)}
                          onBlur={() => saveKey(sourceOf(one).id)}
                          onKeyDown={(ev) => ev.key === "Enter" && ev.currentTarget.blur()}
                        />
                      )}
                    </div>
                    <h3 className="market-head">Try it</h3>
                    <Try key={one.id} e={one} choice={choiceOf(one.id, sourceOf(one).id) ?? ""} ready={statesOf(one)[sourceOf(one).id] === ""} onError={fail} />
                  </>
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
