"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  Pencil,
  Trash2,
  Copy,
  ArrowRight,
  Globe,
  Search,
  Star,
  ArrowUpDown,
  MoreHorizontal,
  Brain,
  Bone,
  Activity,
  ScanLine,
  HeartPulse,
  Zap,
  LayoutTemplate,
  type LucideIcon,
} from "lucide-react";
import TemplateUpload from "@/components/templates/TemplateUpload";
import { useReportStore } from "@/store/reportStore";
import { useAuthStore } from "@/store/authStore";
import { useUiStore } from "@/store/uiStore";
import { timeAgo } from "@/lib/utils";
import { cn } from "@/lib/utils";
import type { Template } from "@/types";
import PageContainer from "@/components/layout/PageContainer";

// ---- modality identity (colored icon badge) --------------------------------
function modalityColor(m: string): string {
  const key = m.toUpperCase();
  const explicit: Record<string, string> = {
    CT: "#3b82f6",
    MRI: "#8b5cf6",
    MR: "#8b5cf6",
    US: "#10b981",
    PET: "#f97316",
    "PET/CT": "#f97316",
    MG: "#ec4899",
    NM: "#14b8a6",
    DEXA: "#6366f1",
    XR: "#0ea5e9",
    "X-RAY": "#0ea5e9",
    FLUOROSCOPY: "#84cc16",
  };
  if (explicit[key]) return explicit[key];
  const palette = ["#3b82f6", "#8b5cf6", "#10b981", "#f97316", "#ec4899", "#14b8a6", "#6366f1", "#0ea5e9", "#84cc16", "#f59e0b"];
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return palette[h % palette.length];
}

function modalityIcon(m: string): LucideIcon {
  const s = m.toLowerCase();
  if (s.includes("mr")) return Brain;
  if (s.includes("us") || s.includes("ultra") || s.includes("doppler")) return Activity;
  if (s.includes("mg") || s.includes("mammo")) return HeartPulse;
  if (s.includes("dexa") || s.includes("bone")) return Bone;
  if (s.includes("fluoro")) return Zap;
  if (s.includes("ct") || s.includes("pet") || s.includes("x")) return ScanLine;
  return LayoutTemplate;
}

// ---- section-name tag tints (decorative, theme-independent) -----------------
const TAG_TINTS = [
  { bg: "rgba(46,158,111,.12)", fg: "#2E9E6F" },
  { bg: "rgba(100,116,139,.14)", fg: "#64748b" },
  { bg: "rgba(139,92,246,.12)", fg: "#8b5cf6" },
  { bg: "rgba(234,88,12,.12)", fg: "#ea580c" },
];

// ---- counts ----------------------------------------------------------------
function countFindings(t: Template): number {
  return t.sections
    .filter((s) => s.kind === "findings")
    .reduce((n, s) => n + (s.findings?.length || 0), 0);
}
function countImpressions(t: Template): number {
  return t.sections.filter(
    (s) => s.isConclusion || /impression|conclusion|opinion/i.test(s.name)
  ).length;
}

const FAV_KEY = "radscribe-fav-templates";
function loadFavs(): string[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(window.localStorage.getItem(FAV_KEY) || "[]");
  } catch {
    return [];
  }
}

