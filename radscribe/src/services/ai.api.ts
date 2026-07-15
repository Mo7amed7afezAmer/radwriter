import { apiFetch } from "@/lib/api/client";
import { htmlToText } from "@/lib/utils";
import type { DictationMode, ReportSection, StructureResult } from "@/types";

// ============================================================
// ai.api (§12). Proxies transcription + structuring through the
// backend (Gemini stays server-side). REAL dictation only — there is
// no demo/heuristic fallback: the structured output always comes from
// Gemini processing the actual dictated words.
// ============================================================

const MODE_ENUM: Record<DictationMode, string> = {
  verbatim: "VERBATIM",
  concise: "CONCISE",
};

export interface CurrentFindingDescriptor {
  findingId: string;
  region: string;
  text: string;
  abnormal: boolean;
}

export interface CurrentSubpointDescriptor {
  subpointId: string;
  region: string;
  text: string; // the parameter's current label/value
}

export interface SectionDescriptor {
  id: string;
  name: string;
  kind: "prose" | "findings";
  grouped: boolean;
  regions?: string[];
  findings?: CurrentFindingDescriptor[];
  subpoints?: CurrentSubpointDescriptor[];
}

function describeSections(sections: ReportSection[]): SectionDescriptor[] {
  return sections.map((s) => {
    const regions =
      s.kind === "findings"
        ? (s.findings || []).map((f) => f.region).filter((r) => r !== "")
        : undefined;
    // Send EVERY current finding (bullet) with its id, so the model can decide
    // which existing finding to update vs. create a new bullet. TOKEN-OPT: only
    // send the current text for ABNORMAL findings (the model may merge into it);
    // a NORMAL finding is at its template default and gets *replaced*, so its
    // text is omitted — this trims the (non-cacheable) per-call payload without
    // affecting routing/merge accuracy.
    const findings =
      s.kind === "findings"
        ? (s.findings || []).flatMap((f) =>
            f.items.map((it) => ({
              findingId: it.id,
              region: f.region,
              text: f.abnormal ? htmlToText(it.text) : "",
              abnormal: f.abnormal,
            }))
          )
        : undefined;
    // Send each finding's subpoints (parameters) with their stable ids so the
    // model can fill/update a parameter value in place when it is dictated.
    const subpoints =
      s.kind === "findings"
        ? (s.findings || []).flatMap((f) =>
            (f.subpoints || []).map((sp) => ({
              subpointId: sp.id,
              region: f.region,
              text: htmlToText(sp.text),
            }))
          )
        : undefined;
    return {
      id: s.id,
      name: s.name,
      kind: s.kind,
      // Treat a findings section as grouped whenever it has regions, so the model
      // returns those region labels and abnormal findings replace the right
      // normal default — even if a new template's grouped flag wasn't set.
      grouped: s.kind === "findings" ? !!s.grouped || (regions?.length ?? 0) > 0 : false,
      regions,
      findings,
      subpoints,
    };
  });
}

export const aiApi = {
  async transcribe(
    audioBase64: string,
    mimeType: string,
    reportId?: string
  ): Promise<string> {
    const res = await apiFetch<{ text: string }>("/ai/transcribe", {
      method: "POST",
      body: { audioBase64, mimeType, reportId },
    });
    return res.text || "";
  },

  async structure(
    transcript: string,
    mode: DictationMode,
    sections: ReportSection[],
    reportId?: string
  ): Promise<StructureResult[]> {
    const descriptors = describeSections(sections);
    const res = await apiFetch<{ results: StructureResult[] }>("/ai/structure", {
      method: "POST",
      body: {
        transcript,
        mode: MODE_ENUM[mode],
        sections: descriptors,
        reportId,
      },
    });
    return Array.isArray(res?.results) ? res.results : [];
  },

  // Whole-report impression — called once, when the radiologist finishes
  // dictating all findings (never per take). Returns concise statement lines.
  async impression(report: string, reportId?: string): Promise<string[]> {
    const res = await apiFetch<{ lines: string[] }>("/ai/impression", {
      method: "POST",
      body: { report, reportId },
    });
    return Array.isArray(res?.lines) ? res.lines.filter(Boolean) : [];
  },
};
