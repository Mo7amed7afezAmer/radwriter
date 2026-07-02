"use client";

import { useState } from "react";
import { useEditorRegistry } from "./editor-context";
import { INSERT_BULLET_GLYPHS } from "@/lib/bullets";
import { cn } from "@/lib/utils";

// Insert Bullet (§10) — DISTINCT from the list-style / bullet-formatting tools.
// Drops a single, literal bullet glyph at the caret (or replaces the selection
// with it) as ordinary editable text. It does NOT create or convert anything
// into a <ul>/<ol>; the glyph is just a character you can select, copy, and move.
// Routes through the editor registry so it lands in whichever surface is focused
// — TipTap prose or a native finding editable.
export default function InsertBulletButton() {
  const registry = useEditorRegistry();
  const [open, setOpen] = useState(false);

  const insert = (glyph: string) => {
    // A trailing space so the caret continues after the bullet as normal text.
    const text = `${glyph} `;
    registry.format({
      tiptap: (e) => e.chain().focus().insertContent(text).run(),
      native: () => document.execCommand("insertText", false, text),
    });
    setOpen(false);
  };

  return (
    <div className="relative">
      <button
        type="button"
        // preventDefault keeps the editor's selection/caret while the menu opens.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((v) => !v)}
        title="Insert bullet character"
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          "grid h-8 w-8 place-items-center rounded-lg text-[15px] leading-none transition",
          open ? "bg-[var(--active)]" : "hover:bg-[var(--hover)]"
        )}
        style={{ color: "var(--text)" }}
      >
        •
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div
            role="menu"
            className="animate-in absolute left-0 z-20 mt-1 flex gap-1 rounded-xl p-1.5"
            style={{ background: "var(--panel)", boxShadow: "var(--shadow-pop)" }}
          >
            {INSERT_BULLET_GLYPHS.map((g) => (
              <button
                key={g}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insert(g)}
                title={`Insert ${g}`}
                className="grid h-8 w-8 place-items-center rounded-lg text-[16px] leading-none transition hover:bg-[var(--hover)]"
                style={{ color: "var(--text)" }}
              >
                {g}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
