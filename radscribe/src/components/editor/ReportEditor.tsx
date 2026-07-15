"use client";

import { EditorRegistryProvider } from "./editor-context";
import EditorToolbar from "./EditorToolbar";
import SectionRenderer from "./SectionRenderer";
import CaretDictation from "./CaretDictation";
import { useReportStore } from "@/store/reportStore";
import { cn } from "@/lib/utils";

// ReportEditor (§9) — fully DYNAMIC. Maps over report.sections in template order
// and renders each via SectionRenderer (dispatch by kind). The report body fills
// the entire right-hand area (no centered page card, no in-document header — the
// template name + patient meta live in the action bar instead).
export default function ReportEditor() {
  const sections = useReportStore((s) => s.sections);
  const settings = useReportStore((s) => s.settings);

  console.log(sections)

  const fontFamily =
    settings.fontFamily === "System"
      ? "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
      : settings.fontFamily;

  return (
    <EditorRegistryProvider>
      <div className="flex h-full min-h-0 flex-col">
        <EditorToolbar />
        <div
          className={cn(
            "report-doc min-h-0 flex-1 overflow-auto px-10 py-7",
            settings.defaultItalic && "italic-default"
          )}
          style={{
            background: "var(--page)",
            color: "var(--text)",
            fontFamily,
            fontSize: settings.fontSize,
            lineHeight: settings.lineSpacing,
          }}
        >
          {sections.map((section) => (
            <SectionRenderer key={section.id} section={section} />
          ))}
        </div>
      </div>
      <CaretDictation />
    </EditorRegistryProvider>
  );
}
