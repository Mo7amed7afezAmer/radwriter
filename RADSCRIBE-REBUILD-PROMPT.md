# RadScribe — Full Rebuild Prompt & Specification

> Hand this document to an AI coding agent (or developer) to rebuild the entire
> app from scratch, faithful to the current state including every customization.
> It is written as an executable brief: build it exactly as described.

---

## 0. What you are building

**RadScribe** is a HIPAA-oriented, Apple-inspired web app for radiologists to
generate diagnostic imaging reports by **voice**. The radiologist picks a
template, taps a mic and dictates; the audio is transcribed and AI‑structured
into the template's own sections; the report autosaves to a backend and can be
exported.

**The report is template-driven, not fixed.** Every radiologist has their own
reporting style, so the report structure, section names, finding layout, and
formatting are all derived from the template the radiologist uploads — RadScribe
never imposes a hard-coded `Technique → Findings → Impression` skeleton. One
radiologist's template might be `Technique → Findings → Conclusion`; another's
`Examination → Findings → Opinion`; another's just two sections. Section **names
are whatever the template says** and appear verbatim in the UI. A findings
section may group findings under organ headings **or** present a flat,
headingless list — whichever the uploaded template uses. See §8a (template
ingestion) and §9 (dynamic editor).

Two deployables:
- **Frontend** — Next.js 16 (App Router) SPA-style app, dev port **5173**.
- **Backend** — NestJS 11 REST API, port **4000**, prefix `/api`, with MySQL +
  Redis, and Google **Gemini 3.1 Flash Lite** for transcription + structuring.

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
- **`@ricky0123/vad-web`** + **`onnxruntime-web`** for client-side Silero Voice
  Activity Detection (ambient mode, §12a).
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
- Google Gemini via the Generative Language REST API.
- **`mammoth`** (or equivalent) for extracting text from uploaded `.docx`
  templates (§10b Templates page) before §8a ingestion.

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
```

---

## 3. Frontend structure

```
radscribe/src/
  app/                 page.tsx, reports/, templates/, patients/, analytics/,
                       integrations/, settings/, users/, help/  (App Router)
  components/
    layout/            AppShell, Sidebar, Header, PageContainer
    dictation/         DictationPanel, MicrophoneButton, AudioWave, VoiceCommands,
                       AmbientControl (ambient mode, §12a)
    templates/         TemplateSelector
    editor/            ReportEditor, EditorToolbar, SectionShell, StructuredBlock,
                       SectionRenderer (dispatches by section.kind),
                       ProseSection, FindingsSection, FindingImageRail,
                       editor-context, tiptap-extensions
    templates/         TemplateSelector, TemplateUpload (parse uploaded
                       template → section model)
    ui/                EditableText, ...
  features/
    auth/              LoginView, UsersView (Account)
    reporting/         ReportingPage, ReportingWorkspace
  store/               reportStore, uiStore, authStore
  services/            reports.api, ai.api, vad (Silero/vad-web wrapper, §12a),
                       exportService, dictationService(legacy)
  hooks/               useReportSync, useDebouncedCallback
  lib/                 api/client, report-format, utils
  utils/               audio, format
  data/                templates (seed)
  types.ts
