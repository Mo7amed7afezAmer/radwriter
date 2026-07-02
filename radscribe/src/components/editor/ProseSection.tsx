"use client";

import { RefreshCw } from "lucide-react";
import StructuredBlock from "./StructuredBlock";
import SectionShell from "./SectionShell";
import { useReportStore } from "@/store/reportStore";
import type { ReportSection } from "@/types";

// A prose section (§9). Free-text block regardless of its name. A section flagged
// isConclusion can auto-derive from abnormal findings (opt-in, via Regenerate).
export default function ProseSection({ section }: { section: ReportSection }) {
  const setSectionHtml = useReportStore((s) => s.setSectionHtml);
  const setSectionName = useReportStore((s) => s.setSectionName);
  const regenerateImpression = useReportStore((s) => s.regenerateImpression);

  const actions = section.isConclusion ? (
    <button
      type="button"
      onClick={regenerateImpression}
      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] transition hover:bg-[var(--hover)]"
      style={{ color: "var(--text-muted)" }}
      title="Auto-derive from abnormal findings"
    >
      <RefreshCw size={12} /> Auto-derive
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
