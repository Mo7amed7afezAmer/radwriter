"use client";

import {
  createContext,
  useContext,
  useCallback,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Editor } from "@tiptap/react";

// ============================================================
// Editor registry (§10) — the toolbar drives whichever editor is
// focused. StructuredBlock (TipTap) calls focusTiptap; rich
// EditableText (findings) calls focusNative and records the active
// finding id so Score / Image tools know their target (§9a).
// ============================================================

type Mode = "tiptap" | "native" | null;

interface FormatDispatch {
  tiptap?: (editor: Editor) => void;
  native?: (el: HTMLElement) => void;
}

interface RegistryValue {
  active: Editor | null;
  activeEl: HTMLElement | null;
  mode: Mode;
  activeFindingId: string | null;
  activeSectionId: string | null;
  focusTiptap: (e: Editor) => void;
  focusNative: (el: HTMLElement, findingId?: string, sectionId?: string) => void;
  format: (d: FormatDispatch) => void;
}

const EditorRegistryContext = createContext<RegistryValue | null>(null);

export function EditorRegistryProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>(null);
  const activeRef = useRef<Editor | null>(null);
  const activeElRef = useRef<HTMLElement | null>(null);
  const [active, setActive] = useState<Editor | null>(null);
  const [activeEl, setActiveEl] = useState<HTMLElement | null>(null);
  const [activeFindingId, setActiveFindingId] = useState<string | null>(null);
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);

  const focusTiptap = useCallback((e: Editor) => {
    activeRef.current = e;
    activeElRef.current = null;
    setActive(e);
    setActiveEl(null);
    setMode("tiptap");
    setActiveFindingId(null);
    setActiveSectionId(null);
  }, []);

  const focusNative = useCallback(
    (el: HTMLElement, findingId?: string, sectionId?: string) => {
      activeElRef.current = el;
      activeRef.current = null;
      setActiveEl(el);
      setActive(null);
      setMode("native");
      setActiveFindingId(findingId ?? null);
      setActiveSectionId(sectionId ?? null);
    },
    []
  );

  const format = useCallback((d: FormatDispatch) => {
    if (activeRef.current && d.tiptap) {
      d.tiptap(activeRef.current);
      return;
    }
    if (activeElRef.current && d.native) {
      activeElRef.current.focus();
      d.native(activeElRef.current);
    }
  }, []);

  const value: RegistryValue = {
    active,
    activeEl,
    mode,
    activeFindingId,
    activeSectionId,
    focusTiptap,
    focusNative,
    format,
  };

  return (
    <EditorRegistryContext.Provider value={value}>
      {children}
    </EditorRegistryContext.Provider>
  );
}

export function useEditorRegistry(): RegistryValue {
  const ctx = useContext(EditorRegistryContext);
  if (!ctx) throw new Error("useEditorRegistry must be used within EditorRegistryProvider");
  return ctx;
}