```

`app/page.tsx` and `app/reports/page.tsx` dynamically import `ReportingPage`
with `{ ssr:false }`.

---

## 4. App shell, auth gate, theming

- **AppShell** (`'use client'`): on mount runs `uiStore.hydrate()` + `authStore.hydrate()`.
  While `status==='loading'` or not mounted → `<Splash/>`. If not authenticated →
  `<LoginView/>`. Else → Sidebar + `<main>{children}</main>` + Toast.
- **uiStore** (Zustand): `theme` ('light'|'dark', persisted to `localStorage`
  key `radscribe-theme`, toggles `.dark` on `<html>`), `sidebarExpanded` (**false
  by default = collapsed/compact**), `toast`, `notify(msg)` (auto-clears ~2.2s),
  `toggleTheme`, `toggleSidebar`, `hydrate`.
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
action bar; the template selector aligns with the report formatting toolbar
(see §7 and §9 alignment notes).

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
   aligns horizontally with the report's formatting toolbar (both at top ≈ 60px).
   See §8.
   - Just above/around the mic, a small **Push-to-talk · Ambient** segmented
     toggle selects the dictation mode (default Push-to-talk). Ambient mode is
     the separate VAD-gated feature in §12a; the hero mic below behaves per the
     selected mode.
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
  selected one. Empty → "No templates found".
- **Selecting a template** sets `chosen=true`, closes the dropdown, clears the
  query → the chosen template's **name appears in the box**.
- Outside-click closes; chevron button toggles/focuses.

---

## 8a. Template ingestion → section model (NEW — core of this change)

A template is no longer a fixed shape. When a radiologist **uploads/creates** a
template, RadScribe parses it into an **ordered list of sections** that fully
drives the report UI. This model is the single source of truth for what sections
exist, what they are called, their order, and how each one behaves.

```ts
type SectionKind = 'prose' | 'findings'
interface TemplateSection {
  id: string            // stable key (slug of name + index)
  name: string          // the radiologist's OWN label, shown verbatim in the UI
                        // e.g. "Technique" | "Examination" | "Findings"
                        //      | "Conclusion" | "Opinion" | "Impression" …
  kind: SectionKind     // 'prose' = free-text block; 'findings' = finding list
  grouped: boolean      // findings only: true = organ headings, false = flat list
  defaultProse?: string // prose sections: starting HTML (e.g. normal technique)
  findings?: { region: string; normalText: string }[] // findings sections;
                        // region '' ⇒ headingless/flat entry
  normalImpression?: string // optional fallback text for a conclusion-type
                        // section when no abnormal findings exist
}
interface Template {
  id; name; modality; bodyPart
  sections: TemplateSection[]   // ORDER = display order; any count ≥ 1
}
```

Rules the ingestion must honor:
- **Section names are preserved verbatim** and rendered as the section headers.
  No renaming, no forcing canonical names. "Examination", "Opinion",
  "Conclusion", etc. all pass through unchanged.
- **Any number of sections, any order.** A two-section template yields exactly
  two sections in the UI; a five-section template yields five. There is **no
  required `Technique`, `Findings`, or `Impression`**.
- **Kind inference**: a section that contains organ/finding rows (or whose body
  is a bulleted finding list) becomes `kind:'findings'`; a section that is a
  paragraph of text becomes `kind:'prose'`. The parser should also accept an
  explicit kind hint from the upload UI so the radiologist can correct it.
- **Grouped vs flat findings**: if the findings in the template carry organ
  headings → `grouped:true`; if they are a flat bullet list with no headings →
  `grouped:false`. Both must be supported within the same app (different
  templates, possibly different findings sections).
- A template **may contain more than one** `findings` section, or zero. Prose
  sections likewise may be zero or many.
- Provide a **TemplateUpload** flow that accepts the radiologist's template
  (paste/upload), shows the parsed section list (name + kind + grouped toggle),
  lets them reorder/rename/retype before saving, and persists it (§14 schema).

---

## 9. Report editor (final, exact) — now fully DYNAMIC

`ReportEditor` wraps everything in `<EditorRegistryProvider>` and renders the
`EditorToolbar` then the scrolling `.report-doc` page.

- **Sections are DYNAMIC** — driven entirely by the active template's
  `sections: TemplateSection[]` (§8a). There is **no `SECTION_ORDER` constant**
  and no hard-coded Technique/Findings/Impression. The editor maps over
  `report.sections` in template order and renders each via `SectionRenderer`,
  which dispatches on `section.kind`. **Clinical Information stays removed.**
  Export to `--page` paper with the report header (template name centered +
  patient meta line); the exported body iterates the same dynamic section list.
- **Section names come from the data.** `SectionShell` renders `section.name`
  verbatim as its header (so "Examination", "Opinion", "Conclusion", etc. show
  exactly as the radiologist wrote them). Plain header (name + optional
  right-aligned `actions`) + body. **No drag handle, no collapse button** at the
  section level; sections are not reorderable in the report (their order is the
  template's order — reordering happens in TemplateUpload, §8a).
- **`kind:'prose'` → `ProseSection`** = `StructuredBlock` (TipTap). Used for any
  free-text section regardless of its name (Technique, Examination, Comparison,
  Conclusion, Opinion, Impression, …). Editable rich text seeded from
  `section.defaultProse`.
  - A prose section whose role is a **conclusion/impression** (the template may
    flag the last prose section, or the radiologist marks it in upload) can
    **auto-derive** its body from abnormal findings' impression lines (numbered
    list) or fall back to `section.normalImpression`. Auto-derive is **opt-in
    per section**, not assumed — many templates dictate the conclusion directly.
- **`kind:'findings'` → `FindingsSection`** (the heart of the app). Honors
  `section.grouped`:
  - **Grouped (`grouped:true`)**: each finding is a draggable group (dnd-kit)
    with a bold-black, inline-editable **organ heading** (`EditableText`). The
    per-finding grip handle reorders findings within the section.
  - **Flat (`grouped:false`)**: **no organ headings at all** — a single flat,
    reorderable bullet list (`region` is always `''`). The same section
    component handles both modes; when `grouped` is false it simply hides the
    heading row and renders bullets directly.
  - Every entry/lesion is its **own bullet** (multiple lesions never merge).
  - **Abnormal** findings: `--abnormal-soft` bg, a colored left bar, an
    "Abnormal" badge, a **Revert to normal** (`RotateCcw`) button and a
    **Delete** (`Trash2`) button (hover-revealed). Each bullet has a small
    **×** delete when there's more than one.
  - **Finding bullet text is RICH** — `EditableText rich` keeps inline HTML and
    registers with the toolbar (so formatting tools apply here too). Headings
    stay plain text.
  - **Per-finding score badge** and **per-finding image rail** — see §9a.

### 9a. Score badges and the finding image rail (NEW)
- **Score** is metadata on a **single finding/node**, not free text. Each finding
  (and, where relevant, each individual bullet/lesion node) can carry a
  `score?: string` (e.g. a BI-RADS / Lung-RADS / TI-RADS category or any label
  the radiologist applies). It renders as a small pill on **that finding only**.
  It is set via the Score toolbar tool (§10), which acts on the
  currently-selected finding/node. Scores persist on the finding and export with
  it.
- **Images live in a side rail, NOT in the report body.** `FindingImageRail` is
  a narrow column rendered **beside the report**, alongside the extracted
  template, on the side of the finding it belongs to. An image is **attached to a
  specific finding** (`finding.images: {id; src}[]`) and its thumbnail appears in
  the rail aligned with that finding's row — never inline in the report prose.
  The report text stays image-free; export keeps images in the rail/attachment
  area, not interleaved in the findings paragraphs.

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
"Send to EHR (FHIR)", "Send to RIS (HL7 v2)", "Send to PACS (DICOM SR)" — demo
toasts). Copy/Word use `exportService` + `report-format`.

### Formatting toolbar — EXACT tool set
Keep ONLY these, in this order, separated by `Sep`:
1. **Undo**, **Redo**
2. **Font** select (Georgia, Times New Roman, Calibri, Arial, Helvetica, System)
   and **Size** select (12,13,14,15,16,18,20) — these write to
   `reportStore.settings` and apply to the whole `.report-doc`.
3. **Bold**, **Italic**, **Underline**
4. **Bulleted list**, **Numbered list**
5. **Score** (`Hash`/`Tag` icon), **Attach image to finding** (`ImagePlus`),
   **Box around text** (`Square`)

**Score tool** — enabled only when a **finding/node is selected** (the registry's
active finding id is set, §9a). Clicking it opens a small popover to enter/pick a
score value (free text or a preset list per modality, e.g. BI-RADS 1–6); on
confirm it writes `score` onto **that specific finding/node** (`setFindingScore(
findingId, value)`), rendering the pill on that finding. Selecting a different
finding retargets the tool. It does **not** insert text into the report body.

**Attach image to finding** — a hidden `<input type="file" accept="image/*">`.
It attaches the chosen image to the **currently selected finding** and shows the
thumbnail in the `FindingImageRail` **beside** that finding (§9a). It does **NOT**
insert the image inline into the report. If no finding is selected, the tool is
disabled (toast: "Select a finding to attach an image").

**REMOVED tools (do not include):** Strikethrough, Heading 1, Heading 2,
Paragraph/Pilcrow, Align left/center/right, Highlight, Clear formatting (Eraser),
and **inline image insertion into the report body** (replaced by the finding
image rail above).

### Dual-routing (critical) — tools must work on ALL sections incl. Findings
The toolbar drives whichever editor is focused, tracked by an **editor registry**
(`editor-context.tsx`) holding `{ active: Editor|null, activeEl: HTMLElement|null,
mode:'tiptap'|'native'|null, focusTiptap(e), focusNative(el) }`. StructuredBlock
calls `focusTiptap` on focus; rich EditableText calls `focusNative`.

A `format({ tiptap, native })` helper dispatches:
- `mode==='tiptap'` → run the TipTap command on `registry.active`.
- `mode==='native'` → run the native equivalent (`document.execCommand` / DOM)
  on `registry.activeEl`.

Mapping:
| Tool | TipTap | Native (findings) |
|---|---|---|
| Undo/Redo | `undo()/redo()` | `execCommand('undo'/'redo')` |
| Bold/Italic/Underline | `toggleBold/Italic/Underline()` | `execCommand('bold'/'italic'/'underline')` |
| Bulleted/Numbered | `toggleBulletList/OrderedList()` | `execCommand('insertUnorderedList'/'insertOrderedList')` |
| Box | `toggleTextBox()` (custom mark) | wrap selection range in `<span class="text-box">` via `Range.surroundContents` |
| Score | — (n/a) | `setFindingScore(activeFindingId, value)` on the store |
| Image | — (n/a) | `attachFindingImage(activeFindingId, dataUrl)` → rail, NOT inline |

- **Score** and **Image** are **finding-targeted** tools, not text-formatting
  tools — they route to the registry's `activeFindingId`, not to TipTap or the
  native selection. Disabled when no finding is active.
- **Image attach**: a hidden `<input type="file" accept="image/*">`. On file
  chosen, read as **data URL** and call `attachFindingImage(activeFindingId,
  dataUrl)`; the thumbnail renders in `FindingImageRail` beside that finding. The
  image is **never** inserted into the report body.
- **Box**: wraps the selected text in a bordered square (`.text-box`).

### Custom TipTap extensions (`tiptap-extensions.ts`, uses only `@tiptap/core`)
- `TextBox` — `Mark.create` (renders `span.text-box`, command `toggleTextBox`).
Add it (plus `StarterKit`, `Placeholder`, `CharacterCount`) to StructuredBlock.
**Drop** the `InlineImage` node (images no longer go in the body — they live in
the finding image rail, §9a), and **drop** TextAlign and Highlight extensions
(their tools were removed). The `.report-doc img` / `.ProseMirror img` CSS rules
from §2 now apply only to the rail thumbnails, not body content.

---

## 10b. Application pages (Templates, Patients/Queue, Integrations, Settings)

These pages are first-class, not placeholders. Each is a floating card on the
`--canvas` using the same design system.

### Templates page (`/templates`)
Lists the radiologist's templates (cards: modality badge, name, bodyPart,
section count, updated time) with **Edit** and **Delete** actions per template
(Delete asks for confirm; cannot delete the template currently loaded into an
active report without confirm). A **"New template"** button opens a creator with
**two creation paths**:
1. **Upload a Word document (.docx)** — a drag/drop + file picker accepting
   `.docx`. The file is sent to the backend, which extracts the document text
   (e.g. `mammoth`/docx parsing) and runs the **§8a ingestion** to produce the
   ordered `sections` (names verbatim, kind inference, grouped vs flat).
2. **Paste template content** — a large textarea where the radiologist pastes
   their template text; the same §8a parser turns it into `sections`.
Both paths land in the **same review/edit step**: the parsed section list is
shown (name + kind + grouped toggle, reorder, rename, add/remove section) so the
radiologist can correct the parse before **Save**. Saving persists via
`importTemplate(parsedSections)` (§11) → backend `Template` + `TemplateSection`
rows (§14). **Editing** an existing template reopens this same editor on its
saved sections.
> Note: "edit or delete previous" is implemented here as **template** management
> (edit/delete saved templates). If saved *reports* also need an edit/delete
> list, that is a separate Reports list — call it out and it can be added.

### Patients / Queue page (`/patients`)
- The patient **list is sourced from the integrated system** (RIS/EHR worklist)
  via the backend integration layer (§10b Integrations): GET
  `/patients?source=integration` returns scheduled/worklist patients (MRN, name,
  DOB, sex, accession, study description, modality, status). When no integration
  is connected, the list is empty with a "Connect an integration to load the
  worklist" empty state (and still usable via manual add).
- **Add new patient** — an "Add patient" button opens a form (name, MRN, DOB,
  sex, study description, modality, accession optional) → POST `/patients`
  creating a local patient record. Manually-added and integration-sourced
  patients appear in the same list (a small badge marks the source).
- Selecting a patient sets the active patient context for the report header
  (template name + patient meta line, §9) and links the report to that patient.

### Integrations page (`/integrations`)
The frontend and backend are **built connection-ready for any external system**,
not just demo toasts. Provide:
- **Frontend**: a catalog of integration types — **EHR (FHIR R4)**, **RIS
  (HL7 v2)**, **PACS (DICOM / DICOM SR)**, and a **Generic/Webhook** option — each
  as a card with status (Disconnected/Connected/Error), a **Connect/Configure**
  form (base URL/endpoint, auth: API key / OAuth client creds / mTLS cert
  fields, and per-type options), **Test connection** button, enable/disable
  toggle, and last-sync time. CRUD over saved integrations.
- **Backend**: an `IntegrationsModule` with full REST CRUD
  (`GET/POST/PATCH/DELETE /integrations`), a `POST /integrations/:id/test`
  health-check endpoint, encrypted credential storage (never returned to the
  client in plaintext), and a typed adapter interface
  (`IntegrationAdapter { test(); fetchWorklist(); pushReport(report) }`) with a
  stub adapter per type (FHIR/HL7/DICOM/Generic) so a real system can be wired in
  by implementing the adapter — no UI/schema changes required. The `Integration`
  model (§14) stores `type`, `name`, `config` (JSON), `status`,
  `credentialsEnc`, `lastSyncAt`. The report **Send** menu (§10) routes through
  these adapters when a matching integration is connected (else demo toast).

### Settings page (`/settings`)
Edits `reportStore.settings` (§11): font family, font size, line spacing, show
separators, default structuring mode, **and a new `defaultItalic` toggle** —
"Italic by default" — when **on**, the report body (`.report-doc`) renders in
italic by default and newly inserted/dictated text starts italic; when off,
upright. Setting is persisted with the rest of the settings. Also surfaces theme
(light/dark) and account shortcuts.

---

## 11. Stores

### reportStore (Zustand)
State: `templates`, `selectedTemplateId`, `clinicalInfo` (HTML, retained for the
backend even though the UI section was removed), **`sections: ReportSection[]`**
(the live, dynamic section list for the current report — built from the
template's `sections`), `mode`, `settings`
(`fontFamily, fontSize, lineSpacing, showSeparators, defaultMode, defaultItalic`),
`structured` (bool), `reportNonce` (number). There are **no fixed `technique` /
`impression` fields** — prose content lives inside its section.

Key types:
```ts
type SectionKind = 'prose' | 'findings'
// One live section in the current report; mirrors TemplateSection (§8a)
interface ReportSection {
  id: string            // matches the template section id
  name: string          // verbatim label shown in the UI
  kind: SectionKind
  grouped?: boolean     // findings sections only
  isConclusion?: boolean// prose section flagged for optional auto-derive
  html?: string         // prose sections: the editable body
  findings?: Finding[]  // findings sections
}
interface Finding {
  id; region;           // region '' ⇒ headingless (flat) / grouped:false
  items: { id; text; impression?; score?: string }[]
  normalText; abnormal
  score?: string        // score on the whole finding/heading
  images?: { id; src }[]// thumbnails for the side rail (NOT body)
}
// NO SECTION_ORDER / SECTION_TITLES constants — order & names come from data.
```
Actions: `getTemplate`, `loadTemplate(id)` (rebuilds `sections` from the
template's section model: prose sections seeded from `defaultProse`, findings
sections seeded from their `findings[]`, preserving names/order/grouped),
`newReport()` (reset to current template defaults + `reportNonce++`),
`setSectionHtml(sectionId, html)` (prose), `setFindingHeading(sectionId,
findingId, …)`, `setFindingItemText`, `deleteFinding`, `deleteFindingItem`,
`revertFinding`, `reorderFindings(sectionId, …)`,
**`setFindingScore(sectionId, findingId, value, itemId?)`** and
**`attachFindingImage(sectionId, findingId, dataUrl)`** /
`removeFindingImage(...)` (§9a), `applyDictation` (legacy canned),
**`insertStructured(results[])`** (route each Gemini result to its **target
section by id/name**: prose results append/replace that prose section's body;
finding results honor `abnormal` and group by region case-insensitively when the
section is `grouped`, else append as flat bullets; appends to an
already-abnormal region else replaces the normal default; re-derives any
conclusion section flagged `isConclusion`), `regenerateImpression` (operates on
the conclusion section if present), `regenerateFindings`, `setMode`,
`patchSettings`, `toggleStructured`, template CRUD (`addTemplate`,
`duplicateTemplate`, `removeTemplate`, **`importTemplate(parsedSections)`** from
TemplateUpload, §8a). Conclusion auto-derive (when opted in) uses
`deriveImpression(allFindings, normalImpression)` across every findings section.

### uiStore — see §4. ### authStore — see §4.

---

## 12. Voice → report pipeline (REAL, via Gemini)

### Frontend
- **utils/audio.ts**: `startRecording()` returns `{ stop(), cancel() }`. Records
  with `MediaRecorder`; on stop, decodes the blob with `AudioContext.decodeAudioData`
  and **re-encodes to mono 16-bit PCM WAV** (base64) — every ASR backend accepts
  WAV (browsers natively record webm/opus which some providers reject).
- **services/ai.api.ts**: `aiApi.transcribe(audioBase64, mimeType)` → POST
  `/ai/transcribe`; `aiApi.structure(transcript, mode, sections)` → POST
  `/ai/structure` (maps mode to backend enum VERBATIM/CONCISE/ACADEMIC). It now
  sends the **full dynamic section list** (id, name, kind, grouped, and the
  findings-section regions) so the model can route content to the right section
  by name — including prose sections like "Technique" / "Examination".
- **DictationPanel** flow: click mic → `startRecording()` → phase `listening`
  (ripples). Click again → `stop()` → phase `processing` → `aiApi.transcribe`
  → set transcript → `aiApi.structure(text, mode, reportStore.sections)` →
  `reportStore.insertStructured(...)` → phase `done` (status "Inserted into …").
  - **Dictation can fill prose sections too.** A radiologist may dictate the
    examination/technique narrative and the findings in one pass. Each structured
    result carries a **`sectionId`/`sectionName`**: prose results (e.g. the
    examination or technique description) are routed into that prose section's
    body; finding results are routed into the matching findings section. So
    "examination" text lands in the Examination section, "technique" text in the
    Technique section, and findings in Findings — each in its correct section.
  Graceful errors: mic denied → toast "Microphone access denied"; empty
  transcript → "No speech detected"; structure fail → toast. Mic onClick:
  `listening`→stop, else (not processing)→start.

### Backend AI (Gemini 3.1 Flash Lite)
- Config (`configuration.ts` `ai`): `provider` (`AI_PROVIDER`, set to `gemini`),
  `defaultModel`, `geminiApiKey` (`GEMINI_API_KEY`), `geminiModel`
  (`GEMINI_MODEL`, default `gemini-3.1-flash-lite`).
- **GeminiService** (`ai/gemini.service.ts`): thin client over
  `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key=…`.
  - `transcribe(audioBase64, mimeType)`: sends `inlineData` audio + a transcription
    prompt; `generationConfig:{ temperature:0, thinkingConfig:{ thinkingLevel:'low' } }`.
  - `structure(transcript, mode, sections)`: `responseMimeType:'application/json'`
    + `responseSchema` = array of
    `{sectionId, sectionName, kind, region, text, impression, abnormal}`,
    `temperature:0.2`, `thinkingLevel:'low'`. Parses JSON (tolerant fallback).
    The model is given the section list and must tag each result with the
    **target section** it belongs to (`kind:'prose'` results carry the narrative
    text for that section; `kind:'findings'` results carry region/text/impression
    /abnormal). `region` is `""` for prose results and for flat findings sections.
- **AiService**: when `provider==='gemini'` and key present, route through
  Gemini; else mock. Meter calls into `ai_usage`. Add `transcribe(dto)` and keep
  `structure(dto)` returning `{ findings:[{region,text,abnormal,impressionLine}],
  mode, model }`.
- **AiController**: `POST /ai/transcribe` (TranscribeDto `{audioBase64,mimeType,reportId?}`)
  and `POST /ai/structure` (StructureDto
  `{transcript,mode,sections?,reportId?}` — `sections` is the dynamic section
  list `{id,name,kind,grouped,regions?}`; `regions?` kept for back-compat).
- **main.ts**: raise body limit — `app.use(json({limit:'25mb'}))` and
  `urlencoded({extended:true,limit:'25mb'})` (audio base64 is large).
- Register `GeminiService` in `AiModule` providers.

### Prompts (use these — they are tuned and verified)
**Transcription system prompt:** a medical speech‑to‑text engine for radiology;
transcribe faithfully (never add/omit clinical content); convert spoken
numbers/units to standard form ("one point four centimeters" → "1.4 cm",
"T two weighted" → "T2-weighted", "L four L five" → "L4-L5"); correct obvious
anatomy/pathology mis-recognitions; remove fillers (uh/um/er) and false starts
(but apply dictated punctuation commands); output ONLY the text; empty string if
no intelligible speech.

**Structuring system prompt:** an expert radiologist's reporting assistant.
You are given the report's **section list** (each with `id`, `name`, `kind` of
`prose`|`findings`, and for findings sections whether it is `grouped` and its
regions). Return a JSON array; **route every piece of dictated content to the
section it belongs to** by setting `sectionId`/`sectionName`. Rules:
- For **prose** sections (e.g. a section named "Technique", "Examination",
  "Comparison", "Conclusion", "Opinion", "Impression"): emit one element with
  `kind:'prose'`, `text` = the narrative for that section, `region:""`,
  `impression:""`, `abnormal:false`. Dictated examination/technique narration
  must land in the matching prose section — do not drop it into findings.
- For **findings** sections: emit one element per distinct anatomical
  observation. `kind:'findings'`; `region` = one of that section's regions
  (case-insensitive) when the section is `grouped`, a concise conventional
  heading if grouped but unmatched, or `""` when the section is flat
  (`grouped:false`); `text` (findings prose, standard numeric/unit form, never
  the word "impression"); `impression` (concise single line, `""` for normal);
  `abnormal` (bool).
Use the section **names verbatim** — never invent or rename sections, and never
emit a section not in the provided list. Apply the writing STYLE — verbatim
(keep wording, fix grammar/punctuation/numbers), concise (short standard
phrasing), academic (formal teaching style). Never fabricate. Output must
satisfy the schema. The user message includes: `Writing style: {mode}`,
`Sections: {list with id/name/kind/grouped/regions}`, and the transcript in
triple quotes.

> Verified behavior: a single dictation that states the **examination/technique**
> ("CT of the chest performed with…") plus a RUL spiculated nodule + a left renal
> cyst returns the **technique narrative routed to the Technique/Examination
> prose section** and **two findings** routed to the findings section (mapped to
> regions "Lungs and Airways", "Upper Abdomen" when grouped, or appended as flat
> bullets when the section is headingless), with "1.4 cm" normalized and separate
> impression lines feeding the conclusion section.

---

## 12a. Ambient mode (separate feature — continuous, VAD-gated dictation)

Ambient mode is a **second dictation feature that lives alongside the existing
tap-to-talk hero mic — it does NOT replace it**. The §7a `MicrophoneButton` and
its push-to-talk chunking flow (§12) stay exactly as specified. Ambient mode adds
a hands-free, always-listening path that gates audio with client-side Voice
Activity Detection so only speech (not silence) is ever sent to Gemini — cutting
cost while keeping the same transcription/structuring backend.

### Mode toggle (Scribe panel)
Add a small **segmented toggle** at the top of the Scribe panel:
**Push-to-talk · Ambient** (default **Push-to-talk**, persisted in `uiStore`).
- **Push-to-talk** → the current §7a mic (unchanged).
- **Ambient** → the mic button becomes a **Start/Stop ambient** control (`Radio`/
  `AudioLines` icon, pulsing while live). Ambient is **explicit on/off per study**
  (never auto-on) so a colleague's conversation isn't transcribed. A prominent
  **"Listening — ambient" indicator + instant Mute/Pause** is always visible while
  active.

### Client pipeline (the practical workflow)
1. **Capture** mic via `AudioWorklet` at **16 kHz mono**.
2. **VAD** = **Silero VAD** (ONNX Runtime Web) running in a Web Worker/worklet via
   **`@ricky0123/vad-web`**. Do **not** use an RMS/energy gate (reading-room noise
   → misses + false triggers). Suggested config:
   - `positiveSpeechThreshold ≈ 0.5`, `negativeSpeechThreshold ≈ 0.35`
   - `preSpeechPadFrames ≈ 10` (~200–300 ms pre-roll so the first phoneme/number
     isn't clipped)
   - `redemptionFrames ≈ 8` and **endpoint silence ≈ 700 ms–1 s** to close an
     utterance; **merge** segments separated by short gaps
   - `minSpeechFrames` ≈ 250 ms minimum (drops coughs/clicks)
3. **Segment at the UTTERANCE level, not word level** — when VAD endpoints,
   emit one padded **16 kHz mono WAV** utterance. Utterance-level keeps enough
   context for Gemini's number/term normalization while still dropping all dead
   air (the cost win). Word-level chunking is explicitly avoided.
4. **Send each finalized utterance** to the **existing** `POST /ai/transcribe`
   (Gemini Flash Lite) — reuse the §12 backend unchanged. Append the result to a
   **running ambient transcript** shown in the transcript card.
5. **Structure on pause/debounce** — after a longer silence (or a "structure
   now"/"impression" voice command, or Stop), call `POST /ai/structure` with the
   accumulated transcript + the dynamic section list (§12) →
   `reportStore.insertStructured(...)`, routing prose/findings to their correct
   sections like push-to-talk does.
6. **Voice commands** ("next finding", "new paragraph", "delete that",
   "impression") are matched from the ambient transcript stream before/at
   structuring, since there's no discrete stop click per utterance.

### Why batch (not streaming) here
Per-utterance batch reuses the whole §12 Gemini path, costs the least, and keeps
medical normalization quality; latency (~1–2 s after each pause) reads as ambient
because the radiologist is already onto the next finding. A streaming ASR (Gemini
Live API / Deepgram) for live word-by-word text is a **later upgrade**, not part
of v1 — note it but don't build it yet.

### Privacy / HIPAA
VAD runs **client-side**; only speech segments leave the device, and the audio
buffer is **dropped right after transcription** (raw ambient audio is not
persisted). This keeps the PHI surface minimal and is stated in the security
model. Mute instantly halts capture.

### Files (§3 additions)
`components/dictation/AmbientControl`, `services/vad.ts` (Silero/vad-web wrapper:
`startAmbient({onUtterance, onError})`, `stop()`, `mute()`), and a `dictationMode`
(`'ptt' | 'ambient'`) flag in `uiStore`. No backend changes required — ambient
reuses `/ai/transcribe` and `/ai/structure`.

---

## 13. Backend persistence + sync

- **reports.api.ts** (frontend): `create({studyDescription,modality,bodyPart,
  clinicalInfo})`, `update(id,{clinicalInfo})`, `setSections(id, sections[])`
  (PUT — persists the dynamic prose-section bodies, names, kinds, order),
  `setItems(id, items[])` (PUT — finding bullets), `sign(id)`, `list()`.
- **useReportSync.ts**: on auth **and whenever `reportNonce` changes**, create a
  fresh backend draft (POST `/reports` + PUT sections + PUT items). Subscribe to
  `reportStore` with a **1s debounced** save (PATCH header + PUT sections + PUT
  items); toast "Report saved to server" once. `buildItems()` flattens each
  finding bullet to one backend `report_item`
  `{sectionId, region, text, impressionLine, abnormal, score, images, orderIndex}`
  (so the section, score, and image attachments persist). Prose-section bodies
  persist via `buildSections()`. Fully resilient: backend offline → keep editing
  locally.

---

## 14. Prisma schema (MySQL 8) — models

`User, Role, Permission, UserRole, RolePermission, RefreshToken, Template,
TemplateSection, Report, ReportSection, ReportItem, ReportVersion,
DictationSession, AiUsage, File, AuditLog, Notification, Integration`. Enums:
`SectionKind` (PROSE/FINDINGS), `ReportStatus`
(DRAFT/PRELIMINARY/FINAL/ADDENDUM), `DictationMode` (VERBATIM/CONCISE/ACADEMIC),
`DictationStatus`, `AiTaskType` (REWRITE/IMPRESSION/STRUCTURE), `AiStatus`,
`FileKind`, `IntegrationType`, `IntegrationStatus`, `NotificationType`.

**Critical MySQL 8 rules (these bit us — bake them in):**
- TEXT columns (`Report.clinicalInfo/technique/impression`,
  `DictationSession.transcript`, etc.) are `@db.Text` and **must NOT** have a
  literal `@default("")` (illegal in MySQL). Provide the value in code instead
  (e.g. dictation `start()` sets `transcript: ''`).
- `Report.clinicalInfo` is a required `String @db.Text`. The old fixed
  `technique`/`impression` columns are **gone** — prose-section bodies live in a
  new `ReportSection` table (one row per dynamic section).
- **`TemplateSection`** (now the heart of the template) holds the dynamic model:
  `name` (radiologist's verbatim label), `kind` (enum `PROSE`|`FINDINGS`),
  `grouped` (bool, findings), `orderIndex`, `defaultProse @db.Text` (no literal
  default), `normalImpression`, `isConclusion`, and child finding-rows
  (`region` empty = headingless, `normalText`).
- **`ReportSection`** (new): per-report live section — `reportId`, `sectionId`,
  `name`, `kind`, `grouped`, `orderIndex`, `html @db.Text` (prose body; set in
  code, no literal default).
- **`ReportItem`** gains `sectionId` (which section it belongs to), `score`
  (nullable string), and `images` (JSON of `{id,src}`); `region` empty string =
  headingless/flat bullet.
- Add enum **`SectionKind` (PROSE/FINDINGS)**.

Seed an **admin**: `admin@radscribe.local` / `Admin123!`, role ADMIN with
permission `manage:*`. Seed the templates from §15.

---

## 15. Seed templates (`data/templates.ts` and DB seed)

Each template is now defined by its **`sections: TemplateSection[]`** (§8a) — the
seeds must demonstrate the variety the app supports (different section **names**,
different counts, grouped vs flat findings). Five templates (id / name / modality
/ bodyPart / section shape):
- `ct-chest` — "CT Chest without contrast" — CT / Chest — sections
  **Technique** (prose) → **Findings** (findings, grouped) → **Impression**
  (prose, `isConclusion`). Findings regions: "Lungs and Airways", "Pleura",
  "Mediastinum", "Heart and Vessels", "Bones and Soft Tissues", "Upper Abdomen".
- `ct-abdomen` — "CT Abdomen & Pelvis with contrast" — CT / Abdomen & Pelvis —
  sections **Examination** (prose) → **Findings** (findings, grouped) →
  **Conclusion** (prose, `isConclusion`). *(Demonstrates "Examination" instead
  of "Technique" and "Conclusion" instead of "Impression".)*
- `xr-chest` — "Chest X-Ray (PA and Lateral)" — XR / Chest — sections
  **Technique** (prose) → **Findings** (findings, grouped) → **Opinion** (prose,
  `isConclusion`). *(Demonstrates "Opinion".)*
- `mri-brain` — "MRI Brain without contrast" — MRI / Brain — **two-section**
  template: **Findings** (findings, grouped) → **Impression** (prose). *(Proves
  the UI accommodates just two sections, each with its own name, and no
  technique section.)*
- `xr-portable` — "Portable Chest X-Ray (bulleted)" — XR / Chest — sections
  **Technique** (prose) → **Findings** (findings, **flat / `grouped:false`** —
  regions are empty strings → flat bullet list). *(Proves findings without organ
  grouping.)*

Each `TemplateSection` carries (per §8a): `name`, `kind`, `grouped`,
`defaultProse` (prose sections), `normalImpression`/`isConclusion` (conclusion
sections), and `findings: {region, normalText}[]` (findings sections, region
`''` for flat). Keep legacy `dictations` (canned demo data; the live app uses
Gemini, but keep the shape).

---

## 16. Docker / infra (bake in the fixes)

`docker-compose.yml`: `mysql:8` (resolves to 8.4 — **do NOT** pass
`--default-authentication-plugin`, it was removed in 8.4), `redis:7-alpine`,
and `api` (`build: .`, `env_file: .env`). The api command:
```
sh -c "npx prisma db push --accept-data-loss && npx ts-node prisma/seed.ts && node dist/src/main.js"
```
**Dockerfile** multi-stage (deps → build → runtime). NestJS compiles to
`dist/src/main.js` because `prisma/seed.ts` lives outside `src/`, so the
runtime CMD must be **`node dist/src/main.js`** (NOT `dist/main.js`).

`.env` (gitignored) keys: DB url + MySQL creds, JWT secrets/TTLs, Redis,
throttle, storage, and:
```
AI_PROVIDER=gemini
GEMINI_API_KEY=<your-key>      # provide your own; never commit
GEMINI_MODEL=gemini-3.1-flash-lite
```
Mirror these in `.env.example` with placeholders. **Security:** the Gemini key
stays server-side only; the browser never sees it (all Gemini calls proxy
through the backend).

---

## 17. Run book

- Backend: in `backend/` → `docker compose up -d --build` (mysql + redis + api).
  API at `http://localhost:4000/api`, Swagger `/docs`. Seed creates the admin.
