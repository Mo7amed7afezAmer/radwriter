"use client";

import DictationPanel from "@/components/dictation/DictationPanel";
import ReportEditor from "@/components/editor/ReportEditor";

// ReportingWorkspace (§6) — full-bleed: the Scribe panel (fixed 360px) sits flush
// against the sidebar, a thin vertical divider, then the report editor filling the
// rest. No outer gap and no floating card — it fills the whole main area.
export default function ReportingWorkspace() {
  return (
    <div
      className="flex h-full min-h-0 overflow-hidden"
      style={{ background: "var(--panel)" }}
    >
      {/* Left: Scribe panel */}
      <div className="w-[360px] shrink-0 overflow-auto p-4">
        <DictationPanel />
      </div>

      {/* Thin vertical divider */}
      <div className="w-px shrink-0" style={{ background: "var(--ring)" }} />

      {/* Right: Report editor (fills the remaining area) */}
      <div className="min-w-0 flex-1">
        <ReportEditor />
      </div>
    </div>
  );
}
