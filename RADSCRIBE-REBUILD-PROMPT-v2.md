# RadScribe — Full Rebuild Prompt & Specification (v2, current state)

> Hand this document to an AI coding agent (or developer) to rebuild the entire
> app from scratch, faithful to the **current** state including every
> customization made after the first build. It is written as an executable
> brief: build it exactly as described.
>
> **v2 supersedes the original `RADSCRIBE-REBUILD-PROMPT.md`.** Where they
> differ, v2 wins. The material changes since v1 are folded in throughout and
> summarized in **§0a — What changed since v1**.

---

## 0. What you are building

**RadScribe** is a HIPAA-oriented, Apple-inspired web app for radiologists to
generate diagnostic imaging reports by **voice**. The radiologist picks a
template, taps a mic and dictates; the audio is transcribed and AI‑structured
into the template's own sections; the report autosaves to a backend and can be
exported.

**The report is template-driven, not fixed.** Every radiologist has their own
reporting style, so the report structure, section names, finding layout, and
formatting are all derived from the template the radiologist uploads/creates —
RadScribe never imposes a hard-coded `Technique → Findings → Impression`
skeleton. One radiologist's template might be `Technique → Findings →
Conclusion`; another's `Examination → Findings → Opinion`; another's just two
sections. Section **names are whatever the template says** and appear verbatim
in the UI. A findings section may group findings under organ headings **or**
present a flat, headingless list — whichever the template uses. See §8a
(template ingestion) and §9 (dynamic editor).

Two deployables:
- **Frontend** — Next.js 16 (App Router) SPA-style app, dev port **5173**.
  Runs standalone and stays usable if the backend is offline (editing,
  templates, navigation all work locally) — but **AI features surface an error
  when the backend/Gemini is unreachable; there is no fake/heuristic fallback**
  (see §0a and §12).
- **Backend** — NestJS 11 REST API, port **4000**, prefix `/api`, with MySQL +
  Redis, and Google **Gemini 3.1 Flash Lite** for transcription, structuring,
  **and template analysis**.

---

## 0a. What changed since v1 (read this first)

These are the edits made after the original build. They are baked into the
sections below; this list is the executive summary so nothing is missed.

1. **Live mode replaced Ambient entirely (§12a).** The Silero‑VAD "Ambient"
   feature is **gone** — deleted `AmbientControl.tsx`, `services/vad.ts`,
   `public/vad/`, and the `@ricky0123/vad-web` + `onnxruntime-web` deps. The new
   **Live mode** uses the browser **Web Speech API** (`webkitSpeechRecognition`)
   to listen locally for a configurable **start wake word** and **stop wake
   word**; only the audio recorded between the two words is sent to Gemini.
   `uiStore.dictationMode` is now `'ptt' | 'live'` (migrate old `'ambient'` →
   `'live'`). Wake words persist in `uiStore` (defaults **"radix"** / **"insert"**).

2. **Real Gemini only — no demo/heuristic structuring (§12).** Removed every
   fabrication fallback: deleted the frontend `localStructure` heuristic (and its
   hints/regex) from `ai.api.ts`; deleted the backend `mockStructure` /
   `matchRegion` / `REGION_HINTS` from `ai.service.ts`; deleted the legacy
   `applyDictation` store action and `Template.dictations` canned seed data. If
   Gemini fails or there is no key, the backend throws
   `ServiceUnavailableException` and the UI shows an error (it does **not**
   fabricate output). `model` is always the Gemini model, never `"mock"`.

3. **Template library grew to 25 templates + subpoints (§15, §9, §11).**
   `data/templates.ts` `SEED_TEMPLATES` now ships **25** templates spanning
   Echo/CT/MRI/US/MG/DEXA/PET/NM/Fluoroscopy. Findings now support
   **subpoints/parameters**: `TemplateFindingSeed.subpoints?: string[]` and
   `Finding.subpoints?: FindingItem[]`, rendered with a **hollow-circle** marker
   (indented under the filled-dot main bullet), with store actions
   `setSubpointText` / `addSubpoint` / `deleteSubpoint`, and exported as nested
   `list-style:circle` / "◦". The **frontend `SEED_TEMPLATES` is the source the
   UI uses** (the app does not fetch templates from the backend).

4. **AI template creation (§10b, §12b).** "New template" (upload `.docx` or
   paste) now **AI-analyzes** the text into the section model via backend
   `POST /templates/analyze` → `GeminiService.analyzeTemplate`. The review step
   is fully editable, **including each section's normal text** (prose default +
   per-region normal sentences, add/remove regions). A frontend safety net
   recovers empty findings from the local `parseTemplateText` parser.

5. **Caret (cursor) dictation (§9b).** `components/editor/CaretDictation.tsx`
   shows a floating `AudioWaveform` icon above the caret wherever it sits in any
   report editable; click → record → **transcribe only (grammar/punctuation, NOT
   structured)** → insert at the saved caret position.

6. **Dictation merge behavior — one consolidated paragraph per region (§11,
   §12).** Re-dictating about an existing region **updates that finding in
   place** (merges into its paragraph) instead of adding a separate lesion
   bullet. This intentionally overrides v1's "multiple lesions never merge."

7. **Abnormal-replaces-normal robustness (§9, §11).** An abnormal dictated
   finding replaces the matching region's normal default in **any** template
   (including AI-created ones). `insertStructured` routes finding results by
   **region presence** (not the `grouped` flag) and matches the existing finding
   via `matchFindingByRegion` (exact → containment → shared first word).

8. **Single-call dictation + subpoint-id routing (§12).** The dictation workflow
   is now **one API call** — `POST /ai/dictate` transcribes the audio AND
   structures the transcript in the same request (same prompts), and the client
   inserts the result in one step. `/ai/transcribe` (caret dictation) and
   `/ai/structure` (typed fallback) remain for their single-purpose uses.
   **Subpoints/parameters carry stable ids** and are sent to the model, so a
   dictated parameter value updates that subpoint in place (`StructureResult.
   subpointId`).

---

## 1. Tech stack (use these exact choices)

### Frontend (`radscribe/`)
- Next.js 16 App Router, React 19, TypeScript (strict).
- Tailwind CSS v4 (via `@tailwindcss/postcss`).
- TipTap 3 (`@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/extension-placeholder`,
  `@tiptap/extension-character-count`, `@tiptap/pm`). **No** separate underline
  extension — StarterKit v3 already bundles Underline.
- Zustand 5 (state), dnd-kit (`@dnd-kit/core`, `/sortable`, `/utilities`),
  `lucide-react` (icons), `clsx`.
- **Live mode uses the built-in browser Web Speech API
  (`webkitSpeechRecognition`)** + `MediaRecorder` — **no VAD/ONNX dependencies.**
  Do **NOT** install `@ricky0123/vad-web` or `onnxruntime-web` (removed).
- `package.json` scripts: `"dev": "next dev -p 5173"`, `"build": "next build"`,
  `"start": "next start -p 5173"`. `"type": "module"`.
- `.env.local`: `NEXT_PUBLIC_API_URL=http://localhost:4000/api`

### Backend (`backend/`)
- NestJS 11, Prisma 6 (provider **mysql**), MySQL 8, Redis 7.
- JWT access + refresh (rotation, hashed refresh tokens), RBAC
  (roles → permissions flattened to `action:resource`), BullMQ + Redis,
  socket.io gateway, Swagger (`/docs`), bcrypt, Helmet, class-validator,
  ThrottlerGuard.
- Docker Compose: services `api` (build .), `mysql:8`, `redis:7-alpine`.
- Google Gemini via the Generative Language REST API — used for **transcribe,
  structure, and template analysis**.
