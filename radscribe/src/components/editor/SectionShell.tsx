"use client";

import type { ReactNode } from "react";
import EditableText from "@/components/ui/EditableText";

// SectionShell (§9). Plain header + body. NO drag handle, NO collapse button at
// the section level. The header name is editable when `onRename` is provided
// (every section heading can be renamed inline, per radiologist preference).
export default function SectionShell({
  name,
  onRename,
  actions,
  children,
}: {
  name: string;
  onRename?: (value: string) => void;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const headingClass =
    "text-[12px] font-bold uppercase tracking-[0.08em] text-[color:var(--text)]";
  return (
    <section className="mb-7">
      <div className="flex items-center gap-2 mb-2">
        {onRename ? (
          <EditableText
            value={name}
            onChange={onRename}
            placeholder="Section name"
            ariaLabel="Section name"
            className={`${headingClass} min-w-[3ch] rounded outline-none focus:bg-[var(--hover)]`}
          />
        ) : (
          <h3 className={headingClass}>{name}</h3>
        )}
        {actions && <div className="ml-auto flex items-center gap-1">{actions}</div>}
      </div>
      {children}
    </section>
  );
}
