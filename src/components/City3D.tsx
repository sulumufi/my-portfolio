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
}

export default function City3D({ focus, selected, rightInset, reducedMotion, onSelect, onReady }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<CityApi | null>(null);
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    if (!host.current) return;
    const city = createCity(host.current, { onSelect: (id) => onSelectRef.current(id), reducedMotion });
    api.current = city;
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

  return <div ref={host} className="city3d" aria-label="3D career city. Drag to orbit." />;
}
