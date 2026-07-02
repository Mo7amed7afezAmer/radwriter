"use client";

import { useRef, useState } from "react";
import {
  AudioLines,
  Plus,
  Check,
  Quote,
  Minimize2,
  Keyboard,
  Zap,
  ClipboardCheck,
  CornerDownRight,
} from "lucide-react";
import MicrophoneButton, { type MicPhase } from "./MicrophoneButton";
import AudioWave from "./AudioWave";
import VoiceCommands from "./VoiceCommands";
import TemplateSelector from "@/components/templates/TemplateSelector";
import { startRecording, type Recording } from "@/utils/audio";
import { aiApi } from "@/services/ai.api";
import { useReportStore } from "@/store/reportStore";
import { useUiStore, type DictationWorkflow } from "@/store/uiStore";
import { NetworkError } from "@/lib/api/client";
import { htmlToText } from "@/lib/utils";
import type { DictationMode } from "@/types";

const STYLE_MODES: { id: DictationMode; label: string; icon: typeof Quote; desc: string }[] = [
  { id: "verbatim", label: "Verbatim", icon: Quote, desc: "Keep my words — fix grammar & punctuation only" },
  { id: "concise", label: "Concise", icon: Minimize2, desc: "Short, standard radiology phrasing" },
];

const WORKFLOWS: { id: DictationWorkflow; label: string; icon: typeof Zap }[] = [
  { id: "instant", label: "Instant", icon: Zap },
  { id: "review", label: "Review", icon: ClipboardCheck },
];

