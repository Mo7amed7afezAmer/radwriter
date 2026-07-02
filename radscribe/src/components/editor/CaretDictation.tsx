"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AudioWaveform, Square } from "lucide-react";
import { startRecording, type Recording } from "@/utils/audio";
import { aiApi } from "@/services/ai.api";
import { useEditorRegistry } from "./editor-context";
import { useUiStore } from "@/store/uiStore";
import { NetworkError } from "@/lib/api/client";

type Phase = "idle" | "recording" | "processing";

interface SavedCaret {
  mode: "tiptap" | "native";
  host: HTMLElement;
  range: Range;
}

// Cursor-anchored micro-dictation: when the caret is placed anywhere in the
// report, a small wavy-audio icon floats just above it. Clicking it records a
// short dictation; the transcription (grammar/punctuation corrected, NOT
// re-structured) is inserted at the caret. Works in both TipTap prose blocks
// and the native contentEditable findings.
export default function CaretDictation() {
  const registry = useEditorRegistry();
  const notify = useUiStore((s) => s.notify);

  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const phaseRef = useRef<Phase>("idle");
  phaseRef.current = phase;

  const savedRef = useRef<SavedCaret | null>(null);
  const recRef = useRef<Recording | null>(null);

  const computeCaret = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    const range = sel.getRangeAt(0);
    const startEl =
      range.startContainer.nodeType === 1
        ? (range.startContainer as HTMLElement)
        : range.startContainer.parentElement;
    const host = startEl?.closest<HTMLElement>(
      ".ProseMirror, [contenteditable='true'], [contenteditable='']"
    );
    if (!host || !host.closest(".report-doc")) return null;
    const mode: "tiptap" | "native" = host.classList.contains("ProseMirror")
      ? "tiptap"
      : "native";

    let rect = range.getBoundingClientRect();
    if (!rect || (rect.top === 0 && rect.left === 0 && rect.width === 0)) {
      rect = range.getClientRects()[0] || host.getBoundingClientRect();
    }
    return { host, range: range.cloneRange(), mode, rect };
  }, []);

  const refresh = useCallback(() => {
    if (phaseRef.current !== "idle") return; // freeze the icon while busy
    const info = computeCaret();
    if (!info) {
      savedRef.current = null;
      setAnchor(null);
      return;
    }
    savedRef.current = { mode: info.mode, host: info.host, range: info.range };
    const iconH = 30;
    const gap = 8;
    let y = info.rect.top - iconH - gap;
    if (y < 8) y = info.rect.bottom + gap; // flip below if near the top
    const x = Math.max(8, Math.min(info.rect.left - 4, window.innerWidth - 44));
    setAnchor({ x, y });
  }, [computeCaret]);

  useEffect(() => {
    const onSel = () => requestAnimationFrame(refresh);
    const onScroll = () => {
      if (phaseRef.current === "idle") refresh();
    };
    document.addEventListener("selectionchange", onSel);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("selectionchange", onSel);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [refresh]);

  useEffect(() => () => recRef.current?.cancel(), []);

  const insertText = useCallback(
    (text: string) => {
      const saved = savedRef.current;
      if (!text || !saved) return;

      if (saved.mode === "tiptap" && registry.active) {
        const ed = registry.active;
        const { $from } = ed.state.selection;
        const prev = ($from.nodeBefore?.text || "").slice(-1);
        const lead =
          $from.parentOffset > 0 && prev && !/\s/.test(prev) && !/[([{“"']/.test(prev)
            ? " "
            : "";
        ed.chain().focus().insertContent(lead + text).run();
        return;
      }

      if (saved.mode === "native") {
        saved.host.focus();
        const sel = window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(saved.range);
        }
        let lead = "";
        const r = saved.range;
        if (r.startContainer.nodeType === 3 && r.startOffset > 0) {
          const prev = (r.startContainer.textContent || "")[r.startOffset - 1];
          if (prev && !/\s/.test(prev) && !/[([{“"']/.test(prev)) lead = " ";
        }
        document.execCommand("insertText", false, lead + text);
        saved.host.dispatchEvent(new Event("input", { bubbles: true }));
      }
    },
    [registry]
  );

  const onIconClick = async () => {
    if (phase === "processing") return;

    if (phase === "recording") {
      const rec = recRef.current;
      recRef.current = null;
      setPhase("processing");
      try {
        const out = await rec?.stop();
        if (!out) {
          notify("No speech detected");
          setPhase("idle");
          return;
        }
        const text = (await aiApi.transcribe(out.base64, out.mimeType)).trim();
        if (!text) {
          notify("No speech detected");
          setPhase("idle");
          return;
        }
        insertText(text);
        notify("Inserted at cursor");
      } catch (err) {
        notify(err instanceof NetworkError ? "AI backend offline" : "Transcription failed");
      } finally {
        setPhase("idle");
        // re-anchor to the new caret position after insertion
        requestAnimationFrame(refresh);
      }
      return;
    }

    // idle → start a short recording at the saved caret
    if (!savedRef.current) return;
    try {
      recRef.current = await startRecording();
      setPhase("recording");
    } catch {
      notify("Microphone access denied");
      setPhase("idle");
    }
  };

  if (!anchor) return null;

  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()} // keep the caret/selection alive
      onClick={onIconClick}
      title={
        phase === "recording"
          ? "Stop & insert"
          : phase === "processing"
          ? "Transcribing…"
          : "Dictate at cursor"
      }
      aria-label="Dictate at cursor"
      className={`fixed z-40 grid h-7 w-7 place-items-center rounded-full text-white transition-transform hover:scale-110 ${
        phase === "recording" ? "mic-live" : ""
      }`}
      style={{
        left: anchor.x,
        top: anchor.y,
        backgroundColor: phase === "recording" ? "#e5484d" : "var(--accent)",
        boxShadow: "0 4px 14px rgba(0,0,0,.28)",
      }}
    >
      {phase === "processing" ? (
        <span
          className="spin"
          style={{
            width: 13,
            height: 13,
            borderRadius: 9999,
            border: "2px solid rgba(255,255,255,.4)",
            borderTopColor: "#fff",
          }}
        />
      ) : phase === "recording" ? (
        <Square size={11} fill="#fff" />
      ) : (
        <AudioWaveform size={15} />
      )}
    </button>
  );
}
