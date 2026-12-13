"use client";

import { useEffect, useRef, useState } from "react";
import { LINES, stationById } from "@/lib/career";
import type { ChatEvent, ChatRequest } from "@/lib/chatTypes";

type MapAction = Extract<ChatEvent, { t: "action" }>;

interface Msg {
  id: number;
  role: "user" | "bot";
  text: string;
  board?: string;
  acts?: string[];
  next?: string;
  streaming?: boolean;
  error?: boolean;
}

const SUGGESTIONS = [
  "What's his AI experience?",
  "Biggest performance win?",
  "Has he used Temporal?",
  "Why hire him?",
];

const WELCOME: Msg = {
  id: 0,
  role: "bot",
  board: "Welcome aboard",
  text: "Hi, I'm the Station Master. Ask me anything about Sulaiman's work and I'll show you where it happened on the map.",
};

function describe(a: MapAction) {
  if (a.name === "show_line") {
    if (a.input.line === "all") return { board: "All lines · good service", act: "Map → whole network", next: "your team" };
    const L = LINES[a.input.line];
    return { board: `Now arriving · ${L.name}`, act: `Map → ${L.name}`, next: L.name };
  }
  const s = stationById[a.input.station];
  return { board: `Now arriving · ${LINES[s.line].name}`, act: `Map → ${s.name}`, next: s.name.replace(" ✦", "") };
}

interface Props {
  open: boolean;
  onOpenChange(open: boolean): void;
  onAction(a: MapAction): void;
  /** a question sent from elsewhere on the page (e.g. a ticket); n changes on every send */
  pending?: { q: string; n: number } | null;
}

export default function StationMaster({ open, onOpenChange, onAction, pending }: Props) {
  const [msgs, setMsgs] = useState<Msg[]>([WELCOME]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const nextId = useRef(1);

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight });
  }, [msgs]);
  useEffect(() => () => abortRef.current?.abort(), []);

  // Phones: size the sheet to the visible viewport, so Safari's toolbars and the on-screen keyboard never
  // cover the input or push the Send button off screen. (The CSS uses these vars only on narrow screens.)
  const sheetRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    const el = sheetRef.current;
    if (!open || !vv || !el) return;
    const fit = () => {
      el.style.setProperty("--vv-h", `${vv.height}px`);
      el.style.setProperty("--vv-top", `${vv.offsetTop}px`);
      bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight });
    };
    fit();
    vv.addEventListener("resize", fit);
    vv.addEventListener("scroll", fit);
    return () => {
      vv.removeEventListener("resize", fit);
      vv.removeEventListener("scroll", fit);
    };
  }, [open]);

  const askRef = useRef<(q: string) => void>(() => {});
  useEffect(() => {
    askRef.current = ask;
  });
  useEffect(() => {
    if (pending) askRef.current(pending.q);
  }, [pending]);

  const update = (id: number, fn: (m: Msg) => Msg) => setMsgs((all) => all.map((m) => (m.id === id ? fn(m) : m)));

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    setInput("");
    setBusy(true);

    const history: ChatRequest["history"] = [];
    for (let i = 0; i < msgs.length - 1; i++) {
      const u = msgs[i], b = msgs[i + 1];
      if (u.role === "user" && b.role === "bot" && !b.error && b.text) history.push({ q: u.text, a: b.text });
    }

    const userId = nextId.current++;
    const botId = nextId.current++;
    setMsgs((all) => [
      ...all,
      { id: userId, role: "user", text: q },
      { id: botId, role: "bot", text: "", board: "Checking the timetable", acts: [], streaming: true },
    ]);

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, history: history.slice(-6) } satisfies ChatRequest),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const err = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(err?.error ?? "The Station Master is offline right now.");
      }

      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let sawAction = false;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const ev = JSON.parse(line) as ChatEvent;
          if (ev.t === "text") update(botId, (m) => ({ ...m, text: m.text + ev.v }));
          else if (ev.t === "action") {
            const d = describe(ev);
            update(botId, (m) => ({
              ...m,
              board: sawAction ? m.board : d.board,
              next: m.next ?? d.next,
              acts: [...(m.acts ?? []), d.act],
            }));
            sawAction = true;
            onAction(ev);
          } else if (ev.t === "error") update(botId, (m) => ({ ...m, error: true, board: "Service announcement", text: m.text ? `${m.text}\n\n${ev.v}` : ev.v }));
        }
      }
      update(botId, (m) => ({ ...m, streaming: false, board: m.board === "Checking the timetable" ? "Station Master" : m.board }));
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      update(botId, (m) => ({ ...m, streaming: false, error: true, board: "Service announcement", text: (e as Error).message }));
    } finally {
      setBusy(false);
    }
  }

  const asked = new Set(msgs.filter((m) => m.role === "user").map((m) => m.text));
  const suggestions = SUGGESTIONS.filter((s) => !asked.has(s)).slice(0, 3);

  return (
    <>
      {!open && (
        <button className="sm-launcher" onClick={() => onOpenChange(true)}>
          <span className="kiosk">i</span>
          <span>
            <b>Ask the Station Master</b>
            <small>&ldquo;What&apos;s his AI experience?&rdquo;</small>
          </span>
        </button>
      )}
      <aside ref={sheetRef} className={`sm${open ? " open" : ""}`} aria-label="Station Master chat" aria-hidden={!open}>
        <header className="sm-head">
          <div className="kiosk">i</div>
          <div className="sm-title">
            <b>Station Master</b>
            <small><i className="dot" />AI guide · answers about Sulaiman&apos;s work</small>
          </div>
          <button className="sm-close" onClick={() => onOpenChange(false)} aria-label="Close chat">✕</button>
        </header>

        <div className="sm-body" ref={bodyRef} aria-live="polite">
          {msgs.map((m) =>
            m.role === "user" ? (
              <div key={m.id} className="msg-user">{m.text}</div>
            ) : (
              <div key={m.id} className={`msg-bot${m.error ? " err" : ""}`}>
                <div className="board">
                  ▸ {m.board}
                  {m.streaming && <span className="blink"> _</span>}
                </div>
                {(m.text || m.streaming) && <div className="txt">{m.text || "…"}</div>}
                {m.acts?.map((a) => (
                  <div key={a} className="act">🚇 {a}</div>
                ))}
                {!m.streaming && m.next && !m.error && (
                  <div className="signoff">Next station: {m.next}. Please mind the gap.</div>
                )}
              </div>
            ),
          )}
        </div>

        {suggestions.length > 0 && (
          <div className="sm-tickets">
            {suggestions.map((s) => (
              <button key={s} onClick={() => ask(s)} disabled={busy}>🎫 {s}</button>
            ))}
          </div>
        )}
        <form
          className="sm-input"
          onSubmit={(e) => {
            e.preventDefault();
            ask(input);
          }}
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about his work…"
            maxLength={500}
            aria-label="Your question"
          />
          <button type="submit" disabled={busy || !input.trim()} aria-label="Send">→</button>
        </form>
        <p className="sm-note">Answers are AI-generated by Google Gemini from Sulaiman&apos;s resume.</p>
      </aside>
    </>
  );
}
