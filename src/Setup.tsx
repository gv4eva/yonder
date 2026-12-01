// The first run after the pairing (docs/wiki/mac-app.md, "The first run"): folder access on the Mac, the agent (the CLI
// of new tasks, which Yonder finds on the computer), the look, the sign-in of the CLI, then the notifications of the
// phone. Each step that is done already is skipped. The setup asks no question that the computer can answer.
//
// The phone asks for the microphone, the photos and the location at their first use, not here.
//
// Apple's rule for a screen before a system alert: one button, "Continue", and no other action (HIG, "Accessing
// private data"). So the notifications step has no Skip. It goes on after Allow or Don't Allow.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { yonder } from "./api";
import { bridgeFetch, phone, pushOn, setPush, type Cli } from "./bridge";
import { Icon, type IconName } from "./icons";
import { DEFAULT, endPreview, loadMarket, lookId, pickScreen, SAMPLES, useLook } from "./look";
import { colorsOf, Swatch } from "./Looks";
import { Marketplace } from "./Marketplace";
import { syncPhoneConfig } from "./phone-config";
import { enterPlayground } from "./playground";
import { AGENTS } from "./playground/data";

export type Picked = { screen?: string; cli?: string; mode?: string };

// The CLIs that the Agent step offers when none is ready. More opens the list of all of them.
const FIRST = ["claude", "codex", "hermes"];
const NAMES: Record<string, string> = { claude: "Claude Code", codex: "Codex", hermes: "Hermes" };
// The rows of the Look step: a running agent, one that waits for the user, and one that is done, from the demo.
const SAMPLE = ([["running", "live"], ["waiting", "amber"], ["done", "muted"]] as const).map(([status, dot]) => {
  const a = AGENTS.find((x) => x.status === status)!;
  return [dot, a.name, status === "running" ? (a.activity ?? "") : (a.next ?? "")];
});
// The built-in styles of the Look step when the Marketplace does not answer. The other screens are in Settings ›
// Appearance.
const LOOKS = ["yonder", "terminal", "playful", "big"];
// A CLI that is installed and signed in on the computer.
export const ready = (c?: Cli) => !!c?.path && !c.error && !!c.account;
// A request of the setup never holds a step for more than 15 s: the step then goes on with what it has.
const soon = <T,>(p: Promise<T>, ms = 15_000) => Promise.race([p, new Promise<undefined>((r) => setTimeout(r, ms))]);

const post = (path: string, body: object) => bridgeFetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

// One step: an icon, a title, one line, and the buttons at the bottom.
export function Step({ icon, title, text, children, foot, top, sheet }: { icon?: IconName; title: string; text?: ReactNode; children?: ReactNode; foot: ReactNode; top?: ReactNode; sheet?: ReactNode }) {
  return (
    <main className="setup">
      {top}
      <div className="setup-body">
        {icon && (
          <span className="setup-tile">
            <Icon name={icon} size={36} />
          </span>
        )}
        <h1>{title}</h1>
        {text && <p>{text}</p>}
        {children}
      </div>
      <div className="setup-foot">{foot}</div>
      {/* Outside the body: the body moves in with a transform, which would hold the sheet inside it, under the buttons. */}
      {sheet}
    </main>
  );
}
const Bar = ({ done, onBack }: { done: number; onBack?: () => void }) => (
  <div className="setup-top">
    <button className="setup-back" onClick={onBack} disabled={!onBack} aria-label="Back">
      {onBack && <Icon name="back" size={22} />}
    </button>
    <div className="setup-bar">
      <i style={{ width: `${Math.round(done * 100)}%` }} />
    </div>
    <span className="setup-back" />
  </div>
);
// The setup reads what the computer has: no step yet.
export const Wait = () => (
  <main className="setup">
    <div className="setup-body">
      <span className="setup-spin" />
    </div>
  </main>
);

