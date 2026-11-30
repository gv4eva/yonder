// A panel of Claude Code in the app, such as /mcp: the lines of the panel of the session as the rows of a card from the
// bottom (bridge/panel.ts). A tap on a row picks it, and each key that the panel names is a button. No terminal opens.
import { useEffect, useRef, useState } from "react";
import { yonder, type PanelView } from "./api";
import { openLink } from "./bridge";
import { Picker } from "./Canvas";

const LINK = /https?:\/\/\S+/;

// A bridge that cannot open the panel gives the reason, and the card shows it. The command never goes as a message:
// a background session answers a bare command of a panel with "Can't open".
export function Panel({ worker, command, via, onClose }: { worker: string; command: string; via?: Parameters<typeof yonder.chat.panel>[2]; onClose: () => void }) {
  const [view, setView] = useState<PanelView>();
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const busy = useRef(false);
  // A panel that closed in the session, such as with Close or Back on its first page, closes the card.
  const step = (action: object) => {
    busy.current = true;
    return yonder.chat
      .panel(worker, action, via)
      .then((v) => (v.open ? (setView(v), setError("")) : onClose()), (e: Error) => setError(e.message))
      .finally(() => (busy.current = false));
  };
  useEffect(() => {
    // A command with no panel answers in the conversation, so the card closes.
    void step({ command });
    return () => void yonder.chat.panel(worker, { close: true }, via).catch(() => {});
  }, []);
  // The panel changes by itself, such as after Reconnect. Each read also keeps it open in the bridge.
  useEffect(() => {
    if (!view) return;
    const timer = setInterval(() => !busy.current && void step({}), 2000);
    return () => clearInterval(timer);
  }, [!view]);
  const [title, ...lines] = view?.lines ?? [];
  // The tapped row shows as chosen at once, before the session moves to it.
  const pick = (i: number, line: string) => {
    setView((v) => v && { ...v, lines: v.lines.map((l, n) => ({ text: l.text, ...(n === i && { on: true }) })) });
    void step({ pick: { i, text: line } });
  };
  return (
    <Picker label={command} className="project-picker session-panel" onClose={onClose}>
      <b className="panel-title">{title?.text ?? command}</b>
      <div className="project-list panel-list">
        {lines.map((l, i) => {
          // Two spaces or more part the columns of a line: the name, then its values.
          const [name, ...values] = l.text.split(/\s{2,}/);
          const link = l.text.match(LINK)?.[0];
          return (
            <button key={i} className={l.on ? "on" : undefined} aria-current={l.on || undefined} onClick={() => (link ? void openLink(link) : pick(i + 1, l.text))}>
              <span>{name}</span>
              {values.length > 0 && <span>{values.join(" · ")}</span>}
            </button>
          );
        })}
      </div>
      {error && <p className="send-error">{error}</p>}
      {view?.input && (
        <input
          placeholder="Type"
          aria-label={`Text for ${command}`}
          enterKeyHint="send"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && text && (void step({ text }), setText(""))}
        />
      )}
      <div className="panel-keys">
        {(view?.hints ?? []).map((h) => (
          <button key={h.label} onClick={() => void step({ keys: h.keys })}>
            {h.label}
          </button>
        ))}
      </div>
    </Picker>
  );
}
