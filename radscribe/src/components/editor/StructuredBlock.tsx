"use client";

import { useEffect } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import CharacterCount from "@tiptap/extension-character-count";
import { TextBox, BulletText } from "./tiptap-extensions";
import { useEditorRegistry } from "./editor-context";

interface Props {
  html: string;
  placeholder?: string;
  onChange: (html: string) => void;
}

// A prose section body (§9). Rich text via TipTap; registers with the
// editor registry on focus so the toolbar's dual-routing reaches it.
export default function StructuredBlock({ html, placeholder, onChange }: Props) {
  const registry = useEditorRegistry();

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit, // v3 bundles Underline — do NOT add a separate underline ext
      Placeholder.configure({ placeholder: placeholder || "Dictate or type…" }),
      CharacterCount,
      TextBox,
      BulletText,
    ],
    content: html || "<p></p>",
    onUpdate: ({ editor }) => onChange(editor.getHTML()),
    onFocus: ({ editor }) => registry.focusTiptap(editor),
    editorProps: {
      attributes: { class: "report-prose focus:outline-none min-h-[1.6em]" },
    },
  });

  // Sync external content changes (template switch, dictation insert) without
  // clobbering the caret while the user is actively typing in this block.
  useEffect(() => {
    if (!editor) return;
    const current = editor.getHTML();
    if (html !== current && !editor.isFocused) {
      editor.commands.setContent(html || "<p></p>", { emitUpdate: false });
    }
  }, [html, editor]);

  return <EditorContent editor={editor} />;
}