- Frontend: in `radscribe/` → `npm run dev` → `http://localhost:5173`.
  The frontend needs port **5173** specifically (backend CORS_ORIGIN). If a stray
  process holds it, free it rather than switching ports.
- Login with `admin@radscribe.local` / `Admin123!`.

---

## 18. Acceptance criteria (must all hold)

1. Login gate works; tokens stored; refresh-on-401; app shell renders.
2. Sidebar: collapsed by default; top = collapse toggle (no blue logo) with
   "RadScribe" appearing when expanded; order Workspace, Queue, Templates,
   Integrations, Analytics, Settings; bottom Dark mode, Account, Help Center.
3. Scribe panel: modern 80px hero mic with glow/ripples; "New" button beside
   "Scribe" (resets workspace + starts a new backend report); no "Template"
   label; segmented Verbatim/Concise/Academic control. New ↔ Copy aligned;
   template selector ↔ formatting toolbar aligned.
4. Template selector: search lives inside the box; default shows
   "Search templates…" placeholder (no pre-filled name); after choosing, the
   selected name shows in the box; chevron retained.
5. Report editor: sections are **dynamic, from the template** — names shown
   verbatim (e.g. Technique/Examination, Impression/Opinion/Conclusion), any
   count/order, no Clinical Information, no collapse chevrons, no section-level
   drag. A grouped findings section shows organ headings with per-finding drag; a
   **flat (`grouped:false`)** findings section shows a headingless bullet list.
   Abnormal highlighting works; a conclusion section auto-derives only when
   flagged. Switching templates re-renders the whole section set.
