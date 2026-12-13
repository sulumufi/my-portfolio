# Sulaiman T · Career Metro

A portfolio where the career is a metro map: every job is a line, every project a station.

- **3D city** (desktop): buildings sized by impact, an elevated AI Express, a train on the current line. Built with three.js.
- **2D map**: shown on phones, without WebGL, or with the "2D map" toggle.
- **Station Master**: an AI chat (Google Gemini, via the separate `my-portfolio-backend` RAG service) that answers questions about the resume and moves the map while it answers.
- **Timetable** and **/resume**: plain, skimmable versions for recruiters, screen readers and search engines. `/resume` prints to PDF.

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
```

The site works without the backend; the Station Master then says it is offline.
To turn the chat on, run the backend (`npm run dev` in `my-portfolio-backend`, port 8787) and:

```bash
cp .env.example .env.local   # BACKEND_SECRET = the backend's secret (BACKEND_URL defaults to the production backend)
```

## Edit the content

Everything comes from **`src/lib/career.ts`**: profile, skills, jobs, stations (name, metric, stack, resume bullet),
and map positions. Change it once and the 2D map, 3D city, timetable, resume page and chatbot all update.

## How the Station Master works

The browser calls same-origin `/api/chat`. `src/app/api/chat/route.ts` is a thin proxy: it adds the shared
`BACKEND_SECRET` and the visitor's IP, forwards the request to `BACKEND_URL/chat`, and streams the backend's NDJSON
answer (text plus map actions) straight back. Retrieval, Gemini, rate limits and the resume data all live in the
backend, so no AI or database key is ever in this project.

## Deploy (Vercel)

1. Import this repository as a Vercel project (framework: Next.js, no build settings to change).
2. Settings → Environment Variables (Production):
   - `BACKEND_URL`: optional; it defaults to `https://my-portfolio-backend-tau-three.vercel.app`
   - `BACKEND_SECRET`: exactly the same value as the backend project's `BACKEND_SECRET`
   - `BACKEND_PROTECTION_BYPASS`: only if the backend keeps Vercel Deployment Protection on (see `.env.example`)
3. Deploy, then point your domain at it.
