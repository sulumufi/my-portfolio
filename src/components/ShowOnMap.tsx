"use client";

export const SHOW_EVENT = "metro:show-station";

export default function ShowOnMap({ id }: { id: string }) {
  return (
    <button
      className="tt-show"
      onClick={() => {
        window.dispatchEvent(new CustomEvent(SHOW_EVENT, { detail: id }));
        document.getElementById("map")?.scrollIntoView({ behavior: "smooth" });
      }}
    >
      Show on map ↑
    </button>
  );
}