export default function DictationPanel() {
  const mode = useReportStore((s) => s.mode);
  const setMode = useReportStore((s) => s.setMode);
  const insertStructured = useReportStore((s) => s.insertStructured);
  const newReport = useReportStore((s) => s.newReport);

  const workflow = useUiStore((s) => s.workflow);
  const setWorkflow = useUiStore((s) => s.setWorkflow);
  const notify = useUiStore((s) => s.notify);

  const [phase, setPhase] = useState<MicPhase>("idle");
  const [transcript, setTranscript] = useState("");
  const [result, setResult] = useState("");
  const [lastRegion, setLastRegion] = useState("report");
  const [showType, setShowType] = useState(false);
  const [typed, setTyped] = useState("");
  // Review workflow: dictated takes collect here (editable) until Apply.
  const [reviewText, setReviewText] = useState("");
  const [applying, setApplying] = useState(false);
  const recRef = useRef<Recording | null>(null);

  const reset = () => {
    recRef.current?.cancel();
    recRef.current = null;
    setPhase("idle");
    setTranscript("");
    setResult("");
    setReviewText("");
    setApplying(false);
  };

  const onNew = () => {
    reset();
    newReport();
    notify("New report started");
  };

  const runStructure = async (text: string) => {
    setPhase("processing");
    try {
      // sections read at call time (not subscribed) so the panel doesn't
      // re-render on every report edit
      const results = await aiApi.structure(text, mode, useReportStore.getState().sections);
      if (!results.length) {
        notify("Nothing to structure");
        setPhase("idle");
        return false;
      }
      insertStructured(results);
      const region =
        results.find((r) => r.kind === "findings" && r.region)?.region ||
        results.find((r) => r.kind === "prose")?.sectionName ||
        "report";
      setLastRegion(region);
      setResult(results.map((r) => `• ${htmlToText(r.text)}`).join("\n"));
      setPhase("done");
      notify("Inserted into report");
      return true;
    } catch (err) {
      notify(err instanceof Error ? `Structuring failed: ${err.message}` : "Structuring failed");
      setPhase("idle");
      return false;
    }
  };

  const onMic = async () => {
    if (phase === "listening") {
      // stop & process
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
        const text = await aiApi.transcribe(out.base64, out.mimeType);
        if (!text.trim()) {
          notify("No speech detected");
          setPhase("idle");
          return;
        }
        if (workflow === "review") {
          // collect in the review box; structure + insert happens on Apply
          setReviewText((prev) => (prev ? `${prev.trim()} ${text.trim()}` : text.trim()));
          setPhase("idle");
          notify("Added to review — edit or dictate more, then Apply");
          return;
        }
        setTranscript(text);
        await runStructure(text);
      } catch (err) {
        if (err instanceof NetworkError) {
          notify("AI backend offline — use “Type instead” below");
          setShowType(true);
        } else {
          const msg = err instanceof Error ? err.message : "";
          notify(msg ? `Transcription failed: ${msg.slice(0, 60)}` : "Transcription failed");
          setShowType(true);
        }
        setPhase("idle");
      }
      return;
    }
    if (phase === "processing") return;
    // start
    try {
      recRef.current = await startRecording();
      setTranscript("");
      setResult("");
      setPhase("listening");
    } catch {
      notify("Microphone access denied");
      setPhase("idle");
    }
  };

  const onApplyReview = async () => {
    const text = reviewText.trim();
    if (!text || applying) return;
    setApplying(true);
    setTranscript(text);
    const ok = await runStructure(text);
    if (ok) setReviewText("");
    setApplying(false);
  };

  const onTypedStructure = async () => {
    const text = typed.trim();
    if (!text) return;
    setTranscript(text);
    await runStructure(text);
    setTyped("");
  };

  const activeStyle = STYLE_MODES.find((m) => m.id === mode)!;
  const review = workflow === "review";

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* 1. Header row */}
      <div className="-mt-1 flex items-center gap-2 px-1 pb-3">
        <span
          className="grid h-8 w-8 place-items-center rounded-lg"
          style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
        >
          <AudioLines size={17} />
        </span>
        <h2 className="text-[16px] font-semibold" style={{ color: "var(--text)" }}>
          Scribe
        </h2>
        <button
          type="button"
          onClick={onNew}
          className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] transition hover:bg-[var(--hover)]"
          style={{ color: "var(--text)" }}
        >
          <Plus size={15} /> New
        </button>
      </div>

      {/* 2. Template selector */}
      <TemplateSelector />

      {/* workflow toggle: Instant (auto-insert) · Review (apply manually) */}
      <div className="mt-4 flex rounded-xl p-0.5" style={{ background: "var(--canvas)" }}>
        {WORKFLOWS.map((w) => {
          const Icon = w.icon;
          const active = workflow === w.id;
          return (
            <button
              key={w.id}
              onClick={() => setWorkflow(w.id)}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-[12px] font-medium transition"
              style={
                active
                  ? { background: "var(--panel)", color: "var(--text)", boxShadow: "var(--shadow-float)" }
                  : { color: "var(--text-muted)" }
              }
            >
              <Icon size={13} style={{ color: active ? "var(--accent)" : "var(--text-muted)" }} />
              {w.label}
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 px-1 text-[11px]" style={{ color: "var(--text-subtle)" }}>
        {review
          ? "Dictation collects below — review it, then Apply to insert"
          : "Dictation is structured and inserted automatically"}
      </p>

      {/* 3. Hero mic + status */}
      <div className="mt-2 flex flex-col items-center">
        <div className="mt-4">
          <MicrophoneButton phase={phase} onClick={onMic} />
        </div>
        <div className="mt-1 flex h-6 items-center gap-2 text-[12px]">
          {phase === "idle" && (
            <span style={{ color: "var(--text-subtle)" }}>Tap to dictate your findings</span>
          )}
          {phase === "listening" && (
            <span className="flex items-center gap-2 uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>
              <AudioWave /> Listening
            </span>
          )}
          {phase === "processing" && (
            <span className="flex items-center gap-2" style={{ color: "var(--text-muted)" }}>
              <span
                className="spin inline-block"
                style={{ width: 13, height: 13, borderRadius: 999, border: "2px solid var(--ring)", borderTopColor: "var(--accent)" }}
              />
              {review && !applying ? "Transcribing" : `Structuring · ${activeStyle.label}`}
            </span>
          )}
          {phase === "done" && (
            <span className="flex items-center gap-1" style={{ color: "var(--accent)" }}>
              <Check size={14} /> Inserted into {lastRegion}
            </span>
          )}
        </div>
        {!review && (
          <button
            onClick={() => setShowType((v) => !v)}
            className="mt-1 inline-flex items-center gap-1 text-[11px]"
            style={{ color: "var(--text-subtle)" }}
          >
            <Keyboard size={12} /> Type instead
          </button>
        )}
      </div>

      {/* Review box: the transcript collects here until Apply */}
      {review && (
        <div className="animate-in mt-3 rounded-xl p-2" style={{ background: "var(--canvas)" }}>
          <div className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wide" style={{ color: "var(--text-subtle)" }}>
            Review
          </div>
          <textarea
            value={reviewText}
            onChange={(e) => setReviewText(e.target.value)}
            placeholder="Dictate or type — the transcript appears here for review before it goes into the report…"
            rows={5}
            className="w-full resize-none bg-transparent px-1 text-[13px] leading-relaxed outline-none"
            style={{ color: "var(--text)" }}
          />
          <div className="flex items-center justify-end gap-1.5">
            {reviewText.trim() && (
              <button
                onClick={() => setReviewText("")}
                disabled={applying}
                className="rounded-lg px-2.5 py-1.5 text-[12px] transition hover:bg-[var(--hover)] disabled:opacity-40"
                style={{ color: "var(--text-muted)" }}
              >
                Clear
              </button>
            )}
            <button
              onClick={onApplyReview}
              disabled={!reviewText.trim() || applying}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium text-white transition disabled:opacity-40"
              style={{ background: "var(--accent)" }}
            >
              <CornerDownRight size={13} /> Apply
            </button>
          </div>
        </div>
      )}

      {/* typed fallback (instant workflow) */}
      {showType && !review && (
        <div className="animate-in mt-3 rounded-xl p-2" style={{ background: "var(--canvas)" }}>
          <textarea
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="Type or paste your dictation, e.g. “CT chest performed without contrast. 8 mm spiculated nodule in the right upper lobe…”"
            rows={3}
            className="w-full resize-none bg-transparent text-[13px] outline-none"
            style={{ color: "var(--text)" }}
          />
          <div className="flex justify-end">
            <button
              onClick={onTypedStructure}
              className="rounded-lg px-3 py-1.5 text-[12px] font-medium text-white"
              style={{ background: "var(--accent)" }}
            >
              Structure
            </button>
          </div>
        </div>
      )}

      {/* 4. Structuring segmented control */}
      <div className="mt-5">
        <div className="mb-1.5 text-[12px] font-medium" style={{ color: "var(--text-muted)" }}>
          Structuring
        </div>
        <div className="flex gap-1 rounded-xl p-1" style={{ background: "var(--canvas)" }}>
          {STYLE_MODES.map((m) => {
            const Icon = m.icon;
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                onClick={() => setMode(m.id)}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-[12px] font-medium transition"
                style={
                  active
                    ? { background: "var(--panel)", color: "var(--text)", boxShadow: "var(--shadow-float)" }
                    : { color: "var(--text-muted)" }
                }
              >
                <Icon size={14} style={{ color: active ? "var(--accent)" : "var(--text-muted)" }} />
                {m.label}
              </button>
            );
          })}
        </div>
        <p className="mt-1.5 px-1 text-[11px]" style={{ color: "var(--text-subtle)" }}>
          {activeStyle.desc}
        </p>
      </div>

      {/* 5. Transcript / result card */}
      {((phase === "processing" && transcript) || (phase === "done" && result)) && (
        <div
          className="animate-in mt-4 rounded-xl p-3 text-[12px] leading-relaxed"
          style={{ background: "var(--canvas)", color: "var(--text-muted)" }}
        >
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide" style={{ color: "var(--text-subtle)" }}>
            {phase === "done" ? "Structured" : "Transcript"}
          </div>
          <div className="whitespace-pre-wrap">{phase === "done" ? result : transcript}</div>
        </div>
      )}

      {/* 6. Voice commands */}
      <div className="mt-auto pt-4">
        <VoiceCommands />
      </div>
    </div>
  );
}
