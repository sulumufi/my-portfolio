"use client";

import { LINES, LINE_ORDER, type LineId } from "@/lib/career";

export default function Legend({ focus, onFocus }: { focus: LineId | null; onFocus(line: LineId | null): void }) {
  return (
    <nav className="legend" aria-label="Lines">
      <button className={!focus ? "active" : ""} onClick={() => onFocus(null)}>All lines</button>
      {LINE_ORDER.map((id) => (
        <button key={id} className={focus === id ? "active" : ""} onClick={() => onFocus(focus === id ? null : id)}>
          <i style={{ background: LINES[id].color }} />
          {LINES[id].name}
        </button>
      ))}
    </nav>
  );
}