- **`mammoth`** (or equivalent) for extracting text from uploaded `.docx`
  templates before §12b AI analysis / §8a ingestion.

---

## 2. Design system (Apple-inspired) — must match exactly

Light = warm beige canvas with white floating cards. Dark = near-black bg with
gray cards. Floating cards, generous rounding, soft shadows, **no divider
lines** except the thin separators explicitly noted. Sidebar icons are black in
light mode, white in dark mode.

Put these CSS variables in `globals.css`:

```css
:root {
  --canvas:#efe9dd; --panel:#ffffff; --panel-2:#f7f4ee; --page:#ffffff;
  --text:#1d1d1f; --text-muted:#6e6e73; --text-subtle:#9a958c;
  --accent:#2f6fed; --accent-soft:rgba(47,111,237,.1);
  --abnormal:#b45309; --abnormal-soft:rgba(217,119,6,.12); --abnormal-bar:#d97706;
  --hover:rgba(38,30,12,.05); --active:rgba(38,30,12,.08); --ring:rgba(38,30,12,.09);
  --handle:#cfc8b8;
  --shadow-card:0 1px 2px rgba(31,24,6,.05),0 10px 30px rgba(31,24,6,.07);
  --shadow-pop:0 8px 30px rgba(31,24,6,.18);
  --shadow-float:0 1px 2px rgba(31,24,6,.05),0 6px 16px rgba(31,24,6,.08);
}
.dark {
  --canvas:#0a0a0b; --panel:#1a1a1c; --panel-2:#202022; --page:#1d1d20;
  --text:#f5f5f7; --text-muted:#a1a1a6; --text-subtle:#7d7d83;
  --accent:#4f8cff; --accent-soft:rgba(79,140,255,.16);
  --abnormal:#fbbf24; --abnormal-soft:rgba(251,191,36,.12); --abnormal-bar:#f59e0b;
  --hover:rgba(255,255,255,.06); --active:rgba(255,255,255,.1); --ring:rgba(255,255,255,.09);
  --handle:#46464b;
  --shadow-card:0 1px 2px rgba(0,0,0,.4),0 12px 32px rgba(0,0,0,.5);
  --shadow-pop:0 10px 34px rgba(0,0,0,.55);
  --shadow-float:0 1px 2px rgba(0,0,0,.35),0 6px 18px rgba(0,0,0,.45);
}
```

Also include these animation/utility classes (used across the app):
`.animate-in` (fade+rise 0.18s), `.caret` (blinking caret), `.eq-bar` (equalizer
bar), `.mic-live` (pulse ring), and the mic/box/image rules below.

```css
/* Modern hero mic */
@keyframes mic-ripple{0%{transform:scale(.92);opacity:.5}100%{transform:scale(1.9);opacity:0}}
.mic-ripple{position:absolute;inset:0;border-radius:9999px;border:2px solid currentColor;pointer-events:none;animation:mic-ripple 1.8s ease-out infinite}
@keyframes mic-breathe{0%,100%{opacity:.18;transform:scale(1)}50%{opacity:.3;transform:scale(1.06)}}
.mic-breathe{animation:mic-breathe 3.4s ease-in-out infinite}

/* Toolbar "box around text" + inline images (work in TipTap AND findings) */
.report-doc .text-box,.ProseMirror .text-box{border:1px solid var(--text-muted);border-radius:4px;padding:0 4px}
.report-doc img,.ProseMirror img{max-width:100%;height:auto;border-radius:6px;margin:4px 0}
.ProseMirror img.ProseMirror-selectednode{outline:2px solid var(--accent)}

/* Finding subpoints (hollow-circle marker, indented under the main bullet) */
.subpoint-marker{width:7px;height:7px;border-radius:9999px;border:1.5px solid var(--text-muted);background:transparent}
```

---

## 3. Frontend structure

```
radscribe/src/
  app/                 page.tsx, reports/, templates/, patients/, analytics/,
                       integrations/, settings/, users/, help/  (App Router)
  components/
    layout/            AppShell, Sidebar, Header, PageContainer, Splash, Toast
    dictation/         DictationPanel, MicrophoneButton, AudioWave, VoiceCommands,
                       LiveControl (Live wake-word mode, §12a)
    templates/         TemplateSelector, TemplateUpload (upload/paste → AI
                       analyze → editable section model, §10b/§12b)
    editor/            ReportEditor, EditorToolbar, SectionShell, StructuredBlock,
                       SectionRenderer (dispatches by section.kind),
                       ProseSection, FindingsSection (+ SubpointList),
                       FindingImageRail, CaretDictation (§9b),
                       editor-context, tiptap-extensions
    ui/                EditableText, ...
  features/
    auth/              LoginView, UsersView (Account)
    reporting/         ReportingPage, ReportingWorkspace
  store/               reportStore, uiStore, authStore, patientStore,
                       integrationStore
  services/            reports.api, ai.api, exportService
  hooks/               useReportSync, useDebouncedCallback
  lib/                 api/client, report-format, template-parse, utils
  utils/               audio, format, sound
  data/                templates (25 SEED_TEMPLATES — the UI's source of truth)
  types.ts
```

`app/page.tsx` and `app/reports/page.tsx` dynamically import `ReportingPage`
with `{ ssr:false }`.

> **Removed files (do not recreate):** `dictation/AmbientControl.tsx`,
> `services/vad.ts`, `public/vad/`.

---

## 4. App shell, auth gate, theming

- **AppShell** (`'use client'`): on mount runs `uiStore.hydrate()` + `authStore.hydrate()`.
  While `status==='loading'` or not mounted → `<Splash/>`. If not authenticated →
  `<LoginView/>`. Else → Sidebar + `<main>{children}</main>` + Toast.
- **uiStore** (Zustand): `theme` ('light'|'dark', persisted to `localStorage`
  key `radscribe-theme`, toggles `.dark` on `<html>`), `sidebarExpanded` (**false
  by default = collapsed/compact**), `toast`, `notify(msg)` (auto-clears ~2.2s),
  `toggleTheme`, `toggleSidebar`, **`dictationMode: 'ptt' | 'live'`** (persisted
  `radscribe-dictation-mode`, migrate `'ambient'`→`'live'`), **`liveStartWord` /
  `liveStopWord`** (persisted, defaults `"radix"` / `"insert"`),
  `setDictationMode`, `setLiveWords`, `hydrate`.
- **authStore** (Zustand): `{ status:'loading'|'unauthenticated'|'authenticated', user }`.
  `login(email,password)` → POST `/auth/login` (no auth header) → `setTokens` +
  set user. `logout()` → clear tokens. `hydrate()` → GET `/auth/me`.
- **lib/api/client.ts**: `apiFetch<T>(path,{auth,headers,...})`, `ApiError`,
  token helpers `getAccessToken/setTokens/clearTokens` (localStorage `rs_access`/
  `rs_refresh`), `tryRefresh()` (POST `/auth/refresh`), on 401 → refresh → retry once.
- **LoginView**: centered card, fields prefilled `admin@radscribe.local` /
  `Admin123!`, calls `authStore.login`, shows `ApiError` message.

---

## 5. Sidebar (final, exact)

`<aside>` width animates: **72px collapsed (default), 236px expanded**.

- **Top row** = collapse toggle. A button with the `PanelLeft` icon. **No blue
  logo / no app-icon badge.** When **expanded**, the text **"RadScribe"** appears
  beside the toggle icon. Clicking the icon toggles collapse. Collapsed shows
  just the centered icon.
