"use client";

import { useEffect, useRef, useState } from "react";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Plus, Trash2, X, ChevronUp, ChevronDown } from "lucide-react";
import { uid, htmlToText, escapeHtml } from "@/lib/utils";
import { listMarker, LIST_STYLES, type ListStyle } from "@/lib/bullets";
import type { TemplateSection, TemplateFindingSeed, SectionKind } from "@/types";

// ============================================================
// TemplateDocEditor — the analyzed template shown as ONE continuous Word-style
// document (no per-section cards): bold inline headings, inline-editable prose /
// findings, drag-and-drop reorder of sections + findings, and per-section bullet/
// numbering style. Works on a local "working" model that carries stable keys for
// drag-and-drop, and pushes a serialized TemplateSection[] up via onChange.
// ============================================================

interface WChild {
  key: string;
  region: string;
  normalText: string;
}
interface WFinding {
  key: string;
  region: string;
  normalText: string;
  children: WChild[];
}
interface WSection {
  id: string;
  name: string;
  kind: SectionKind;
  grouped: boolean;
  defaultProse?: string;
  isConclusion?: boolean;
  normalImpression?: string;
  bulletStyle?: ListStyle;
  findings: WFinding[];
}

// ---- working <-> template conversion ----------------------------------------

// Flatten one seed's descendants into editable sub-rows WITHOUT losing content:
// each nested finding stays its own row (deeper levels keep their path in the
// label, "Upper lobe · Apex"), and each parameter line ("EF: __%") becomes its
// own row right under its parent instead of being mashed into the text.
function childRows(seed: TemplateFindingSeed, prefix = ""): WChild[] {
  const label = [prefix, seed.region].filter(Boolean).join(" · ");
  const rows: WChild[] = [];
  if (seed.normalText || label) {
    rows.push({ key: uid("tc"), region: label, normalText: seed.normalText || "" });
  }
  for (const sp of seed.subpoints || []) {
    if (sp.trim()) rows.push({ key: uid("tc"), region: "", normalText: sp.trim() });
  }
  for (const c of seed.children || []) rows.push(...childRows(c, label));
  return rows;
}

function toWorking(sections: TemplateSection[]): WSection[] {
  return sections.map((s) => ({
    id: s.id,
    name: s.name,
    kind: s.kind,
    grouped: !!s.grouped,
    defaultProse: s.defaultProse,
    isConclusion: s.isConclusion,
    normalImpression: s.normalImpression,
    bulletStyle: s.bulletStyle,
    findings: (s.findings || []).map((f) => ({
      key: uid("tf"),
      region: f.region || "",
      normalText: f.normalText || "",
      children: [
        ...(f.subpoints || [])
          .filter((sp) => sp.trim())
          .map((sp) => ({ key: uid("tc"), region: "", normalText: sp.trim() })),
        ...(f.children || []).flatMap((c) => childRows(c)),
      ],
    })),
  }));
}

function toTemplate(secs: WSection[]): TemplateSection[] {
  return secs.map((s) => {
    if (s.kind === "findings") {
      return {
        id: s.id,
        name: s.name,
        kind: "findings",
        grouped: s.grouped,
        bulletStyle: s.bulletStyle,
        findings: s.findings.map((f) => ({
          region: f.region,
          normalText: f.normalText,
          children: f.children.length
            ? f.children.map((c) => ({ region: c.region, normalText: c.normalText }))
            : undefined,
        })),
      };
    }
    return {
      id: s.id,
      name: s.name,
      kind: "prose",
      grouped: false,
      defaultProse: s.defaultProse || "<p></p>",
      isConclusion: s.isConclusion,
      normalImpression: s.normalImpression,
    };
  });
}

// ---- inline-editable text (plaintext contentEditable) -----------------------

