import type { ReportSection, Finding, Patient, ReportSettings, ListStyle } from "@/types";
import { htmlToText } from "@/lib/utils";
import { bulletGlyph, bulletScale, listMarker } from "@/lib/bullets";
import type { BulletShape } from "@/lib/bullets";
import { unwrapTextBox, wrapTextBox } from "@/lib/text-box";

// ============================================================
// report-format (§10, §18) — renders the dynamic section list to HTML (for .doc
// export / clipboard rich) and plain text. The structure MIRRORS the report
// editor (FindingsSection) so the extracted report matches what's on screen:
//   • organ headline:  <organGlyph> Organ: finding   (single finding)
//                       <organGlyph> Organ:          + one <findingGlyph> per
//                       finding when the organ has more than one finding
//   • parameters:       <subpointGlyph> … (indented under the finding)
// Bullet glyphs come from the user's per-level settings. A finding's attached
// images float to the RIGHT of that finding (mirroring the editor's side rail),
// so in the extracted report the image sits beside its abnormal finding.
// ============================================================

function escapeText(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// 3 spaces between the bullet glyph and the finding text (non-breaking so Word /
// the clipboard keep all three instead of collapsing them to one).
const GAP = "&nbsp;&nbsp;&nbsp;";
// hanging indent = glyph (~1em) + the 3-space gap (~0.75em), so wrapped lines
// align under the text, matching the editor.
const HANG = "margin-left:1.75em;text-indent:-1.75em";
const HANG_NESTED = "margin-left:3.15em;text-indent:-1.75em"; // findings/params under an organ

// Render a bullet glyph at its per-shape scale (small geometric glyphs are bumped
// up slightly so they read at text size in Word / the clipboard).
function glyphHtml(shape: BulletShape): string {
  const g = bulletGlyph(shape);
  const sc = bulletScale(shape);
  return sc !== 1 ? `<span style="font-size:${sc}em">${g}</span>` : g;
}

// Marker for a per-section list style (numbered/lettered/checkbox/glyph) at the
// finding's index — mirrors the editor's listMarker, scaled for small glyphs.
function styleMarkerHtml(style: ListStyle, index: number): string {
  const m = listMarker(style, index);
  const sc = bulletScale(style as BulletShape); // 1 for ordered/checkbox
  return sc !== 1 ? `<span style="font-size:${sc}em">${m}</span>` : m;
}

// A finding's attached images as a stacked column. Rendered in the RIGHT cell
// of a two-column table beside the finding text (Word ignores CSS floats on
// divs, so a table is the only layout it honors reliably — matching the
// conventional report look with the key image alongside the findings).
function findingImagesHtml(f: Finding): string {
  const imgs = (f.images || []).filter((im) => im.src);
  if (imgs.length === 0) return "";
  return imgs
    .map(
      (im) =>
        `<img src="${im.src}" width="170" alt="finding image" style="display:block;width:170px;height:auto;border:2px solid #111;margin:0 0 8px" />`
    )
    .join("");
}

function findingToHtml(
  f: Finding,
  grouped: boolean,
  s: ReportSettings,
  style: ListStyle | undefined,
  index: number
): string {
  // Per-section style overrides the PRIMARY marker (organ when grouped, finding
  // bullet when flat); organ sub-bullets + subpoints keep the global glyphs.
  const organG = grouped && style ? styleMarkerHtml(style, index) : glyphHtml(s.organBullet);
  const findG = glyphHtml(s.findingBullet);
  const flatG = !grouped && style ? styleMarkerHtml(style, index) : findG;
  const subG = glyphHtml(s.subpointBullet);

  const headScore = f.score ? ` <em>[${f.score}]</em>` : "";
  const itemHtml = (text: string, score?: string) =>
    `${text}${score ? ` <em>[${score}]</em>` : ""}`;

  // A boxed finding stores the text-box INSIDE the item text; hoist it so the
  // border wraps the whole line (bullet + organ + text) — same as the editor.
  const boxLine = (lineHtml: string, boxedInner: string | null) =>
    boxedInner !== null ? wrapTextBox(lineHtml) : lineHtml;

  const subs = (f.subpoints || []).filter((sp) => sp.text);
  const subHtml = subs
    .map((sp) => `<div style="${HANG_NESTED}">${subG}${GAP}${sp.text}</div>`)
    .join("");

  // indent=true → grouped organ sub-bullets (keep global finding glyph);
  // indent=false → flat findings (use the per-section style marker).
  const findingBullets = (indent: boolean) =>
    f.items
      .map((it) => {
        const boxed = unwrapTextBox(it.text);
        return boxLine(
          `<div style="${indent ? HANG_NESTED : HANG}">${indent ? findG : flatG}${GAP}${itemHtml(
            boxed ?? it.text,
            it.score
          )}</div>`,
          boxed
        );
      })
      .join("");

  let body: string;
  if (grouped && f.region) {
    // single finding → organ and finding share one line (glyph outside the
    // <strong> so the bullet isn't bold — matches the editor)
    if (f.items.length === 1) {
      const boxed = unwrapTextBox(f.items[0].text);
      body = `${boxLine(
        `<div style="${HANG}">${organG}${GAP}<strong>${escapeText(f.region)}:</strong> ${itemHtml(
          boxed ?? f.items[0].text,
          f.items[0].score
        )}${headScore}</div>`,
        boxed
      )}${subHtml}`;
    } else {
      // multiple findings → organ headline + one bullet per finding
      body = `<div style="${HANG}">${organG}${GAP}<strong>${escapeText(
        f.region
      )}:</strong>${headScore}</div>${findingBullets(true)}${subHtml}`;
    }
  } else {
    // flat findings (no organ)
    body = `${findingBullets(false)}${subHtml}`;
  }

  // Attach images BESIDE the finding: text in the left cell, image column in
  // the right cell — survives the Word HTML import (floats do not).
  const imgHtml = findingImagesHtml(f);
  if (!imgHtml) return body;
  return (
    `<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:2px 0">` +
    `<tr><td valign="top">${body}</td>` +
    `<td valign="top" width="184" style="width:184px;padding-left:14px">${imgHtml}</td></tr></table>`
  );
}

// The exported .doc / clipboard HTML has no app stylesheet, so the "box around
// text" (class="text-box") needs its border inlined to survive in Word — same
// block rectangle the editor shows.
const BOX_INLINE_STYLE =
  "display:block;box-sizing:border-box;border:1px solid #333;border-radius:6px;padding:8px 14px;margin:8px 0;text-indent:0";
function inlineTextBoxes(html: string): string {
  return html.replace(/class="text-box"/g, `class="text-box" style="${BOX_INLINE_STYLE}"`);
}

export function sectionsToHtml(sections: ReportSection[], settings: ReportSettings): string {
  const raw = sections
    .map((sec) => {
      // Rendered as a bold <p> — NOT an <h1>-<h6> — so Word does not attach its
      // collapse/expand chevron (that outline control only appears on Heading-
      // styled paragraphs). Bold + black to match the editor's section headings.
      const header = `<p style="text-transform:uppercase;letter-spacing:.06em;font-weight:bold;color:#000;margin:16px 0 4px">${escapeText(
        sec.name
      )}</p>`;
      if (sec.kind === "prose") return `${header}<div>${sec.html || ""}</div>`;
      const body = (sec.findings || [])
        .map((f, i) => findingToHtml(f, !!sec.grouped, settings, sec.bulletStyle, i))
        .join("");
      return `${header}${body}`;
    })
    .join("");
  return inlineTextBoxes(raw);
}

export function buildPatientLine(patient?: Patient | null): string {
  if (!patient) return "";
  const bits = [
    patient.name,
    patient.mrn ? `MRN ${patient.mrn}` : "",
    patient.dob ? `DOB ${patient.dob}` : "",
    patient.sex,
    patient.accession ? `Acc ${patient.accession}` : "",
  ].filter(Boolean);
  return bits.join("  ·  ");
}

// Labeled, left-aligned patient header for the extracted report (one
// "Label: value" per line) — mirrors a conventional report letterhead. Only
// the fields that are present are shown.
export function buildPatientBlockHtml(patient?: Patient | null): string {
  if (!patient) return "";
  const rows: Array<[string, string | undefined]> = [
    ["Patient name", patient.name],
    ["MRN", patient.mrn],
    ["Date of birth", patient.dob],
    ["Sex", patient.sex],
    ["Study", patient.studyDescription],
    ["Modality", patient.modality],
    ["Accession", patient.accession],
  ];
  const lines = rows
    .filter(([, v]) => v && String(v).trim())
    .map(
      ([label, v]) =>
        `<div style="margin:1px 0"><strong>${label}:</strong> ${escapeText(String(v))}</div>`
    )
    .join("");
  if (!lines) return "";
  return `<div style="margin:0 0 12px">${lines}</div>`;
}

// The radiologist's sign-off (Settings page) — BOLD at the end of the report,
// one line per row of the signature text.
export function buildSignatureHtml(settings: ReportSettings): string {
  const sig = (settings.signature || "").trim();
  if (!sig) return "";
  const lines = sig
    .split(/\r?\n/)
    .map((l) => `<div style="font-weight:bold;margin:1px 0">${escapeText(l)}</div>`)
    .join("");
  return `<div style="margin-top:32px">${lines}</div>`;
}

export function reportToHtml(
  title: string,
  sections: ReportSection[],
  patient: Patient | null | undefined,
  settings: ReportSettings
): string {
  const patientBlock = buildPatientBlockHtml(patient);
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeText(
    title
  )}</title></head><body style="font-family:${settings.fontFamily},Georgia,serif;font-size:${
    settings.fontSize
  }px;line-height:${settings.lineSpacing};max-width:760px;margin:24px auto;color:#1d1d1f${
    settings.defaultItalic ? ";font-style:italic" : ""
  }">
  ${patientBlock}
  <h2 style="text-align:center;margin:0 0 4px">${escapeText(title)}</h2>
  <hr/>
  ${sectionsToHtml(sections, settings)}
  ${buildSignatureHtml(settings)}
  </body></html>`;
}

export function reportToPlainText(
  title: string,
  sections: ReportSection[],
  patient: Patient | null | undefined,
  settings: ReportSettings
): string {
  const organG = bulletGlyph(settings.organBullet);
  const findG = bulletGlyph(settings.findingBullet);
  const subG = bulletGlyph(settings.subpointBullet);

  const lines: string[] = [];
  if (patient) {
    const rows: Array<[string, string | undefined]> = [
      ["Patient name", patient.name],
      ["MRN", patient.mrn],
      ["Date of birth", patient.dob],
      ["Sex", patient.sex],
      ["Study", patient.studyDescription],
      ["Modality", patient.modality],
      ["Accession", patient.accession],
    ];
    for (const [label, v] of rows) {
      if (v && String(v).trim()) lines.push(`${label}: ${v}`);
    }
    if (lines.length) lines.push("");
  }
  lines.push(title.toUpperCase());
  lines.push("");
  for (const sec of sections) {
    lines.push(sec.name.toUpperCase());
    if (sec.kind === "prose") {
      lines.push(htmlToText(sec.html || ""));
    } else {
      sec.findings?.forEach((f, i) => {
        const score = f.score ? ` [${f.score}]` : "";
        const itemText = (it: { text: string; score?: string }) =>
          `${htmlToText(it.text)}${it.score ? ` [${it.score}]` : ""}`;
        // Per-section style overrides the primary marker (organ when grouped,
        // finding bullet when flat), indexed by the finding's position.
        const primaryG = sec.bulletStyle ? listMarker(sec.bulletStyle, i) : organG;
        const flatG = sec.bulletStyle ? listMarker(sec.bulletStyle, i) : findG;
        if (sec.grouped && f.region) {
          if (f.items.length === 1) {
            lines.push(`${primaryG}   ${f.region}: ${itemText(f.items[0])}${score}`);
          } else {
            lines.push(`${primaryG}   ${f.region}:${score}`);
            for (const it of f.items) lines.push(`    ${findG}   ${itemText(it)}`);
          }
        } else {
          for (const it of f.items) lines.push(`${flatG}   ${itemText(it)}`);
        }
        for (const sp of f.subpoints || []) {
          const t = htmlToText(sp.text);
          if (t) lines.push(`        ${subG}   ${t}`);
        }
      });
    }
    lines.push("");
  }
  const sig = (settings.signature || "").trim();
  if (sig) {
    lines.push("");
    for (const l of sig.split(/\r?\n/)) lines.push(l);
  }
  return lines.join("\n").trim() + "\n";
}