6. **Template upload** parses an uploaded/created template into the section model
   (names, kinds, grouped, order), is editable before save, and drives the
   report. Two-section templates render exactly two sections; the headingless
   template renders a flat findings list.
7. Toolbar: exactly Undo, Redo, Font, Size, Bold, Italic, Underline, Bulleted
   list, Numbered list, **Score**, **Attach image to finding**, Box around text
   (removed tools absent; no inline-body image tool).
8. Formatting tools work on **all** sections including findings bullets (dual
   routing); **Score** applies to the selected finding/node and shows a pill on
   it; **Attach image** puts the image in the side rail beside that finding
   (never inline in the report); Box draws a bordered square around selected text.
9. Dictation: real mic → Gemini transcription → Gemini structuring → results
   **routed to their correct sections** — examination/technique narration into
   those prose sections, findings into the findings section (mapped to regions
   when grouped, appended flat when not), numbers normalized, report autosaves;
   `/api/ai/transcribe` and `/api/ai/structure` use `gemini-3.1-flash-lite`.
10. **Templates page**: lists templates with Edit + Delete; "New template"
    offers **two paths — upload a Word .docx and paste content** — both parse
    into the §8a section model, show an editable review step, and save.
11. **Patients/Queue page**: list loads from the connected integration's
    worklist (empty state + "connect integration" when none); "Add patient" form
    creates a local patient; both sources appear in one list and can be selected
    into a report.
