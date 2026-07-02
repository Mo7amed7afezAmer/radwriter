"use client";

import { Mic, Square } from "lucide-react";

export type MicPhase = "idle" | "listening" | "processing" | "done";

// MicrophoneButton (§7a) — modern 80×80 hero mic with glow + ripples.
export default function MicrophoneButton({
  phase,
  onClick,
}: {
  phase: MicPhase;
  onClick: () => void;
}) {
  const listening = phase === "listening";
  const processing = phase === "processing";
  const core = listening ? "#e5484d" : "var(--accent)";

  return (
    <div className="relative grid place-items-center" style={{ width: 120, height: 120 }}>
      {/* blurred glow halo */}
      <div
        className={!listening && !processing ? "mic-breathe" : ""}
        style={{
          position: "absolute",
          width: 96,
          height: 96,
          borderRadius: 9999,
          background: core,
          filter: "blur(22px)",
          opacity: 0.25,
        }}
      />
      <button
        type="button"
        onClick={onClick}
        aria-label={listening ? "Stop dictation" : "Start dictation"}
        className="relative grid place-items-center rounded-full transition-transform duration-150 hover:scale-105 active:scale-95"
        style={{
          width: 80,
          height: 80,
          color: "#fff",
          backgroundColor: core,
          backgroundImage:
            "linear-gradient(150deg, rgba(255,255,255,.24), transparent 55%)",
          boxShadow:
            "inset 0 1px 1px rgba(255,255,255,.35), inset 0 -2px 6px rgba(0,0,0,.18), 0 8px 22px rgba(0,0,0,.22)",
        }}
      >
        {listening && (
          <>
            <span className="mic-ripple" style={{ color: "#e5484d" }} />
            <span className="mic-ripple" style={{ color: "#e5484d", animationDelay: "0.9s" }} />
          </>
        )}
        {processing ? (
          <span
            className="spin"
            style={{
              width: 26,
              height: 26,
              borderRadius: 9999,
              border: "3px solid rgba(255,255,255,.4)",
              borderTopColor: "#fff",
            }}
          />
        ) : listening ? (
          <Square size={26} fill="#fff" />
        ) : (
          <Mic size={30} />
        )}
      </button>
    </div>
  );
}
