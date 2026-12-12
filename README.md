# Sulaiman T · Career Metro

A portfolio where the career is a metro map: every job is a line, every project a station.

- **3D city** (desktop): buildings sized by impact, an elevated AI Express, a train on the current line. Built with three.js.
- **2D map**: shown on phones, without WebGL, or with the "2D map" toggle.
- **Station Master**: an AI chat (Claude) that answers questions about the resume and moves the map while it answers.
- **Timetable** and **/resume**: plain, skimmable versions for recruiters, screen readers and search engines. `/resume` prints to PDF.

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
```

The site works without an API key; the Station Master then says it is offline.
To turn the chat on, put a Claude API key in `.env.local`:

```bash
cp .env.example .env.local   # then fill in ANTHROPIC_API_KEY
```

## Edit the content

Everything comes from **`src/lib/career.ts`**: profile, skills, jobs, stations (name, metric, stack, resume bullet),
and map positions. Change it once and the 2D map, 3D city, timetable, resume page and chatbot all update.

## How the Station Master works

`src/app/api/chat/route.ts` calls Claude Opus 5.5 (`claude-opus-5-5`, low effort, streaming) with the resume in a cached
system prompt (`src/lib/prompt.ts`) and two tools, `show_line` and `show_station`. When Claude calls a tool, the route
streams a map action to the browser, which flies the camera and opens the ticket. Server-side refusal fallbacks are on
(`fallbacks: "default"`). A typical question costs about a cent.

Abuse protection (`src/lib/rateLimit.ts`): 20 questions per visitor per 10 minutes and 600 per day for the site.
It is in-memory, so on a host with many server instances move it to a shared store such as Upstash Redis.

## Deploy

Vercel is the simplest: import the repository, add `ANTHROPIC_API_KEY` as an environment variable, deploy.
Then point your domain at it.
