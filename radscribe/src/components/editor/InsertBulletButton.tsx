"use client";

import { useState } from "react";
import { ChevronDown, List } from "lucide-react";
import type { Editor } from "@tiptap/core";
import { useEditorRegistry } from "./editor-context";
import { INSERT_BULLET_GLYPHS, BULLET_LINE_RE } from "@/lib/bullets";
import { cn } from "@/lib/utils";

// Bullets (§10) — a Word-style split button, DISTINCT from the list-style
// gallery. The main button TOGGLES bullet lines on the paragraph(s) touched by
// the selection (add when any line lacks one, remove when every line has one),
// using the most recently picked glyph; the attached arrow opens the bullet
// library and applies the chosen glyph to those paragraphs (add or swap).
// The glyphs stay literal characters — selectable, copyable, movable, continued
// on Enter and indented with Tab by the BulletText extension — never a <ul>.
// In a native finding editable (which already carries its structural marker)
// the library inserts the glyph at the caret as before; toggle is prose-only.

const LAST_GLYPH_KEY = "radscribe-last-bullet";

function lastGlyph(): string {
  if (typeof window === "undefined") return INSERT_BULLET_GLYPHS[0];
  const g = window.localStorage.getItem(LAST_GLYPH_KEY) || "";
  return (INSERT_BULLET_GLYPHS as readonly string[]).includes(g)
    ? g
    : INSERT_BULLET_GLYPHS[0];
}

interface LineTarget {
  start: number; // first content position of the textblock
  match: RegExpExecArray | null; // existing bullet prefix, if any
}

// Every textblock the selection touches, with its current bullet prefix.
function selectedLines(editor: Editor): LineTarget[] {
  const { from, to } = editor.state.selection;
  const lines: LineTarget[] = [];
  editor.state.doc.nodesBetween(from, to, (node, pos) => {
    if (node.isTextblock) {
      lines.push({ start: pos + 1, match: BULLET_LINE_RE.exec(node.textContent) });
      return false;
    }
    return true;
  });
  return lines;
}

// Rewrite the bullet prefixes of the selected lines in ONE transaction, editing
// last-to-first so earlier positions stay valid. `glyph: null` removes.
function setLineBullets(editor: Editor, lines: LineTarget[], glyph: string | null) {
  editor
    .chain()
    .focus()
    .command(({ tr }) => {
      for (const line of [...lines].reverse()) {
        if (glyph === null) {
          if (line.match) tr.delete(line.start, line.start + line.match[0].length);
        } else if (line.match) {
          const [full, indent, , sep] = line.match;
          tr.insertText(indent + glyph + (sep || " "), line.start, line.start + full.length);
        } else {
          tr.insertText(`${glyph} `, line.start);
        }
      }
      return true;
    })
    .run();
}

export default function InsertBulletButton() {
  const registry = useEditorRegistry();
  const [open, setOpen] = useState(false);
  const [glyph, setGlyph] = useState<string>(lastGlyph);

  const rememberGlyph = (g: string) => {
    setGlyph(g);
    if (typeof window !== "undefined") window.localStorage.setItem(LAST_GLYPH_KEY, g);
  };

  // Main button — Word's Bullets toggle.
  const toggle = () => {
    registry.format({
      tiptap: (e) => {
        const lines = selectedLines(e);
        if (!lines.length) return;
        const allBulleted = lines.every((l) => l.match);
        setLineBullets(e, lines, allBulleted ? null : glyph);
      },
      // findings already render their own structural marker — just drop the
      // glyph at the caret like typing it
      native: () => document.execCommand("insertText", false, `${glyph} `),
    });
  };

  // Library pick — apply that glyph to the selected lines and remember it.
  const applyGlyph = (g: string) => {
    rememberGlyph(g);
    registry.format({
      tiptap: (e) => {
        const lines = selectedLines(e);
        if (lines.length) setLineBullets(e, lines, g);
      },
      native: () => document.execCommand("insertText", false, `${g} `),
    });
    setOpen(false);
  };

  return (
    <div className="relative flex">
      <button
        type="button"
        // preventDefault keeps the editor's selection/caret
        onMouseDown={(e) => e.preventDefault()}
        onClick={toggle}
        title="Bullets"
        className="grid h-8 w-8 place-items-center rounded-l-lg transition hover:bg-[var(--hover)]"
        style={{ color: "var(--text)" }}
      >
        <List size={16} />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((v) => !v)}
        title="Bullet library"
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          "grid h-8 w-3.5 place-items-center rounded-r-lg transition",
          open ? "bg-[var(--active)]" : "hover:bg-[var(--hover)]"
        )}
        style={{ color: "var(--text-muted)" }}
      >
        <ChevronDown size={11} />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div
            role="menu"
            className="animate-in absolute left-0 top-full z-20 mt-1 flex gap-1 rounded-xl p-1.5"
            style={{ background: "var(--panel)", boxShadow: "var(--shadow-pop)" }}
          >
            {INSERT_BULLET_GLYPHS.map((g) => (
              <button
                key={g}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyGlyph(g)}
                title={`Bullet ${g}`}
                className={cn(
                  "grid h-8 w-8 place-items-center rounded-lg text-[16px] leading-none transition hover:bg-[var(--hover)]",
                  g === glyph && "bg-[var(--active)]"
                )}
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
