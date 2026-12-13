"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LINES, LINE_ORDER, STATIONS, onLine, stationById, type LineId, type Station } from "@/lib/career";
import Landscape2D from "./Landscape2D";

/** the whole network, cropped to its labels */
const BASE = { x: 40, y: 480, w: 1360, h: 800 };
const MAX_ZOOM = 4;
type View = typeof BASE;

/** svg units per screen pixel (viewBox is fitted with "meet") */
function unitsPerPx(el: SVGSVGElement, v: View) {
  const r = el.getBoundingClientRect();
  return Math.max(v.w / r.width, v.h / r.height);
}
/** screen point -> svg point */
function toSvg(el: SVGSVGElement, v: View, cx: number, cy: number) {
  const r = el.getBoundingClientRect();
  const k = unitsPerPx(el, v);
  return { x: v.x + v.w / 2 + (cx - r.left - r.width / 2) * k, y: v.y + v.h / 2 + (cy - r.top - r.height / 2) * k };
}

function clampView(v: View): View {
  const w = Math.min(BASE.w, Math.max(BASE.w / MAX_ZOOM, v.w));
  const h = (w / BASE.w) * BASE.h;
  const x = Math.min(BASE.x + BASE.w - w, Math.max(BASE.x, v.x + (v.w - w) / 2));
  const y = Math.min(BASE.y + BASE.h - h, Math.max(BASE.y, v.y + (v.h - h) / 2));
  return { x, y, w, h };
}

interface Props {
  focus: LineId | null;
  selected: string | null;
  onSelect(id: string): void;
}

function labelPos(s: Station) {
  const r = s.inter ? 18 : 16;
  switch (s.side) {
    case "up":
      return { x: s.x, y1: s.y - 28, y2: s.y - 43, anchor: "middle" as const };
    case "down":
      return { x: s.x, y1: s.y + 30, y2: s.y + 45, anchor: "middle" as const };
    case "left":
      return { x: s.x - r, y1: s.y - 3, y2: s.y + 12, anchor: "end" as const };
    case "right":
      return { x: s.x + r, y1: s.y + 12, y2: s.y + 27, anchor: "start" as const };
  }
}

