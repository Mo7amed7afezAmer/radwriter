import { create } from "zustand";
import type {
  Template,
  TemplateSection,
  TemplateFindingSeed,
  ReportSection,
  Finding,
  FindingItem,
  ReportSettings,
  DictationMode,
  StructureResult,
} from "@/types";
import { SEED_TEMPLATES } from "@/data/templates";
import { uid, slug, escapeHtml, htmlToText } from "@/lib/utils";
import { bulletGlyph, INSERT_BULLET_GLYPHS } from "@/lib/bullets";
import { aiApi } from "@/services/ai.api";
import { templatesApi } from "@/services/templates.api";
import { usersApi } from "@/services/users.api";
import { useAuthStore } from "@/store/authStore";

// localStorage keys are per-user so an account switch on a shared workstation
// never leaks one radiologist's data into another's session.
function userKey(base: string): string {
  const email = useAuthStore.getState().user?.email || "anon";
  return `${base}:${email}`;
}

const SETTINGS_KEY = "radscribe-settings";
const TEMPLATE_CACHE_KEY = "radscribe-templates-cache";

// Ids of templates that exist on the backend (from the last successful
// hydrate/save) — decides between POST (new) and PUT (update) when persisting.
const serverIds = new Set<string>();

function loadTemplateCache(): Template[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(userKey(TEMPLATE_CACHE_KEY));
    return raw ? (JSON.parse(raw) as Template[]) : null;
  } catch {
    return null;
  }
}

function saveTemplateCache(templates: Template[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(userKey(TEMPLATE_CACHE_KEY), JSON.stringify(templates));
  } catch {
    /* quota — cache is best-effort */
  }
}

function isAdmin(): boolean {
  return useAuthStore.getState().user?.role === "ADMIN";
}

const DEFAULT_SETTINGS: ReportSettings = {
  fontFamily: "Georgia",
  fontSize: 15,
  lineSpacing: 1.6,
  showSeparators: true,
  defaultMode: "concise",
  defaultItalic: false,
  organBullet: "disc",
  findingBullet: "dash",
  subpointBullet: "circle",
  listPreset: "disc-dash-circle",
  signature: "",
};

function loadSettings(): ReportSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    // fall back to the legacy shared key so existing installs keep their settings
    const raw =
      window.localStorage.getItem(userKey(SETTINGS_KEY)) ||
      window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const merged = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    normalizeMode(merged);
    return merged;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

// Guard against unknown persisted structuring modes (the removed "academic"
// and "personal" presets fold into "concise").
function normalizeMode(s: ReportSettings) {
  if (!["verbatim", "concise"].includes(s.defaultMode)) s.defaultMode = "concise";
}

function saveSettings(s: ReportSettings) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(userKey(SETTINGS_KEY), JSON.stringify(s));
}

// Debounced per-user settings sync (cross-device); offline failures are silent.
let settingsPushTimer: ReturnType<typeof setTimeout> | null = null;
function pushSettingsToServer(s: ReportSettings) {
  if (settingsPushTimer) clearTimeout(settingsPushTimer);
  settingsPushTimer = setTimeout(() => {
    usersApi.saveSettings(s as unknown as Record<string, unknown>).catch(() => {});
  }, 800);
}

// ---- Build a live report section list from a template (§11 loadTemplate) ----

// Flatten a template seed's nested children into a flat list of subpoint lines
// (the live report keeps the organ → finding → parameter levels; nested template
// groups collapse into parameters, with deeper labels joined as a path).
function flattenChildren(children: TemplateFindingSeed[], prefix = ""): string[] {
  const out: string[] = [];
  for (const c of children) {
    const label = c.region ? `${prefix}${c.region}: ` : prefix;
    const text = (c.normalText || "").trim();
    if (text) out.push(`${label}${text}`.trim());
    else if (c.region) out.push(`${c.region}:`);
    for (const sp of c.subpoints || []) out.push(`${label}${sp}`.trim());
    if (c.children?.length) out.push(...flattenChildren(c.children, label));
  }
  return out;
}

function buildFinding(seed: TemplateFindingSeed): Finding {
  const subTexts = [...(seed.subpoints || []), ...(seed.children?.length ? flattenChildren(seed.children) : [])];
  return {
    id: uid("fnd"),
    region: seed.region,
    normalText: seed.normalText,
    abnormal: false,
    items: [{ id: uid("itm"), text: seed.normalText }],
    subpoints: subTexts.map((t) => ({ id: uid("sp"), text: t })),
    images: [],
  };
}