// ---- per-card overflow menu (Edit / Duplicate / Delete) --------------------
function MoreMenu({
  onEdit,
  onDuplicate,
  onDelete,
  canDelete,
}: {
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  canDelete: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const item = "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] transition hover:bg-[var(--hover)]";
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="More actions"
        className="grid h-8 w-8 place-items-center rounded-lg transition hover:bg-[var(--hover)]"
        style={{ color: "var(--text-muted)" }}
      >
        <MoreHorizontal size={16} />
      </button>
      {open && (
        <div
          role="menu"
          className="animate-in absolute bottom-full right-0 z-20 mb-1 w-40 rounded-xl p-1.5"
          style={{ background: "var(--panel)", boxShadow: "var(--shadow-pop)" }}
        >
          <button type="button" className={item} style={{ color: "var(--text)" }} onClick={() => { setOpen(false); onEdit(); }}>
            <Pencil size={14} /> Edit
          </button>
          <button type="button" className={item} style={{ color: "var(--text)" }} onClick={() => { setOpen(false); onDuplicate(); }}>
            <Copy size={14} /> Duplicate
          </button>
          {canDelete && (
            <button type="button" className={item} style={{ color: "var(--abnormal)" }} onClick={() => { setOpen(false); onDelete(); }}>
              <Trash2 size={14} /> Delete
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function TemplatesPage() {
  const router = useRouter();
  const templates = useReportStore((s) => s.templates);
  const selectedId = useReportStore((s) => s.selectedTemplateId);
  const removeTemplate = useReportStore((s) => s.removeTemplate);
  const duplicateTemplate = useReportStore((s) => s.duplicateTemplate);
  const loadTemplate = useReportStore((s) => s.loadTemplate);
  const hydrateTemplates = useReportStore((s) => s.hydrateTemplates);
  const isAdmin = useAuthStore((s) => s.user?.role === "ADMIN");
  const user = useAuthStore((s) => s.user);
  const notify = useUiStore((s) => s.notify);

  useEffect(() => {
    void hydrateTemplates();
  }, [hydrateTemplates]);

  const [editing, setEditing] = useState<Template | null>(null);
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState("");
  const [modality, setModality] = useState("all");
  const [bodyPart, setBodyPart] = useState("all");
  const [sort, setSort] = useState<"newest" | "oldest" | "name">("newest");
  const [favs, setFavs] = useState<string[]>([]);

  useEffect(() => setFavs(loadFavs()), []);
  const toggleFav = (id: string) =>
    setFavs((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      window.localStorage.setItem(FAV_KEY, JSON.stringify(next));
      return next;
    });

  const modalities = Array.from(new Set(templates.map((t) => t.modality))).sort();
  const bodyParts = Array.from(new Set(templates.map((t) => t.bodyPart))).sort();

  const q = query.trim().toLowerCase();
  const filtered = templates
    .filter((t) => {
      if (modality !== "all" && t.modality !== modality) return false;
      if (bodyPart !== "all" && t.bodyPart !== bodyPart) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.modality.toLowerCase().includes(q) ||
        t.bodyPart.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      // favorites always float to the top, then the chosen sort
      const fa = favs.includes(a.id) ? 1 : 0;
      const fb = favs.includes(b.id) ? 1 : 0;
      if (fa !== fb) return fb - fa;
      if (sort === "name") return a.name.localeCompare(b.name);
      const ta = a.updatedAt ? Date.parse(a.updatedAt) : 0;
      const tb = b.updatedAt ? Date.parse(b.updatedAt) : 0;
      return sort === "oldest" ? ta - tb : tb - ta;
    });

  const onLoad = (t: Template) => {
    loadTemplate(t.id);
    notify(`Loaded “${t.name}”`);
    router.push("/");
  };

  const onDelete = (t: Template) => {
    const loaded = t.id === selectedId;
    const msg = loaded
      ? `“${t.name}” is loaded in the active report. Delete anyway?`
      : `Delete “${t.name}”?`;
    if (window.confirm(msg)) {
      void removeTemplate(t.id);
      notify("Template deleted");
    }
  };

  const selectCls = "h-9 rounded-xl px-3 text-[12.5px] font-medium outline-none cursor-pointer";
  const count = q || modality !== "all" || bodyPart !== "all" ? `${filtered.length} of ${templates.length}` : `${templates.length}`;

  return (
    <PageContainer>
      <div className="flex h-screen flex-col">
        {/* ---- static header ---- */}
        <div className="shrink-0 border-b pb-4" style={{ borderColor: "var(--ring)" }}>
          <div className="mx-auto max-w-6xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h1 className="text-[22px] font-semibold tracking-tight" style={{ color: "var(--text)" }}>Templates</h1>
                <p className="mt-0.5 text-[13px]" style={{ color: "var(--text-muted)" }}>
                  Your reporting templates drive the report&apos;s sections, names, and layout.
                </p>
              </div>
              <button
                onClick={() => setCreating(true)}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-4 text-[13px] font-medium text-white"
                style={{ background: "var(--accent)" }}
              >
                <Plus size={16} /> New template
              </button>
            </div>

            {/* toolbar: count + search + filters */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="mr-1 text-[12px] font-medium" style={{ color: "var(--text-subtle)" }}>
                {count} template{templates.length === 1 && !q ? "" : "s"}
              </span>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <div className="flex h-9 w-52 items-center gap-2 rounded-xl px-3" style={{ background: "var(--panel)", boxShadow: "var(--shadow-float)" }}>
                  <Search size={14} style={{ color: "var(--text-subtle)" }} />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search templates…"
                    className="flex-1 bg-transparent text-[12.5px] outline-none"
                    style={{ color: "var(--text)" }}
                  />
                </div>
                <select value={modality} onChange={(e) => setModality(e.target.value)} className={selectCls} style={{ background: "var(--panel)", color: "var(--text)", boxShadow: "var(--shadow-float)" }}>
                  <option value="all">All Modalities</option>
                  {modalities.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
                <select value={bodyPart} onChange={(e) => setBodyPart(e.target.value)} className={selectCls} style={{ background: "var(--panel)", color: "var(--text)", boxShadow: "var(--shadow-float)" }}>
                  <option value="all">All Body Parts</option>
                  {bodyParts.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
                <div className="flex h-9 items-center gap-1.5 rounded-xl pl-2.5 pr-1" style={{ background: "var(--panel)", boxShadow: "var(--shadow-float)" }}>
                  <ArrowUpDown size={13} style={{ color: "var(--text-subtle)" }} />
                  <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="h-9 bg-transparent pr-1 text-[12.5px] font-medium outline-none cursor-pointer" style={{ color: "var(--text)" }}>
                    <option value="newest">Sort: Newest</option>
                    <option value="oldest">Sort: Oldest</option>
                    <option value="name">Sort: Name</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ---- scrolling card grid ---- */}
        <div className="flex-1 overflow-auto py-6">
          <div className="mx-auto max-w-6xl">
            {filtered.length === 0 ? (
              <div className="rounded-2xl py-16 text-center text-[13px]" style={{ color: "var(--text-subtle)" }}>
                {q || modality !== "all" || bodyPart !== "all" ? "No templates match your filters" : "No templates yet"}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {filtered.map((t) => {
                  const Icon = modalityIcon(t.modality);
                  const color = modalityColor(t.modality);
                  const fav = favs.includes(t.id);
                  const author = t.global ? "RadScribe Team" : user?.name || "You";
                  // return (
                  //   // <div
                  //   //   key={t.id}
                  //   //   className="flex flex-col rounded-2xl border p-4 transition hover:-translate-y-0.5"
                  //   //   style={{ background: "var(--panel)", borderColor: "var(--ring)", boxShadow: "var(--shadow-card)" }}
                  //   // >
                  //   //   {/* top row: icon + badge + star */}
                  //   //   <div className="flex items-center gap-2">
                  //   //     <span className="grid h-9 w-9 place-items-center rounded-xl" style={{ background: `${color}1f`, color }}>
                  //   //       <Icon size={17} />
                  //   //     </span>
                  //   //     <span
                  //   //       className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                  //   //       style={
                  //   //         t.global
                  //   //           ? { background: "var(--accent-soft)", color: "var(--accent)" }
                  //   //           : { background: "var(--canvas)", color: "var(--text-muted)" }
                  //   //       }
                  //   //     >
                  //   //       <Globe size={10} /> {t.global ? "Starter" : "Custom"}
                  //   //     </span>
                  //   //     <button
                  //   //       type="button"
                  //   //       onClick={() => toggleFav(t.id)}
                  //   //       aria-label={fav ? "Unfavorite" : "Favorite"}
                  //   //       className="ml-auto grid h-7 w-7 place-items-center rounded-lg transition hover:bg-[var(--hover)]"
                  //   //       style={{ color: fav ? "#f5b301" : "var(--text-subtle)" }}
                  //   //     >
                  //   //       <Star size={16} fill={fav ? "#f5b301" : "none"} />
                  //   //     </button>
                  //   //   </div>

                  //   //   {/* name + body part */}
                  //   //   <h3 className="mt-3 text-[15px] font-semibold" style={{ color: "var(--text)" }}>{t.name}</h3>
                  //   //   <p className="mt-0.5 text-[12px]" style={{ color: "var(--text-muted)" }}>{t.bodyPart}</p>

                  //   //   {/* stats */}
                  //   //   <p className="mt-2 text-[11.5px]" style={{ color: "var(--text-subtle)" }}>
                  //   //     {t.sections.length} Sections · {countFindings(t)} Findings · {countImpressions(t)} Impression{countImpressions(t) === 1 ? "" : "s"}
                  //   //   </p>

                  //   //   {/* footer */}
                  //   //   <div className="mt-4 flex items-center gap-2 border-t pt-3" style={{ borderColor: "var(--ring)" }}>
                  //   //     <span className="min-w-0 flex-1 truncate text-[11px]" style={{ color: "var(--text-subtle)" }}>
                  //   //       Updated {timeAgo(t.updatedAt)} · {author}
                  //   //     </span>
                  //   //     {t.id === selectedId && (
                  //   //       <span className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}>
                  //   //         Loaded
                  //   //       </span>
                  //   //     )}
                  //   //     <button
                  //   //       onClick={() => onLoad(t)}
                  //   //       className={cn("inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[12px] font-semibold text-white transition")}
                  //   //       style={{ background: "var(--accent)" }}
                  //   //     >
                  //   //       Load <ArrowRight size={13} />
                  //   //     </button>
                  //   //     <MoreMenu
                  //   //       onEdit={() => setEditing(t)}
                  //   //       onDuplicate={() => void duplicateTemplate(t.id)}
                  //   //       onDelete={() => onDelete(t)}
                  //   //       canDelete={!t.global || isAdmin}
                  //   //     />
                  //   //   </div>
                  //   // </div>
                  // );
                  return (
                    <div
  key={t.id}
  className="group rounded-xl border bg-white p-5 transition-all duration-200 hover:border-neutral-300 hover:shadow-sm"
  style={{
    borderColor: "var(--ring)",
  }}
>
  {/* Header */}
  <div className="flex items-start justify-between">
    <div className="flex items-start gap-3">
      <div
        className="flex h-10 w-10 items-center justify-center rounded-lg border"
        style={{ borderColor: "var(--ring)" }}
      >
        <Icon size={18} style={{ color: "var(--text-muted)" }} />
      </div>

      <div>
        <h3
          className="text-[15px] font-semibold leading-5"
          style={{ color: "var(--text)" }}
        >
          {t.name}
        </h3>

        <p
          className="mt-1 text-xs"
          style={{ color: "var(--text-muted)" }}
        >
          {t.modality} • {t.bodyPart}
        </p>
      </div>
    </div>

    <button
      onClick={() => toggleFav(t.id)}
      className="rounded-md p-1.5 hover:bg-neutral-100"
    >
      <Star
        size={15}
        fill={fav ? "currentColor" : "none"}
        className={fav ? "text-amber-500" : "text-neutral-400"}
      />
    </button>
  </div>

  {/* Statistics */}
  <div
    className="mt-5 flex gap-6 text-xs"
    style={{ color: "var(--text-muted)" }}
  >
    {/* Tags */}
<div className="mt-5 flex flex-wrap gap-2">
  <span
    className="rounded-full px-3 py-1 text-xs font-medium"
    style={{
      background: "#ECE6DB",
      color: "#5F574B",
    }}
  >
    {t.sections.length} Sections
  </span>

  <span
    className="rounded-full px-3 py-1 text-xs font-medium"
    style={{
      background: "#ECE6DB",
      color: "#5F574B",
    }}
  >
    {countFindings(t)} Findings
  </span>

  <span
    className="rounded-full px-3 py-1 text-xs font-medium"
    style={{
      background: "#ECE6DB",
      color: "#5F574B",
    }}
  >
    {countImpressions(t)} Impression
  </span>
</div>
  </div>

  {/* Footer */}
  <div
    className="mt-5 flex items-center justify-between border-t pt-4"
    style={{ borderColor: "var(--ring)" }}
  >
    <span
      className="text-xs"
      style={{ color: "var(--text-muted)" }}
    >
      {timeAgo(t.updatedAt)}
    </span>

    <div className="flex items-center gap-2">
      {t.id === selectedId && (
        <span
          className="rounded-md border px-2 py-1 text-[11px]"
          style={{
            borderColor: "var(--ring)",
            color: "var(--text-muted)",
          }}
        >
          Loaded
        </span>
      )}

      <button
        onClick={() => onLoad(t)}
        className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-neutral-50"
        style={{
          borderColor: "var(--ring)",
          color: "var(--text)",
        }}
      >
        Open
        <ArrowRight size={14} />
      </button>

      <MoreMenu
        onEdit={() => setEditing(t)}
        onDuplicate={() => void duplicateTemplate(t.id)}
        onDelete={() => onDelete(t)}
        canDelete={!t.global || isAdmin}
      />
    </div>
  </div>
</div>

      )
                })}
              </div>
            )}
          </div>
        </div>

        {(creating || editing) && (
          <TemplateUpload
            initial={editing}
            onClose={() => {
              setCreating(false);
              setEditing(null);
            }}
          />
        )}
      </div>
    </PageContainer>
  );
}
