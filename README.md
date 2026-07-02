# RadScribe

A HIPAA-oriented, Apple-inspired web app for radiologists to generate diagnostic
imaging reports **by voice**. Pick a template, tap the mic and dictate; the audio
is transcribed and AI-structured into the template's own sections, then autosaves
to the backend and can be exported (Copy / Word `.doc` / Send to EHR-RIS-PACS).

The report is **template-driven, not fixed** — section names, order, count, and
findings layout (grouped organ headings *or* a flat bullet list, with optional
parameter subpoints) all come from the template the radiologist uploads or
creates. There is no hard-coded `Technique → Findings → Impression` skeleton.

## Stack

| | |
|---|---|
| **Frontend** (`radscribe/`) | Next.js 16 (App Router) · React 19 · TypeScript (strict) · Tailwind v4 · TipTap 3 · Zustand 5 · dnd-kit. Dev port **5173**. |
| **Backend** (`backend/`) | NestJS 11 · Prisma 6 (MySQL 8) · Redis 7 · JWT access+refresh (rotation) · RBAC · Swagger. Port **4000**, prefix `/api`. |
| **AI** | Google **Gemini 3.1 Flash Lite** for transcription, structuring, and template analysis — proxied server-side (the browser never sees the key). **No mock/heuristic fallback**: if Gemini is unavailable the UI surfaces an error. |

## Run (development)

### Backend (Docker — recommended)
```bash
cd backend
cp .env.example .env          # set GEMINI_API_KEY=<your key>
docker compose up -d --build  # mysql + redis + api
```
API at `http://localhost:4000/api`, Swagger at `/docs` (non-production only).

### Frontend
```bash
cd radscribe
npm install
npm run dev    # http://localhost:5173
```
`radscribe/.env.local` → `NEXT_PUBLIC_API_URL=http://localhost:4000/api`.

### Login
Seeded admin: `admin@radscribe.local` / `Admin123!` — **rotate this password on
any non-local deployment.** Admins create radiologist accounts from the Account
page.

## How the voice pipeline works

1. **Capture** — `MediaRecorder` records; the blob is re-encoded to mono 16-bit
   PCM WAV before upload.
2. **Transcribe** — `POST /api/ai/transcribe` → Gemini with a radiology STT
   prompt (spoken numbers/units normalized: "one point four centimeters" →
   "1.4 cm"; Roman numerals for conventional entities: "CN VII", "segment VIII").
3. **Structure** — `POST /api/ai/structure` receives the **dynamic section list**
   (sections, findings, subpoints with stable ids) and returns a JSON array
   routing each piece of content to its target section. Abnormal findings replace
   the matching region's normal default; re-dictation updates a region's single
   consolidated paragraph in place; dictated parameter values update their
   subpoint by id.
4. **Insert + autosave** — `insertStructured` routes results into the live
   report, which debounced-saves to the backend.

Two dictation workflows (toggle in the Scribe panel): **Instant** (mic stop →
transcribe → structure → insert automatically) and **Review** (takes accumulate
in an editable transcript box; **Apply** structures and inserts). **Caret
dictation** additionally inserts grammar-corrected speech at the text cursor in
any editable.

## Project layout
```
RADSCRIBE-REBUILD-PROMPT-v2.md  historical build specification (superseded in
                                places by later changes; code is authoritative)
radscribe/                      Next.js frontend
backend/                        NestJS backend (Prisma, Gemini proxy, Docker)
deploy/                         production deployment (compose, proxy, backups)
```

## Production

Production deployment (VPS + domain + HTTPS via Caddy, internal-only MySQL/Redis,
backups) lives in `deploy/` — see `deploy/README.md` for the runbook.

## Security notes
- The Gemini key lives only in `backend/.env` (gitignored); all AI calls proxy
  through the backend.
- Dictation audio and report text transit Google's Gemini API. For HIPAA use,
  a BAA with Google Cloud covering the Generative Language API (or a Vertex AI
  deployment) is the operator's responsibility.
- Auth: short-lived JWT access tokens + rotating hashed refresh tokens; logout
  revokes the refresh token server-side.
