"use client";

export const SHOW_EVENT = "metro:show-station";

export default function ShowOnMap({ id }: { id: string }) {
  return (
    <button
      className="tt-show"
      onClick={() => {
        // Experience scrolls to the map (2D) or to this stop of the journey (3D)
        window.dispatchEvent(new CustomEvent(SHOW_EVENT, { detail: id }));
      }}
    >
      Show on map ↑
    </button>
  );
}
