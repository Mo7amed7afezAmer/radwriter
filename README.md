# RadScribe

A HIPAA-oriented, Apple-inspired web app for radiologists to generate diagnostic
imaging reports **by voice**. Pick a template, tap the mic and dictate; the audio
is transcribed and AI-structured into the template's own sections, then autosaves
to the backend and can be exported.

The report is **template-driven, not fixed** — section names, order, count, and
findings layout (grouped organ headings *or* a flat bullet list) all come from the
template the radiologist uploads. There is no hard-coded
`Technique → Findings → Impression` skeleton.

Built to the specification in `RADSCRIBE-REBUILD-PROMPT.md`.

## Stack

| | |
|---|---|
| **Frontend** (`radscribe/`) | Next.js 16 (App Router) · React 19 · TypeScript (strict) · Tailwind v4 · TipTap 3 · Zustand 5 · dnd-kit · Silero VAD (`@ricky0123/vad-web`). Dev port **5173**. |
| **Backend** (`backend/`) | NestJS 11 · Prisma 6 (MySQL 8) · Redis 7 · JWT access+refresh (rotation) · RBAC · Swagger. Port **4000**, prefix `/api`. |
| **AI** | Google **Gemini 3.1 Flash Lite** for transcription + structuring, proxied server-side (the browser never sees the key). |

## Run

### Backend (Docker — recommended)
```bash
cd backend
cp .env.example .env          # set GEMINI_API_KEY=<your key>
docker compose up -d --build  # mysql + redis + api; runs prisma db push + seed
```
API at `http://localhost:4000/api`, Swagger at `/docs`. The seed creates the admin
and the five demo templates.

### Frontend
```bash
cd radscribe
npm install
npm run dev    # http://localhost:5173
```
`radscribe/.env.local` → `NEXT_PUBLIC_API_URL=http://localhost:4000/api`.

### Login
`admin@radscribe.local` / `Admin123!`

## How the voice pipeline works (§12)

1. **Capture** — `MediaRecorder` records, then the blob is re-encoded to **mono
   16-bit PCM WAV** before upload (every ASR backend accepts WAV).
2. **Transcribe** — `POST /api/ai/transcribe` → Gemini (`gemini-3.1-flash-lite`)
   with a radiology STT prompt (spoken numbers/units normalized: "one point four
   centimeters" → "1.4 cm", "L four L five" → "L4-L5").
3. **Structure** — `POST /api/ai/structure` receives the **dynamic section list**
   and returns a JSON array routing each piece of content to its target section by
   name: prose narration (Technique/Examination) into prose sections, findings into
   the findings section (mapped to organ regions when grouped, appended flat when
   not), with separate impression lines that feed a conclusion section.
4. **Insert + autosave** — results are routed into the live report (`insertStructured`),
   which debounced-saves to the backend (sections + items, including per-finding
   **score** and **image** attachments).

**Live mode** is a separate hands-free path: the browser's speech recognizer listens
locally for a configurable **start wake word** and **stop wake word**, and only the
audio recorded between the two words is sent to Gemini — nothing else is uploaded.

**Offline resilience** — if the backend is unreachable or returns an incompatible
response, the frontend structures locally (heuristic) and keeps editing; edits sync
when the API returns.

## Project layout
```
RADSCRIBE-REBUILD-PROMPT.md   the full specification
radscribe/                    Next.js frontend
backend/                      NestJS backend (Prisma, Gemini, Docker)
```

## Notes
- The backend's Gemini key lives only in `backend/.env` (gitignored). All Gemini
  calls proxy through the backend; the browser never receives the key.
- Without a `GEMINI_API_KEY`, the backend falls back to a heuristic structurer so
  the endpoints remain usable for demos (transcription requires a key).
