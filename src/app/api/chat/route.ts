// Thin proxy to the Station Master backend (career-metro-rag).
// The browser keeps calling same-origin /api/chat; the backend URL and shared secret stay server-side.
// The request body and the NDJSON response stream pass through unchanged.

import { profile } from "@/lib/career";

const MAX_BODY_BYTES = 16 * 1024; // a question + short history is far smaller

// Long answers stream for a while; give the function room (seconds) instead of the platform default.
export const maxDuration = 60;

const offline = () =>
  Response.json(
    { error: `The Station Master is offline right now. You can still explore the map, or email Sulaiman at ${profile.email}.` },
    { status: 503 },
  );

// The production backend. BACKEND_URL overrides it (e.g. http://localhost:8787 while developing the backend).
const DEFAULT_BACKEND_URL = "https://my-portfolio-backend-tau-three.vercel.app";

export async function POST(req: Request) {
  const backendUrl = process.env.BACKEND_URL || DEFAULT_BACKEND_URL;

  const body = await req.text();
  if (body.length > MAX_BODY_BYTES) {
    return Response.json({ error: "Please ask a question of up to 500 characters." }, { status: 400 });
  }

  // The backend rate-limits per visitor, so pass the visitor's IP along. On Vercel the platform rewrites
  // X-Forwarded-For on the way into the backend (it would show this server's IP), so also send X-Visitor-IP.
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
  if (!process.env.BACKEND_SECRET && process.env.NODE_ENV === "production") {
    console.error("[station-master] BACKEND_SECRET is not set: the backend will reject /chat");
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${backendUrl.replace(/\/+$/, "")}/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Backend-Secret": process.env.BACKEND_SECRET ?? "",
        "X-Forwarded-For": ip,
        "X-Visitor-IP": ip,
        // Only if the backend's Vercel project has Deployment Protection on: its
        // "Protection Bypass for Automation" secret lets this server through.
        ...(process.env.BACKEND_PROTECTION_BYPASS
          ? { "x-vercel-protection-bypass": process.env.BACKEND_PROTECTION_BYPASS }
          : {}),
      },
      redirect: "manual", // a protection / login redirect must surface as an error, not be followed
      body,
      signal: req.signal, // visitor closes the chat → stop the backend too
      cache: "no-store",
    });
  } catch (err) {
    if (req.signal.aborted) return new Response(null, { status: 499 });
    console.error("[station-master] backend unreachable:", err);
    return offline();
  }

  if (upstream.status === 401) {
    console.error("[station-master] backend rejected BACKEND_SECRET: the two projects' secrets do not match");
    return offline();
  }
  if ((upstream.status >= 300 && upstream.status < 400) || upstream.status === 403) {
    console.error(
      `[station-master] backend answered ${upstream.status}: it is behind Vercel Deployment Protection. ` +
        "Turn protection off for its production domain, or set BACKEND_PROTECTION_BYPASS.",
    );
    return offline();
  }
  if (upstream.status === 404) {
    console.error(`[station-master] backend not found at ${backendUrl}: check BACKEND_URL`);
    return offline();
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      "Content-Type": upstream.headers.get("content-type") ?? "application/json",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}