function Inline({
  value,
  onCommit,
  placeholder,
  className,
  style,
}: {
  value: string;
  onCommit: (v: string) => void;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  // value only changes from outside on (re)load — onCommit fires on blur, so this
  // won't fight typing.
  useEffect(() => {
    if (ref.current && ref.current.innerText !== value) ref.current.innerText = value || "";
  }, [value]);
  return (
    <span
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      data-empty={value ? "false" : "true"}
      data-placeholder={placeholder}
      className={className}
      style={{ outline: "none", ...style }}
      onBlur={(e) => onCommit(e.currentTarget.innerText.trim())}
    />
  );
}

// ---- a single findings row (drag-sortable) ----------------------------------

function FindingRow({
  sec,
  f,
  index,
  onPatch,
  onRemove,
  onAddChild,
  onChildPatch,
  onChildRemove,
  onChildMove,
}: {
  sec: WSection;
  f: WFinding;
  index: number;
  onPatch: (patch: Partial<WFinding>) => void;
  onRemove: () => void;
  onAddChild: () => void;
  onChildPatch: (ci: number, patch: Partial<WChild>) => void;
  onChildRemove: (ci: number) => void;
  onChildMove: (ci: number, dir: -1 | 1) => void;
}) {
  const { setNodeRef, transform, transition, attributes, listeners, isDragging } = useSortable({
    id: f.key,
  });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.55 : 1,
  };
  const marker = listMarker(sec.bulletStyle, index);

  return (
    <li ref={setNodeRef} style={style} className="group/row list-none">
      <div className="flex items-start gap-[0.5em] rounded-md px-1 py-0.5 hover:bg-[var(--hover)]">
        <button
          type="button"
          className="mt-[0.15em] cursor-grab touch-none rounded p-0.5 opacity-0 transition active:cursor-grabbing group-hover/row:opacity-100"
          style={{ color: "var(--text-muted)" }}
          aria-label="Reorder finding"
          {...attributes}
          {...listeners}
        >
          <GripVertical size={14} />
        </button>
        <span
          aria-hidden
          className="mt-[0.05em] inline-block min-w-[1.4em] select-none text-center"
          style={{ color: "var(--text)" }}
        >
          {marker}
        </span>
        <div className="min-w-0 flex-1">
          <div className="leading-relaxed">
            {sec.grouped && (
              <>
                <Inline
                  value={f.region}
                  onCommit={(v) => onPatch({ region: v })}
                  placeholder="Organ / region"
                  className="font-bold"
                />
                <span className="font-bold">: </span>
              </>
            )}
            <Inline
              value={f.normalText}
              onCommit={(v) => onPatch({ normalText: v })}
              placeholder="Normal finding sentence"
            />
          </div>

          {/* one nested level (sub-region → finding) */}
          {f.children.length > 0 && (
            <ul className="ml-5 mt-0.5 space-y-0.5">
              {f.children.map((c, ci) => (
                <li key={c.key} className="group/child flex items-start gap-[0.4em]">
                  <span className="mt-[0.05em] select-none" style={{ color: "var(--text-muted)" }}>
                    ◦
                  </span>
                  <div className="min-w-0 flex-1 text-[0.95em] leading-relaxed">
                    <Inline
                      value={c.region}
                      onCommit={(v) => onChildPatch(ci, { region: v })}
                      // parameter rows ("EF: __%") carry their label in the text —
                      // don't render the region placeholder in front of them
                      placeholder={c.normalText && !c.region ? undefined : "Sub-region"}
                      className="font-semibold"
                    />
                    {c.region && <span className="font-semibold">: </span>}
                    <Inline
                      value={c.normalText}
                      onCommit={(v) => onChildPatch(ci, { normalText: v })}
                      placeholder="Finding"
                    />
                  </div>
                  <span className="mt-0.5 flex shrink-0 items-center opacity-0 transition group-hover/child:opacity-100">
                    <button type="button" onClick={() => onChildMove(ci, -1)} className="grid h-4 w-4 place-items-center rounded hover:bg-[var(--active)]" style={{ color: "var(--text-muted)" }}><ChevronUp size={12} /></button>
                    <button type="button" onClick={() => onChildMove(ci, 1)} className="grid h-4 w-4 place-items-center rounded hover:bg-[var(--active)]" style={{ color: "var(--text-muted)" }}><ChevronDown size={12} /></button>
                    <button type="button" onClick={() => onChildRemove(ci)} className="grid h-4 w-4 place-items-center rounded hover:bg-[var(--active)]" style={{ color: "var(--text-muted)" }}><X size={12} /></button>
                  </span>
                </li>
              ))}
            </ul>
          )}

          <button
            type="button"
            onClick={onAddChild}
            className="ml-5 mt-0.5 inline-flex items-center gap-1 text-[11px] opacity-0 transition group-hover/row:opacity-100"
            style={{ color: "var(--accent)" }}
          >
            <Plus size={11} /> sub-item
          </button>
        </div>

        <button
          type="button"
          onClick={onRemove}
          className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded opacity-0 transition hover:bg-[var(--active)] group-hover/row:opacity-100"
          style={{ color: "var(--text-muted)" }}
          aria-label="Delete finding"
        >
          <X size={13} />
        </button>
      </div>
    </li>
  );
}

