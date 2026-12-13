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
  const narrow = useMedia("(max-width: 999px)");
  /** phones (and small touch screens): 2D by default; in 3D the camera is a guided ride, scroll is the only input */
  const phone = touch || narrow;
  const webgl = useSyncExternalStore(noop, hasWebGL, () => false);

  const [modePref, setModePref] = useState<"2d" | "3d" | null>(null);
  const can3D = webgl; // phones too: the 3D city is lighter there (see createCity)
  // everyone starts on the plain 2D map; the 3D city is an optional extra
  const mode = can3D ? (modePref ?? "2d") : "2d";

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

  // ---------------------------------------------------------- the ride (3D)
  // 3D is the map only. It opens on the overview; the first scroll / swipe down glides to the first stop,
  // then scrolling rides forward and back between stops, never back out to the overview.
  const journeyOn = mode === "3d";
  /** phones: the ride is the only camera (no orbit / zoom) */
  const lockCamera = journeyOn && phone;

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

  const rideAnim = useRef(0);
  const targetRef = useRef(-1); // the stop the ride is heading to (-1 = overview)
  const glideTo = useCallback(
    (target: number, ms = 420) => {
      cancelAnimationFrame(rideAnim.current);
      const p0 = progressRef.current, t0 = performance.now(), dur = reduced ? 1 : ms;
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
    if (!journeyOn || !el) return;
    window.scrollTo({ top: 0, behavior: "instant" });
    const last = JOURNEY.length - 1;
    const clamp = (v: number) => Math.min(last, Math.max(0, v)); // once riding, the first stop is the floor
    const PX = Math.max(110, window.innerHeight * 0.2); // finger travel per stop
    /** Move one stop. The first forward input leaves the overview for stop 1; after that stop 1 is the floor.
     *  Steps go to a target (not to "where the camera is now"), so input during a glide queues up instead of
     *  being dropped. There is no busy window: every input counts. */
    const step = (dir: number) => {
      const t = targetRef.current;
      if (t < 0) {
        if (dir < 0) return;
        targetRef.current = 0;
        glideTo(0, 1000);
        return;
      }
      const next = clamp(t + dir);
      if (next === t && Math.round(progressRef.current) === t) return;
      targetRef.current = next;
      glideTo(next, 650);
    };

    // touch: drag down = forward, up = back (desktop mouse drags still orbit)
    let id: number | null = null, lastY = 0, lastT = 0, v = 0, startY = 0;
    const settle = () => {
      const t = clamp(Math.round(progressRef.current + Math.max(-2, Math.min(2, (v * 260) / PX))));
      targetRef.current = t;
      glideTo(t);
    };
    const down = (e: PointerEvent) => {
      if (id !== null || e.pointerType === "mouse") return; // one finger rides; extra fingers are ignored
      if (!(e.target instanceof Element) || !e.target.closest(".city3d")) return;
      id = e.pointerId;
      lastY = startY = e.clientY;
      lastT = e.timeStamp;
      v = 0;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      e.stopPropagation();
      const dy = e.clientY - lastY;
      if (targetRef.current < 0) {
        // still on the overview: a clear drag down starts the ride
        if (Math.abs(e.clientY - startY) > 24) {
          step(e.clientY > startY ? 1 : -1);
          id = null;
        }
        return;
      }
      cancelAnimationFrame(rideAnim.current);
      v = 0.75 * v + 0.25 * (dy / Math.max(1, e.timeStamp - lastT));
      lastY = e.clientY;
      lastT = e.timeStamp;
      applyProgress(clamp(progressRef.current + dy / PX));
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = null;
      if (targetRef.current >= 0) settle();
    };

    // wheel / trackpad: one gesture = one stop (down = next, up = previous).
    // A trackpad sends a stream of small deltas and then a long, decaying inertia tail. Counting raw distance
    // made short swipes snap back to the same stop (the "stuck" camera), and waiting for a pause in the stream
    // swallowed the next swipe when it started inside the previous tail. So a new gesture is recognised by
    // any of: a pause, a change of direction, a fresh acceleration (delta jumps up again), or steady scrolling.
    let acc = 0, armed = true, lastWheel = 0, lastDelta = 0, lastStep = 0;
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return; // pinch / ctrl-zoom belongs to the camera
      e.preventDefault();
      const now = performance.now();
      const d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1);
      if (!d) return;
      const mag = Math.abs(d), sinceStep = now - lastStep;
      const pause = now - lastWheel > 140;
      const flip = lastDelta !== 0 && Math.sign(d) !== Math.sign(lastDelta);
      const accel = sinceStep > 300 && mag > 8 && mag > Math.abs(lastDelta) * 1.6;
      const steady = sinceStep > 650 && mag >= 20; // a mouse wheel spun continuously, or a long slow swipe
      if (!armed && (pause || flip || accel || steady)) armed = true;
      if (pause || flip) acc = 0;
      lastWheel = now;
      lastDelta = d;
      if (!armed) return;
      acc += d;
      if (Math.abs(acc) < 25) return;
      armed = false;
      acc = 0;
      lastStep = now;
      step(d > 0 ? 1 : -1);
    };

    // keyboard: arrows, Page Up/Down, space
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select, button, a, [contenteditable]")) return;
      const dir = ["ArrowDown", "PageDown", " "].includes(e.key) ? 1 : ["ArrowUp", "PageUp"].includes(e.key) ? -1 : 0;
      if (!dir) return;
      e.preventDefault();
      step(dir);
    };

    const opts = { capture: true };
    el.addEventListener("pointerdown", down, opts);
    el.addEventListener("pointermove", move, opts);
    el.addEventListener("pointerup", up, opts);
    el.addEventListener("pointercancel", up, opts);
    el.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("keydown", key);
    return () => {
      cancelAnimationFrame(rideAnim.current);
      el.removeEventListener("pointerdown", down, opts);
      el.removeEventListener("pointermove", move, opts);
      el.removeEventListener("pointerup", up, opts);
      el.removeEventListener("pointercancel", up, opts);
      el.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", key);
      progressRef.current = -1;
      stopRef.current = -1;
      targetRef.current = -1;
    };
  }, [journeyOn, applyProgress, glideTo]);

  /** in 3D every "go to this station" is a glide along the ride, so the rail, card and camera agree */
  const goTo = useCallback(
    (id: string) => {
      const idx = JOURNEY.indexOf(id);
      if (!journeyOn || idx < 0) {
        showStation(id);
        return;
      }
      targetRef.current = idx;
      glideTo(idx, progressRef.current < 0 ? 1000 : 700);
    },
    [journeyOn, showStation, glideTo],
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
      targetRef.current = -1;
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
        className={journeyOn ? "journey touch-ride" : undefined}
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
              locked={lockCamera}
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
