"use client";

import { useEffect, useMemo, useRef } from "react";
import { useReportStore } from "@/store/reportStore";
import { useEditorRegistry } from "./editor-context";
import type { ReportSection, Finding, FindingItem } from "@/types";
import { unwrapTextBox, wrapTextBox } from "@/lib/text-box";
import { sanitizeHtml } from "@/lib/sanitize";

// EditableFinding — renders a whole finding (bullet + organ + colon + text) as
// ONE rich contentEditable, so the bullet and colon are real, selectable text: a
// radiologist can select/copy/delete the entire finding in a single sweep, and
// the caret moves through the bullet and colon like any other character. On every
// edit the line is parsed back into the store's `region` (organ) and item text,
// keeping dictation, revert, and export working unchanged.
//
// Used for SINGLE-item findings (grouped → "• Organ: text"; flat → "• text").
// Multi-item organs keep the headline + sub-bullet layout.

// Glyphs that may lead a finding line (all bullet shapes we render), stripped
// when parsing the organ back out.
const LEAD_GLYPHS = "•◦▪▫▲■–—→◆";
const STRIP_LEAD = new RegExp(`^[\\s\\u00A0]*[${LEAD_GLYPHS}]?[\\s\\u00A0]*`);
// The organ + colon live inside the leading <strong>; splitting just after the
// colon can leave an empty tail tag (e.g. "<strong></strong>") plus a separator
// space in front of the finding text — strip those leading empties/whitespace.
const STRIP_LEADING_EMPTY = /^(?:\s|&nbsp;|<([a-zA-Z]+)(?:\s[^>]*)?>\s*<\/\1>)+/;
function cleanLead(html: string): string {
  return html.replace(STRIP_LEADING_EMPTY, "");
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// Default gap between the bullet and the organ/finding text: 3 spaces (nbsp so
// they don't collapse), matching the export.
const BULLET_GAP = "   ";

function serialize(
  grouped: boolean,
  region: string,
  textHtml: string,
  glyph: string,
  scale: number
): string {
  // The bullet is real text but rendered LARGER (per its shape's scale) via an
  // inline font-size; it still reads back through textContent, so parsing is
  // unaffected.
  const g = scale && scale !== 1 ? `<span style="font-size:${scale}em">${glyph}</span>` : glyph;
  const bullet = `${g}${BULLET_GAP}`;
  // A brand-new empty row renders as just the bullet (no dangling ":") - typing
  // "Organ: text" parses back into region + text via the colon split.
  if (grouped && !region && !textHtml) return bullet;
  // A text fully wrapped in a text-box means the FINDING is boxed: hoist the
  // border around the whole line so bullet + organ + text sit inside it.
  const boxedInner = unwrapTextBox(textHtml);
  const inner = boxedInner !== null ? cleanLead(boxedInner) : textHtml;
  const line = grouped
    ? `${bullet}<strong>${escapeHtml(region)}:</strong> ${inner}`
    : `${bullet}${inner}`;
  return boxedInner !== null ? wrapTextBox(line) : line;
}

// Map a global text offset within `root` to a concrete (node, offset) DOM point.
function pointAtTextOffset(root: HTMLElement, target: number): { node: Node; offset: number } {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let acc = 0;
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const len = node.textContent?.length ?? 0;
    if (acc + len >= target) return { node, offset: target - acc };
    acc += len;
  }
  return { node: root, offset: root.childNodes.length };
}

// The rich HTML from a global text offset to the end of `root` (preserves any
// inline formatting the finding text carries — bold, italic, box, etc.).
function htmlFrom(root: HTMLElement, textOffset: number): string {
  const start = pointAtTextOffset(root, textOffset);
  const range = document.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(root, root.childNodes.length);
  const holder = document.createElement("div");
  holder.appendChild(range.cloneContents());
  return holder.innerHTML;
}

function parse(el: HTMLElement, grouped: boolean): { region: string; textHtml: string } {
  const text = el.textContent ?? "";
  if (!grouped) {
    // flat: strip the leading bullet, the rest (rich) is the finding text.
    const lead = (text.match(STRIP_LEAD)?.[0] ?? "").length;
    return { region: "", textHtml: cleanLead(htmlFrom(el, lead)) };
  }
  const colon = text.indexOf(":");
  if (colon === -1) {
    return { region: text.replace(STRIP_LEAD, "").trim(), textHtml: "" };
  }
  const region = text.slice(0, colon).replace(STRIP_LEAD, "").trim();
  // Everything after the organ's colon is the finding text (rich formatting kept).
  const after = cleanLead(htmlFrom(el, colon + 1));
  return { region, textHtml: after };
}

export default function EditableFinding({
  section,
  finding,
  item,
  grouped,
  glyph,
  scale,
  className,
}: {
  section: ReportSection;
  finding: Finding;
  item: FindingItem;
  grouped: boolean;
  glyph: string;
  scale: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const focused = useRef(false);
  const registry = useEditorRegistry();
  const setFindingHeading = useReportStore((s) => s.setFindingHeading);
  const setFindingItemText = useReportStore((s) => s.setFindingItemText);

  // item.text is untrusted HTML (template/AI-sourced) — sanitize before it
  // ever reaches innerHTML below
  const html = useMemo(
    () => sanitizeHtml(serialize(grouped, finding.region, item.text, glyph, scale)),
    [grouped, finding.region, item.text, glyph, scale]
  );

  // Push store → DOM only when this field isn't being actively edited, so the
  // caret is never clobbered mid-typing.
  useEffect(() => {
    const el = ref.current;
    if (!el || focused.current) return;
    if (el.innerHTML !== html) el.innerHTML = html;
  }, [html]);

  const commit = () => {
    const el = ref.current;
    if (!el) return;
    const { region, textHtml } = parse(el, grouped);
    if (grouped && region !== finding.region) {
      setFindingHeading(section.id, finding.id, region);
    }
    if (textHtml !== item.text) {
      setFindingItemText(section.id, finding.id, item.id, textHtml);
    }
  };

  return (
    <div
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      data-rich=""
      role="textbox"
      aria-label={grouped ? "Finding (organ, bullet and text)" : "Finding text"}
      tabIndex={0}
      className={className}
      onInput={commit}
      onFocus={() => {
        focused.current = true;
        if (ref.current) registry.focusNative(ref.current, finding.id, section.id);
      }}
      onBlur={() => {
        focused.current = false;
        commit();
      }}
    />
  );
}
