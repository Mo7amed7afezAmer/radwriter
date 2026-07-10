"use client";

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
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, RotateCcw, Trash2, X, Plus } from "lucide-react";
import EditableText from "@/components/ui/EditableText";
import EditableFinding from "./EditableFinding";
import FindingImageRail from "./FindingImageRail";
import SectionShell from "./SectionShell";
import { useReportStore } from "@/store/reportStore";
import { cn } from "@/lib/utils";
import { bulletGlyph, bulletScale, listMarker } from "@/lib/bullets";
import type { BulletShape } from "@/lib/bullets";
import type { ReportSection, Finding, FindingItem } from "@/types";

// A bullet marker rendered as the chosen glyph (so the editor matches the export).
// The glyph keeps the SAME font-size and line-box as the adjacent text (it inherits
// the row's font-size, incl. the 0.92em subpoint rows) so it sits on the same line
// and baseline as the text — i.e. parallel/level with it. The slight enlargement of
// the small geometric glyphs (see bulletScale) is applied via transform:scale, which
// grows the glyph about its center WITHOUT changing its line-box, so the alignment
// with the text is preserved.
function Marker({
  glyph,
  scale = 1,
  muted,
  className,
}: {
  glyph: string;
  scale?: number;
  muted?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn("inline-block shrink-0 select-none leading-relaxed text-center", className)}
      style={{
        color: muted ? "var(--text-muted)" : "var(--text)",
        transform: scale !== 1 ? `scale(${scale})` : undefined,
        transformOrigin: "center",
      }}
    >
      {glyph}
    </span>
  );
}

function ScorePill({ value }: { value?: string }) {
  if (!value) return null;
  return (
    <span
      className="inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold leading-none"
      style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
    >
      {value}
    </span>
  );
}

// A single finding bullet (finding-level glyph). Used for flat findings and for
// every finding of a grouped organ that has more than one finding.
function Bullet({
  section,
  finding,
  item,
  glyph,
  scale,
  canDelete,
}: {
  section: ReportSection;
  finding: Finding;
  item: FindingItem;
  glyph: string;
  scale: number;
  canDelete: boolean;
}) {
  const setFindingItemText = useReportStore((s) => s.setFindingItemText);
  const deleteFindingItem = useReportStore((s) => s.deleteFindingItem);

  return (
    <li className="group/bullet flex items-start gap-[0.75em]">
      <Marker glyph={glyph} scale={scale} />
      <EditableText
        rich
        value={item.text}
        onChange={(html) => setFindingItemText(section.id, finding.id, item.id, html)}
        findingId={finding.id}
        sectionId={section.id}
        ariaLabel="Finding text"
        className="report-prose flex-1 leading-relaxed"
      />
      <ScorePill value={item.score} />
      {canDelete && (
        <button
          type="button"
          onClick={() => deleteFindingItem(section.id, finding.id, item.id)}
          className="mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full opacity-0 transition hover:bg-[var(--hover)] group-hover/bullet:opacity-100"
          aria-label="Delete bullet"
          style={{ color: "var(--text-muted)" }}
        >
          <X size={13} />
        </button>
      )}
    </li>
  );
}

// Subpoints (parameters) — subpoint-level glyph, slightly indented from the
// finding headline so they read as parameters of that finding.
function SubpointList({
  section,
  finding,
  glyph,
  scale,
}: {
  section: ReportSection;
  finding: Finding;
  glyph: string;
  scale: number;
}) {
  const setSubpointText = useReportStore((s) => s.setSubpointText);
  const deleteSubpoint = useReportStore((s) => s.deleteSubpoint);
  const subs = finding.subpoints || [];
  // Subpoints come from the template or dictation — no manual add button.
  if (subs.length === 0) return null;
  return (
    <ul className="ml-4 mt-1 space-y-0.5">
      {subs.map((sp) => (
        <li key={sp.id} className="group/sub flex items-start gap-[0.75em] text-[0.92em]">
          <Marker glyph={glyph} scale={scale} muted />
          <EditableText
            rich
            value={sp.text}
            onChange={(html) => setSubpointText(section.id, finding.id, sp.id, html)}
            findingId={finding.id}
            sectionId={section.id}
            ariaLabel="Parameter"
            className="report-prose flex-1 leading-relaxed"
          />
          <button
            type="button"
            onClick={() => deleteSubpoint(section.id, finding.id, sp.id)}
            className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full opacity-0 transition hover:bg-[var(--hover)] group-hover/sub:opacity-100"
            aria-label="Delete parameter"
            style={{ color: "var(--text-muted)" }}
          >
            <X size={12} />
          </button>
        </li>
      ))}
    </ul>
  );
}