// ---- a single section (drag-sortable) ---------------------------------------

function SectionBlock({
  sec,
  onPatch,
  onRemove,
  mutateFindings,
}: {
  sec: WSection;
  onPatch: (patch: Partial<WSection>) => void;
  onRemove: () => void;
  mutateFindings: (fn: (arr: WFinding[]) => WFinding[]) => void;
}) {
  const { setNodeRef, transform, transition, attributes, listeners, isDragging } = useSortable({
    id: sec.id,
  });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
  };
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const isConclusionName = /impression|conclusion|opinion/i.test(sec.name);

  const onFindingsDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const from = sec.findings.findIndex((f) => f.key === active.id);
    const to = sec.findings.findIndex((f) => f.key === over.id);
    if (from < 0 || to < 0) return;
    mutateFindings((arr) => arrayMove(arr, from, to));
  };

  return (
    <section ref={setNodeRef} style={style} className="group/sec mb-5">
      {/* heading row */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          className="cursor-grab touch-none rounded p-0.5 opacity-0 transition active:cursor-grabbing group-hover/sec:opacity-100"
          style={{ color: "var(--text-muted)" }}
          aria-label="Reorder section"
          {...attributes}
          {...listeners}
        >
          <GripVertical size={15} />
        </button>
        <Inline
          value={sec.name}
          onCommit={(v) => onPatch({ name: v })}
          placeholder="Section name"
          className="text-[13px] font-bold uppercase tracking-[0.08em]"
          style={{ color: "var(--text)" }}
        />

        {/* hover chrome */}
        <div className="ml-auto flex items-center gap-1.5 opacity-0 transition group-hover/sec:opacity-100">
          <select
            value={sec.kind}
            onChange={(e) => onPatch({ kind: e.target.value as SectionKind })}
            className="h-7 rounded-md bg-transparent px-1 text-[11px]"
            style={{ color: "var(--text-muted)" }}
            title="Section type"
          >
            <option value="prose">Prose</option>
            <option value="findings">Findings</option>
          </select>
          {sec.kind === "findings" && (
            <>
              <label className="flex items-center gap-1 text-[11px]" style={{ color: "var(--text-muted)" }} title="Organ-grouped findings">
                <input type="checkbox" checked={sec.grouped} onChange={(e) => onPatch({ grouped: e.target.checked })} />
                Grouped
              </label>
              <select
                value={sec.bulletStyle ?? ""}
                onChange={(e) => onPatch({ bulletStyle: (e.target.value || undefined) as ListStyle | undefined })}
                className="h-7 rounded-md bg-transparent px-1 text-[11px]"
                style={{ color: "var(--text-muted)" }}
                title="Bullet / numbering style"
              >
                <option value="">Default bullet</option>
                {LIST_STYLES.map((o) => (
                  <option key={o.key} value={o.key}>{`${o.sample}  ${o.label}`}</option>
                ))}
              </select>
            </>
          )}
          {sec.kind === "prose" && isConclusionName && (
            <label className="flex items-center gap-1 text-[11px]" style={{ color: "var(--text-muted)" }} title="Auto-derive from abnormal findings">
              <input type="checkbox" checked={!!sec.isConclusion} onChange={(e) => onPatch({ isConclusion: e.target.checked })} />
              Auto-derive
            </label>
          )}
          <button type="button" onClick={onRemove} className="grid h-6 w-6 place-items-center rounded-md hover:bg-[var(--active)]" style={{ color: "var(--abnormal)" }} title="Delete section">
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {/* body */}
      <div className="mt-1 pl-6">
        {sec.kind === "prose" ? (
          <Inline
            value={htmlToText(sec.defaultProse || "")}
            onCommit={(v) => onPatch({ defaultProse: `<p>${escapeHtml(v)}</p>` })}
            placeholder={`Default ${sec.name.toLowerCase()} text…`}
            className="block leading-relaxed"
            style={{ color: "var(--text)" }}
          />
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onFindingsDragEnd}>
            <SortableContext items={sec.findings.map((f) => f.key)} strategy={verticalListSortingStrategy}>
              <ul className="space-y-0.5">
                {sec.findings.map((f, i) => (
                  <FindingRow
                    key={f.key}
                    sec={sec}
                    f={f}
                    index={i}
                    onPatch={(patch) =>
                      mutateFindings((arr) => arr.map((x) => (x.key === f.key ? { ...x, ...patch } : x)))
                    }
                    onRemove={() => mutateFindings((arr) => arr.filter((x) => x.key !== f.key))}
                    onAddChild={() =>
                      mutateFindings((arr) =>
                        arr.map((x) =>
                          x.key === f.key
                            ? { ...x, children: [...x.children, { key: uid("tc"), region: "", normalText: "" }] }
                            : x
                        )
                      )
                    }
                    onChildPatch={(ci, patch) =>
                      mutateFindings((arr) =>
                        arr.map((x) =>
                          x.key === f.key
                            ? { ...x, children: x.children.map((c, k) => (k === ci ? { ...c, ...patch } : c)) }
                            : x
                        )
                      )
                    }
                    onChildRemove={(ci) =>
                      mutateFindings((arr) =>
                        arr.map((x) =>
                          x.key === f.key ? { ...x, children: x.children.filter((_, k) => k !== ci) } : x
                        )
                      )
                    }
                    onChildMove={(ci, dir) =>
                      mutateFindings((arr) =>
                        arr.map((x) => {
                          if (x.key !== f.key) return x;
                          const j = ci + dir;
                          if (j < 0 || j >= x.children.length) return x;
                          return { ...x, children: arrayMove(x.children, ci, j) };
                        })
                      )
                    }
                  />
                ))}
              </ul>
            </SortableContext>
            <button
              type="button"
              onClick={() =>
                mutateFindings((arr) => [...arr, { key: uid("tf"), region: "", normalText: "", children: [] }])
              }
              className="mt-1 inline-flex items-center gap-1 text-[12px] opacity-0 transition group-hover/sec:opacity-100"
              style={{ color: "var(--accent)" }}
            >
              <Plus size={12} /> Add {sec.grouped ? "organ" : "finding"}
            </button>
          </DndContext>
        )}
      </div>
    </section>
  );
}

