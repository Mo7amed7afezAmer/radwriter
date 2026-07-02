import type { ReportSection, Patient, ReportSettings } from "@/types";
import { reportToHtml, reportToPlainText } from "@/lib/report-format";

// exportService (§10). Copy → clipboard (rich + plain); Extract → .doc download.
// Both render through report-format, which mirrors the editor exactly, so the
// extracted report matches what's on screen (incl. the chosen bullet shapes).
export const exportService = {
  async copyToClipboard(
    title: string,
    sections: ReportSection[],
    patient: Patient | null | undefined,
    settings: ReportSettings
  ): Promise<void> {
    const html = reportToHtml(title, sections, patient, settings);
    const text = reportToPlainText(title, sections, patient, settings);
    try {
      if (navigator.clipboard && "write" in navigator.clipboard) {
        const item = new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([text], { type: "text/plain" }),
        });
        await navigator.clipboard.write([item]);
        return;
      }
    } catch {
      // fall through to plain text
    }
    await navigator.clipboard.writeText(text);
  },

  exportDoc(
    title: string,
    sections: ReportSection[],
    patient: Patient | null | undefined,
    settings: ReportSettings
  ): void {
    const html = reportToHtml(title, sections, patient, settings);
    const blob = new Blob([html], { type: "application/msword" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title.replace(/[^a-z0-9]+/gi, "_")}.doc`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
