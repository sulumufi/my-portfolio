import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { LINE_ORDER, PROJECT_IDS, profile } from "@/lib/career";
import type { ChatEvent } from "@/lib/chatTypes";
import { SYSTEM_PROMPT, TOOLS } from "@/lib/prompt";
import { check } from "@/lib/rateLimit";

const MODEL = "claude-opus-5-5";
const MAX_TOOL_TURNS = 3;

const Body = z.object({
  question: z.string().trim().min(1).max(500),
  history: z
    .array(z.object({ q: z.string().max(500), a: z.string().max(2000) }))
    .max(6)
    .default([]),
});
const LineInput = z.object({ line: z.enum([...LINE_ORDER, "all"]) });
const StationInput = z.object({ station: z.enum(PROJECT_IDS as [string, ...string[]]) });

export async function POST(req: Request) {
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch {
    return Response.json({ error: "Please ask a question of up to 500 characters." }, { status: 400 });
  }

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
  const limit = check(ip);
  if (!limit.ok) return Response.json({ error: limit.reason }, { status: 429 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: ChatEvent) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
        } catch {
          /* client went away */
        }
      };
      try {
        await answer(body, send, req.signal);
      } catch (err) {
        console.error("[station-master]", err);
        send({ t: "error", v: friendly(err) });
      } finally {
        send({ t: "done" });
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}

async function answer(
  { question, history }: z.infer<typeof Body>,
  send: (e: ChatEvent) => void,
  signal: AbortSignal,
) {
  const client = new Anthropic();

  // Earlier turns go in as a plain-text transcript inside one user message,
  // so no assistant turn (or its thinking blocks) is ever replayed or edited.
  const transcript = history.length
    ? `<earlier_conversation>\n${history.map((h) => `Visitor: ${h.q}\nStation Master: ${h.a}`).join("\n\n")}\n</earlier_conversation>\n\n`
    : "";
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    { role: "user", content: `${transcript}Visitor's question: ${question}` },
  ];

  for (let turn = 0; turn < MAX_TOOL_TURNS; turn++) {
    const stream = client.beta.messages.stream(
      {
        model: MODEL,
        max_tokens: 4000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default", // re-run on a fallback model if this one declines
        output_config: { effort: "low" }, // short Q&A: low effort keeps it quick and cheap
        system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
        tools: TOOLS,
        messages,
      },
      { signal },
    );
    stream.on("text", (delta) => send({ t: "text", v: delta }));
    const message = await stream.finalMessage();

    if (message.stop_reason === "refusal") {
      send({ t: "text", v: "I can't help with that one, but I'm happy to answer questions about Sulaiman's work." });
      return;
    }

    const uses = message.content.filter(
      (b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use",
    );
    // end_turn, or max_tokens on plain text: done. Never run a tool cut off at max_tokens.
    if (message.stop_reason !== "tool_use" || uses.length === 0) return;

    messages.push({ role: "assistant", content: message.content });
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = uses.map((u) => {
      if (u.name === "show_line") {
        const r = LineInput.safeParse(u.input);
        if (r.success) {
          send({ t: "action", name: "show_line", input: r.data });
          return { type: "tool_result", tool_use_id: u.id, content: "Done. The map is showing it." };
        }
      } else if (u.name === "show_station") {
        const r = StationInput.safeParse(u.input);
        if (r.success) {
          send({ t: "action", name: "show_station", input: r.data });
          return { type: "tool_result", tool_use_id: u.id, content: "Done. The station's ticket is open." };
        }
      }
      return { type: "tool_result", tool_use_id: u.id, is_error: true, content: "Invalid input: use one of the listed ids." };
    });
    messages.push({ role: "user", content: results });
  }
}

function friendly(err: unknown): string {
  const offline = `The Station Master is offline right now. You can still explore the map, or email Sulaiman at ${profile.email}.`;
  if (err instanceof Anthropic.AuthenticationError) return offline;
  if (err instanceof Anthropic.RateLimitError) return "The Station Master is busy right now. Please try again in a minute.";
  if (err instanceof Anthropic.APIUserAbortError) return "Stopped.";
  if (err instanceof Anthropic.APIError) return "The Station Master had trouble answering. Please try again.";
  return offline;
}
