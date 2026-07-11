"use client";

import { useState } from "react";
import { X, Upload, ClipboardPaste, Sparkles } from "lucide-react";
import { parseTemplateText } from "@/lib/template-parse";
import { templatesApi, toTemplateSection } from "@/services/templates.api";
import { useReportStore, makeTemplate } from "@/store/reportStore";
import { useUiStore } from "@/store/uiStore";
import { ApiError, NetworkError } from "@/lib/api/client";
import TemplateDocEditor from "./TemplateDocEditor";
import type { Template, TemplateSection } from "@/types";

type Step = "choose" | "paste" | "review";

export default function TemplateUpload({
  initial,
  onClose,
}: {
  initial?: Template | null;
  onClose: () => void;
}) {
  const importTemplate = useReportStore((s) => s.importTemplate);
  const notify = useUiStore((s) => s.notify);

  const [step, setStep] = useState<Step>(initial ? "review" : "choose");
  const [name, setName] = useState(initial?.name || "");
  const [modality, setModality] = useState(initial?.modality || "CT");
  const [bodyPart, setBodyPart] = useState(initial?.bodyPart || "");
  const [pasteText, setPasteText] = useState("");
  const [sections, setSections] = useState<TemplateSection[]>(initial?.sections || []);
  const [busy, setBusy] = useState(false);
  const [aiUsed, setAiUsed] = useState(false);

  // AI-analyze (Gemini) raw text → section model, falling back to the local
  // parser when the backend / key is unavailable.
  const analyzeText = async (text: string, fallbackName?: string) => {
    if (!text.trim()) {
      notify("Nothing to analyze");
      return;
    }
    setBusy(true);
    let parsed: TemplateSection[] = [];
    let usedAi = false;
    try {
      const res = await templatesApi.analyze(text);
      if (res.sections?.length) {
        parsed = res.sections.map(toTemplateSection);
        usedAi = !!res.ai;
      }
    } catch {
      /* offline / no key → fall back below */
    }
    if (!parsed.length) {
      parsed = parseTemplateText(text);
    } else {
      // Safety net: the model occasionally returns a findings section with an
      // empty findings array — recover those entries from the deterministic
      // local parser so no findings are lost.
      const localFindings = parseTemplateText(text).filter((s) => s.kind === "findings");
      parsed = parsed.map((s) => {
        if (s.kind !== "findings" || (s.findings && s.findings.length > 0)) return s;
        const local =
          localFindings.find((l) => l.name.toLowerCase() === s.name.toLowerCase()) ||
          localFindings[0];
        return local?.findings?.length
          ? { ...s, grouped: local.grouped, findings: local.findings }
          : s;
      });
    }
    setBusy(false);
    if (!parsed.length) {
      notify("Could not detect any sections");
      return;
    }
    if (fallbackName && !name) setName(fallbackName);
    setAiUsed(usedAi);
    setSections(parsed);
    setStep("review");
  };

  const onDocx = async (file: File) => {
    setBusy(true);
    try {
      const base64 = await fileToBase64(file);
      const res = await templatesApi.extract(base64, file.name);
      setBusy(false);
      await analyzeText(res.text || "", file.name.replace(/\.docx$/i, ""));
    } catch (err) {
      setBusy(false);
      if (err instanceof NetworkError) {
        notify("Start the backend to read .docx — or paste the content");
        setStep("paste");
      } else if (err instanceof ApiError) {
        // the server now says exactly why (too large / not a docx / corrupt)
        notify(err.message);
      } else {
        notify("Could not read that document");
      }
    }
  };

  const onSave = () => {
    if (!name.trim()) return notify("Give the template a name");
    if (!sections.length) return notify("Add at least one section");
    const tpl: Template = initial
      ? { ...initial, name, modality, bodyPart, sections, updatedAt: new Date().toISOString() }
      : makeTemplate(name, modality, bodyPart, sections);
    importTemplate(tpl);
    notify(initial ? "Template updated" : "Template saved");
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-6" style={{ background: "rgba(0,0,0,.4)" }}>
      <div
        className="animate-in flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl"
        style={{ background: "var(--panel)", boxShadow: "var(--shadow-pop)" }}
      >
        <div className="flex items-center gap-2 px-6 py-4">
          <h2 className="text-[17px] font-semibold" style={{ color: "var(--text)" }}>
            {initial ? "Edit template" : "New template"}
          </h2>
          {step === "review" && aiUsed && (
            <span className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}>
              <Sparkles size={11} /> AI analyzed
            </span>
          )}
          <button onClick={onClose} className="ml-auto grid h-8 w-8 place-items-center rounded-lg hover:bg-[var(--hover)]" style={{ color: "var(--text-muted)" }}>
            <X size={18} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-auto px-6 pb-6">
          {step === "choose" && (
            <div className="grid grid-cols-2 gap-3">
              <label
                className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed p-8 text-center transition hover:bg-[var(--hover)]"
                style={{ borderColor: "var(--ring)" }}
              >
                <Upload size={26} style={{ color: "var(--accent)" }} />
                <span className="text-[14px] font-medium" style={{ color: "var(--text)" }}>Upload a Word .docx</span>
                <span className="flex items-center gap-1 text-[12px]" style={{ color: "var(--text-muted)" }}>
                  <Sparkles size={11} /> Analyzed into sections by AI
                </span>
                <input type="file" accept=".docx" hidden onChange={(e) => e.target.files?.[0] && onDocx(e.target.files[0])} />
              </label>
              <button
                onClick={() => setStep("paste")}
                className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed p-8 text-center transition hover:bg-[var(--hover)]"
                style={{ borderColor: "var(--ring)" }}
              >
                <ClipboardPaste size={26} style={{ color: "var(--accent)" }} />
                <span className="text-[14px] font-medium" style={{ color: "var(--text)" }}>Paste template content</span>
                <span className="flex items-center gap-1 text-[12px]" style={{ color: "var(--text-muted)" }}>
                  <Sparkles size={11} /> Same AI analysis, no file
                </span>
              </button>
              {busy && (
                <p className="col-span-2 flex items-center justify-center gap-2 text-[12px]" style={{ color: "var(--text-muted)" }}>
                  <Sparkles size={13} /> Analyzing with AI…
                </p>
              )}
            </div>
          )}

          {step === "paste" && (
            <div>
              <textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                rows={12}
                placeholder={"TECHNIQUE\nCT of the chest without contrast.\n\nFINDINGS\nLungs: Clear.\nPleura: No effusion.\n\nIMPRESSION\nNo acute process."}
                className="w-full resize-none rounded-xl p-3 text-[13px] outline-none"
                style={{ background: "var(--canvas)", color: "var(--text)" }}
              />
              <div className="mt-3 flex items-center justify-end gap-2">
                {busy && (
                  <span className="mr-auto flex items-center gap-1.5 text-[12px]" style={{ color: "var(--text-muted)" }}>
                    <Sparkles size={13} /> Analyzing with AI…
                  </span>
                )}
                <button onClick={() => setStep("choose")} className="rounded-lg px-3 py-2 text-[13px] hover:bg-[var(--hover)]" style={{ color: "var(--text)" }}>Back</button>
                <button onClick={() => analyzeText(pasteText)} disabled={busy} className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-[13px] font-medium text-white disabled:opacity-60" style={{ background: "var(--accent)" }}>
                  <Sparkles size={14} /> Analyze
                </button>
              </div>
            </div>
          )}

          {step === "review" && (
            <div>
              <div className="mb-4 grid grid-cols-3 gap-2">
                <Field label="Name" value={name} onChange={setName} className="col-span-3" />
                <Field label="Modality" value={modality} onChange={setModality} />
                <Field label="Body part" value={bodyPart} onChange={setBodyPart} className="col-span-2" />
              </div>

              <div className="mb-2 flex items-center">
                <span className="text-[12px] font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>
                  Template document — click to edit, drag to reorder
                </span>
              </div>

              <TemplateDocEditor initialSections={sections} onChange={setSections} />

              <div className="mt-4 flex justify-end gap-2">
                {!initial && (
                  <button onClick={() => setStep("choose")} className="rounded-lg px-3 py-2 text-[13px] hover:bg-[var(--hover)]" style={{ color: "var(--text)" }}>Back</button>
                )}
                <button onClick={onSave} className="rounded-lg px-4 py-2 text-[13px] font-medium text-white" style={{ background: "var(--accent)" }}>Save template</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  className?: string;
}) {
  return (
    <div className={className}>
      <label className="mb-1 block text-[11px] font-medium" style={{ color: "var(--text-muted)" }}>{label}</label>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full rounded-lg px-2.5 text-[13px] outline-none"
        style={{ background: "var(--canvas)", color: "var(--text)" }}
      />
    </div>
  );
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