function AbnormalControls({
  section,
  finding,
}: {
  section: ReportSection;
  finding: Finding;
}) {
  const revertFinding = useReportStore((s) => s.revertFinding);
  const deleteFinding = useReportStore((s) => s.deleteFinding);
  if (!finding.abnormal) {
    // Manually added rows (no template normal to revert to) can still be removed.
    if (finding.normalText !== "") return null;
    return (
      <div className="ml-auto flex items-center gap-1">
        <button
          type="button"
          onClick={() => deleteFinding(section.id, finding.id)}
          className="grid h-6 w-6 place-items-center rounded-md opacity-0 transition hover:bg-[var(--hover)] group-hover/fnd:opacity-100"
          title="Delete finding"
          style={{ color: "var(--text-muted)" }}
        >
          <Trash2 size={13} />
        </button>
      </div>
    );
  }
  return (
    <div className="ml-auto flex items-center gap-1">
      <span
        className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
        style={{ background: "var(--abnormal-soft)", color: "var(--abnormal)" }}
      >
        Abnormal
      </span>
      <button
        type="button"
        onClick={() => revertFinding(section.id, finding.id)}
        className="grid h-6 w-6 place-items-center rounded-md opacity-0 transition hover:bg-[var(--hover)] group-hover/fnd:opacity-100"
        title="Revert to normal"
        style={{ color: "var(--text-muted)" }}
      >
        <RotateCcw size={13} />
      </button>
      <button
        type="button"
        onClick={() => deleteFinding(section.id, finding.id)}
        className="grid h-6 w-6 place-items-center rounded-md opacity-0 transition hover:bg-[var(--hover)] group-hover/fnd:opacity-100"
        title="Delete finding"
        style={{ color: "var(--abnormal)" }}
      >
        <Trash2 size={13} />
      </button>
    </div>
  );
}