// ---- the document ------------------------------------------------------------

export default function TemplateDocEditor({
  initialSections,
  onChange,
}: {
  initialSections: TemplateSection[];
  onChange: (sections: TemplateSection[]) => void;
}) {
  const [secs, setSecs] = useState<WSection[]>(() => toWorking(initialSections));
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useEffect(() => {
    onChangeRef.current(toTemplate(secs));
  }, [secs]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const patchSection = (id: string, patch: Partial<WSection>) =>
    setSecs((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));

  const onSectionsDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    setSecs((prev) => {
      const from = prev.findIndex((s) => s.id === active.id);
      const to = prev.findIndex((s) => s.id === over.id);
      if (from < 0 || to < 0) return prev;
      return arrayMove(prev, from, to);
    });
  };

  return (
    <div
      className="report-doc rounded-2xl px-7 py-6"
      style={{ background: "var(--page)", color: "var(--text)", fontFamily: "Georgia, serif", fontSize: 15, lineHeight: 1.6 }}
    >
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onSectionsDragEnd}>
        <SortableContext items={secs.map((s) => s.id)} strategy={verticalListSortingStrategy}>
          {secs.map((s) => (
            <SectionBlock
              key={s.id}
              sec={s}
              onPatch={(patch) => patchSection(s.id, patch)}
              onRemove={() => setSecs((prev) => prev.filter((x) => x.id !== s.id))}
              mutateFindings={(fn) =>
                setSecs((prev) => prev.map((x) => (x.id === s.id ? { ...x, findings: fn(x.findings) } : x)))
              }
            />
          ))}
        </SortableContext>
      </DndContext>

      <button
        type="button"
        onClick={() =>
          setSecs((prev) => [
            ...prev,
            { id: `section-${uid("s")}`, name: "New Section", kind: "prose", grouped: false, defaultProse: "<p></p>", findings: [] },
          ])
        }
        className="mt-2 inline-flex items-center gap-1 text-[13px]"
        style={{ color: "var(--accent)" }}
      >
        <Plus size={14} /> Add section
      </button>
    </div>
  );
}
