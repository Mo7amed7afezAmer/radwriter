"use client";

import ProseSection from "./ProseSection";
import FindingsSection from "./FindingsSection";
import type { ReportSection } from "@/types";

// Dispatches a live report section by its kind (§9). The set of sections, their
// names, order, and kinds all come from the template data — never hard-coded.
export default function SectionRenderer({ section }: { section: ReportSection }) {
  if (section.kind === "findings") return <FindingsSection section={section} />;
  return <ProseSection section={section} />;
}