- **Top nav (in this order):**
  1. **Workspace** — icon `LayoutGrid`, href `/`
  2. **Queue** — icon `ListChecks`, href `/patients`
  3. **Templates** — icon `LayoutTemplate`, href `/templates`
  4. **Integrations** — icon `Workflow`, href `/integrations`
  5. **Analytics** — icon `BarChart3`, href `/analytics`
  6. **Settings** — icon `Settings`, href `/settings`
- **Bottom group:**
  - **Dark mode** toggle (icon `Moon`, or `Sun` in dark mode) → `toggleTheme`.
  - **Account** — icon `CircleUserRound`, href `/users`.
  - **Help Center** — icon `CircleHelp`, href `/help`.
  - **HIPAA-ready** badge (`ShieldCheck` + label when expanded).
- Active item: `--accent-soft` bg + `--accent` text. Icons inherit `--text`
  (black light / white dark).

---

## 6. Reporting workspace layout

`ReportingPage` calls `useReportSync()` then renders `<ReportingWorkspace/>`.

`ReportingWorkspace`: one floating card (`--panel`, `--shadow-card`, rounded)
filling the area, split into:
- **Left: Scribe panel** — fixed `w-[360px]`, padding `p-4`, contains `<DictationPanel/>`.
- **Thin vertical divider** (`w-px`, `--ring`).
- **Right: Report editor** — flex-1, contains `<ReportEditor/>`. The report area
  reserves a **narrow right-hand image rail** (`FindingImageRail`, §9a): finding
  thumbnails sit in this rail aligned to their finding's row, beside the report
  body — images are never placed inside the report text itself.

The two columns read as parallel: Scribe header row aligns with the report
action bar; the template selector aligns with the report formatting toolbar.

---

## 7. Scribe panel (DictationPanel) — final

Vertical layout inside the 360px column:

1. **Header row** (`-mt-1 flex items-center gap-2 px-1 pb-3`):
   - `AudioLines` icon in an accent-soft rounded square + **"Scribe"** title.
   - On the right (`ml-auto`): a **"New"** button — `Plus` icon + "New", styled
     like the report's action buttons (`h-9 px-3 text-[13px]`). It aligns
     horizontally with the report's **Copy** button (both at top ≈ 12px).
     Clicking **New**: cancels any recording, resets dictation UI to idle,
     calls `reportStore.newReport()` (resets the report to the current
     template's clean defaults **and** bumps `reportNonce` so `useReportSync`
     provisions a brand-new backend draft), and toasts "New report started".
2. **Template selector** directly below the header — **no "Template" label**. It
   aligns horizontally with the report's formatting toolbar. See §8.
   - Just above/around the mic, a small **Push-to-talk · Live** segmented toggle
     selects the dictation mode (default Push-to-talk). Live mode is the
     wake-word feature in §12a; the hero mic below behaves per the selected mode.
3. **Hero mic** (`mt-6`, centered) — see §7a. Below it a status line:
   - idle → "Tap to dictate your findings" (subtle)
   - listening → `<AudioWave/>` + "Listening" (uppercase, muted)
   - processing → spinner + "Structuring · {mode}"
   - done → `Check` + "Inserted into {region}" (accent)
4. **Structuring segmented control** (`mt-5`): label "Structuring", then a pill
   group with three segments **Verbatim · Concise · Academic** (each `m.icon` +
   label). Active segment floats on `--panel` with `--shadow-float` and accent
   icon; inactive are muted. Below, the active mode's description line.
   - Verbatim: "Keep my words — fix grammar & punctuation only" (icon `Quote`)
   - Concise: "Short, standard radiology phrasing" (icon `Minimize2`)
   - Academic: "Formal, descriptive teaching style" (icon `GraduationCap`)
5. **Transcript / result card** — shown **only** when `(processing && transcript)`
   or `(done && result)`: a floating `--canvas` card showing the transcript
   (processing) or the structured result text (done).
6. **Voice commands** chips: "next finding", "new paragraph", "delete that",
   "impression".

### 7a. MicrophoneButton (modern hero)
- 80×80 circular button. Idle/listening core uses `--accent` (or `#e5484d` red
  while listening) with a glossy top sheen
  (`backgroundImage: linear-gradient(150deg, rgba(255,255,255,.24), transparent 55%)`)
  and inset highlight/shadow. **Use `backgroundColor` (not `background`)** with
  `backgroundImage` to avoid React's shorthand/longhand warning.
- A blurred glow halo behind it (`.mic-breathe` when idle).
- While **listening**: two `.mic-ripple` rings (red) + a `Square` stop icon.
  While **processing**: a white spinner. Otherwise a `Mic` icon (size 30).
- Hover scales up slightly, active scales down.

---

## 8. Template selector (final, exact)

A single box that **is** the search field (the search lives **inside** the box,
not in a dropdown below it).

- Closed box: `Search` icon + a text `<input>` + `ChevronDown` (the chevron
  rotates 180° when open). Box style `h-11 rounded-2xl px-3`, `--canvas`,
  `--shadow-float`.
- **Default state: the input is empty so the placeholder "Search templates…"
  shows. No template name is pre-filled** even though a template is loaded for
  the report. Track a `chosen` boolean (false initially).
- Focusing the input opens the dropdown and clears the field for typing
  (`value = open ? query : (chosen ? selected?.name : '')`).
- The dropdown shows **only the filtered template list** (no second search
  field). Each row: modality badge + name + bodyPart subtitle + a `Check` on the
  selected one. With **25 seed templates** the list scrolls; filter by name,
  modality, and bodyPart. Empty → "No templates found".
- **Selecting a template** sets `chosen=true`, closes the dropdown, clears the
  query → the chosen template's **name appears in the box**.
- Outside-click closes; chevron button toggles/focuses.

---

## 8a. Template ingestion → section model (core)

A template is not a fixed shape. When a radiologist **uploads/creates** a
template, RadScribe parses it into an **ordered list of sections** that fully
drives the report UI. This model is the single source of truth for what sections
exist, what they are called, their order, and how each one behaves.

```ts
type SectionKind = 'prose' | 'findings'
interface TemplateFindingSeed {
  region: string          // '' ⇒ headingless/flat entry
  normalText: string
  subpoints?: string[]    // optional parameter sub-bullets (NEW), e.g.
                          // ["LV size:", "EF:", "Wall motion:"]
}
interface TemplateSection {
  id: string              // stable key (slug of name + index)
  name: string            // the radiologist's OWN label, shown verbatim in UI
  kind: SectionKind       // 'prose' = free-text block; 'findings' = finding list
  grouped: boolean        // findings only: true = organ headings, false = flat
  defaultProse?: string   // prose sections: starting HTML (e.g. normal technique)
  findings?: TemplateFindingSeed[]
  normalImpression?: string // optional fallback for a conclusion-type section
  isConclusion?: boolean
}
interface Template {
  id; name; modality; bodyPart
  sections: TemplateSection[]   // ORDER = display order; any count ≥ 1
}
```

Rules the ingestion must honor:
- **Section names are preserved verbatim** and rendered as the section headers.
  No renaming, no forcing canonical names.
- **Any number of sections, any order.** No required `Technique`, `Findings`, or
  `Impression`.
- **Kind inference**: organ/finding rows or a bulleted finding list →
  `kind:'findings'`; a paragraph of text → `kind:'prose'`. The upload UI can
  override with an explicit kind hint.
- **Grouped vs flat findings**: organ headings → `grouped:true`; flat bullet
  list with no headings → `grouped:false`. Both supported app-wide.
- **Subpoints**: a findings region may carry `subpoints` (parameter sub-bullets);
  they render under the main finding bullet with a hollow-circle marker (§9).