function buildSections(template: Template): ReportSection[] {
  return template.sections.map((s: TemplateSection): ReportSection => {
    if (s.kind === "findings") {
      return {
        id: s.id,
        name: s.name,
        kind: "findings",
        grouped: s.grouped,
        bulletStyle: s.bulletStyle,
        findings: (s.findings || []).map(buildFinding),
      };
    }
    return {
      id: s.id,
      name: s.name,
      kind: "prose",
      isConclusion: s.isConclusion,
      normalImpression: s.normalImpression,
      html: s.defaultProse || "<p></p>",
    };
  });
}

// ---- Impression derivation (§9, §11) ----------------------------------------

// The literal glyph impression lines are bulleted with: the user's finding
// bullet when it is one of the insertable glyphs (so the prose editor's
// BulletText behavior applies — Enter continues the bullet, Tab indents —
// exactly like bullets in the findings section), else "•".
function impressionGlyph(): string {
  try {
    const g = bulletGlyph(useReportStore.getState().settings.findingBullet);
    return (INSERT_BULLET_GLYPHS as readonly string[]).includes(g) ? g : "•";
  } catch {
    return "•"; // store not initialized yet
  }
}

function deriveImpression(sections: ReportSection[], normalImpression?: string): string {
  const lines: string[] = [];
  for (const sec of sections) {
    if (sec.kind !== "findings" || !sec.findings) continue;
    for (const f of sec.findings) {
      if (!f.abnormal) continue;
      for (const it of f.items) {
        const line = (it.impression && it.impression.trim()) || htmlToText(it.text);
        if (line) lines.push(line);
      }
    }
  }
  if (lines.length === 0) {
    return `<p>${escapeHtml(normalImpression || "No acute abnormality.")}</p>`;
  }
  // Bulleted lines (not numbered) — literal glyphs, same as findings bullets.
  const glyph = impressionGlyph();
  return lines.map((l) => `<p>${glyph} ${escapeHtml(l)}</p>`).join("");
}

// Local, offline fallback used only when the AI impression call fails — the
// impression is normally generated ONCE from the whole report (see
// regenerateImpression), never rebuilt after each dictation take.
function reDeriveConclusions(sections: ReportSection[]): ReportSection[] {
  return sections.map((s) =>
    s.kind === "prose" && s.isConclusion
      ? { ...s, html: deriveImpression(sections, s.normalImpression) }
      : s
  );
}

// Serialize the live report to plain text for the whole-report impression call.
// The conclusion section itself is excluded so a previous impression is never
// fed back into the next one.
function reportPlainText(sections: ReportSection[], clinicalInfo: string): string {
  const parts: string[] = [];
  if (clinicalInfo.trim()) parts.push(`Clinical information:\n${clinicalInfo.trim()}`);
  for (const sec of sections) {
    if (sec.kind === "prose") {
      if (sec.isConclusion) continue;
      const t = htmlToText(sec.html || "").trim();
      if (t) parts.push(`${sec.name}:\n${t}`);
      continue;
    }
    const lines: string[] = [];
    for (const f of sec.findings || []) {
      for (const it of f.items) {
        const t = htmlToText(it.text).trim();
        if (!t) continue;
        const head = f.region ? `${f.region}: ` : "";
        lines.push(`- ${head}${t}${f.abnormal ? " [abnormal]" : ""}`);
      }
      for (const sp of f.subpoints || []) {
        const t = htmlToText(sp.text).trim();
        if (t) lines.push(`  · ${t}`);
      }
    }
    if (lines.length) parts.push(`${sec.name}:\n${lines.join("\n")}`);
  }
  return parts.join("\n\n");
}

// True when the report has a dedicated conclusion/impression section. When it
// does NOT, findings sections are "combined" — each finding carries its own
// conclusion, so a dictated finding's impression is folded into the same bullet
// (radiologists who keep findings + conclusion in one section).
function hasConclusionSection(sections: ReportSection[]): boolean {
  return sections.some(
    (s) =>
      s.kind === "prose" &&
      (s.isConclusion || /\b(impression|conclusion|opinion)\b/i.test(s.name))
  );
}

// Fold a finding's conclusion (impression line) into its own text so finding +
// conclusion read as one bullet — used only for combined sections (above).
// Convention: description … interpretation (ellipsis separator). Not every
// finding gets an interpretation, and one that merely restates the description
// is dropped (the model is told to send interpretation-only phrases; this is
// the safety net against repetition).
function withConclusion(text: string, impression?: string): string {
  const t = text.trim();
  const imp = (impression || "").trim().replace(/^[.…\s]+/, "");
  if (!imp || t.toLowerCase().includes(imp.toLowerCase())) return t;
  const tWords = new Set(t.toLowerCase().match(/[a-z0-9]+/g) || []);
  const impWords = (imp.toLowerCase().match(/[a-z0-9]+/g) || []).filter((w) => w.length > 2);
  const repeated = impWords.filter((w) => tWords.has(w)).length;
  if (impWords.length > 0 && repeated / impWords.length > 0.7) return t;
  return `${t.replace(/[.\s]+$/, "")} … ${imp}`;
}

