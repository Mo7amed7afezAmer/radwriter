"use client";

import { useEffect, useRef } from "react";
import { useEditorRegistry } from "@/components/editor/editor-context";
import { sanitizeHtml } from "@/lib/sanitize";

interface Props {
  value: string;
  onChange: (v: string) => void;
  rich?: boolean; // rich = innerHTML + registers with the editor registry
  placeholder?: string;
  className?: string;
  findingId?: string;
  sectionId?: string;
  ariaLabel?: string;
}

// EditableText (§9). Plain mode commits/reads innerText; rich mode commits/reads
// innerHTML and, on focus, registers itself as the active NATIVE editable so the
// toolbar's dual routing reaches findings bullets (and records the active finding
// id for the Score / Image tools, §9a).
export default function EditableText({
  value,
  onChange,
  rich,
  placeholder,
  className,
  findingId,
  sectionId,
  ariaLabel,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const focused = useRef(false);
  const registry = useEditorRegistry();

  useEffect(() => {
    const el = ref.current;
    if (!el || focused.current) return;
    if (rich) {
      // template/report HTML is untrusted (may originate from uploaded docs
      // or shared templates) — sanitize at the innerHTML trust boundary
      const clean = sanitizeHtml(value || "");
      if (el.innerHTML !== clean) el.innerHTML = clean;
    } else if (el.innerText !== value) {
      el.innerText = value || "";
    }
  }, [value, rich]);

  const commit = () => {
    const el = ref.current;
    if (!el) return;
    onChange(rich ? el.innerHTML : el.innerText || "");
  };

  return (
    <div
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      data-rich={rich ? "" : undefined}
      data-empty={!value ? "true" : "false"}
      data-placeholder={placeholder}
      role="textbox"
      aria-label={ariaLabel}
      tabIndex={0}
      className={className}
      onInput={commit}
      onFocus={() => {
        focused.current = true;
        if (rich && ref.current) registry.focusNative(ref.current, findingId, sectionId);
      }}
      onBlur={() => {
        focused.current = false;
        commit();
      }}
    />
  );
}