export default function Map2D({ focus, selected, onSelect }: Props) {
  const lineOn = (id: LineId) => !focus || focus === id;
  const stOn = (s: Station) => !focus || onLine(s, focus);

  const svg = useRef<SVGSVGElement>(null);
  const [view, setView] = useState<View>(BASE);
  const viewRef = useRef(view);
  const anim = useRef(0);

  const animateTo = useCallback((target: View) => {
    cancelAnimationFrame(anim.current);
    const from = viewRef.current;
    const to = clampView(target);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t0 = performance.now();
    const step = (now: number) => {
      const t = reduce ? 1 : Math.min(1, (now - t0) / 260);
      const e = 1 - Math.pow(1 - t, 3);
      const v = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, w: from.w + (to.w - from.w) * e, h: from.h + (to.h - from.h) * e };
      viewRef.current = v;
      setView(v);
      if (t < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  }, []);


  const zoomAt = useCallback((factor: number, at?: { x: number; y: number }) => {
    const v = viewRef.current;
    const p = at ?? { x: v.x + v.w / 2, y: v.y + v.h / 2 };
    const w = v.w * factor, h = v.h * factor;
    // keep the point under the cursor where it is
    animateTo({ x: p.x - (p.x - v.x) * factor, y: p.y - (p.y - v.y) * factor, w, h });
  }, [animateTo]);

  // pinch / ctrl-or-cmd + wheel zooms; a plain wheel keeps scrolling the page
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomAt(Math.exp(e.deltaY * 0.01), toSvg(el, viewRef.current, e.clientX, e.clientY));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  /** On phones the map is wider than the screen and scrolls sideways: bring svg x-range [x0, x1] into view. */
  const revealX = useCallback((x0: number, x1: number) => {
    const el = svg.current;
    const box = el?.parentElement;
    if (!el || !box || box.scrollWidth <= box.clientWidth + 1) return;
    const v = viewRef.current;
    const r = el.getBoundingClientRect();
    const k = Math.min(r.width / v.w, r.height / v.h); // preserveAspectRatio "meet"
    const left = r.left - box.getBoundingClientRect().left + box.scrollLeft + (r.width - v.w * k) / 2;
    const p0 = left + (x0 - v.x) * k, p1 = left + (x1 - v.x) * k, pad = 28;
    const inView = p0 >= box.scrollLeft + pad && p1 <= box.scrollLeft + box.clientWidth - pad;
    if (inView) return;
    const target = p1 - p0 <= box.clientWidth - pad * 2 ? (p0 + p1) / 2 - box.clientWidth / 2 : p0 - pad;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.scrollTo({ left: Math.max(0, target), behavior: reduce ? "auto" : "smooth" });
  }, []);

  // picking a line brings the whole line into view: zoom out to fit it if needed, then scroll it on screen
  useEffect(() => {
    if (!focus) return;
    const pts = STATIONS.filter((s) => onLine(s, focus));
    if (!pts.length) return;
    const xs = pts.map((s) => s.x), ys = pts.map((s) => s.y);
    const x0 = Math.min(...xs) - 90, x1 = Math.max(...xs) + 90, y0 = Math.min(...ys) - 70, y1 = Math.max(...ys) + 90;
    const v = viewRef.current;
    if (v.w < BASE.w - 1 && (x0 < v.x || x1 > v.x + v.w || y0 < v.y || y1 > v.y + v.h)) {
      // zoomed in and the line does not fit: frame it (keeping the map's aspect ratio)
      const w = Math.max(x1 - x0, ((y1 - y0) * BASE.w) / BASE.h, v.w);
      animateTo({ x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - (w * BASE.h) / BASE.w / 2, w, h: (w * BASE.h) / BASE.w });
      window.setTimeout(() => revealX(x0, x1), 300); // after the zoom animation (260 ms)
    } else {
      revealX(x0, x1);
    }
  }, [focus, animateTo, revealX]);

  // keep the chosen stop in view: pan when zoomed in, scroll sideways on phones
  useEffect(() => {
    const s = selected ? stationById[selected] : null;
    if (!s) return;
    const v = viewRef.current;
    if (v.w >= BASE.w - 1) return revealX(s.x - 90, s.x + 90);
    if (s.x > v.x + v.w * 0.15 && s.x < v.x + v.w * 0.85 && s.y > v.y + v.h * 0.15 && s.y < v.y + v.h * 0.85) return;
    animateTo({ ...v, x: s.x - v.w / 2, y: s.y - v.h / 2 });
  }, [selected, animateTo, revealX]);

  useEffect(() => () => cancelAnimationFrame(anim.current), []);

  // drag to pan (only when zoomed in); a drag never counts as a click
  const drag = useRef<{ x: number; y: number; v: View; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragged = useRef(false);
  const zoomed = view.w < BASE.w - 1;
  const onPointerDown = (e: React.PointerEvent) => {
    dragged.current = false;
    if (!zoomed || e.button !== 0) return;
    cancelAnimationFrame(anim.current);
    drag.current = { x: e.clientX, y: e.clientY, v: viewRef.current, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    if (!d.moved) svg.current?.setPointerCapture(e.pointerId);
    if (!d.moved) setDragging(true);
    d.moved = dragged.current = true;
    const k = unitsPerPx(svg.current!, d.v);
    const v = clampView({ ...d.v, x: d.v.x - dx * k, y: d.v.y - dy * k });
    viewRef.current = v;
    setView(v);
  };
  const onPointerUp = () => {
    drag.current = null;
    setDragging(false);
  };

  return (
    <>
    <svg
      ref={svg}
      className={`map2d-svg${zoomed ? " zoomed" : ""}${dragging ? " dragging" : ""}`}
      viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
      role="img"
      aria-label="Career metro map: each job is a line, each project a station"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={(e) => zoomAt(0.6, toSvg(e.currentTarget, viewRef.current, e.clientX, e.clientY))}
      onClickCapture={(e) => {
        if (dragged.current) e.stopPropagation(); // a drag is not a click
      }}
    >
      {/* the land, seen from above */}
      <Landscape2D />
      <text x="423" y="942" className="geo water" textAnchor="middle">Lake of Learnings</text>
      <text x="932" y="922" className="geo" textAnchor="middle">Uptime Park</text>

      {/* each line sits on a white casing with a faint shadow, so it lifts off the map */}
      {LINE_ORDER.map((id) => (
        <polyline
          key={`sh-${id}`}
          points={LINES[id].pts.map(([x, y]) => `${x + 2},${y + 4}`).join(" ")}
          fill="none"
          stroke="#1B1B1F"
          strokeOpacity={0.08}
          strokeWidth={18}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={lineOn(id) ? 1 : 0.15}
          className="map2d-line"
        />
      ))}
      {LINE_ORDER.map((id) => (
        <polyline
          key={`deck-${id}`}
          points={LINES[id].pts.map(([x, y]) => `${x},${y}`).join(" ")}
          fill="none"
          stroke="#FFFFFF"
          strokeWidth={16}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={lineOn(id) ? 1 : 0.15}
          className="map2d-line"
        />
      ))}

      {/* lines */}
      {LINE_ORDER.map((id) => (
        <polyline
          key={id}
          points={LINES[id].pts.map(([x, y]) => `${x},${y}`).join(" ")}
          fill="none"
          stroke={LINES[id].color}
          strokeWidth={10}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={lineOn(id) ? 1 : 0.15}
          className="map2d-line"
        />
      ))}
      <path d="M1232 540 H 1330" stroke="#1FA463" strokeWidth={6} strokeDasharray="2 10" strokeLinecap="round" fill="none" opacity={lineOn("instinct") ? 1 : 0.15} />

      {/* stations */}
      {STATIONS.map((s) => {
        const on = stOn(s);
        const sel = s.id === selected;
        const lp = labelPos(s);
        const click = s.inter ? undefined : () => onSelect(s.id);
        return (
          <g
            key={s.id}
            className={`map2d-st${s.inter ? "" : " clickable"}`}
            opacity={on ? 1 : 0.22}
            onClick={click}
            onKeyDown={click ? (e) => e.key === "Enter" && click() : undefined}
            tabIndex={click ? 0 : undefined}
            role={click ? "button" : undefined}
            aria-label={click ? `${s.name}: ${s.sub}` : undefined}
          >
            {s.here && (
              <>
                <circle cx={s.x} cy={s.y} r={22} fill="none" stroke="#1FA463" strokeWidth={2} opacity={0.35} className="pulse" />
                <circle cx={s.x} cy={s.y} r={14} fill="#1FA463" opacity={0.2} />
              </>
            )}
            {sel && <circle cx={s.x} cy={s.y} r={17} fill={LINES[s.line].color} opacity={0.2} />}
            {s.inter ? (
              <circle cx={s.x} cy={s.y} r={11} fill="#fff" stroke="#1B1B1F" strokeWidth={4} />
            ) : sel ? (
              <circle cx={s.x} cy={s.y} r={9} fill="#1B1B1F" stroke="#fff" strokeWidth={3} />
            ) : (
              <circle cx={s.x} cy={s.y} r={7} fill="#fff" stroke={LINES[s.line].color} strokeWidth={4} />
            )}
            <text x={lp.x} y={lp.y1} textAnchor={lp.anchor} className={`st${sel ? " sel" : ""}`}>{s.name}</text>
            <text x={lp.x} y={lp.y2} textAnchor={lp.anchor} className="sub">{s.sub}</text>
            {s.here && (
              <g transform={`translate(${s.x - 47},${s.y + 28})`}>
                <rect width={94} height={20} rx={10} fill="#1B1B1F" />
                <text x={47} y={14} textAnchor="middle" className="here">YOU ARE HERE</text>
              </g>
            )}
          </g>
        );
      })}
      <text x="1376" y="612" textAnchor="end" className="sub" fontStyle="italic">next stop: your team?</text>
    </svg>
    <div className="map2d-zoom" role="group" aria-label="Map zoom">
      <button onClick={() => zoomAt(0.7)} disabled={view.w <= BASE.w / MAX_ZOOM + 1} aria-label="Zoom in">+</button>
      <button onClick={() => zoomAt(1 / 0.7)} disabled={!zoomed} aria-label="Zoom out">−</button>
      <button onClick={() => animateTo(BASE)} disabled={!zoomed} aria-label="Fit whole map">⤢</button>
      <span className="hint">{zoomed ? "drag to pan" : "double-click or pinch to zoom"}</span>
    </div>
    </>
  );
}