- A template may contain more than one `findings` section, or zero. Prose
  sections likewise may be zero or many.
- The **TemplateUpload** flow (now AI-assisted — §12b) shows the parsed section
  list, lets the radiologist reorder/rename/retype **and edit the normal text**
  before saving, then persists via `importTemplate(parsedSections)`.

---

## 9. Report editor (final, exact) — fully DYNAMIC

`ReportEditor` wraps everything in `<EditorRegistryProvider>` and renders the
`EditorToolbar` then the scrolling `.report-doc` page. It also mounts
`<CaretDictation/>` (§9b) inside the registry provider.

- **Sections are DYNAMIC** — driven entirely by the active template's
  `sections: TemplateSection[]` (§8a). There is **no `SECTION_ORDER` constant**
  and no hard-coded Technique/Findings/Impression. The editor maps over
  `report.sections` in template order and renders each via `SectionRenderer`,
  which dispatches on `section.kind`. **Clinical Information stays removed.**
  Export to `--page` paper with the report header (template name centered +
  patient meta line); the exported body iterates the same dynamic section list.
- **Section names come from the data.** `SectionShell` renders `section.name`
  verbatim. Plain header (name + optional right-aligned `actions`) + body. **No
  drag handle, no collapse button** at the section level; report sections are not
  reorderable (their order is the template's order — reordering happens in
  TemplateUpload, §8a).
- **`kind:'prose'` → `ProseSection`** = `StructuredBlock` (TipTap). Used for any
  free-text section regardless of its name. Editable rich text seeded from
  `section.defaultProse`.
  - A prose section flagged `isConclusion` can **auto-derive** its body from
    abnormal findings' impression lines (numbered list) or fall back to
    `section.normalImpression`. Auto-derive is **opt-in per section**.
- **`kind:'findings'` → `FindingsSection`** (the heart of the app). Honors
  `section.grouped`:
  - **Grouped (`grouped:true`)**: each finding is a draggable group (dnd-kit)
    with a bold-black, inline-editable **organ heading** (`EditableText`). The
    per-finding grip handle reorders findings within the section.
  - **Flat (`grouped:false`)**: **no organ headings** — a single flat,
    reorderable bullet list (`region` is always `''`). Same component, heading
    row hidden.
  - **Abnormal** findings: `--abnormal-soft` bg, a colored left bar, an
    "Abnormal" badge, a **Revert to normal** (`RotateCcw`) button and a
    **Delete** (`Trash2`) button (hover-revealed). Each bullet has a small **×**
    delete when there's more than one. Finding bullet dots are `var(--text)`
    (black).
  - **Finding bullet text is RICH** — `EditableText rich` keeps inline HTML and
    registers with the toolbar. Headings stay plain text.
  - **Subpoints (NEW)** — under a finding's main bullet, `SubpointList` renders
    each `finding.subpoints[]` item as an indented sub-bullet with a **hollow-
    circle** marker (vs the filled-dot main bullet). Each subpoint is its own
    editable line; add (`+`) / delete (`×`) controls; store actions
    `setSubpointText` / `addSubpoint` / `deleteSubpoint`. **Subpoints have stable
    ids and are dictatable.** `describeSections` sends each subpoint as
    `{subpointId, region, text}`; a `StructureResult` may carry a `subpointId` to
    **update that parameter's value in place** (e.g. dictating "ejection fraction
    55%" fills the "EF:" parameter). Ordinary finding dictation still only touches
    a finding's `items` — a subpoint changes only when a result explicitly targets
    its id.
  - **Abnormal replaces normal in ANY template** — see §11 `insertStructured` /
    `matchFindingByRegion`.
  - **Per-finding score badge** and **per-finding image rail** — see §9a.

### 9a. Score badges and the finding image rail
- **Score** is metadata on a **single finding/node**, not free text. Each finding
  (and where relevant each bullet/lesion node) can carry a `score?: string`
  (BI-RADS / Lung-RADS / TI-RADS / any label). It renders as a small pill on
  **that finding only**, set via the Score toolbar tool (§10) targeting the
  currently-selected finding/node. Scores persist and export with the finding.
- **Images live in a side rail, NOT in the report body.** `FindingImageRail` is a
  narrow column beside the report. An image is attached to a specific finding
  (`finding.images: {id; src}[]`) and its thumbnail appears in the rail aligned
  with that finding's row — never inline in the report prose. Export keeps images
  in the rail/attachment area.

### 9b. Caret (cursor) dictation (NEW)
`components/editor/CaretDictation.tsx`, mounted inside `ReportEditor`'s registry
provider, shows a floating `AudioWaveform` icon **above the caret** whenever the
caret is placed in any report editable. Flow: click → record → `aiApi.transcribe`
(**grammar/punctuation only — NOT structured**) → insert at the saved caret.
- TipTap blocks: `editor.chain().focus().insertContent(text)`.
- Native findings: restore the saved DOM `Range` and
  `document.execCommand('insertText', false, text)`.
- Tracks the caret via `selectionchange` / scroll; **freezes while recording**.
  UI cues live in `utils/sound.ts`.

### EditableText
A `contentEditable` div. Plain mode commits/reads `innerText`. **`rich` mode**
commits/reads `innerHTML` AND, on focus, registers itself with the editor
registry as the active **native** editable (`registry.focusNative(el)`). When a
rich editable inside a finding gains focus, the registry also records the
**active finding id** so the Score and Image tools know which finding to target.

---

## 10. Editor toolbar (final, exact)

Two rows:

### Action bar
Report title + subtitle, then on the right: **Copy** (`Copy`/`Check`), **Word**
(`FileDown`, exports `.doc`), **Send** (`Send` + `ChevronDown` dropdown with:
"Send to EHR (FHIR)", "Send to RIS (HL7 v2)", "Send to PACS (DICOM SR)"). Copy/Word
use `exportService` + `report-format`.

### Formatting toolbar — EXACT tool set
Keep ONLY these, in this order, separated by `Sep`:
1. **Undo**, **Redo**
2. **Font** select (Georgia, Times New Roman, Calibri, Arial, Helvetica, System)
   and **Size** select (12,13,14,15,16,18,20) — write to `reportStore.settings`,
   apply to the whole `.report-doc`.
3. **Bold**, **Italic**, **Underline**
4. **Bulleted list**, **Numbered list**
5. **Score** (`Hash`/`Tag`), **Attach image to finding** (`ImagePlus`),
   **Box around text** (`Square`)

**Score tool** — enabled only when a **finding/node is selected**. Opens a small
popover to enter/pick a value; on confirm writes `score` onto **that specific
finding/node** (`setFindingScore(...)`), rendering the pill. Does **not** insert
text into the body.

**Attach image to finding** — hidden `<input type="file" accept="image/*">`.
Attaches the chosen image to the **currently selected finding** and shows the
thumbnail in `FindingImageRail` beside it. **Never** inserts inline. If no
finding is selected, disabled (toast: "Select a finding to attach an image").

**REMOVED tools (do not include):** Strikethrough, Heading 1/2, Paragraph/Pilcrow,
Align left/center/right, Highlight, Clear formatting (Eraser), and inline image
insertion into the report body.

### Dual-routing (critical) — tools must work on ALL sections incl. Findings
The toolbar drives whichever editor is focused, tracked by an **editor registry**
(`editor-context.tsx`) holding `{ active: Editor|null, activeEl: HTMLElement|null,
mode:'tiptap'|'native'|null, activeFindingId, focusTiptap(e), focusNative(el) }`.
StructuredBlock calls `focusTiptap` on focus; rich EditableText calls `focusNative`.