// Match a dictated region to an existing finding's region so an abnormal finding
// reliably REPLACES the right normal default — tolerant of name differences
// (e.g. "Heart" ↔ "Heart and Vessels", "lung" ↔ "Lungs") that can arise with
// AI-created templates or the offline fallback.
function matchFindingByRegion(findings: Finding[], region: string): Finding | undefined {
  const r = region.toLowerCase().trim();
  if (!r) return undefined;
  // 1) exact
  let m = findings.find((f) => f.region.toLowerCase().trim() === r);
  if (m) return m;
  // 2) containment either direction (only against findings that have a region)
  m = findings.find((f) => {
    const fr = f.region.toLowerCase().trim();
    return !!fr && (fr.includes(r) || r.includes(fr));
  });
  if (m) return m;
  // 3) shared significant first word
  const first = r.split(/\s+/)[0];
  if (first.length > 3) {
    m = findings.find((f) => f.region.toLowerCase().includes(first));
    if (m) return m;
  }
  return undefined;
}

// Sections that conventionally sit at the top of a report (before findings)
// when the radiologist dictates them into existence.
const HEADER_SECTION_RE =
  /^(clinical history|history|indication|comparison|technique|examination|protocol|contrast)$/i;

// ---- Store -------------------------------------------------------------------

interface ReportState {
  templates: Template[];
  selectedTemplateId: string;
  clinicalInfo: string; // retained for backend (UI section removed)
  sections: ReportSection[];
  mode: DictationMode;
  settings: ReportSettings;
  structured: boolean;
  reportNonce: number;

  // report-level undo/redo — snapshots of `sections` taken before each finding /
  // section mutation (prose typing is handled by TipTap's own history)
  past: ReportSection[][];
  future: ReportSection[][];
  undoReport: () => void;
  redoReport: () => void;

  // selectors
  getTemplate: (id?: string) => Template | undefined;

  // template -> report
  loadTemplate: (id: string) => void;
  newReport: () => void;

  // sections
  setSectionName: (sectionId: string, name: string) => void;

  // prose
  setSectionHtml: (sectionId: string, html: string) => void;

  // findings
  setFindingHeading: (sectionId: string, findingId: string, value: string) => void;
  setFindingItemText: (
    sectionId: string,
    findingId: string,
    itemId: string,
    html: string
  ) => void;
  addFindingItem: (sectionId: string, findingId: string) => void;
  addFinding: (sectionId: string) => void;
  deleteFinding: (sectionId: string, findingId: string) => void;
  deleteFindingItem: (sectionId: string, findingId: string, itemId: string) => void;
  revertFinding: (sectionId: string, findingId: string) => void;
  reorderFindings: (sectionId: string, oldIndex: number, newIndex: number) => void;

  // subpoints (parameters rendered as sub-bullets)
  setSubpointText: (sectionId: string, findingId: string, subId: string, html: string) => void;
  addSubpoint: (sectionId: string, findingId: string) => void;
  deleteSubpoint: (sectionId: string, findingId: string, subId: string) => void;

  // §9a score + image (finding-scoped)
  setFindingScore: (
    sectionId: string,
    findingId: string,
    value: string,
    itemId?: string
  ) => void;
  attachFindingImage: (sectionId: string, findingId: string, dataUrl: string) => void;
  removeFindingImage: (sectionId: string, findingId: string, imageId: string) => void;

  // dictation
  insertStructured: (results: StructureResult[], opts?: { replace?: boolean }) => void;
  // whole-report AI impression (once, after all findings are dictated);
  // resolves true when the AI wrote it, false on local fallback
  regenerateImpression: () => Promise<boolean>;
  regenerateFindings: () => void;

  // settings / mode
  setMode: (m: DictationMode) => void;
  patchSettings: (p: Partial<ReportSettings>) => void;
  toggleStructured: () => void;

  // template CRUD (§11) — persisted to the backend; local state is optimistic
  // and survives offline (backend cache + seeds as fallback).
  addTemplate: (t: Template) => Promise<void>;
  duplicateTemplate: (id: string) => Promise<void>;
  removeTemplate: (id: string) => Promise<void>;
  importTemplate: (t: Template) => Promise<void>;
  hydrateTemplates: () => Promise<void>;
  hydrateSettings: () => void;
}

