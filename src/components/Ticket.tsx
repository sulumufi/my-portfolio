"use client";

import { useState } from "react";
import { LINES, contextFor, neighbours, related, stationById, stopNumber } from "@/lib/career";

interface Props {
  id: string | null;
  onClose(): void;
  onNavigate(id: string): void;
  onAsk(question: string): void;
}

export default function Ticket({ id, onClose, onNavigate, onAsk }: Props) {
  // phones show a compact card; "More" opens the full one (remembered per stop, so a new stop starts compact)
  const [openId, setOpenId] = useState<string | null>(null);
  const s = id ? stationById[id] : null;
  if (!s || s.inter) return null;
  const expanded = openId === s.id;
  const L = LINES[s.line];
  const ctx = contextFor(s);
  const { prev, next } = neighbours(s);
  const rel = related(s);
  const clean = s.name.replace(" ✦", "");
  // one explanation of the project: the detailed write-up, or the short line for campus stops
  const about = s.line === "campus" ? s.desc : (s.full ?? s.desc);

  return (
    <article className={`ticket${expanded ? " expanded" : ""}`} aria-live="polite" key={s.id}>
      <div className="ticket-band" style={{ background: L.color }}>
        <span>
          {L.name.toUpperCase()} · STOP {String(stopNumber(s)).padStart(2, "0")}
        </span>
        <button onClick={onClose} aria-label="Close ticket">✕</button>
      </div>

      <div className="ticket-scroll">
        <div className="ticket-bd">
          <h3>{s.name}</h3>
          {ctx && (
            <div className="ticket-ctx">
              <b>{ctx.role}</b> · {ctx.org}
              <span>{ctx.dates} · {ctx.location}</span>
            </div>
          )}

          <div className="ticket-metric" style={{ background: L.color + "12" }}>
            <div className="ticket-big" style={{ color: L.color }}>{s.big}</div>
            <div className="ticket-ml">{s.ml}</div>
          </div>

          <p className="ticket-desc">{about}</p>

          {!!s.stack?.length && (
            <section className="ticket-sec">
              <h4>Built with</h4>
              <div className="ticket-stack">
                {s.stack.map((t) => (
                  <span key={t} className="chip" style={{ background: L.color + "1A", color: L.color }}>{t}</span>
                ))}
              </div>
            </section>
          )}

          {rel.length > 0 && (
            <section className="ticket-sec">
              <h4>Change here for</h4>
              <ul className="ticket-rel">
                {rel.map(({ station: r, via }) => (
                  <li key={r.id}>
                    <button onClick={() => onNavigate(r.id)}>
                      <i style={{ background: LINES[r.line].color }} />
                      <span>{r.name}</span>
                      <small>{via}</small>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <div className="ticket-perf" />

        <div className="ticket-foot">
          <button className="ticket-ask" onClick={() => onAsk(`Tell me more about ${clean}.`)}>
            <span className="kiosk sm">i</span>
            <span>
              Ask <span className="ask-long">the Station Master </span>about this
            </span>
          </button>
          <button className="ticket-more" onClick={() => setOpenId(expanded ? null : s.id)} aria-expanded={expanded}>
            {expanded ? "Less ▴" : "More ▾"}
          </button>
          <div className="ticket-nav">
            <button disabled={!prev} onClick={() => prev && onNavigate(prev.id)} title={prev?.name}>
              ‹ {prev ? prev.name.replace(" ✦", "") : "Line start"}
            </button>
            <button disabled={!next} onClick={() => next && onNavigate(next.id)} title={next?.name}>
              {next ? next.name.replace(" ✦", "") : "Line end"} ›
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