A `format({ tiptap, native })` helper dispatches:
- `mode==='tiptap'` → run the TipTap command on `registry.active`.
- `mode==='native'` → run the native equivalent (`document.execCommand` / DOM)
  on `registry.activeEl`.

| Tool | TipTap | Native (findings) |
|---|---|---|
| Undo/Redo | `undo()/redo()` | `execCommand('undo'/'redo')` |
| Bold/Italic/Underline | `toggleBold/Italic/Underline()` | `execCommand('bold'/'italic'/'underline')` |
| Bulleted/Numbered | `toggleBulletList/OrderedList()` | `execCommand('insertUnorderedList'/'insertOrderedList')` |
| Box | `toggleTextBox()` (custom mark) | wrap selection range in `<span class="text-box">` via `Range.surroundContents` |
| Score | — | `setFindingScore(activeFindingId, value)` |
| Image | — | `attachFindingImage(activeFindingId, dataUrl)` → rail, NOT inline |

- **Score** and **Image** route to the registry's `activeFindingId`, not to
  TipTap or native selection. Disabled when no finding is active.
- **Box**: wraps the selected text in a bordered square (`.text-box`).

### Custom TipTap extensions (`tiptap-extensions.ts`, uses only `@tiptap/core`)
- `TextBox` — `Mark.create` (renders `span.text-box`, command `toggleTextBox`).
  Add it (plus `StarterKit`, `Placeholder`, `CharacterCount`) to StructuredBlock.
  **Do not** add `InlineImage`, `TextAlign`, or `Highlight` (their tools were
  removed).

---

## 10b. Application pages (Templates, Patients/Queue, Integrations, Settings)

Each is a floating card on `--canvas` using the same design system.

### Templates page (`/templates`)
Lists the radiologist's templates (cards: modality badge, name, bodyPart, section
count, updated time) with **Edit** and **Delete** per template (Delete confirms;
cannot delete the template loaded into an active report without confirm). A **"New
template"** button opens a creator with **two creation paths**:
1. **Upload a Word document (.docx)** — drag/drop + file picker. The file is sent
   to the backend, which extracts the text (`mammoth`) and runs **AI analysis**
   (§12b, `POST /templates/analyze`) to produce the ordered `sections`.
2. **Paste template content** — a large textarea; the same backend AI analysis
   turns it into `sections`.
Both land in the **same review/edit step** (`TemplateUpload.tsx`): the parsed
section list is shown — name + kind + grouped toggle, reorder, rename, add/remove
section, **and edit each section's normal text** (prose default + per-region
normal sentences, add/remove regions). A **frontend safety net** recovers empty
findings from the local `parseTemplateText` parser if Gemini returns a findings
section with empty `findings[]`. Saving persists via `importTemplate(...)` (§11) →
backend `Template` + `TemplateSection` rows (§14). **Editing** reopens this same
editor on the saved sections.
> Note: the live app's template **source of truth is the frontend
> `SEED_TEMPLATES`** (§15); the backend DB seed retains the original 5 but the UI
> does not fetch templates from the backend.

