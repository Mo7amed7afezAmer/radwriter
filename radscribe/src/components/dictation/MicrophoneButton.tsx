"use client";

import { AudioLines, Square } from "lucide-react";

export type MicPhase = "idle" | "listening" | "processing" | "done";

// MicrophoneButton (§7a) — minimal flat hero mic. A single solid circle with
// the brand audio-lines glyph and a soft accent ring; no gradients, glows or
// ripples. Listening turns it red with a gentle pulse and a stop square.
export default function MicrophoneButton({
  phase,
  onClick,
}: {
  phase: MicPhase;
  onClick: () => void;
}) {
  const listening = phase === "listening";
  const processing = phase === "processing";

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={listening ? "Stop dictation" : "Start dictation"}
      className={`relative grid place-items-center rounded-full transition-all duration-200 hover:scale-[1.04] active:scale-95 ${
        listening ? "mic-live" : ""
      }`}
      style={{
        width: 64,
        height: 64,
        // Resting: a light (panel) circle carrying the accent glyph + soft halo.
        // Listening: solid red with a stop square.
        color: listening ? "#fff" : "var(--accent)",
        background: listening ? "#e5484d" : "var(--panel)",
        boxShadow: listening
          ? undefined
          : "var(--shadow-float), 0 0 0 8px var(--accent-soft)",
      }}
    >
      {processing ? (
        <span
          className="spin"
          style={{
            width: 22,
            height: 22,
            borderRadius: 9999,
            border: "2px solid var(--accent-soft)",
            borderTopColor: "var(--accent)",
          }}
        />
      ) : listening ? (
        <Square size={20} fill="#fff" strokeWidth={0} />
      ) : (
        <AudioLines size={26} strokeWidth={1.8} />
      )}
    </button>
  );
}
