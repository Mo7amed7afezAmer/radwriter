import { Node, Extension, mergeAttributes, type Editor } from "@tiptap/core";
import {
  INSERT_BULLET_GLYPHS,
  BULLET_INDENT_UNIT,
  BULLET_LINE_RE,
} from "@/lib/bullets";

// ============================================================
// Custom TipTap extensions (§10). Only TextBox survives — the
// InlineImage node, TextAlign, and Highlight are intentionally
// DROPPED (their tools were removed; images now live in the
// finding image rail, §9a).
// ============================================================

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    textBox: {
      toggleTextBox: () => ReturnType;
    };
  }
}

// ============================================================
// BulletText — makes literal bullet glyphs behave like a lightweight list while
// staying ordinary text. When a paragraph begins with one of the five bullet
// glyphs, Enter continues the bullet on the next line, and Tab / Shift-Tab
// indent / outdent AND swap the bullet glyph to the level's shape. The glyphs
// and indent (nbsp) are real characters — selectable, copyable, movable — not a
// list node, so nothing is converted into a <ul>.
// ============================================================

const GLYPHS = INSERT_BULLET_GLYPHS as readonly string[];

interface BulletLineInfo {
  indent: string;
  bullet: string;
  sep: string;
  prefixLen: number;
  blockStart: number;
  rest: string;
  level: number;
}

// Read the bullet prefix of the paragraph the caret is in (null if none).
function readBulletLine(editor: Editor): BulletLineInfo | null {
  const { $from } = editor.state.selection;
  const parent = $from.parent;
  if (!parent.isTextblock) return null;
  const m = BULLET_LINE_RE.exec(parent.textContent);
  if (!m) return null;
  const [full, indent, bullet, sep] = m;
  return {
    indent,
    bullet,
    sep,
    prefixLen: full.length,
    blockStart: $from.start(),
    rest: parent.textContent.slice(full.length),
    level: Math.round(indent.length / BULLET_INDENT_UNIT.length),
  };
}

// Rewrite the leading indent + bullet for a new indent level (glyph follows the
// level), preserving the separator after the bullet.
function setLevel(editor: Editor, info: BulletLineInfo, level: number) {
  const lvl = Math.max(0, Math.min(level, GLYPHS.length - 1));
  const prefix = BULLET_INDENT_UNIT.repeat(lvl) + GLYPHS[lvl] + (info.sep || " ");
  editor
    .chain()
    .focus()
    .command(({ tr }) => {
      tr.insertText(prefix, info.blockStart, info.blockStart + info.prefixLen);
      return true;
    })
    .run();
}

export const BulletText = Extension.create({
  name: "bulletText",
  priority: 1000, // beat StarterKit's Enter / list Tab handlers on bullet lines

  addKeyboardShortcuts() {
    return {
      Enter: () => {
        const info = readBulletLine(this.editor);
        if (!info) return false;
        if (info.rest.trim() === "") {
          // Empty bullet: outdent one level, or clear the bullet at level 0.
          if (info.level > 0) {
            setLevel(this.editor, info, info.level - 1);
          } else {
            this.editor
              .chain()
              .focus()
              .command(({ tr }) => {
                tr.delete(info.blockStart, info.blockStart + info.prefixLen);
                return true;
              })
              .run();
          }
          return true;
        }
        // Continue the list: new paragraph pre-filled with the same bullet prefix.
        const prefix = info.indent + info.bullet + (info.sep || " ");
        this.editor.chain().focus().splitBlock().insertContent(prefix).run();
        return true;
      },
      Tab: () => {
        const info = readBulletLine(this.editor);
        if (!info) return false; // not a bullet line → default Tab behavior
        setLevel(this.editor, info, info.level + 1);
        return true;
      },
      "Shift-Tab": () => {
        const info = readBulletLine(this.editor);
        if (!info || info.level === 0) return false;
        setLevel(this.editor, info, info.level - 1);
        return true;
      },
    };
  },
});

// TextBox — draws ONE rectangle around the whole selected block(s), like Word's
// "border" on a paragraph (see the boxed impression in the sample). It's a
// block-level WRAPPER node (same mechanism as a blockquote), not an inline mark,
// so a multi-line selection gets a single continuous border instead of a broken
// per-line box. Toggling again removes the box (unwraps).
export const TextBox = Node.create({
  name: "textBox",
  group: "block",
  content: "block+",
  defining: true,

  parseHTML() {
    // Parse both the new block wrapper and any legacy inline span boxes.
    return [{ tag: "div.text-box" }, { tag: "span.text-box" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { class: "text-box" }), 0];
  },

  addCommands() {
    return {
      toggleTextBox:
        () =>
        ({ commands }) =>
          commands.toggleWrap(this.name),
    };
  },
});