### Patients / Queue page (`/patients`)
- The patient list is sourced from the integrated system (RIS/EHR worklist) via
  the backend integration layer: GET `/patients?source=integration`. With no
  integration connected, an empty state ("Connect an integration to load the
  worklist") + still usable via manual add.
- **Add patient** — form (name, MRN, DOB, sex, study description, modality,
  accession optional) → POST `/patients`. Manual and integration-sourced patients
  share one list (a small badge marks the source). State in `patientStore`.
- Selecting a patient sets the active patient context for the report header.

### Integrations page (`/integrations`)
Built connection-ready for real systems (not demo toasts). State in
`integrationStore`.
- **Frontend**: catalog of integration types — **EHR (FHIR R4)**, **RIS (HL7
  v2)**, **PACS (DICOM / DICOM SR)**, **Generic/Webhook** — each a card with
  status (Disconnected/Connected/Error), a **Connect/Configure** form (base
  URL/endpoint, auth: API key / OAuth client creds / mTLS cert fields, per-type
  options), **Test connection**, enable/disable toggle, last-sync time. CRUD over
  saved integrations.
- **Backend**: `IntegrationsModule` with full REST CRUD
  (`GET/POST/PATCH/DELETE /integrations`), `POST /integrations/:id/test`,
  encrypted credential storage (never returned in plaintext), and a typed adapter
  interface (`IntegrationAdapter { test(); fetchWorklist(); pushReport(report) }`)
  with a stub adapter per type so a real system can be wired in by implementing
  the adapter. The report **Send** menu routes through these adapters when a
  matching integration is connected (else demo toast).

### Settings page (`/settings`)
Edits `reportStore.settings` (§11): font family, font size, line spacing, show
separators, default structuring mode, and a **`defaultItalic`** toggle — "Italic
by default" — when **on**, the report body renders italic by default and newly
inserted/dictated text starts italic; when off, upright. Persisted with the rest.
Also surfaces theme and account shortcuts, **and the Live-mode wake words**
(`liveStartWord` / `liveStopWord`, §12a) so the radiologist can change them.

---

## 11. Stores

### reportStore (Zustand)
State: `templates`, `selectedTemplateId`, `clinicalInfo` (HTML, retained for the
backend even though the UI section was removed), **`sections: ReportSection[]`**
(the live dynamic section list), `mode`, `settings`
(`fontFamily, fontSize, lineSpacing, showSeparators, defaultMode, defaultItalic`),
`structured` (bool), `reportNonce` (number). There are **no fixed `technique` /
`impression` fields**.

```ts
type SectionKind = 'prose' | 'findings'
interface FindingItem { id; text; impression?; score?: string }
interface ReportSection {
  id: string; name: string; kind: SectionKind
  grouped?: boolean; isConclusion?: boolean
  html?: string                 // prose body
  findings?: Finding[]          // findings sections
}
interface Finding {
  id; region;                   // region '' ⇒ headingless (flat)
  items: FindingItem[]
  subpoints?: FindingItem[]     // parameter sub-bullets (NEW)
  normalText; abnormal
  score?: string
  images?: { id; src }[]
}
// NO SECTION_ORDER / SECTION_TITLES constants — order & names come from data.
```

Actions: `getTemplate`, `loadTemplate(id)` (rebuilds `sections` from the
template's section model — prose seeded from `defaultProse`, findings seeded from
`findings[]` incl. `subpoints`, preserving names/order/grouped), `newReport()`
(reset to current template defaults + `reportNonce++`), `setSectionHtml`,
`setFindingHeading`, `setFindingItemText`, `deleteFinding`, `deleteFindingItem`,
`revertFinding`, `reorderFindings`, **`setSubpointText` / `addSubpoint` /
`deleteSubpoint`** (NEW, §9), **`setFindingScore` / `attachFindingImage` /
`removeFindingImage`**, `regenerateImpression`, `regenerateFindings`, `setMode`,
`patchSettings`, `toggleStructured`, template CRUD (`addTemplate`,
`duplicateTemplate`, `removeTemplate`, **`importTemplate(parsedSections)`**).

**`insertStructured(results[], opts?)`** — routes each Gemini result to its
target section:
- Prose results → append/replace that prose section's body (by `sectionId`/name).
- Finding results → **routed by region presence, NOT the `grouped` flag**. The
  existing finding is matched via **`matchFindingByRegion`** (exact → containment
  → shared first word) so an abnormal dictated finding replaces the matching
  region's normal default in **any** template (incl. AI-created ones).
- **Consolidated paragraph per region (overrides v1):** re-dictating about an
  existing region **updates that finding in place** (merges into its single
  paragraph) instead of adding a separate lesion bullet. Appends to an
  already-abnormal region, else replaces the normal default.
- `subpoints` are never touched by dictation.
- Re-derives any conclusion section flagged `isConclusion`.
- `opts.replace:true` (used by Live mode) first resets findings to template
  normals, then applies the full re-structured transcript — idempotent, one
  updated paragraph per finding. Push-to-talk uses append mode (merges per region
  across mic presses).

> **Removed:** the legacy `applyDictation` action and any `Template.dictations`
> canned data — dictation is real Gemini only (§12).

### uiStore — see §4. ### authStore — see §4.
### patientStore / integrationStore — back the Queue and Integrations pages (§10b).

---

## 12. Voice → report pipeline (REAL, via Gemini — no fallback)

> **There is no mock/heuristic path.** If Gemini is unavailable or no key is set,
> the backend throws `ServiceUnavailableException` and the UI shows an error.
> Never fabricate transcription or structuring output.

### Frontend
- **utils/audio.ts**: `startRecording()` returns `{ stop(), cancel() }`. Records
  with `MediaRecorder`; on stop, decodes the blob with
  `AudioContext.decodeAudioData` and **re-encodes to mono 16-bit PCM WAV**
  (base64).
- **services/ai.api.ts** — three methods over the backend:
  - **`aiApi.dictate(audioBase64, mimeType, mode, sections, {stripWords?})` → POST
    `/ai/dictate`** — the **primary, single-call** path: the server transcribes
    the audio AND structures the transcript in one request, returning
    `{ transcript, results }`. Use this for push-to-talk and Live so the whole
    dictation→transcription→structuring step is one network round-trip; the
    client then calls `insertStructured(results)` once (insertion stays
    client-side because it mutates report state). `stripWords` lets the server
    remove Live-mode wake words from the transcript before structuring.
  - `aiApi.transcribe(audioBase64, mimeType)` → POST `/ai/transcribe` —
    transcription only. Used by **CaretDictation** (grammar/punctuation insert).
  - `aiApi.structure(transcript, mode, sections)` → POST `/ai/structure` —
    structuring only. Used by the **typed fallback** (no audio).
  - All map mode → VERBATIM/CONCISE/ACADEMIC and send the **full dynamic section
    list** via `describeSections` (id, name, kind, grouped, regions, each
    finding's bullets **and its subpoints** — see below). `describeSections`
    reports `grouped:true` whenever a findings section has regions. **No
    `localStructure` heuristic** — errors propagate.
- **DictationPanel** flow (push-to-talk): click mic → `startRecording()` → phase
  `listening` → click again → `stop()` → phase `processing` →
  **`aiApi.dictate(audio, mode, reportStore.sections)`** (one call) → set
  transcript → `reportStore.insertStructured(results)` (append mode) → phase
  `done`.
  - Dictation can fill **prose sections too** — each structured result carries a
    `sectionId`/`sectionName`; prose narration (examination/technique) routes to
    that prose section, findings route to the findings section.
  - Graceful errors: mic denied → "Microphone access denied"; empty transcript →
    "No speech detected"; **structure/transcribe failure → error toast (no demo
    output)**.

### Backend AI (Gemini 3.1 Flash Lite)
- Config (`configuration.ts` `ai`): `provider` (`AI_PROVIDER=gemini`),
  `geminiApiKey` (`GEMINI_API_KEY`), `geminiModel` (`GEMINI_MODEL`, default
  **`gemini-3.1-flash-lite`**).
- **GeminiService** (`ai/gemini.service.ts`): thin client over
  `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key=…`.
  - `transcribe(audioBase64, mimeType)`: `inlineData` audio + transcription
    prompt; `generationConfig:{ temperature:0, thinkingConfig:{ thinkingLevel:'low' } }`.
  - `structure(transcript, mode, sections)`: `responseMimeType:'application/json'`
    + `responseSchema` array of
    `{sectionId, sectionName, kind, region, findingId, subpointId, text,
    impression, abnormal}`, `temperature:0.2`, `thinkingLevel:'low'`. The section
    list it is given includes, per findings section, the **current findings**
    (each `findingId`/region/text/abnormal) **and current parameters**
    (each `subpointId`/region/label). A result targets at most one of:
    `findingId` (update a bullet), `subpointId` (update a parameter in place), or
    neither (new bullet). See the prompt below.
  - `analyzeTemplate(text)` — see §12b.
- **AiService**: routes through Gemini. **No `mockStructure` / `matchRegion` /
  `REGION_HINTS`.** If `provider!=='gemini'` or no key or the Gemini call fails →
  **throw `ServiceUnavailableException`**. `structure` returns empty **only** when
  there are genuinely no sections. Meter calls into `ai_usage`. `model` is always
  the Gemini model, never `"mock"`. A shared `mapSections()` helper normalizes the
  client's section list (findings + subpoints with ids) for both `structure` and
  `dictate`.
  - **`dictate(dto)`** — the single-call path: transcribe the audio, strip any
    `stripWords` (Live wake words), then structure the transcript — returning
    `{ transcript, results, mode, model }`. Same prompts as the two-step methods.
- **AiController**: `POST /ai/transcribe` (`{audioBase64,mimeType,reportId?}`),
  `POST /ai/structure` (`{transcript,mode,sections?,reportId?}`), and
  **`POST /ai/dictate`** (`{audioBase64,mimeType,mode,sections?,stripWords?,
  reportId?}` → `{transcript,results,mode,model}`).
- **main.ts**: raise body limit — `app.use(json({limit:'25mb'}))` +
  `urlencoded({extended:true,limit:'25mb'})`.
- Register `GeminiService` in `AiModule` providers.

### Prompts (tuned & verified)
**Transcription system prompt:** a medical speech‑to‑text engine for radiology;
transcribe faithfully (never add/omit clinical content); convert spoken
numbers/units to standard form ("one point four centimeters" → "1.4 cm",
"T two weighted" → "T2-weighted", "L four L five" → "L4-L5"); correct obvious
anatomy/pathology mis-recognitions; remove fillers and false starts (but apply
dictated punctuation commands); output ONLY the text; empty string if no
intelligible speech.

**Structuring system prompt:** an expert radiologist's reporting assistant. Given
the report's **section list** (each `id`, `name`, `kind`, and for findings whether
`grouped` + its regions), return a JSON array; **route every piece of content to
the section it belongs to** via `sectionId`/`sectionName`:
- **prose** sections → one element, `kind:'prose'`, `text` = the narrative,
  `region:""`, `impression:""`, `abnormal:false`.
- **findings** sections → one element per distinct observation; `kind:'findings'`;
  `region` = one of that section's regions (case-insensitive) when grouped, a
  concise conventional heading if grouped-but-unmatched, or `""` when flat;
  `text` (standard numeric/unit form); `impression` (concise single line, `""` for
  normal); `abnormal` (bool).
Use section **names verbatim** — never invent/rename sections, never emit one not
in the list. Apply the writing STYLE — verbatim / concise / academic. **Never
fabricate.** Output must satisfy the schema.

---

## 12a. Live mode (wake-word dictation — replaces Ambient)

> Live mode **replaced** the old Silero‑VAD Ambient mode entirely. It lives
> **alongside** the unchanged push-to-talk hero mic (§7a). `dictationMode` is
> `'ptt' | 'live'`.

`components/dictation/LiveControl.tsx` uses the browser **Web Speech API
(`webkitSpeechRecognition`)** to listen locally and continuously for a
configurable **start wake word** and **stop wake word**. Only the audio recorded
**between** the two words (captured via `MediaRecorder` / `utils/audio.startRecording`)
is sent to Gemini transcribe + structure.

- **Wake words** persist in `uiStore` (`liveStartWord` / `liveStopWord`, defaults
  **"radix"** start / **"insert"** stop), editable in Settings (§10b).
- On hearing the **start word**, begin recording + show a prominent "Listening —
  Live" indicator. On the **stop word**, stop recording and send the captured
  audio to **`/ai/dictate`** (one call — transcribe + structure) with
  `stripWords:[startWord, stopWord]` so the server removes the wake words from the
  transcript, then `reportStore.insertStructured(results)`.
- Explicit on/off per study (never auto-on). A visible mute/stop is always
  available while active. UI cues in `utils/sound.ts`.
- **Privacy caveat:** the Web Speech API sends audio to the browser vendor's
  service for wake-word detection. State this in the security model. On-device
  wake-word detection (e.g. Porcupine) is the future upgrade if that matters —
  note it, don't build it.
- **No backend changes** — Live mode reuses `/ai/transcribe` and `/ai/structure`.
- **Do not** reintroduce VAD/ONNX, `AmbientControl`, or `services/vad.ts`.

---

## 12b. AI template analysis (NEW)

"New template" (upload `.docx` or paste) runs the template text through Gemini to
produce the §8a section model.

- **Backend**: `POST /templates/analyze` (in `TemplatesModule` /
  `templates.service.ts`) → `GeminiService.analyzeTemplate(text)` using
  `gemini-3.1-flash-lite`, `temperature:0`, a `responseSchema` for
  `{ name, modality, bodyPart, sections:[{name,kind,grouped,defaultProse,
  normalImpression,isConclusion,findings:[{region,normalText,subpoints}]}] }`,
  with **`propertyOrdering` putting `findings` early** (mitigates Gemini
  intermittently emitting empty `findings[]`).
- **Frontend** (`TemplateUpload.tsx`): sends the extracted/pasted text to
  `/templates/analyze`, shows the fully-editable review step (§10b) including each
  section's **normal text**, and — as a **safety net** — if a findings section
  comes back with empty `findings[]`, recovers them from the local
  `lib/template-parse.ts` `parseTemplateText` parser before showing the review.
- Save → `importTemplate(parsedSections)` → persists to backend `Template` +
  `TemplateSection` (§14).

---

## 13. Backend persistence + sync

- **reports.api.ts** (frontend): `create({studyDescription,modality,bodyPart,
  clinicalInfo})`, `update(id,{clinicalInfo})`, `setSections(id, sections[])`
  (PUT — dynamic prose-section bodies, names, kinds, order), `setItems(id,
  items[])` (PUT — finding bullets), `sign(id)`, `list()`.
- **useReportSync.ts**: on auth **and whenever `reportNonce` changes**, create a
  fresh backend draft (POST `/reports` + PUT sections + PUT items). Subscribe to
  `reportStore` with a **1s debounced** save (PATCH header + PUT sections + PUT
  items); toast "Report saved to server" once. `buildItems()` flattens each
  finding bullet to one backend `report_item`
  `{sectionId, region, text, impressionLine, abnormal, score, images, subpoints,
  orderIndex}`. Prose-section bodies persist via `buildSections()`. Fully
  resilient: backend offline → keep editing locally (only AI features error).

---

## 14. Prisma schema (MySQL 8) — models

`User, Role, Permission, UserRole, RolePermission, RefreshToken, Template,
TemplateSection, Report, ReportSection, ReportItem, ReportVersion,
DictationSession, AiUsage, File, AuditLog, Notification, Integration`. Enums:
`SectionKind` (PROSE/FINDINGS), `ReportStatus` (DRAFT/PRELIMINARY/FINAL/ADDENDUM),
`DictationMode` (VERBATIM/CONCISE/ACADEMIC), `DictationStatus`, `AiTaskType`
(REWRITE/IMPRESSION/STRUCTURE/**ANALYZE_TEMPLATE**), `AiStatus`, `FileKind`,
`IntegrationType`, `IntegrationStatus`, `NotificationType`.

**Critical MySQL 8 rules (bake them in):**
- TEXT columns are `@db.Text` and **must NOT** have a literal `@default("")`
  (illegal in MySQL). Set the value in code instead.
- `Report.clinicalInfo` is a required `String @db.Text`. The old fixed
  `technique`/`impression` columns are **gone** — prose-section bodies live in
  `ReportSection`.
- **`TemplateSection`**: `name`, `kind` (enum), `grouped`, `orderIndex`,
  `defaultProse @db.Text` (no literal default), `normalImpression`,
  `isConclusion`, child finding-rows (`region` empty = headingless, `normalText`,
  and **`subpoints` JSON**).
- **`ReportSection`**: `reportId`, `sectionId`, `name`, `kind`, `grouped`,
  `orderIndex`, `html @db.Text` (set in code).
- **`ReportItem`**: `sectionId`, `score` (nullable), `images` (JSON), **`subpoints`
  (JSON)**; `region` empty = flat bullet.

Seed an **admin**: `admin@radscribe.local` / `Admin123!`, role ADMIN with
permission `manage:*`. The DB seed may retain the original 5 templates, but the
**frontend `SEED_TEMPLATES` (§15) is what the UI uses** — keep them in sync only
if you later make the UI fetch from the backend. **Do not seed canned
`dictations`** (removed).

---

## 15. Seed templates (`data/templates.ts`) — 25 templates

`SEED_TEMPLATES` is the **frontend source of truth** the UI reads (the app does
not fetch templates from the backend). It ships **25** templates demonstrating the
full variety the app supports — different section **names**, counts, grouped vs
flat findings, and **subpoints/parameters** — across these modalities:

- **CT** — e.g. "CT Chest without contrast" (Technique → Findings[grouped] →
  Impression[isConclusion]); "CT Abdomen & Pelvis with contrast" (Examination →
  Findings → Conclusion); plus additional CT studies.
- **XR** — e.g. "Chest X-Ray (PA and Lateral)" (Technique → Findings → Opinion);
  "Portable Chest X-Ray (bulleted)" (Technique → Findings, **flat /
  `grouped:false`**).
- **MRI** — e.g. "MRI Brain without contrast" (**two-section**: Findings →
  Impression) + spine/joint MRIs.
- **Echo** — echocardiography template(s) making heavy use of **subpoints**
  (e.g. LV size / EF / wall motion as parameter sub-bullets).
- **US** — multiple ultrasound templates (abdominal, thyroid, OB, vascular, etc.).
- **MG** — mammography (BI-RADS scoring).
- **DEXA** — bone densitometry.
- **PET** — PET/CT.
- **NM** — nuclear medicine.
- **Fluoroscopy** — fluoroscopic study.

Each `TemplateSection` carries (per §8a): `name`, `kind`, `grouped`,
`defaultProse` (prose), `normalImpression`/`isConclusion` (conclusion), and
`findings: {region, normalText, subpoints?}[]` (findings; region `''` for flat).
The seeds must collectively prove: verbatim section names, 2-section and
multi-section templates, grouped and flat findings, conclusion auto-derive
opt-in, and subpoint rendering. **No `dictations` field** (removed).

---

## 16. Docker / infra (bake in the fixes)

`docker-compose.yml`: `mysql:8` (resolves to 8.4 — **do NOT** pass
`--default-authentication-plugin`, removed in 8.4), `redis:7-alpine`, and `api`
(`build: .`, `env_file: .env`). The api command:
```
sh -c "npx prisma db push --accept-data-loss && npx ts-node prisma/seed.ts && node dist/src/main.js"
```
**Dockerfile** multi-stage (deps → build → runtime). NestJS compiles to
`dist/src/main.js` (because `prisma/seed.ts` lives outside `src/`), so the runtime
CMD must be **`node dist/src/main.js`** (NOT `dist/main.js`).

`.env` (gitignored) keys: DB url + MySQL creds, JWT secrets/TTLs, Redis, throttle,
storage, and:
```
AI_PROVIDER=gemini
GEMINI_API_KEY=<your-key>      # provide your own; never commit
GEMINI_MODEL=gemini-3.1-flash-lite
```
Mirror these in `.env.example` with placeholders. **Security:** the Gemini key
stays server-side only; the browser never sees it (all Gemini calls — transcribe,
structure, analyze — proxy through the backend).

---

## 17. Run book

- Backend: in `backend/` → `docker compose up -d --build` (mysql + redis + api).
  API at `http://localhost:4000/api`, Swagger `/docs`. Seed creates the admin.
- Frontend: in `radscribe/` → `npm run dev` → `http://localhost:5173`. The
  frontend needs port **5173** specifically (backend CORS_ORIGIN). If a stray
  process holds it, free it rather than switching ports.
- Login with `admin@radscribe.local` / `Admin123!`.
- The frontend runs standalone if the backend is down (editing/templates/nav
  work), but **dictation, Live mode, and AI template analysis will error** until
  the backend + Gemini key are available — there is no fake fallback.

---

## 18. Acceptance criteria (must all hold)

1. Login gate works; tokens stored; refresh-on-401; app shell renders.
2. Sidebar: collapsed by default; top collapse toggle (no blue logo) with
   "RadScribe" when expanded; order Workspace, Queue, Templates, Integrations,
   Analytics, Settings; bottom Dark mode, Account, Help Center.
3. Scribe panel: 80px hero mic with glow/ripples; "New" beside "Scribe"; no
   "Template" label; segmented Verbatim/Concise/Academic; a **Push-to-talk · Live**
   mode toggle.
4. Template selector: search inside the box; default "Search templates…"
   placeholder (no pre-filled name); after choosing, the selected name shows;
   chevron retained; **all 25 templates** searchable.
5. Report editor: sections **dynamic, from the template** — names verbatim, any
   count/order, no Clinical Information, no collapse chevrons, no section-level
   drag. Grouped findings show organ headings + per-finding drag; flat findings
   show a headingless bullet list. **Subpoints** render as indented hollow-circle
   sub-bullets and survive dictation. Abnormal highlighting works; conclusion
   auto-derives only when flagged. Switching templates re-renders the section set.
6. **Abnormal replaces normal** in any template (incl. multi-word regions like
   "Heart and Vessels") via `matchFindingByRegion`, with **one consolidated
   paragraph per region** (re-dictation updates in place, no duplicate findings).
7. **AI template creation**: "New template" offers **upload `.docx`** and **paste**
   — both call `POST /templates/analyze` (Gemini), show an editable review step
   (incl. normal text), recover empty findings via the local parser safety net,
   and save. Two-section templates render exactly two sections; the headingless
   template renders a flat list.
8. Toolbar: exactly Undo, Redo, Font, Size, Bold, Italic, Underline, Bulleted,
   Numbered, **Score**, **Attach image to finding**, Box (removed tools absent;
   no inline-body image tool). Tools work on **all** sections incl. findings
   (dual routing); Score shows a pill on the selected finding; Attach image puts
   it in the side rail (never inline); Box draws a bordered square.
9. **Caret dictation**: a floating `AudioWaveform` appears above the caret in any
   editable; click → transcribe-only → text inserts at the caret (TipTap and
   native findings both supported).
10. **Dictation (push-to-talk)**: real mic → **one `/ai/dictate` call**
    (transcription + structuring together) → results routed to correct sections
    (prose narration to prose, findings to findings; regions when grouped, flat
    when not), numbers normalized, autosaves, inserted in one step. A dictated
    **parameter value updates its subpoint in place** (via `subpointId`). All AI
    calls use `gemini-3.1-flash-lite`. **No mock/heuristic output** — Gemini down →
    error. (`/ai/transcribe` still serves caret dictation; `/ai/structure` the
    typed fallback.)
11. **Live mode**: a Push-to-talk · Live toggle; Live uses
    `webkitSpeechRecognition` to detect a configurable **start/stop wake word**
    (defaults "radix"/"insert", editable in Settings); only audio **between** the
    words is sent to Gemini; structures with `replace:true` (idempotent). No
    VAD/ONNX present. Privacy caveat documented.
12. **Templates page**: lists templates with Edit + Delete; "New template" two
    paths both AI-analyze and save.
13. **Patients/Queue**: list loads from a connected integration's worklist (empty
    state + "connect integration" when none); "Add patient" creates a local
    record; both sources in one list, selectable into a report.
14. **Integrations page**: cards for FHIR/HL7/DICOM/Generic with Connect/Configure,
    Test connection, enable toggle, status; backend `IntegrationsModule` with CRUD
    + `/test`, encrypted creds, typed adapter interface (Send routes through it).
15. **Settings**: `defaultItalic` toggle works and persists; Live-mode wake words
    editable.
16. Infra: MySQL 8.4 healthy; API runs `dist/src/main.js`; no TEXT-default errors;
    `ReportSection`/`SectionKind` migrated; `TemplateSection.subpoints` /
    `ReportItem.subpoints` present.

---

## 19. Notes / pitfalls learned across builds
- StarterKit v3 bundles Underline — don't install `@tiptap/extension-underline`.
- For the mic core, set `backgroundColor` + `backgroundImage` separately (not the
  `background` shorthand) to avoid React's shorthand/longhand console warning.
- Findings are native `contentEditable`, not TipTap — that's why the toolbar needs
  the dual-routing registry; bullet text is stored as **HTML** (rich), so
  `report-format` renders it as HTML and flattens via `htmlToText` for plain-text
  export.
- Headless preview tabs lack document focus, so `execCommand`/TipTap formatting
  can't be click-tested there (works in a real focused window); the box tool (pure
  DOM `surroundContents`) does work headless.
- **Dynamic sections**: never reintroduce a `SECTION_ORDER`/`SECTION_TITLES`
  constant or fixed `technique`/`impression` store fields. Render names verbatim;
  do not canonicalize "Examination"→"Technique" or "Opinion"→"Impression".
- **Score & image are finding-scoped, not body content.** They target
  `registry.activeFindingId`; keep them out of the report prose and out of
  TipTap/native text routing.
- **Subpoints are finding-scoped too** and must persist through dictation
  (dictation only touches a finding's `items`).
- **No fake AI.** Removed `localStructure` (frontend) and `mockStructure` /
  `matchRegion` / `REGION_HINTS` (backend). On failure the backend throws
  `ServiceUnavailableException` and the UI shows an error — never fabricate.
- **Dictation routing**: the structuring step must receive the section list and
  tag each result with its target section, or examination/technique narration will
  wrongly land in Findings. Route findings by **region presence**, not the
  `grouped` flag; match via `matchFindingByRegion`; keep **one consolidated
  paragraph per region**.
- **Live mode, not Ambient.** Web Speech API wake words replaced Silero VAD; don't
  reintroduce `@ricky0123/vad-web`, `onnxruntime-web`, `AmbientControl`, or
  `services/vad.ts`. Note the Web Speech privacy caveat.
- **AI template analysis** can intermittently return empty `findings[]`; mitigate
  with the schema `propertyOrdering` (findings early) **and** the frontend
  `parseTemplateText` safety net.
```
