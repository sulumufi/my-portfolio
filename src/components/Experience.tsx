"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { onLine, profile, stationById, type LineId } from "@/lib/career";
import type { ChatEvent } from "@/lib/chatTypes";
import type { CityApi } from "@/lib/city";
import { hasWebGL } from "@/lib/webgl";
import Legend from "./Legend";
import Map2D from "./Map2D";
import { SHOW_EVENT } from "./ShowOnMap";
import StationMaster from "./StationMaster";
import Ticket from "./Ticket";

const City3D = dynamic(() => import("./City3D"), { ssr: false });

const CHAT_INSET = 408; // chat panel width + gap

function useMedia(query: string) {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
const noop = () => () => {};

export default function Experience({ children }: { children: ReactNode }) {
  const desktop = useMedia("(min-width: 1000px)");
  const wide = useMedia("(min-width: 1180px)");
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const webgl = useSyncExternalStore(noop, hasWebGL, () => false);

  const [modePref, setModePref] = useState<"2d" | "3d" | null>(null);
  const can3D = webgl && desktop;
  const mode = can3D ? (modePref ?? "3d") : "2d";

  const [chatPref, setChatPref] = useState<boolean | null>(null);
  // the chat starts closed in both views; the visitor opens it from the launcher or a ticket
  const chatOpen = chatPref ?? false;
  const chatSide = chatOpen && wide;

  const [focus, setFocus] = useState<LineId | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [pendingQ, setPendingQ] = useState<{ q: string; n: number } | null>(null);
  const askStationMaster = useCallback((q: string) => {
    setChatPref(true);
    setPendingQ((p) => ({ q, n: (p?.n ?? 0) + 1 }));
  }, []);
  const city = useRef<CityApi | null>(null);
  const selectedRef = useRef<string | null>(null);
  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);
  const onReady = useCallback((api: CityApi | null) => {
    city.current = api;
    // the 3D scene loads lazily: catch up with a stop chosen before it was ready
    if (api && selectedRef.current) api.flyToStation(selectedRef.current);
  }, []);

  const showLine = useCallback((line: LineId | null) => {
    setFocus(line);
    if (line) city.current?.flyToLine(line);
    else city.current?.overview();
  }, []);

  const showStation = useCallback((id: string) => {
    const s = stationById[id];
    if (!s) return;
    setSelected(id);
    setFocus((f) => (f && !onLine(s, f) ? null : f));
    city.current?.flyToStation(id);
  }, []);

  const onAction = useCallback(
    (a: Extract<ChatEvent, { t: "action" }>) => {
      if (a.name === "show_line") showLine(a.input.line === "all" ? null : a.input.line);
      else showStation(a.input.station);
    },
    [showLine, showStation],
  );

  // "Show on map" buttons in the timetable
  useEffect(() => {
    const h = (e: Event) => showStation((e as CustomEvent<string>).detail);
    window.addEventListener(SHOW_EVENT, h);
    return () => window.removeEventListener(SHOW_EVENT, h);
  }, [showStation]);

  // deep link: /?station=fe opens that stop's ticket
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("station");
    if (!id || !stationById[id] || stationById[id].inter) return;
    // next frame, so the map (and 3D camera) exists before we fly to it
    const raf = requestAnimationFrame(() => showStation(id));
    return () => cancelAnimationFrame(raf);
  }, [showStation]);

  return (
    <div className={`site${chatSide ? " chat-side" : ""}`}>
      <section id="map" className={`stage mode-${mode}`}>
        <div className="stage-map">
          {mode === "3d" ? (
            <City3D
              focus={focus}
              selected={selected}
              rightInset={chatSide ? CHAT_INSET : 0}
              reducedMotion={reduced}
              onSelect={showStation}
              onReady={onReady}
            />
          ) : (
            <div className="map2d">
              <Map2D focus={focus} selected={selected} onSelect={showStation} />
            </div>
          )}
          {mode === "2d" && (
            <p className="swipe-hint">Swipe to explore the map →</p>
          )}
        </div>

        <header className="topbar">
          <a className="brand" href="#map">
            <span className="roundel" />
            sulaiman <span className="muted">· line map</span>
          </a>
          {can3D && (
            <div className="toggle" role="group" aria-label="Map view">
              <button className={mode === "2d" ? "on" : ""} onClick={() => setModePref("2d")}>2D map</button>
              <button className={mode === "3d" ? "on" : ""} onClick={() => setModePref("3d")}>3D city</button>
            </div>
          )}
          <nav className="topnav">
            <a href="#timetable">Timetable</a>
            <Link href="/resume">Resume</Link>
            <a className="contact-btn" href="#contact">Contact</a>
          </nav>
        </header>

        <div className="hero">
          <div className="eyebrow">NETWORK MAP · 2016 → NOW</div>
          <h1>{profile.name}</h1>
          <p className="hero-title">{profile.title}, Bengaluru</p>
          <p className="hero-tag">{profile.tagline}</p>
          <div className="now-pill">
            <i />
            Now at Instinct Digital <span className="muted">· 5+ years on the network</span>
          </div>
        </div>

        <Ticket id={selected} onClose={() => setSelected(null)} onNavigate={showStation} onAsk={askStationMaster} />

        <div className="stage-bottom">
          <Legend focus={focus} onFocus={showLine} />
          {mode === "3d" && (
            <div className="zoom" role="group" aria-label="Camera">
              <button onClick={() => city.current?.zoom(0.8)} aria-label="Zoom in">+</button>
              <button onClick={() => city.current?.zoom(1.25)} aria-label="Zoom out">−</button>
              <button
                onClick={() => {
                  setSelected(null);
                  showLine(null);
                }}
                aria-label="Reset view"
              >
                ⟲
              </button>
              <span className="hint">scroll to zoom · drag to orbit · click a building</span>
            </div>
          )}
        </div>
      </section>

      {children}

      <StationMaster open={chatOpen} onOpenChange={setChatPref} onAction={onAction} pending={pendingQ} />
    </div>
  );
}
