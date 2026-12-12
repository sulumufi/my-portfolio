"use client";

import { useEffect, useRef } from "react";
import type { LineId } from "@/lib/career";
import { createCity, type CityApi } from "@/lib/city";

interface Props {
  focus: LineId | null;
  selected: string | null;
  rightInset: number;
  reducedMotion: boolean;
  onSelect(id: string): void;
  onReady(api: CityApi | null): void;
  /** phones: no orbit / zoom, the journey drives the camera */
  locked?: boolean;
}

export default function City3D({ focus, selected, rightInset, reducedMotion, onSelect, onReady, locked = false }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<CityApi | null>(null);
  const onSelectRef = useRef(onSelect);
  const lockedRef = useRef(locked);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    if (!host.current) return;
    const city = createCity(host.current, { onSelect: (id) => onSelectRef.current(id), reducedMotion });
    api.current = city;
    city.setLocked(lockedRef.current);
    onReady(city);
    return () => {
      onReady(null);
      api.current = null;
      city.dispose();
    };
  }, [reducedMotion, onReady]);

  useEffect(() => api.current?.setFocus(focus), [focus]);
  useEffect(() => api.current?.select(selected), [selected]);
  useEffect(() => api.current?.setRightInset(rightInset), [rightInset]);
  useEffect(() => {
    lockedRef.current = locked;
    api.current?.setLocked(locked);
  }, [locked]);

  return <div ref={host} className="city3d" aria-label="3D career city. Drag to orbit." />;
}
