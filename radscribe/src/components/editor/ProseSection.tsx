"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import StructuredBlock from "./StructuredBlock";
import SectionShell from "./SectionShell";
import { useReportStore } from "@/store/reportStore";
import { useUiStore } from "@/store/uiStore";
import type { ReportSection } from "@/types";

// A prose section (§9). Free-text block regardless of its name. A section
// flagged isConclusion gets a Generate button: once the radiologist has
// finished dictating findings, the WHOLE report is sent to the AI and a
// concise standards-based impression comes back (local derivation is the
// offline fallback). The impression is never rebuilt per dictation take.
export default function ProseSection({ section }: { section: ReportSection }) {
  const setSectionHtml = useReportStore((s) => s.setSectionHtml);
  const setSectionName = useReportStore((s) => s.setSectionName);
  const regenerateImpression = useReportStore((s) => s.regenerateImpression);
  const notify = useUiStore((s) => s.notify);
  const [busy, setBusy] = useState(false);

  const onGenerate = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const ai = await regenerateImpression();
      notify(ai ? `${section.name} generated from the whole report` : "AI offline — derived from findings");
    } finally {
      setBusy(false);
    }
  };

  const actions = section.isConclusion ? (
    <button
      type="button"
      onClick={onGenerate}
      disabled={busy}
      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] transition hover:bg-[var(--hover)] disabled:opacity-60"
      style={{ color: busy ? "var(--text-muted)" : "var(--accent)" }}
      title="Generate the impression from the whole report — use after dictating all findings"
    >
      {busy ? (
        <span
          className="spin inline-block"
          style={{ width: 11, height: 11, borderRadius: 999, border: "2px solid var(--ring)", borderTopColor: "var(--accent)" }}
        />
      ) : (
        <Sparkles size={12} />
      )}
      {busy ? "Generating…" : "Generate"}
    </button>
  ) : undefined;

  return (
    <SectionShell
      name={section.name}
      onRename={(name) => setSectionName(section.id, name)}
      actions={actions}
    >
      <StructuredBlock
        html={section.html || "<p></p>"}
        placeholder={`Dictate or type the ${section.name.toLowerCase()}…`}
        onChange={(html) => setSectionHtml(section.id, html)}
      />
    </SectionShell>
  );
}
