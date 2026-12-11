// An own screen of Yonder in React, in the look of the default screen. It has each part that a screen must have (the
// skill yonder-screens): ready(), the tabs of the agents, Done and Closed, the project switcher, the approval cards, the
// call button, and a way to the Settings. The menu of each agent is a Menu of Base UI. Change it as you like, and keep
// these parts.
import { Menu } from "@base-ui/react/menu";
import { useEffect, useRef, useState } from "react";

const y = window.yonder;

// An icon of Yonder, such as "check" or "settings", as SVG.
const Icon = ({ name }) => <span className="icon" aria-hidden dangerouslySetInnerHTML={{ __html: y.icon(name) }} />;

// The name of a model as the default screen shows it: "claude-opus-5-5" is "Opus 5.5".
const model = (id) => id?.replace(/^claude-/, "").replace(/-(\d+)-(\d+)$/, " $1.$2").replace(/^./, (c) => c.toUpperCase());

// "now", "6m ago", "2h ago" or "3d ago".
const ago = (at) => {
  const m = Math.round((Date.now() - (at ?? Date.now())) / 60_000);
  return m < 1 ? "now" : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};

export default function App() {
  const [tab, setTab] = useState("run");
  const [open, setOpen] = useState([]);
  const [closed, setClosed] = useState([]);
  const [project, setProject] = useState({ path: "*" });
  const [approvals, setApprovals] = useState([]);
  const [call, setCall] = useState({ phase: "idle" });
  const [draft, setDraft] = useState(null);
  const field = useRef(null);

  useEffect(() => {
    const load = async () => (setOpen(await y.mice.list()), setApprovals(await y.approvals.list()));
    Promise.all([load(), y.projects.current().then(setProject), y.call.state().then(setCall)]).then(() => y.ready());
    // An approval that comes or goes also fires the event of the agents.
    const offs = [y.mice.on((list) => (setOpen(list), y.approvals.list().then(setApprovals))), y.projects.on(setProject), y.call.on(setCall)];
    return () => offs.forEach((off) => off?.());
  }, []);
  useEffect(() => void (draft !== null && field.current?.focus()), [draft !== null]);

  const w = y.word;
  const inProject = (m) => project.path === "*" || m.project === project.name;
  const running = open.filter((m) => m.status === "running" && inProject(m));
  const done = open.filter((m) => m.status !== "running" && inProject(m));
  const rows = tab === "run" ? running : tab === "done" ? done : closed.filter(inProject);
  const tabs = [
    ["run", "bird", `${running.length} ${w.Many}`],
    ["done", "check", `${done.length} Done`],
    ["closed", "door", "Closed"],
  ];
  const pick = async (id) => (setTab(id), id === "closed" && setClosed(await y.mice.closed()));
  // The rows, in a group for each project, as in the default screen.
  const groups = Object.entries(Object.groupBy(rows, (m) => m.project || ""));
  const start = async () => {
    const task = draft?.trim();
    setDraft(null);
    if (task) await y.mice.start(task, project.path === "*" ? undefined : project.name);
  };

  return (
    <div className="y-page app">
      <header className="top">
        {call.available !== false ? (
          <button className={`round ${call.phase === "idle" ? "" : "live"}`} aria-label={call.phase === "idle" ? "Start a call" : "End the call"} onClick={() => (call.phase === "idle" ? y.call.start() : y.call.end())}>
            <Icon name="phone" />
          </button>
        ) : (
          <span className="round-space" />
        )}
        <y-projects></y-projects>
        <button className="round" aria-label="Settings" onClick={() => y.settings.open()}>
          <Icon name="settings" />
        </button>
      </header>

      {draft === null ? (
        <button className="new-task" onClick={() => setDraft("")}>
          <Icon name="plus" /> New task
        </button>
      ) : (
        <form className="composer" onSubmit={(e) => (e.preventDefault(), start())}>
          <input ref={field} className="y-field" value={draft} placeholder="What should it do?" onChange={(e) => setDraft(e.target.value)} onBlur={() => !draft.trim() && setDraft(null)} />
          <button className="new-task send" aria-label="Start">
            <Icon name="up" />
          </button>
        </form>
      )}

      <main className="y-scroll">
        {approvals.map((a) => (
          <div key={a.id} className="approval">
            <strong>{a.title}</strong>
            {(a.rows ?? []).map((r, i) => (
              <div key={i} className="sub">{typeof r === "string" ? r : JSON.stringify(r)}</div>
            ))}
            <div className="approval-actions">
              <button className="pill primary" onClick={() => y.approvals.answer(a.id, true)}>Allow</button>
              <button className="pill" onClick={() => y.approvals.answer(a.id, false)}>Deny</button>
            </div>
          </div>
        ))}
        {groups.map(([name, list]) => (
          <section key={name}>
            {name && <h2 className="group">{name}</h2>}
            {list.map((m) => (
              <div key={m.id} className={`agent ${m.attention ? "need" : ""}`}>
                <Menu.Root>
                  <Menu.Trigger className="agent-main">
                    <span className="num">
                      {w.naming === "numbers" || !w.naming ? <small>#</small> : null}
                      {m.label}
                    </span>
                    <span className="text">
                      <span className="name">{m.name}</span>
                      <span className="sub">{m.next || [model(m.model), ago(m.updatedAt)].filter(Boolean).join(" · ")}</span>
                    </span>
                  </Menu.Trigger>
                  <Menu.Portal>
                    <Menu.Positioner sideOffset={4} align="start">
                      <Menu.Popup className="menu">
                        {m.status === "running" && <Menu.Item className="menu-item" onClick={() => y.mice.stop(m.id)}>Stop</Menu.Item>}
                        {tab !== "closed" && <Menu.Item className="menu-item" onClick={() => y.mice.close(m.id)}>Close</Menu.Item>}
                      </Menu.Popup>
                    </Menu.Positioner>
                  </Menu.Portal>
                </Menu.Root>
                {tab !== "closed" && (
                  <button className="round small" aria-label={`Mark ${m.name} as done`} onClick={() => y.mice.done(m.id)}>
                    <Icon name="tick" />
                  </button>
                )}
              </div>
            ))}
          </section>
        ))}
      </main>

      <nav className="tabs">
        {tabs.map(([id, icon, label]) => (
          <button key={id} className="tab" aria-selected={id === tab} onClick={() => pick(id)}>
            <Icon name={icon} />
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