function SortableFinding({
  section,
  finding,
  index,
}: {
  section: ReportSection;
  finding: Finding;
  index: number;
}) {
  const grouped = !!section.grouped;
  const settings = useReportStore((s) => s.settings);
  const setFindingHeading = useReportStore((s) => s.setFindingHeading);
  const addFindingItem = useReportStore((s) => s.addFindingItem);
  const { setNodeRef, transform, transition, attributes, listeners, isDragging } =
    useSortable({ id: finding.id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.55 : 1,
  };

  // Per-section bullet/numbering style (detected from the template) overrides the
  // global level setting for the section's PRIMARY marker — the organ marker when
  // grouped, the finding bullet when flat — and supports ordered numbering by the
  // finding's index. Organ sub-bullets and subpoints keep the global glyphs.
  const sectionStyle = section.bulletStyle;
  const sectionMarker = sectionStyle ? listMarker(sectionStyle, index) : undefined;
  const sectionScale = sectionStyle ? bulletScale(sectionStyle as BulletShape) : 1;

  const organGlyph = grouped && sectionMarker ? sectionMarker : bulletGlyph(settings.organBullet);
  const organScale = grouped && sectionMarker ? sectionScale : bulletScale(settings.organBullet);
  const findingGlyph = bulletGlyph(settings.findingBullet);
  const findingScale = bulletScale(settings.findingBullet);
  const subpointGlyph = bulletGlyph(settings.subpointBullet);
  const subpointScale = bulletScale(settings.subpointBullet);
  // Flat findings use the section style for their bullet (numbered/dashed/etc.).
  const flatGlyph = !grouped && sectionMarker ? sectionMarker : findingGlyph;
  const flatScale = !grouped && sectionMarker ? sectionScale : findingScale;

  const items = finding.items;
  const canDeleteItems = items.length > 1;
  // Single-item findings (grouped "• Organ: text" OR flat "• text") render as ONE
  // editable via EditableFinding, so the bullet and colon are selectable/movable
  // text. Multi-item organs keep the headline + sub-bullet layout.
  const single = items.length === 1;

  const grip = (
    <button
      type="button"
      className="grip flex cursor-grab touch-none items-center rounded p-0.5 opacity-0 transition active:cursor-grabbing group-hover/fnd:opacity-100"
      // height of one leading-relaxed text line so the icon centers on the
      // finding's first line (parallel with the bullet + text)
      style={{ color: "var(--text)", height: "1.625em" }}
      aria-label="Reorder finding"
      {...attributes}
      {...listeners}
    >
      <GripVertical size={15} />
    </button>
  );

  return (
    <li ref={setNodeRef} style={style} className="list-none group/fnd">
      <div className="flex items-stretch">
        <div
          className={cn("flex-1 rounded-xl px-2 py-1.5 transition", finding.abnormal && "pl-3")}
          style={
            finding.abnormal
              ? { background: "var(--abnormal-soft)", borderLeft: "3px solid var(--abnormal-bar)" }
              : undefined
          }
        >
          <div className="flex items-start gap-[0.75em]">
            {grip}
            {/* organ-level marker (grouped) — flat findings have no organ line */}
            {grouped && !single && <Marker glyph={organGlyph} scale={organScale} />}

            <div className="min-w-0 flex-1">
              {single ? (
                // One editable holding bullet + organ + colon + text as real text.
                <EditableFinding
                  section={section}
                  finding={finding}
                  item={items[0]}
                  grouped={grouped}
                  glyph={grouped ? organGlyph : flatGlyph}
                  scale={grouped ? organScale : flatScale}
                  className="report-prose leading-relaxed outline-none"
                />
              ) : (
              <>
              {/* organ headline */}
              {grouped && (
                <div className="report-prose leading-relaxed">
                  <EditableText
                    value={finding.region}
                    onChange={(v) => setFindingHeading(section.id, finding.id, v)}
                    placeholder="Organ"
                    ariaLabel="Organ heading"
                    className="inline font-bold outline-none"
                  />
                  <span className="font-bold">:</span>
                </div>
              )}

              {/* each finding on its own bullet (multi-item organ or flat list) */}
              <ul className={cn("space-y-1", grouped && "mt-1")}>
                  {items.map((it) => (
                    <Bullet
                      key={it.id}
                      section={section}
                      finding={finding}
                      item={it}
                      glyph={grouped ? findingGlyph : flatGlyph}
                      scale={grouped ? findingScale : flatScale}
                      canDelete={canDeleteItems}
                    />
                  ))}
                </ul>
              </>
              )}

              <SubpointList
                section={section}
                finding={finding}
                glyph={subpointGlyph}
                scale={subpointScale}
              />

              {finding.abnormal && (
                <button
                  type="button"
                  onClick={() => addFindingItem(section.id, finding.id)}
                  className="mt-1 inline-flex items-center gap-1 text-[12px] opacity-0 transition group-hover/fnd:opacity-100"
                  style={{ color: "var(--accent)" }}
                >
                  <Plus size={12} /> Add finding
                </button>
              )}
            </div>

            <ScorePill value={finding.score} />
            <AbnormalControls section={section} finding={finding} />
          </div>
        </div>

        <FindingImageRail finding={finding} sectionId={section.id} />
      </div>
    </li>
  );
}

export default function FindingsSection({ section }: { section: ReportSection }) {
  const reorderFindings = useReportStore((s) => s.reorderFindings);
  const setSectionName = useReportStore((s) => s.setSectionName);
  const addFinding = useReportStore((s) => s.addFinding);
  const findings = section.findings || [];
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  const onDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const oldIndex = findings.findIndex((f) => f.id === active.id);
    const newIndex = findings.findIndex((f) => f.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    reorderFindings(section.id, oldIndex, newIndex);
  };

  return (
    <SectionShell name={section.name} onRename={(name) => setSectionName(section.id, name)}>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={findings.map((f) => f.id)} strategy={verticalListSortingStrategy}>
          <ul className="space-y-1">
            {findings.map((f, i) => (
              <SortableFinding key={f.id} section={section} finding={f} index={i} />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      <button
        type="button"
        onClick={() => addFinding(section.id)}
        className="mt-1.5 ml-2 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] transition hover:bg-[var(--hover)]"
        style={{ color: "var(--accent)" }}
      >
        <Plus size={12} /> Add finding
      </button>
    </SectionShell>
  );
}
