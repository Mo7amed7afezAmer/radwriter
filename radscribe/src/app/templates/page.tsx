"use client";

import { useState } from "react";
import { Plus, Pencil, Trash2, Copy, LayoutTemplate } from "lucide-react";
import PageContainer from "@/components/layout/PageContainer";
import Header from "@/components/layout/Header";
import TemplateUpload from "@/components/templates/TemplateUpload";
import { useReportStore } from "@/store/reportStore";
import { useUiStore } from "@/store/uiStore";
import { timeAgo } from "@/lib/utils";
import type { Template } from "@/types";

export default function TemplatesPage() {
  const templates = useReportStore((s) => s.templates);
  const selectedId = useReportStore((s) => s.selectedTemplateId);
  const removeTemplate = useReportStore((s) => s.removeTemplate);
  const duplicateTemplate = useReportStore((s) => s.duplicateTemplate);
  const notify = useUiStore((s) => s.notify);

  const [editing, setEditing] = useState<Template | null>(null);
  const [creating, setCreating] = useState(false);

  const onDelete = (t: Template) => {
    const loaded = t.id === selectedId;
    const msg = loaded
      ? `“${t.name}” is loaded in the active report. Delete anyway?`
      : `Delete “${t.name}”?`;
    if (window.confirm(msg)) {
      removeTemplate(t.id);
      notify("Template deleted");
    }
  };

  return (
    <PageContainer>
      <Header
        title="Templates"
        subtitle="Your reporting templates drive the report's sections, names, and layout."
        actions={
          <button
            onClick={() => setCreating(true)}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-[13px] font-medium text-white"
            style={{ background: "var(--accent)" }}
          >
            <Plus size={16} /> New template
          </button>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {templates.map((t) => (
          <div
            key={t.id}
            className="flex flex-col rounded-2xl p-4"
            style={{ background: "var(--panel)", boxShadow: "var(--shadow-card)" }}
          >
            <div className="flex items-center gap-2">
              <span
                className="grid h-9 w-9 place-items-center rounded-xl"
                style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
              >
                <LayoutTemplate size={17} />
              </span>
              <span
                className="rounded-md px-1.5 py-0.5 text-[10px] font-bold"
                style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
              >
                {t.modality}
              </span>
              {t.id === selectedId && (
                <span className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold" style={{ background: "var(--canvas)", color: "var(--text-muted)" }}>
                  Loaded
                </span>
              )}
            </div>
            <h3 className="mt-3 text-[15px] font-semibold" style={{ color: "var(--text)" }}>
              {t.name}
            </h3>
            <p className="mt-0.5 text-[12px]" style={{ color: "var(--text-muted)" }}>
              {t.bodyPart} · {t.sections.length} sections · {t.sections.filter((s) => s.kind === "findings").length} findings
            </p>
            <p className="mt-1 text-[11px]" style={{ color: "var(--text-subtle)" }}>
              {t.sections.map((s) => s.name).join(" → ")}
            </p>
            <p className="mt-1 text-[11px]" style={{ color: "var(--text-subtle)" }}>
              Updated {timeAgo(t.updatedAt)}
            </p>

            <div className="mt-3 flex gap-1">
              <button onClick={() => setEditing(t)} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[12px] transition hover:bg-[var(--hover)]" style={{ color: "var(--text)" }}>
                <Pencil size={13} /> Edit
              </button>
              <button onClick={() => duplicateTemplate(t.id)} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[12px] transition hover:bg-[var(--hover)]" style={{ color: "var(--text)" }}>
                <Copy size={13} /> Duplicate
              </button>
              <button onClick={() => onDelete(t)} className="ml-auto inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[12px] transition hover:bg-[var(--hover)]" style={{ color: "var(--abnormal)" }}>
                <Trash2 size={13} /> Delete
              </button>
            </div>
          </div>
        ))}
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
    </PageContainer>
  );
}
