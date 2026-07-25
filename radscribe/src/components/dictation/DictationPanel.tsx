"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Check, Keyboard, CornerDownRight, Plus } from "lucide-react";
import MicrophoneButton, { type MicPhase } from "./MicrophoneButton";
import AudioWave from "./AudioWave";
import TemplateSelector from "@/components/templates/TemplateSelector";
import { usePushToTalk } from "@/hooks/usePushToTalk";
import { startRecording, type Recording } from "@/utils/audio";
import { aiApi } from "@/services/ai.api";
import { useReportStore } from "@/store/reportStore";
import { useUiStore, type DictationWorkflow } from "@/store/uiStore";
import { ApiError, NetworkError } from "@/lib/api/client";
import { htmlToText } from "@/lib/utils";
import type { DictationMode } from "@/types";
import UsageCard from "@/components/billing/UsageCard";
import { useSubscriptionStore } from "@/store/subscriptionStore";
import {
  applyLiveDocumentEdits,
  getLiveDocumentTree,
} from "@/components/report-editor/document-ai-bridge";

const STYLE_MODES: { id: DictationMode; label: string; desc: string }[] = [
  { id: "verbatim", label: "Verbatim", desc: "Keep my words — fix grammar & punctuation only" },
  { id: "concise", label: "Concise", desc: "Short, standard radiology phrasing" },
];

const WORKFLOWS: { id: DictationWorkflow; label: string }[] = [
  { id: "instant", label: "Instant" },
  { id: "review", label: "Review" },
];