// ---- Immutable update helpers ------------------------------------------------
// Every finding/subpoint mutator walks the same path: find the section by id,
// then (usually) the finding by id, and return a new tree with just that node
// replaced. These two helpers capture that traversal once so each action only
// describes the actual change, keeping the updates consistent and immutable.

function updateSection(
  sections: ReportSection[],
  sectionId: string,
  fn: (sec: ReportSection) => ReportSection
): ReportSection[] {
  return sections.map((sec) => (sec.id === sectionId ? fn(sec) : sec));
}

function updateFinding(
  sections: ReportSection[],
  sectionId: string,
  findingId: string,
  fn: (f: Finding) => Finding
): ReportSection[] {
  return updateSection(sections, sectionId, (sec) =>
    sec.findings
      ? { ...sec, findings: sec.findings.map((f) => (f.id === findingId ? fn(f) : f)) }
      : sec
  );
}

// ---- Undo history ------------------------------------------------------------
// Mutating actions spread `...snap(s, key)` into their update to record the
// pre-change sections. Bursts with the same key (per-keystroke text commits)
// within the window coalesce into ONE snapshot so undo steps feel like Word's.
const HISTORY_LIMIT = 100;
const COALESCE_MS = 800;
let lastSnapKey = "";
let lastSnapAt = 0;

function resetSnapCoalescing() {
  lastSnapKey = "";
  lastSnapAt = 0;
}

function snap(
  s: { past: ReportSection[][]; sections: ReportSection[] },
  key: string
): { past?: ReportSection[][]; future?: ReportSection[][] } {
  const now = Date.now();
  if (key === lastSnapKey && now - lastSnapAt < COALESCE_MS) {
    lastSnapAt = now;
    return {};
  }
  lastSnapKey = key;
  lastSnapAt = now;
  return { past: [...s.past.slice(-(HISTORY_LIMIT - 1)), s.sections], future: [] };
}

