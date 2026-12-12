// Small in-memory limiter so nobody can run up the API bill through the chat.
// It is per server instance: on a serverless host with many instances, swap it
// for a shared store (e.g. Upstash Redis) using the same check() shape.

const PER_VISITOR = { max: 20, windowMs: 10 * 60 * 1000 }; // 20 questions / 10 min
const GLOBAL_DAILY = 600; // hard ceiling for the whole site per day

const hits = new Map<string, number[]>();
let day = new Date().toDateString();
let dayCount = 0;

export function check(key: string): { ok: true } | { ok: false; reason: string } {
  const now = Date.now();
  const today = new Date(now).toDateString();
  if (today !== day) {
    day = today;
    dayCount = 0;
    hits.clear();
  }
  if (dayCount >= GLOBAL_DAILY) return { ok: false, reason: "The Station Master has answered a lot of questions today. Please try again tomorrow, or email Sulaiman directly." };

  const list = (hits.get(key) ?? []).filter((t) => now - t < PER_VISITOR.windowMs);
  if (list.length >= PER_VISITOR.max) {
    hits.set(key, list);
    return { ok: false, reason: "That's a lot of questions in a short time. Please wait a few minutes and try again." };
  }
  list.push(now);
  hits.set(key, list);
  dayCount++;
  return { ok: true };
}