// Minimal text-only segmented control shared by the Workflow and Style rows.
function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="flex rounded-full p-0.5" style={{ background: "var(--panel-2)" }}>
      {options.map((o) => {
        const active = value === o.id;
        return (
          <button
            key={o.id}
            onClick={() => onChange(o.id)}
            className="flex-1 rounded-full py-1.5 text-[12px] font-medium transition"
            style={
              active
                ? { background: "var(--panel)", color: "var(--text)", boxShadow: "var(--shadow-float)" }
                : { color: "var(--text-muted)" }
            }
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export default function DictationPanel() {
  const mode = useReportStore((s) => s.mode);
  const setMode = useReportStore((s) => s.setMode);
  const newReport = useReportStore((s) => s.newReport);
  const activeReportId = useReportStore((s) => s.activeReportId);
  const structuringInstructions = useReportStore(
    (s) => s.settings.structuringInstructions || ""
  );

  const workflow = useUiStore((s) => s.workflow);
  const setWorkflow = useUiStore((s) => s.setWorkflow);
  const notify = useUiStore((s) => s.notify);
  const acquireMicrophone = useUiStore((s) => s.acquireMicrophone);
  const releaseMicrophone = useUiStore((s) => s.releaseMicrophone);

  const [phase, setPhase] = useState<MicPhase>("idle");
  const [transcript, setTranscript] = useState("");
  const [result, setResult] = useState("");
  const [lastRegion, setLastRegion] = useState("report");
  const [showType, setShowType] = useState(false);
  const [typed, setTyped] = useState("");
  // Review workflow: dictated takes collect here (editable) until Apply.
  const [reviewText, setReviewText] = useState("");
  const [applying, setApplying] = useState(false);
  const [limitReached, setLimitReached] = useState(false);
  const usage = useSubscriptionStore((s) => s.subscription?.usage);
  const recRef = useRef<Recording | null>(null);
  // Latest phase, readable synchronously from the push-to-talk callbacks.
  const phaseRef = useRef<MicPhase>(phase);
  phaseRef.current = phase;
  // Bumped on every stop/cancel/reset so an in-flight startRecording() (mic
  // permission still resolving) knows it was superseded and discards itself —
  // prevents a fast key tap from leaving the mic stuck open.
  const sessionRef = useRef(0);

  const runStructure = async (text: string) => {
    if (!activeReportId) {
      notify("The report is still being prepared; try again shortly");
      return false;
    }
    setPhase("processing");
    try {
      // Snapshot the canonical editor tree immediately before the call. This is
      // the full report, in order, with stable block-node ids.
      const document = getLiveDocumentTree();
      if (!document) {
        notify("Report editor is not ready");
        setPhase("idle");
        return false;
      }
      const results = await aiApi.structureDocument(
        text,
        mode,
        document,
        activeReportId,
        structuringInstructions
      );
      if (!results.length) {
        notify("Nothing to structure");
        setPhase("idle");
        return false;
      }
      // Resolve the returned ids against the live transaction document. Missing
      // or stale ids fail closed and can never fall back to a neighboring node.
      const applied = applyLiveDocumentEdits(results);
      if (!applied) {
        notify("Could not place the dictation safely");
        setPhase("idle");
        return false;
      }
      setLastRegion("report");
      setResult(results.map((r) => `• ${htmlToText(r.text)}`).join("\n"));
      setPhase("done");
      notify(applied === 1 ? "Inserted into report" : `Inserted ${applied} updates into report`);
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.code === "REPORT_LIMIT_REACHED") {
        setLimitReached(true);
        notify(err.message);
        setPhase("idle");
        return false;
      }
      notify(err instanceof Error ? `Structuring failed: ${err.message}` : "Structuring failed");
      setPhase("idle");
      return false;
    }
  };

  // Begin recording. Async (mic permission) so it may be superseded by a stop/
  // cancel before it resolves — the session token guards that race. Startable
  // from "idle" AND "done" (a previous take's result still on screen); only an
  // in-flight "listening"/"processing" take blocks a new one.
  const startDictation = async () => {
    if (phaseRef.current === "listening" || phaseRef.current === "processing") return;
    if (!acquireMicrophone("report")) {
      notify("Microphone is in use for selected text editing");
      return;
    }
    const session = ++sessionRef.current;
    let rec: Recording;
    try {
      rec = await startRecording();
    } catch {
      releaseMicrophone("report");
      notify("Microphone access denied");
      setPhase("idle");
      return;
    }
    if (sessionRef.current !== session) {
      // stopped/cancelled while getUserMedia was resolving — throw the take away
      rec.cancel();
      releaseMicrophone("report");
      return;
    }
    recRef.current = rec;
    setTranscript("");
    setResult("");
    setPhase("listening");
  };

  // Stop recording and run the transcription → (structure | review) pipeline.
  const stopDictation = async () => {
    if (phaseRef.current !== "listening") {
      // released before the recording spun up → discard the in-flight start
      sessionRef.current++;
      releaseMicrophone("report");
      return;
    }
    const rec = recRef.current;
    recRef.current = null;
    setPhase("processing");
    try {
      const out = await rec?.stop();
      releaseMicrophone("report");
      if (!out) {
        notify("No speech detected");
        setPhase("idle");
        return;
      }
      const text = await aiApi.transcribe(out.base64, out.mimeType, activeReportId || undefined);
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
    } finally {
      releaseMicrophone("report");
    }
  };

  // Abandon the current take without transcribing (chord/shortcut or lost focus).
  const cancelDictation = () => {
    sessionRef.current++;
    recRef.current?.cancel();
    recRef.current = null;
    releaseMicrophone("report");
    if (phaseRef.current === "listening") setPhase("idle");
  };

  // On-screen button stays a tap-to-toggle; the physical triggers below hold.
  const onMic = () => {
    if (phase === "listening") stopDictation();
    else if (phase !== "processing") startDictation();
  };

  // Push-to-talk: HOLD Ctrl (keyboard) or the bound external button to dictate.
  // Both are keyboard events to the browser, so they drive the same mic state.
  // Disabled while Settings is open so key-capture there can't trip the mic.
  // Store state is read transiently (getState) per key event so this panel
  // doesn't re-render when settings open/close or bindings change.
  usePushToTalk({
    getBindings: () => useUiStore.getState().pttBindings,
    isEnabled: () => !useUiStore.getState().settingsOpen,
    onStart: startDictation,
    onStop: stopDictation,
    onCancel: cancelDictation,
  });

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

  const activeStyle = STYLE_MODES.find((m) => m.id === mode) ?? STYLE_MODES[1];
  const review = workflow === "review";

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Template label + New (reset the editor for a fresh template pick) */}
      <div className="mb-2 flex items-center justify-between px-1">
        <div
          className="text-[11px] font-semibold uppercase tracking-[0.08em]"
          style={{ color: "var(--text-subtle)" }}
        >
          Template
        </div>
        <button
          type="button"
          onClick={() => {
            newReport();
            notify("Editor reset — pick a template to start");
          }}
          title="Reset the editor and start a new report"
          className="inline-flex h-6 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition hover:bg-[var(--hover)]"
          style={{ color: "var(--accent)" }}
        >
          <Plus size={12} /> New
        </button>
      </div>
      <TemplateSelector />

      {(limitReached || (usage && usage.limit > 0 && usage.used / usage.limit >= 0.9)) && (
        <div className="mt-3">
          <UsageCard compact />
          {limitReached && (
            <Link href="/pricing" className="mt-2 block text-center text-[12px] font-semibold" style={{ color: "var(--abnormal)" }}>
              Report limit reached · View upgrade options
            </Link>
          )}
        </div>
      )}

      {/* Hero mic + status */}
      <div className="mt-14 flex flex-col items-center gap-4">
        <MicrophoneButton phase={phase} onClick={onMic} />
        <div className="mt-4 flex h-6 items-center gap-2 text-[12px]">
          {phase === "idle" && (
            <span style={{ color: "var(--text-subtle)" }}>
              {review
                ? "Tap or hold to dictate — collects below for review"
                : "Tap, or hold Control to talk"}
            </span>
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
      </div>

      {/* Workflow toggle: Instant (auto-insert) · Review (apply manually) */}
      <div className="mt-6">
        <Segmented options={WORKFLOWS} value={workflow} onChange={setWorkflow} />
      </div>

      {/* Style toggle: Verbatim · Concise */}
      <div className="mt-2">
        <Segmented options={STYLE_MODES} value={mode} onChange={setMode} />
      </div>

      {/* Type instead */}
      {!review && (
        <button
          onClick={() => setShowType((v) => !v)}
          className="mt-4 inline-flex items-center justify-center gap-1 self-center text-[11px]"
          style={{ color: "var(--text-subtle)" }}
        >
          <Keyboard size={12} /> Type instead
        </button>
      )}

      {/* Review box: the transcript collects here until Apply */}
      {review && (
        <div className="animate-in mt-3 rounded-2xl p-2.5" style={{ background: "var(--panel)", boxShadow: "var(--shadow-float)" }}>
          <div className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-[0.08em]" style={{ color: "var(--text-subtle)" }}>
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
        <div className="animate-in mt-3 rounded-2xl p-2.5" style={{ background: "var(--panel)", boxShadow: "var(--shadow-float)" }}>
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

      {/* Transcript / result card */}
      {((phase === "processing" && transcript) || (phase === "done" && result)) && (
        <div
          className="animate-in mt-4 rounded-2xl p-3 text-[12px] leading-relaxed"
          style={{ background: "var(--panel)", boxShadow: "var(--shadow-float)", color: "var(--text-muted)" }}
        >
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.08em]" style={{ color: "var(--text-subtle)" }}>
            {phase === "done" ? "Structured" : "Transcript"}
          </div>
          <div className="whitespace-pre-wrap">{phase === "done" ? result : transcript}</div>
        </div>
      )}

    </div>
  );
}