export const useReportStore = create<ReportState>((set, get) => {
  const initialTemplate = SEED_TEMPLATES[0];
  return {
    templates: SEED_TEMPLATES,
    selectedTemplateId: initialTemplate.id,
    clinicalInfo: "",
    sections: buildSections(initialTemplate),
    mode: DEFAULT_SETTINGS.defaultMode,
    settings: DEFAULT_SETTINGS,
    structured: false,
    reportNonce: 0,
    past: [],
    future: [],

    undoReport: () =>
      set((s) => {
        const prev = s.past[s.past.length - 1];
        if (!prev) return {};
        resetSnapCoalescing();
        // Prose html is owned by TipTap's own history — keep the CURRENT prose
        // text and only restore findings/structure, then re-derive conclusions
        // against the restored findings.
        const curHtml = new Map(
          s.sections.filter((x) => x.kind === "prose").map((x) => [x.id, x.html])
        );
        const restored = prev.map((sec) =>
          sec.kind === "prose" && !sec.isConclusion && curHtml.has(sec.id)
            ? { ...sec, html: curHtml.get(sec.id) }
            : sec
        );
        return {
          sections: restored,
          past: s.past.slice(0, -1),
          future: [...s.future, s.sections],
        };
      }),

    redoReport: () =>
      set((s) => {
        const next = s.future[s.future.length - 1];
        if (!next) return {};
        resetSnapCoalescing();
        return {
          sections: next,
          future: s.future.slice(0, -1),
          past: [...s.past, s.sections],
        };
      }),

    getTemplate: (id) => {
      const tid = id || get().selectedTemplateId;
      return get().templates.find((t) => t.id === tid);
    },

    hydrateSettings: () => {
      const s = loadSettings();
      set({ settings: s, mode: s.defaultMode });
      // then overlay the server copy (cross-device) — best-effort
      usersApi
        .getSettings()
        .then(({ settings }) => {
          if (!settings) return;
          const merged = { ...get().settings, ...(settings as Partial<ReportSettings>) };
          normalizeMode(merged);
          saveSettings(merged);
          set({ settings: merged, mode: merged.defaultMode });
        })
        .catch(() => {});
    },

    hydrateTemplates: async () => {
      try {
        const list = await templatesApi.list();
        if (!list.length) return; // never blank the UI
        serverIds.clear();
        for (const t of list) serverIds.add(t.id);
        saveTemplateCache(list);
        set((s) => {
          // the current selection may be a seed id ("ct-chest") while server
          // templates use uuids — remap via slug so the open report stays
          // attached to its template (seeded section ids are identical)
          const match = list.find(
            (t) => t.id === s.selectedTemplateId || t.slug === s.selectedTemplateId
          );
          if (match) return { templates: list, selectedTemplateId: match.id };
          // selection no longer exists; keep an in-progress report untouched,
          // otherwise land on the first template
          if (s.reportNonce > 0 || s.structured) return { templates: list };
          const first = list[0];
          return {
            templates: list,
            selectedTemplateId: first.id,
            sections: buildSections(first),
          };
        });
      } catch {
        // backend unreachable → last good server copy, else the built-in seeds
        const cached = loadTemplateCache();
        if (cached?.length) {
          for (const t of cached) serverIds.add(t.id);
          set({ templates: cached });
        }
      }
    },

    loadTemplate: (id) => {
      const tpl = get().templates.find((t) => t.id === id);
      if (!tpl) return;
      set({
        selectedTemplateId: id,
        sections: buildSections(tpl),
        structured: false,
        past: [],
        future: [],
      });
    },

    newReport: () => {
      const tpl = get().getTemplate();
      if (!tpl) return;
      set((s) => ({
        sections: buildSections(tpl),
        clinicalInfo: "",
        structured: false,
        past: [],
        future: [],
        reportNonce: s.reportNonce + 1,
      }));
    },

    setSectionName: (sectionId, name) =>
      set((s) => ({
        ...snap(s, `secname:${sectionId}`),
        sections: updateSection(s.sections, sectionId, (sec) => ({ ...sec, name })),
      })),

    setSectionHtml: (sectionId, html) =>
      set((s) => ({
        sections: updateSection(s.sections, sectionId, (sec) =>
          sec.kind === "prose" ? { ...sec, html } : sec
        ),
      })),

    setFindingHeading: (sectionId, findingId, value) =>
      set((s) => ({
        ...snap(s, `fhead:${findingId}`),
        sections: updateFinding(s.sections, sectionId, findingId, (f) => ({
          ...f,
          region: value,
        })),
      })),

    setFindingItemText: (sectionId, findingId, itemId, html) =>
      set((s) => ({
        ...snap(s, `itext:${itemId}`),
        sections: updateFinding(s.sections, sectionId, findingId, (f) => ({
          ...f,
          items: f.items.map((it) => (it.id === itemId ? { ...it, text: html } : it)),
        })),
      })),

    addFindingItem: (sectionId, findingId) =>
      set((s) => ({
        ...snap(s, `additem:${findingId}`),
        sections: updateFinding(s.sections, sectionId, findingId, (f) => ({
          ...f,
          items: [...f.items, { id: uid("itm"), text: "" }],
        })),
      })),

    setSubpointText: (sectionId, findingId, subId, html) =>
      set((s) => ({
        ...snap(s, `sptext:${subId}`),
        sections: updateFinding(s.sections, sectionId, findingId, (f) => ({
          ...f,
          subpoints: (f.subpoints || []).map((sp) =>
            sp.id === subId ? { ...sp, text: html } : sp
          ),
        })),
      })),

    addSubpoint: (sectionId, findingId) =>
      set((s) => ({
        ...snap(s, `addsp:${findingId}`),
        sections: updateFinding(s.sections, sectionId, findingId, (f) => ({
          ...f,
          subpoints: [...(f.subpoints || []), { id: uid("sp"), text: "" }],
        })),
      })),

    deleteSubpoint: (sectionId, findingId, subId) =>
      set((s) => ({
        ...snap(s, `delsp:${subId}`),
        sections: updateFinding(s.sections, sectionId, findingId, (f) => ({
          ...f,
          subpoints: (f.subpoints || []).filter((sp) => sp.id !== subId),
        })),
      })),

    // Append a blank finding row to the section (the "+ Add finding" button at
    // the section's end). Starts empty — the radiologist types the organ/text.
    addFinding: (sectionId) =>
      set((s) => ({
        ...snap(s, `addfnd:${sectionId}`),
        sections: updateSection(s.sections, sectionId, (sec) =>
          sec.kind === "findings"
            ? {
                ...sec,
                findings: [
                  ...(sec.findings || []),
                  {
                    id: uid("fnd"),
                    region: "",
                    items: [{ id: uid("itm"), text: "" }],
                    normalText: "",
                    abnormal: false,
                  },
                ],
              }
            : sec
        ),
      })),

    deleteFinding: (sectionId, findingId) =>
      set((s) => ({
        ...snap(s, `delfnd:${findingId}`),
        sections: updateSection(s.sections, sectionId, (sec) =>
          sec.findings
            ? { ...sec, findings: sec.findings.filter((f) => f.id !== findingId) }
            : sec
        ),
      })),

    deleteFindingItem: (sectionId, findingId, itemId) =>
      set((s) => ({
        ...snap(s, `delitem:${itemId}`),
        sections: updateFinding(s.sections, sectionId, findingId, (f) =>
          f.items.length <= 1
            ? f
            : { ...f, items: f.items.filter((it) => it.id !== itemId) }
        ),
      })),

    revertFinding: (sectionId, findingId) =>
      set((s) => ({
        ...snap(s, `revert:${findingId}`),
        sections: updateFinding(s.sections, sectionId, findingId, (f) => ({
          ...f,
          abnormal: false,
          score: undefined,
          items: [{ id: uid("itm"), text: f.normalText }],
        })),
      })),

    reorderFindings: (sectionId, oldIndex, newIndex) =>
      set((s) => ({
        ...snap(s, `reorder:${sectionId}`),
        sections: updateSection(s.sections, sectionId, (sec) => {
          if (!sec.findings) return sec;
          const arr = [...sec.findings];
          const [moved] = arr.splice(oldIndex, 1);
          arr.splice(newIndex, 0, moved);
          return { ...sec, findings: arr };
        }),
      })),

    setFindingScore: (sectionId, findingId, value, itemId) =>
      set((s) => ({
        ...snap(s, `score:${findingId}`),
        sections: updateFinding(s.sections, sectionId, findingId, (f) =>
          itemId
            ? {
                ...f,
                items: f.items.map((it) =>
                  it.id === itemId ? { ...it, score: value || undefined } : it
                ),
              }
            : { ...f, score: value || undefined }
        ),
      })),

    attachFindingImage: (sectionId, findingId, dataUrl) =>
      set((s) => ({
        ...snap(s, `img:${findingId}`),
        sections: updateFinding(s.sections, sectionId, findingId, (f) => ({
          ...f,
          images: [...(f.images || []), { id: uid("img"), src: dataUrl }],
        })),
      })),

    removeFindingImage: (sectionId, findingId, imageId) =>
      set((s) => ({
        ...snap(s, `delimg:${imageId}`),
        sections: updateFinding(s.sections, sectionId, findingId, (f) => ({
          ...f,
          images: (f.images || []).filter((im) => im.id !== imageId),
        })),
      })),

    insertStructured: (results, opts = {}) =>
      set((s) => {
        const history = snap(s, `dictation`);
        const replace = !!opts.replace;
        const tpl = get().getTemplate();
        let sections: ReportSection[] = s.sections.map((sec) => ({
          ...sec,
          findings: sec.findings
            ? sec.findings.map((f) => ({
                ...f,
                items: f.items.map((i) => ({ ...i })),
                subpoints: f.subpoints ? f.subpoints.map((sp) => ({ ...sp })) : f.subpoints,
              }))
            : sec.findings,
        }));

        // `replace` mode (for re-structuring a whole accumulated transcript)
        // resets findings sections to their template normals before applying the
        // full result set, keeping it idempotent (no duplicates) and yielding one
        // updated paragraph per finding. Live & push-to-talk use append mode.
        if (replace) {
          sections = sections.map((sec) => {
            if (sec.kind !== "findings") return sec;
            const tsec = tpl?.sections.find((t) => t.id === sec.id);
            return { ...sec, findings: (tsec?.findings || []).map(buildFinding) };
          });
        }

        // ---- voice-created sections: the radiologist explicitly dictated a
        //      section heading that is not in the template ("Comparison: …",
        //      "Clinical history: …") → create that prose section. Header-type
        //      sections slot in before the first findings section; anything
        //      else goes before the conclusion (or at the end). ----
        for (const r of results) {
          if (r.kind !== "prose" || !r.newSection || !r.text.trim()) continue;
          const name = (r.sectionName || "").trim();
          if (!name) continue;
          const existing = sections.find(
            (x) => x.name.toLowerCase() === name.toLowerCase()
          );
          if (existing) {
            r.sectionId = existing.id; // a previous take already created it
            continue;
          }
          const sec: ReportSection = { id: uid("sec"), name, kind: "prose", html: "" };
          let at = sections.length;
          if (HEADER_SECTION_RE.test(name)) {
            const f = sections.findIndex((x) => x.kind === "findings");
            if (f >= 0) at = f;
          } else {
            const c = sections.findIndex((x) => x.kind === "prose" && x.isConclusion);
            if (c >= 0) at = c;
          }
          sections.splice(at, 0, sec);
          r.sectionId = sec.id;
        }

        const proseSections = sections.filter((x) => x.kind === "prose");
        const findingsSections = sections.filter((x) => x.kind === "findings");

        const resolveFindings = (r: StructureResult) =>
          findingsSections.find((x) => x.id === r.sectionId) ||
          findingsSections.find(
            (x) => x.name.toLowerCase() === (r.sectionName || "").toLowerCase()
          ) ||
          findingsSections[0];

        // ---- prose: consolidate per target section into one paragraph ----
        const proseGroups = new Map<string, { target: ReportSection; texts: string[] }>();
        for (const r of results) {
          if (r.kind !== "prose" || !r.text.trim()) continue;
          const target =
            proseSections.find((x) => x.id === r.sectionId) ||
            proseSections.find(
              (x) => x.name.toLowerCase() === (r.sectionName || "").toLowerCase()
            ) ||
            proseSections.find((x) => !x.isConclusion);
          if (!target) continue;
          const g = proseGroups.get(target.id) || { target, texts: [] };
          g.texts.push(r.text.trim());
          proseGroups.set(target.id, g);
        }
        for (const { target, texts } of proseGroups.values()) {
          const para = `<p>${escapeHtml(texts.join(" "))}</p>`;
          const tplDefault =
            tpl?.sections.find((ts) => ts.id === target.id)?.defaultProse || "";
          const isPristine =
            !target.html || target.html === tplDefault || target.html === "<p></p>";
          target.html = replace || isPristine ? para : `${target.html}${para}`;
        }

        // ---- findings: the model targets an existing finding (bullet) by its
        //      findingId to UPDATE it, or returns findingId:"" to create a NEW
        //      bullet in the correct section/region (§ user request). ----
        // When the report has no separate conclusion section, findings sections
        // carry their own conclusion → fold each result's impression into the
        // bullet text and don't store a separate impression line.
        const combined = !hasConclusionSection(sections);
        const makeItem = (r: StructureResult): FindingItem => ({
          id: uid("itm"),
          text: escapeHtml(combined ? withConclusion(r.text, r.impression) : r.text.trim()),
          impression: combined ? undefined : r.impression || undefined,
        });

        for (const r of results) {
          if (r.kind !== "findings" || !r.text.trim()) continue;

          // 0) UPDATE an existing SUBPOINT (parameter) by id, in place. The model
          //    targets a listed parameter when the dictation states its value
          //    (e.g. "ejection fraction 55%"); search every findings section.
          if (r.subpointId) {
            let done = false;
            for (const sec of findingsSections) {
              for (const f of sec.findings!) {
                const sp = (f.subpoints || []).find((x) => x.id === r.subpointId);
                if (sp) {
                  sp.text = escapeHtml(r.text.trim());
                  done = true;
                  break;
                }
              }
              if (done) break;
            }
            if (done) continue;
          }

          const target = resolveFindings(r);
          if (!target || !target.findings) continue;

          // 1) UPDATE an existing finding by id (search every findings section —
          //    the id is unique). The model returns the COMPLETE updated text.
          if (r.findingId) {
            let updated = false;
            for (const sec of findingsSections) {
              const f = sec.findings!.find((ff) => ff.items.some((i) => i.id === r.findingId));
              if (!f) continue;
              const it = f.items.find((i) => i.id === r.findingId)!;
              it.text = escapeHtml(combined ? withConclusion(r.text, r.impression) : r.text.trim());
              it.impression = combined ? undefined : r.impression || undefined;
              if (r.abnormal) f.abnormal = true;
              else if (f.items.length === 1) {
                f.abnormal = false;
                f.normalText = r.text.trim();
              }
              updated = true;
              break;
            }
            if (updated) continue;
          }

          // 2) NEW finding → place it in the matching region, else create one.
          const region = r.region ? matchFindingByRegion(target.findings, r.region) : undefined;
          if (region) {
            const onlyNormal = region.items.length === 1 && !region.abnormal;
            if (onlyNormal) {
              // replace the region's lone normal default
              region.items = [makeItem(r)];
              region.abnormal = r.abnormal;
              if (!r.abnormal) region.normalText = r.text.trim();
            } else {
              // region already has dictated findings → add a new bullet
              region.items.push(makeItem(r));
              if (r.abnormal) region.abnormal = true;
            }
          } else {
            target.findings.push({
              id: uid("fnd"),
              region: target.grouped ? r.region || "" : "",
              normalText: r.text.trim(),
              abnormal: r.abnormal,
              items: [makeItem(r)],
              images: [],
            });
          }
        }

        // NOTE: the impression/conclusion section is intentionally NOT rebuilt
        // here — it is generated once from the whole report when the
        // radiologist finishes dictating (regenerateImpression), and a
        // dictated "Impression: …" routed above must not be overwritten.
        return { ...history, sections, structured: true };
      }),

    // Generate the impression ONCE from the WHOLE report — standards-based and
    // concise (backend /ai/impression). Called when the radiologist finishes
    // dictating findings, never per dictation take. Falls back to the local
    // per-finding derivation when the AI is unreachable.
    regenerateImpression: async () => {
      const st = get();
      if (!st.sections.some((x) => x.kind === "prose" && x.isConclusion)) return false;
      let html: string | null = null;
      try {
        const lines = await aiApi.impression(reportPlainText(st.sections, st.clinicalInfo));
        if (lines.length) {
          const hasAbnormal = st.sections.some(
            (x) => x.kind === "findings" && (x.findings || []).some((f) => f.abnormal)
          );
          // a lone normal statement stays a plain paragraph; conclusions are
          // bulleted with the same literal glyph as the findings section
          const glyph = impressionGlyph();
          html =
            lines.length === 1 && !hasAbnormal
              ? `<p>${escapeHtml(lines[0])}</p>`
              : lines.map((l) => `<p>${glyph} ${escapeHtml(l)}</p>`).join("");
        }
      } catch {
        /* offline / AI down → local fallback below */
      }
      set((s) => ({
        sections: html
          ? s.sections.map((sec) =>
              sec.kind === "prose" && sec.isConclusion ? { ...sec, html } : sec
            )
          : reDeriveConclusions(s.sections),
      }));
      return html !== null;
    },

    regenerateFindings: () => {
      const tpl = get().getTemplate();
      if (!tpl) return;
      set((s) => ({
        sections: s.sections.map((sec) => {
          if (sec.kind !== "findings") return sec;
          const tsec = tpl.sections.find((t) => t.id === sec.id);
          return tsec ? { ...sec, findings: (tsec.findings || []).map(buildFinding) } : sec;
        }),
      }));
    },

    setMode: (m) => set({ mode: m }),

    patchSettings: (p) =>
      set((s) => {
        const next = { ...s.settings, ...p };
        saveSettings(next);
        pushSettingsToServer(next);
        return { settings: next };
      }),

    toggleStructured: () => set((s) => ({ structured: !s.structured })),

    addTemplate: async (t) => {
      set((s) => ({ templates: [...s.templates, t] }));
      await persistTemplate(t, set, get);
    },

    duplicateTemplate: async (id) => {
      const src = get().templates.find((t) => t.id === id);
      if (!src) return;
      const copy: Template = {
        ...src,
        id: `${src.id}-copy-${uid("t")}`,
        name: `${src.name} (copy)`,
        updatedAt: new Date().toISOString(),
        global: false,
        slug: undefined,
        sections: src.sections.map((sec) => ({ ...sec })),
      };
      set((s) => ({ templates: [...s.templates, copy] }));
      await persistTemplate(copy, set, get);
    },

    removeTemplate: async (id) => {
      set((s) => ({ templates: s.templates.filter((t) => t.id !== id) }));
      if (serverIds.has(id)) {
        try {
          await templatesApi.remove(id);
          serverIds.delete(id);
        } catch {
          /* offline / forbidden — local removal stands for this session */
        }
      }
      saveTemplateCache(get().templates);
    },

    importTemplate: async (t) => {
      set((s) => {
        const exists = s.templates.some((x) => x.id === t.id);
        const templates = exists
          ? s.templates.map((x) => (x.id === t.id ? t : x))
          : [...s.templates, t];
        const isCurrent = s.selectedTemplateId === t.id;
        return {
          templates,
          ...(isCurrent
            ? { sections: buildSections(t), selectedTemplateId: t.id }
            : {}),
        };
      });
      await persistTemplate(t, set, get);
    },
  };
});

