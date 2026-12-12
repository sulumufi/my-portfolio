import type { LineId } from "./career";

/** One line of the NDJSON stream sent by /api/chat */
export type ChatEvent =
  | { t: "text"; v: string }
  | { t: "action"; name: "show_line"; input: { line: LineId | "all" } }
  | { t: "action"; name: "show_station"; input: { station: string } }
  | { t: "error"; v: string }
  | { t: "done" };

export interface ChatRequest {
  question: string;
  history: { q: string; a: string }[];
}