// ask: the Agent and the Look steps run (the computer has no `onboarded` yet). connect: the cards of the sign-ins
// (Logins of App.tsx). theme: light, dark or system, the choice of App.tsx. from: the step to start at, such as the
// Look step after the demo.
export function Setup({ ask, from, connect, theme, setTheme, onDone }: { ask: boolean; from?: string; connect: ReactNode; theme: string; setTheme: (t: string) => void; onDone: (p: Picked) => void }) {
  const [steps, setSteps] = useState<string[]>();
  const [at, setAt] = useState(0);
  // The CLIs of the computer. `chosen` is the CLI of new tasks: the one that is ready, or the pick of the user. `all`
  // opens the list of each CLI.
  const [info, setInfo] = useState<{ cli?: string; clis?: Cli[] }>();
  const [chosen, setChosen] = useState<string>();
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState("");
  const result = useRef<Picked>({});
  // The screen before the setup, so the Mac sends its screen only after a change.
  const before = useRef(lookId());
  const cur = useLook();
  // The looks of the Look step: the first four styles of the Marketplace list that this app has built in, so that a pick
  // shows at once and yonder.so sets the order with no new app. Nothing (no network, or a slow list) keeps LOOKS and
  // shows no Browse. `browse` opens the Marketplace over the step.
  const [market, setMarket] = useState<string[]>();
  const [browse, setBrowse] = useState(false);
  useEffect(() => {
    void soon(loadMarket(), 8_000).then((m) => {
      const ids = m?.entries.flatMap((e) => (e.kind === "theme" && !e.theme.screen && Object.hasOwn(SAMPLES, e.theme.builtin) ? [e.theme.builtin] : []));
      if (ids && ids.length >= LOOKS.length) setMarket(ids.slice(0, LOOKS.length));
    }, () => {});
  }, []);

  // The steps of this device: folder access when the Mac has none, the agent and the look, the sign-in when a card
  // waits, and the notifications of a phone that paired in the first run (`permsWait` of src/Pair.tsx, a value of this
  // device).
  useEffect(() => {
    void (async () => {
      const disk = !phone && (await soon(bridgeFetch("/access").then((r) => r.json(), () => ({}))))?.disk === false;
      const signIn = !!(await soon(yonder.logins.list().then((l: unknown[]) => l.length > 0, () => false)));
      // A list that fails or is late is empty: the Agent step then offers the three CLIs.
      if (ask) void soon(yonder.settings.clis(undefined, true).catch(() => undefined)).then((d) => setInfo(d ?? {}));
      // ?setup=all in the dev server shows the step of the phone in the browser too, for a check.
      const perms = (phone && !!localStorage.getItem("permsWait")) || (import.meta.env.DEV && new URLSearchParams(location.search).get("setup") === "all");
      const list = [disk && "folder", ask && "agent", ask && "look", signIn && "connect", perms && "notify"].filter(Boolean) as string[];
      if (from && list.includes(from)) setAt(list.indexOf(from));
      list.length ? setSteps(list) : onDone({});
    })();
  }, []);
  // The agent with no pick: the default of the computer when it is ready, then the first CLI that is ready. So a
  // computer with only Hermes gets Hermes. With no CLI that is ready, the user picks, and Yonder installs nothing else.
  useEffect(() => {
    const ok = info?.clis?.filter(ready) ?? [];
    setChosen((c) => c ?? (ok.find((x) => x.id === info?.cli) ?? ok[0])?.id);
  }, [info]);
  const cliName = (id: string) => info?.clis?.find((c) => c.id === id)?.name ?? NAMES[id] ?? id;
  const step = steps?.[at];
  const go = () => (at + 1 < (steps?.length ?? 0) ? setAt(at + 1) : finish());
  // The end gives the push token to the Mac in any case: connectPhone held it while the setup ran (src/bridge.ts).
  const finish = () => (localStorage.getItem("permsWait") && (localStorage.removeItem("permsWait"), pushOn() && setPush(true)), onDone(result.current));
  const done = steps ? (at + 0.5) / steps.length : 0;
  // The Agent and the Look steps count as done for the computer, also after Later. The Mac never syncs phone.json by
  // itself (syncPhoneConfig is for the phone), so it sends its values. The device that ran them then proposes the task
  // "Customize Yonder" on its list (`customize` in src/App.tsx).
  // A return from the demo comes back to steps that this device started, so it does not skip them.
  const mine = useRef(!!from);
  const save = (values: object = {}) => {
    mine.current = true;
    localStorage.setItem("onboarded", "on");
    if (!localStorage.getItem("customize")) localStorage.setItem("customize", "offer");
    if (phone) syncPhoneConfig();
    else void post("/phone-config", { onboarded: "on", ...values }).catch(() => {});
  };
  // The computer and a phone that paired on its Welcome screen both show the Agent and the Look steps. When the other
  // device does them first (`onboarded` in phone.json), this device leaves them out, and goes on with its own steps.
  useEffect(() => {
    if (step !== "agent" && step !== "look") return;
    const rest = steps!.filter((s, i) => i > at && s !== "agent" && s !== "look");
    const t = setInterval(() => {
      if (mine.current) return;
      void bridgeFetch("/phone-config").then((r) => r.json()).then((f: { onboarded?: string }) => {
        if (!f.onboarded || mine.current) return;
        clearInterval(t);
        localStorage.setItem("onboarded", "on");
        rest.length ? (setSteps(rest), setAt(0)) : finish();
      }, () => {});
    }, 2500);
    return () => clearInterval(t);
  }, [step]);

  // The folder step waits for the grant: the bridge reads a protected file again each 2 s.
  useEffect(() => {
    if (step !== "folder" || !busy) return;
    const t = setInterval(() => void bridgeFetch("/access").then((r) => r.json()).then((r) => r.disk && (clearInterval(t), setBusy(""), go()), () => {}), 2000);
    return () => clearInterval(t);
  }, [step, busy]);
  // The sign-in step goes on by itself when no card waits any more.
  useEffect(() => {
    if (step !== "connect") return;
    const t = setInterval(() => void yonder.logins.list().then((l: unknown[]) => l.length === 0 && (clearInterval(t), go()), () => {}), 2500);
    return () => clearInterval(t);
  }, [step]);

  // The CLI of new tasks. A CLI that is not ready installs and signs in only now, after the user picked it: Yonder
  // installs no CLI that the user did not pick, also not Claude Code. Its card shows in the Connect step.
  async function applyAgent(cli: string) {
    const c = info?.clis?.find((x) => x.id === cli);
    // Auto mode for a new user of Claude Code: its classifier lets the safe actions run, and a risky one shows the card
    // "Allow Bash?". The other CLIs keep Bypass, because Yonder has no card for them yet (bridge/runtimes/acp/host.ts).
    const mode = cli === "claude" && !ready(c) ? "auto" : undefined;
    result.current = { ...result.current, cli, mode };
    save();
    await post("/clis", { cli }).catch(() => {});
    if (mode) void post("/mode", { mode }).catch(() => {});
    // The bridge starts the sign-in of Claude Code for a computer with no default yet. A user who picked another CLI does
    // not get that card, and a Connect step with no card goes.
    if (c && (c.base ?? c.id) !== "claude") await post("/logins", { id: "claude", action: "cancel" }).catch(() => {});
    if (!c || ready(c)) {
      if (steps!.includes("connect") && !(await yonder.logins.list().then((l: unknown[]) => l.length, () => 1))) setSteps((s) => s!.filter((x) => x !== "connect"));
      return;
    }
    await yonder.logins.run(c.id, "login").catch(() => {});
    // After the Look step, so the install runs while the user picks a look.
    setSteps((s) => (s!.includes("connect") ? s : [...s!.slice(0, s!.indexOf("look") + 1), "connect", ...s!.slice(s!.indexOf("look") + 1)]));
  }
  // The look is on the screen already (pickScreen). Big button has no Weekly pill.
  function applyLook() {
    const id = lookId();
    result.current = { ...result.current, screen: id === DEFAULT ? undefined : id };
    if (id === "big") localStorage.setItem("usageBar", "off");
    save({ ...(id !== before.current && { ui: id === DEFAULT ? null : id }), ...(id === "big" && { usageBar: "off" }) });
  }
  // Each call asks the system once. A refusal, or a computer with no such permission, goes on.
  // A call that gets no answer goes on after 10 s.
  const ask1 = async (f: () => unknown) => {
    try {
      await soon(Promise.resolve(f()), 10_000);
    } catch {}
  };

  if (!step) return <Wait />;
  if (step === "folder")
    return (
      <Step
        icon="folder"
        title="Let your agents open your files"
        text="On your Mac, turn on Yonder in Full Disk Access."
        foot={
          <>
            <button className="setup-main" disabled={!!busy} onClick={() => (setBusy("wait"), void post("/access", {}).catch(() => {}))}>
              {busy ? "Waiting for your Mac" : "Open System Settings"}
            </button>
            <button className="setup-text" onClick={() => (setBusy(""), go())}>
              Later
            </button>
          </>
        }
      >
        {busy && <span className="setup-spin" />}
      </Step>
    );
  if (step === "agent") {
    const top = <Bar done={done} />;
    if (!info)
      return (
        <Step title="Your agent" top={top} foot={null}>
          <span className="setup-spin" />
        </Step>
      );
    const clis = info.clis ?? [];
    const ok = clis.filter(ready);
    const pick = clis.find((c) => c.id === chosen);
    // One CLI is ready and in use: no choice to make.
    const found = ok.length === 1 && chosen === ok[0].id;
    // The rows: the CLIs that are ready, else the three that Yonder offers, and a pick from the list of all.
    const ids = ok.length ? ok.map((c) => c.id) : FIRST;
    const rows = chosen && !ids.includes(chosen) ? [...ids, chosen] : ids;
    const next = () => {
      setBusy("agent");
      void soon(applyAgent(chosen!)).finally(() => (setBusy(""), go()));
    };
    // The list of each CLI that Yonder knows, also an agent that the user added. The CLIs that are ready come first.
    const sheet = all && (
      <div className="setup-scrim" onClick={(e) => e.target === e.currentTarget && setAll(false)}>
        <div className="setup-sheet">
          <h2>Agent</h2>
          <div className="setup-rows">
            {[...clis].sort((x, y) => Number(ready(y)) - Number(ready(x))).map((c) => (
              <button key={c.id} onClick={() => (setChosen(c.id), setAll(false))}>
                <i className="setup-ic">
                  <Icon name="terminal" size={18} />
                </i>
                <span>
                  {c.name}
                  {ready(c) && <small>{c.account}</small>}
                </span>
                {c.id === chosen && <Icon name="tick" size={18} />}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
    const main = (
      <button className="setup-main" disabled={!chosen || !!busy} onClick={next}>
        {busy ? <span className="setup-spin small" /> : "Continue"}
      </button>
    );
    if (found)
      return (
        <Step
          key="found"
          icon="check"
          title={`Found ${pick!.name}`}
          text={pick!.account}
          top={top}
          sheet={sheet}
          foot={
            <>
              {main}
              <button className="setup-text" disabled={!!busy} onClick={() => setAll(true)}>
                Use another agent
              </button>
            </>
          }
        />
      );
    return (
      <Step
        key="pick"
        title="Pick your agent"
        text={ok.length ? undefined : "Yonder installs it on your computer."}
        top={top}
        sheet={sheet}
        foot={
          <>
            {main}
            {/* Later installs nothing, and the user sets a CLI in the settings. */}
            {!ok.length && (
              <button className="setup-text" disabled={!!busy} onClick={() => (save(), go())}>
                Later
              </button>
            )}
          </>
        }
      >
        <div className="setup-opts">
          {rows.map((id) => (
            <button key={id} className={chosen === id ? "on" : undefined} onClick={() => setChosen(id)}>
              <Icon name="terminal" size={22} />
              <span>{cliName(id)}</span>
              <Icon name="check" size={20} />
            </button>
          ))}
          <button onClick={() => setAll(true)}>
            <Icon name="grid" size={22} />
            <span>More</span>
            <Icon name="check" size={20} />
          </button>
        </div>
        {chosen === "claude" && !ready(pick) && (
          <p className="setup-note">
            Claude Code needs Claude Pro or Max. <a href="https://claude.ai/upgrade">Get it</a>
          </p>
        )}
      </Step>
    );
  }
  if (step === "look") {
    const id = lookId().split("@")[0];
    const dark = document.documentElement.dataset.theme === "dark";
    // A look that the user picked in Browse shows first, so the pick stays on the step.
    const looks = market ?? LOOKS;
    const shownLooks = looks.includes(id) ? looks : [id, ...looks.slice(0, -1)];
    // The Marketplace as in Settings, over the step. The setup has no "Keep X?" bar, so an install keeps the look at
    // once, and the step is the place to change it again.
    const sheet = browse && (
      <div className="page">
        <div className="page-body">
          <div className="page-head">
            <button className="icon page-back" data-native="setup-market-back" data-icon="back" data-glyph="22" onClick={() => setBrowse(false)} title="Back" aria-label="Back">
              <Icon name="back" />
            </button>
            <h1 className="page-title">Marketplace</h1>
          </div>
          <Marketplace onPreview={() => (endPreview(true), setBrowse(false))} />
        </div>
      </div>
    );
    return (
      <Step
        key="look"
        title="Pick a look"
        sheet={sheet}
        top={<Bar done={done} onBack={steps![at - 1] === "agent" ? () => setAt(at - 1) : undefined} />}
        foot={
          <>
            <button className="setup-main" onClick={() => (applyLook(), go())}>
              Continue
            </button>
            {/* The whole app in the look, with sample agents. Leave comes back to this step. */}
            <button className="setup-text" onClick={() => enterPlayground("look")}>
              Try the demo
            </button>
          </>
        }
      >
        {/* Three agents of the demo in the colors of the look, so each pick shows at once. */}
        <div className="setup-sample" aria-hidden>
          {SAMPLE.map(([dot, name, state]) => (
            <div key={name}>
              <i style={{ background: `var(--${dot})` }} />
              <span>
                {name}
                <small>{state}</small>
              </span>
            </div>
          ))}
        </div>
        <div className="setup-looks">
          {shownLooks.map((l) => (
            <button key={l} className={id === l ? "on" : undefined} onClick={() => void pickScreen(l).catch(() => {})}>
              <Swatch colors={colorsOf(SAMPLES[l] ?? cur.look)} dark={dark} />
              {(SAMPLES[l] ?? cur.look).name ?? l}
            </button>
          ))}
        </div>
        {market && (
          <button className="setup-text" onClick={() => setBrowse(true)}>
            Browse
          </button>
        )}
        <div className="seg">
          {["light", "dark", "system"].map((t) => (
            <button key={t} className={theme === t ? "on" : undefined} onClick={() => setTheme(t)}>
              {t === "light" ? "Light" : t === "dark" ? "Dark" : "System"}
            </button>
          ))}
        </div>
      </Step>
    );
  }
  if (step === "connect")
    return (
      <Step
        icon="terminal"
        title={result.current.cli ? `Connect ${cliName(result.current.cli)}` : "Connect your agent"}
        text="Yonder installs it on your computer. Then sign in."
        top={<Bar done={done} />}
        foot={
          <button className="setup-text" onClick={go}>
            Later
          </button>
        }
      >
        <div className="setup-connect">{connect}</div>
      </Step>
    );
  // The system alert comes over this step, and the step goes on after its answer.
  return (
    <Step
      icon="smartphone"
      title="Know when a task is done"
      text="Yonder tells you when an agent finishes or needs your answer."
      top={<Bar done={done} />}
      foot={
        <button className="setup-main" disabled={!!busy} onClick={() => (setBusy("notify"), void ask1(() => setPush(true)).then(() => (setBusy(""), go())))}>
          Continue
        </button>
      }
    />
  );
}