12. **Integrations page**: frontend cards for FHIR/HL7/DICOM/Generic with
    Connect/Configure, Test connection, enable toggle, status; backend
    `IntegrationsModule` with CRUD + `/test`, encrypted creds, and a typed
    adapter interface ready for a real system (Send routes through it).
13. **Settings**: `defaultItalic` toggle works — when on, the report renders
    italic by default and new/dictated text starts italic; persisted with other
    settings.
14. **Ambient mode** exists as a separate feature alongside the unchanged
    push-to-talk mic: a Push-to-talk · Ambient toggle; ambient runs client-side
    Silero VAD (vad-web), is explicit on/off per study with a visible
    listening indicator + instant mute, sends **only padded utterances** (16 kHz
    mono) to the existing `/ai/transcribe`, accumulates a transcript, and
    structures on pause — silence is never uploaded; raw audio isn't persisted.
15. Infra: MySQL 8.4 healthy; API runs `dist/src/main.js`; no TEXT-default
    errors; `ReportSection`/`SectionKind` migrated.

---

## 19. Notes / pitfalls learned this build
- StarterKit v3 bundles Underline — don't install `@tiptap/extension-underline`.
- For the mic core, set `backgroundColor` + `backgroundImage` separately (not the
  `background` shorthand) to avoid React's shorthand/longhand console warning.
- Findings are a native `contentEditable`, not TipTap — that's why the toolbar
  needs the dual-routing registry to reach them; their bullet text is stored as
  **HTML** (rich), so `report-format`/DocumentView render it as HTML and flatten
  via `htmlToText` for plain-text/clipboard export.
- Headless preview tabs lack document focus, so `execCommand`/TipTap formatting
  can't be click-tested there (works in a real focused window); the box tool
  (pure DOM `surroundContents`) does work headless.
- **Dynamic sections**: never reintroduce a `SECTION_ORDER` / `SECTION_TITLES`
  constant or fixed `technique`/`impression` store fields — section identity,
  name, order, and kind all come from the template data. Render names verbatim;
  do not canonicalize "Examination"→"Technique" or "Opinion"→"Impression".
- **Score & image are finding-scoped, not body content.** Score is metadata on a
  selected finding/node; images live in the `FindingImageRail` beside the
  finding. Keep both out of the report prose and out of TipTap/native text
  routing — they target `registry.activeFindingId`.
- **Dictation routing**: the structuring step must receive the section list and
  tag each result with its target section, or examination/technique narration
  will wrongly land in Findings. Prose results fill prose sections; finding
  results fill the matching findings section (region only when grouped).
```
