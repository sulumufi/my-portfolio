"use client";

import { JOURNEY, LINES, stationById } from "@/lib/career";

interface Props {
  /** -1 = overview, otherwise the index in JOURNEY of the current stop */
  stop: number;
  onJump(id: string): void;
}

/** Progress rail for the scroll journey: one dot per project, coloured by line. */
export default function JourneyRail({ stop, onJump }: Props) {
  const current = stop >= 0 ? stationById[JOURNEY[stop]] : null;
  return (
    <nav className="jrail" aria-label="Career journey">
      <div className="jrail-count">
        {current ? (
          <>
            <b>{String(stop + 1).padStart(2, "0")}</b> / {JOURNEY.length}
          </>
        ) : (
          <>
            <span className="mouse">Scroll to start ↓</span>
            <span className="touch">Drag down to start ↓</span>
          </>
        )}
      </div>
      <ol>
        {JOURNEY.map((id, i) => {
          const s = stationById[id];
          return (
            <li key={id} className={i === stop ? "on" : i < stop ? "past" : ""}>
              <button
                style={{ background: LINES[s.line].color }}
                onClick={() => onJump(id)}
                aria-label={`Stop ${i + 1}: ${s.name.replace(" ✦", "")}`}
                aria-current={i === stop ? "step" : undefined}
                title={s.name.replace(" ✦", "")}
              />
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