// Persist a template to the backend and reconcile the local copy with the
// server's canonical version (uuid ids, server section ids). Offline failures
// are silent — the local copy keeps working and the cache holds it.
async function persistTemplate(
  t: Template,
  set: (fn: (s: ReportState) => Partial<ReportState>) => void,
  get: () => ReportState
) {
  try {
    // a global starter template edited by a non-admin becomes a personal copy
    const asUpdate = serverIds.has(t.id) && (!t.global || isAdmin());
    const saved = asUpdate
      ? await templatesApi.update(t.id, t)
      : await templatesApi.create(t);
    serverIds.add(saved.id);
    set((s) => {
      const templates = s.templates.map((x) => (x.id === t.id ? saved : x));
      const wasCurrent = s.selectedTemplateId === t.id;
      return {
        templates,
        ...(wasCurrent ? { selectedTemplateId: saved.id } : {}),
      };
    });
  } catch {
    /* offline or rejected — keep the optimistic local copy */
  }
  saveTemplateCache(get().templates);
}

// Helper used by TemplateUpload to turn parsed sections into a Template
export function makeTemplate(
  name: string,
  modality: string,
  bodyPart: string,
  sections: TemplateSection[]
): Template {
  return {
    id: `${slug(name) || "template"}-${uid("t")}`,
    name,
    modality,
    bodyPart,
    sections,
    updatedAt: new Date().toISOString(),
  };
}
