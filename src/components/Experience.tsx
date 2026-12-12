"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { JOURNEY, onLine, profile, stationById, type LineId } from "@/lib/career";
import type { ChatEvent } from "@/lib/chatTypes";
import type { CityApi } from "@/lib/city";
import { hasWebGL } from "@/lib/webgl";
import JourneyRail from "./JourneyRail";
import Legend from "./Legend";
import Map2D from "./Map2D";
import { SHOW_EVENT } from "./ShowOnMap";
import StationMaster from "./StationMaster";
import Ticket from "./Ticket";

const City3D = dynamic(() => import("./City3D"), { ssr: false });

const CHAT_INSET = 408; // chat panel width + gap
// scroll journey (3D): the overview, then one stop per project, plus a short dwell at the end
const STOP_VH = 38; // scroll length per stop, in % of the screen height
const UNITS = JOURNEY.length + 0.5;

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
  const wide = useMedia("(min-width: 1180px)");
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const touch = useMedia("(pointer: coarse)");
  const webgl = useSyncExternalStore(noop, hasWebGL, () => false);

  const [modePref, setModePref] = useState<"2d" | "3d" | null>(null);
  const can3D = webgl; // phones too: the 3D city is lighter there (see createCity)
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
  const journeyEl = useRef<HTMLDivElement>(null);
  const [stop, setStop] = useState(-1);
  const stopRef = useRef(-1);
  const progressRef = useRef(-1);
  const selectedRef = useRef<string | null>(null);
  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);
  const onReady = useCallback((api: CityApi | null) => {
    city.current = api;
    // the 3D scene loads lazily: catch up with a stop chosen before it was ready
    if (!api) return;
    if (progressRef.current > -1) api.setJourney(progressRef.current);
    else if (selectedRef.current) api.flyToStation(selectedRef.current);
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

  // ---------------------------------------------------------- scroll journey (3D)
  const journeyOn = mode === "3d";
  /** touch screens ride with their own swipe handling (finger down = forward), not page scroll */
  const touchRide = journeyOn && touch;
  /** -1 at the top of the map, then 0..JOURNEY.length-1 as the page scrolls past each project */
  const readProgress = useCallback(() => {
    const el = journeyEl.current;
    if (!el) return -1;
    const r = el.getBoundingClientRect();
    const total = r.height - window.innerHeight;
    const frac = total > 0 ? Math.min(1, Math.max(0, -r.top / total)) : 0;
    return Math.min(-1 + frac * UNITS, JOURNEY.length - 1);
  }, []);

  const applyProgress = useCallback((p: number) => {
    if (p === progressRef.current) return;
    progressRef.current = p;
    city.current?.setJourney(p);
    const idx = p < -0.5 ? -1 : Math.round(p);
    if (idx === stopRef.current) return;
    stopRef.current = idx;
    setStop(idx);
    const id = idx >= 0 ? JOURNEY[idx] : null;
    setSelected(id);
    if (id) setFocus((f) => (f && !onLine(stationById[id], f) ? null : f));
  }, []);
  const syncJourney = useCallback(() => applyProgress(readProgress()), [applyProgress, readProgress]);

  // mouse / trackpad: the page scroll drives the journey
  useEffect(() => {
    if (!journeyOn || touchRide) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(syncJourney);
    };
    onScroll(); // a reload mid-journey picks up where the page is
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      progressRef.current = -1;
      stopRef.current = -1;
    };
  }, [journeyOn, touchRide, syncJourney]);

  // touch: drag down to ride forward, up to go back; sideways drags still orbit, pinch still zooms
  const rideAnim = useRef(0);
  const glideTo = useCallback(
    (target: number) => {
      cancelAnimationFrame(rideAnim.current);
      const p0 = progressRef.current, t0 = performance.now(), dur = reduced ? 1 : 420;
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / dur);
        applyProgress(p0 + (target - p0) * (1 - (1 - k) ** 3));
        if (k < 1) rideAnim.current = requestAnimationFrame(step);
      };
      rideAnim.current = requestAnimationFrame(step);
    },
    [applyProgress, reduced],
  );
  useEffect(() => {
    const el = journeyEl.current;
    if (!touchRide || !el) return;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY, behavior: "instant" });
    const last = JOURNEY.length - 1;
    const clamp = (v: number) => Math.min(last, Math.max(-1, v));
    const PX = Math.max(110, window.innerHeight * 0.2); // finger travel per stop
    let id: number | null = null, x0 = 0, y0 = 0, lastY = 0, lastT = 0, v = 0, pointers = 0;
    let axis: "x" | "y" | null = null;
    const settle = () => glideTo(clamp(Math.round(progressRef.current + Math.max(-2, Math.min(2, (v * 260) / PX)))));
    const down = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      pointers++;
      if (pointers > 1) {
        // a second finger: this is a pinch, not a ride
        if (axis === "y") settle();
        id = null;
        axis = null;
        return;
      }
      if (!(e.target instanceof Element) || !e.target.closest(".city3d")) return;
      cancelAnimationFrame(rideAnim.current);
      id = e.pointerId;
      x0 = e.clientX;
      y0 = lastY = e.clientY;
      lastT = e.timeStamp;
      v = 0;
      axis = null;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      if (!axis) {
        const dx = e.clientX - x0, dy = e.clientY - y0;
        if (Math.hypot(dx, dy) < 8) return;
        axis = Math.abs(dy) > Math.abs(dx) ? "y" : "x";
        if (axis === "x") {
          id = null; // sideways: let the camera orbit
          return;
        }
      }
      e.stopPropagation(); // the orbit controls never see a ride drag
      const dy = e.clientY - lastY;
      v = 0.75 * v + 0.25 * (dy / Math.max(1, e.timeStamp - lastT));
      lastY = e.clientY;
      lastT = e.timeStamp;
      applyProgress(clamp(progressRef.current + dy / PX));
    };
    const up = (e: PointerEvent) => {
      if (e.pointerType === "touch") pointers = Math.max(0, pointers - 1);
      if (e.pointerId !== id) return;
      id = null;
      if (axis === "y") settle();
      axis = null;
    };
    const opts = { capture: true };
    el.addEventListener("pointerdown", down, opts);
    el.addEventListener("pointermove", move, opts);
    el.addEventListener("pointerup", up, opts);
    el.addEventListener("pointercancel", up, opts);
    return () => {
      cancelAnimationFrame(rideAnim.current);
      el.removeEventListener("pointerdown", down, opts);
      el.removeEventListener("pointermove", move, opts);
      el.removeEventListener("pointerup", up, opts);
      el.removeEventListener("pointercancel", up, opts);
    };
  }, [touchRide, applyProgress, glideTo]);

  /** in 3D every "go to this station" is a jump along the journey, so scroll and camera agree */
  const goTo = useCallback(
    (id: string) => {
      const el = journeyEl.current;
      const idx = JOURNEY.indexOf(id);
      if (!journeyOn || !el || idx < 0) {
        showStation(id);
        return;
      }
      if (touchRide) {
        glideTo(idx);
        return;
      }
      const top = el.getBoundingClientRect().top + window.scrollY;
      const total = el.offsetHeight - window.innerHeight;
      window.scrollTo({ top: Math.ceil(top + ((idx + 1) / UNITS) * total), behavior: "instant" });
      syncJourney();
    },
    [journeyOn, touchRide, showStation, syncJourney, glideTo],
  );
  const goToRef = useRef(goTo);
  useEffect(() => {
    goToRef.current = goTo;
  }, [goTo]);
  /** switching 2D <-> 3D starts the new view fresh: no open card, no highlighted line, journey at the start */
  const switchMode = useCallback(
    (next: "2d" | "3d") => {
      if (next === mode) return;
      cancelAnimationFrame(rideAnim.current);
      setModePref(next);
      setSelected(null);
      setFocus(null);
      setStop(-1);
      stopRef.current = -1;
      progressRef.current = -1;
      window.scrollTo({ top: 0, behavior: "instant" });
    },
    [mode],
  );

  /** the 3D view is the map only: Timetable / Contact switch to the 2D page, then scroll there */
  const openSection = useCallback(
    (e: MouseEvent<HTMLAnchorElement>, hash: string) => {
      if (!journeyOn) return; // 2D: the normal in-page link
      e.preventDefault();
      switchMode("2d");
      let raf = requestAnimationFrame(() => (raf = requestAnimationFrame(() => document.getElementById(hash)?.scrollIntoView())));
      void raf;
    },
    [journeyOn, switchMode],
  );

  const onAction = useCallback(
    (a: Extract<ChatEvent, { t: "action" }>) => {
      if (a.name === "show_line") showLine(a.input.line === "all" ? null : a.input.line);
      else goTo(a.input.station);
    },
    [showLine, goTo],
  );

  // "Show on map" buttons in the timetable
  useEffect(() => {
    const h = (e: Event) => {
      if (!journeyOn) document.getElementById("map")?.scrollIntoView({ behavior: "smooth" });
      goTo((e as CustomEvent<string>).detail);
    };
    window.addEventListener(SHOW_EVENT, h);
    return () => window.removeEventListener(SHOW_EVENT, h);
  }, [goTo, journeyOn]);

  // deep link: /?station=fe opens that stop's ticket
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("station");
    if (!id || !stationById[id] || stationById[id].inter) return;
    // next frame, so the map (and 3D camera) exists before we fly to it
    // two frames: the map (and in 3D the journey) exists and the view mode is settled after hydration
    let raf = requestAnimationFrame(() => (raf = requestAnimationFrame(() => goToRef.current(id))));
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className={`site${chatSide ? " chat-side" : ""}`}>
      <div
        ref={journeyEl}
        className={journeyOn ? `journey${touchRide ? " touch-ride" : ""}` : undefined}
        style={journeyOn && !touchRide ? { height: `calc(100svh + ${(UNITS * STOP_VH).toFixed(1)}svh)` } : undefined}
      >
      <section id="map" className={`stage mode-${mode}${journeyOn && stop >= 0 ? " journeying" : ""}`}>
        <div className="stage-map">
          {mode === "3d" ? (
            <City3D
              focus={focus}
              selected={selected}
              rightInset={chatSide ? CHAT_INSET : 0}
              reducedMotion={reduced}
              onSelect={goTo}
              onReady={onReady}
            />
          ) : (
            <div className="map2d">
              <Map2D focus={focus} selected={selected} onSelect={showStation} />
            </div>
          )}
          {mode === "2d" && (
            <p className="swipe-hint">Swipe to explore · tap + to zoom →</p>
          )}
        </div>

        <header className="topbar">
          <a className="brand" href="#map">
            <span className="roundel" />
            sulaiman <span className="muted">· line map</span>
          </a>
          {can3D && (
            <div className="toggle" role="group" aria-label="Map view">
              <button className={mode === "2d" ? "on" : ""} onClick={() => switchMode("2d")}>2D map</button>
              <button className={mode === "3d" ? "on" : ""} onClick={() => switchMode("3d")}>3D city</button>
            </div>
          )}
          <nav className="topnav">
            <a href="#timetable" onClick={(e) => openSection(e, "timetable")}>Timetable</a>
            <Link href="/resume">Resume</Link>
            <a className="contact-btn" href="#contact" onClick={(e) => openSection(e, "contact")}>Contact</a>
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

        <Ticket id={selected} onClose={() => setSelected(null)} onNavigate={goTo} onAsk={askStationMaster} />

        {journeyOn && <JourneyRail stop={stop} onJump={goTo} />}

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
              <span className="hint">scroll to ride · drag to orbit · pinch to zoom</span>
            </div>
          )}
        </div>
      </section>
      </div>

      {/* 3D is the map only: the scroll drives the camera, nothing below it */}
      {!journeyOn && children}

      <StationMaster open={chatOpen} onOpenChange={setChatPref} onAction={onAction} pending={pendingQ} />
    </div>
  );
}
