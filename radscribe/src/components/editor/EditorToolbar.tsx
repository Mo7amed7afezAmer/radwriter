"use client";

import { useRef, useState, type ReactNode } from "react";
import {
  Undo2,
  Redo2,
  Bold,
  Italic,
  Underline,
  ListOrdered,
  ImagePlus,
  Square,
  Copy,
  Check,
  Download,
  Send,
  CircleCheck,
} from "lucide-react";
import { useEditorRegistry } from "./editor-context";
import ListStylePicker from "./ListStylePicker";
import InsertBulletButton from "./InsertBulletButton";
import { useReportStore } from "@/store/reportStore";
import { useUiStore } from "@/store/uiStore";
import { usePatientStore } from "@/store/patientStore";
import { useUsageStore } from "@/store/usageStore";
import { exportService } from "@/services/exportService";
import { buildPatientLine } from "@/lib/report-format";
import { cn } from "@/lib/utils";

const FONTS = ["Georgia", "Times New Roman", "Calibri", "Arial", "Helvetica", "System"];
const SIZES = [12, 13, 14, 15, 16, 18, 20];

function Sep() {
  return <span className="mx-1 h-5 w-px self-center" style={{ background: "var(--ring)" }} />;
}

function FinishOption({
  icon: Icon,
  label,
  hint,
  onClick,
}: {
  icon: typeof Copy;
  label: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-center gap-1.5 rounded-xl px-2 py-4 text-center transition hover:bg-[var(--hover)]"
      style={{ background: "var(--canvas)" }}
    >
      <span
        className="grid h-10 w-10 place-items-center rounded-xl"
        style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
      >
        <Icon size={18} />
      </span>
      <span className="text-[13px] font-medium" style={{ color: "var(--text)" }}>
        {label}
      </span>
      <span className="text-[11px]" style={{ color: "var(--text-subtle)" }}>
        {hint}
      </span>
    </button>
  );
}

function ToolBtn({
  onClick,
  title,
  disabled,
  children,
}: {
  onClick: () => void;
  title: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()} // keep editor selection
      onClick={onClick}
      title={title}
      disabled={disabled}
      className={cn(
        "grid h-8 w-8 place-items-center rounded-lg transition",
        disabled ? "opacity-35" : "hover:bg-[var(--hover)]"
      )}
      style={{ color: "var(--text)" }}
    >
      {children}
    </button>
  );
}

export default function EditorToolbar() {
  const registry = useEditorRegistry();
  // Narrow selectors: the toolbar must NOT subscribe to `sections` (that would
  // re-render it on every keystroke) — sections are read at click time instead.
  const settings = useReportStore((s) => s.settings);
  const patchSettings = useReportStore((s) => s.patchSettings);
  const attachFindingImage = useReportStore((s) => s.attachFindingImage);
  const template = useReportStore((s) => s.templates.find((t) => t.id === s.selectedTemplateId));
  const notify = useUiStore((s) => s.notify);
  const patient = usePatientStore((s) =>
    s.activePatientId ? s.patients.find((p) => p.id === s.activePatientId) || null : null
  );
  const recordUsage = useUsageStore((s) => s.record);

  const fileRef = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const [showFinish, setShowFinish] = useState(false);

  const hasFinding = !!registry.activeFindingId && !!registry.activeSectionId;

  // ---- formatting dispatchers (dual routing §10) ----
  const fmt = (cmd: string) =>
    registry.format({
      tiptap: (e) => {
        const c = e.chain().focus();
        switch (cmd) {
          case "undo": c.undo().run(); break;
          case "redo": c.redo().run(); break;
          case "bold": c.toggleBold().run(); break;
          case "italic": c.toggleItalic().run(); break;
          case "underline": c.toggleUnderline().run(); break;
          case "bullet": c.toggleBulletList().run(); break;
          case "ordered": c.toggleOrderedList().run(); break;
          case "box": c.toggleTextBox().run(); break;
        }
      },
      native: () => {
        switch (cmd) {
          case "undo": document.execCommand("undo"); break;
          case "redo": document.execCommand("redo"); break;
          case "bold": document.execCommand("bold"); break;
          case "italic": document.execCommand("italic"); break;
          case "underline": document.execCommand("underline"); break;
          case "bullet": document.execCommand("insertUnorderedList"); break;
          case "ordered": document.execCommand("insertOrderedList"); break;
          case "box": boxNative(); break;
        }
      },
    });

  const boxNative = () => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    // Find the finding's contentEditable host that holds the caret/selection.
    let node: Node | null = sel.anchorNode;
    while (node && !(node instanceof HTMLElement && node.isContentEditable)) {
      node = node.parentNode;
    }
    const host = node as HTMLElement | null;
    if (!host) return;

    // Toggle: if the whole content is already a single box, unwrap it.
    const only = host.children.length === 1 ? host.firstElementChild : null;
    if (only && only.classList.contains("text-box")) {
      while (only.firstChild) host.insertBefore(only.firstChild, only);
      host.removeChild(only);
    } else {
      // Box the WHOLE finding as one clean block, so the border always wraps the
      // full text with even padding (no first-line hanging outside the box).
      const box = document.createElement("div");
      box.className = "text-box";
      while (host.firstChild) box.appendChild(host.firstChild);
      host.appendChild(box);
    }
    // Commit through EditableText's onInput so the store keeps the change.
    host.dispatchEvent(new Event("input", { bubbles: true }));
  };

  const onPickImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!registry.activeSectionId || !registry.activeFindingId) {
      notify("Select a finding to attach an image");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      attachFindingImage(registry.activeSectionId!, registry.activeFindingId!, String(reader.result));
      notify("Image attached to finding");
    };
    reader.readAsDataURL(file);
  };

  const title = template?.name || "Report";

  // ---- Finish: each action completes the report and counts as one in usage ----
  const onCopy = async () => {
    await exportService.copyToClipboard(
      title,
      useReportStore.getState().sections,
      patient,
      settings
    );
    setCopied(true);
    recordUsage("copy", title);
    setShowFinish(false);
    notify("Report copied · counted in your usage");
    setTimeout(() => setCopied(false), 1600);
  };

  const onExtract = () => {
    exportService.exportDoc(title, useReportStore.getState().sections, patient, settings);
    recordUsage("extract", title);
    setShowFinish(false);
    notify("Report extracted · counted in your usage");
  };

  const onSend = () => {
    recordUsage("send", title);
    setShowFinish(false);
    notify("Report sent · counted in your usage");
  };

  return (
    <div className="border-b" style={{ borderColor: "var(--ring)" }}>
      {/* ---- Action bar ---- */}
      <div className="flex items-center gap-3 px-4 pt-3 pb-2">
        <div className="min-w-0">
          <div className="truncate text-[15px] font-semibold" style={{ color: "var(--text)" }}>
            {title}
          </div>
          <div className="truncate text-[12px]" style={{ color: "var(--text-muted)" }}>
            {patient
              ? buildPatientLine(patient)
              : `Draft · ${template?.modality ?? ""} ${template?.bodyPart ?? ""}`.trim()}
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowFinish(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-[13px] font-medium text-white transition"
            style={{ background: "var(--accent)" }}
          >
            <CircleCheck size={16} /> Finish
          </button>
        </div>
      </div>

      {/* ---- Finish modal: Copy · Extract · Send (each = one report in usage) ---- */}
      {showFinish && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: "rgba(0,0,0,.45)" }}
          onClick={() => setShowFinish(false)}
        >
          <div
            className="animate-in w-full max-w-md rounded-2xl p-5"
            style={{ background: "var(--panel)", boxShadow: "var(--shadow-pop)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-[16px] font-semibold" style={{ color: "var(--text)" }}>
              Finish report
            </div>
            <p className="mb-4 mt-1 text-[13px]" style={{ color: "var(--text-muted)" }}>
              Each option completes the report and counts as one in your usage.
            </p>
            <div className="grid grid-cols-3 gap-2">
              <FinishOption
                icon={copied ? Check : Copy}
                label="Copy"
                hint="To clipboard"
                onClick={onCopy}
              />
              <FinishOption icon={Download} label="Extract" hint="Download .doc" onClick={onExtract} />
              <FinishOption icon={Send} label="Send" hint="To connected system" onClick={onSend} />
            </div>
            <button
              onClick={() => setShowFinish(false)}
              className="mt-4 w-full rounded-lg py-2 text-[12px] transition hover:bg-[var(--hover)]"
              style={{ color: "var(--text-muted)" }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* ---- Formatting toolbar (exact tool set §10) ---- */}
      <div className="flex flex-wrap items-center gap-0.5 px-3 pb-2">
        <ToolBtn onClick={() => fmt("undo")} title="Undo">
          <Undo2 size={16} />
        </ToolBtn>
        <ToolBtn onClick={() => fmt("redo")} title="Redo">
          <Redo2 size={16} />
        </ToolBtn>
        <Sep />
        <select
          value={settings.fontFamily}
          onChange={(e) => patchSettings({ fontFamily: e.target.value })}
          className="h-8 rounded-lg bg-transparent px-2 text-[13px]"
          style={{ color: "var(--text)" }}
          title="Font"
        >
          {FONTS.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
        <select
          value={settings.fontSize}
          onChange={(e) => patchSettings({ fontSize: Number(e.target.value) })}
          className="h-8 rounded-lg bg-transparent px-2 text-[13px]"
          style={{ color: "var(--text)" }}
          title="Size"
        >
          {SIZES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <Sep />
        <ToolBtn onClick={() => fmt("bold")} title="Bold">
          <Bold size={16} />
        </ToolBtn>
        <ToolBtn onClick={() => fmt("italic")} title="Italic">
          <Italic size={16} />
        </ToolBtn>
        <ToolBtn onClick={() => fmt("underline")} title="Underline">
          <Underline size={16} />
        </ToolBtn>
        <Sep />
        {/* Bullets → opens the Word-style list-style gallery (bullet hierarchies) */}
        <ListStylePicker />
        <ToolBtn onClick={() => fmt("ordered")} title="Numbered list">
          <ListOrdered size={16} />
        </ToolBtn>
        {/* Insert Bullet → drops a literal, editable bullet glyph (not a list) */}
        <InsertBulletButton />
        <Sep />
        {/* Attach image to finding */}
        <ToolBtn
          onClick={() => {
            if (!hasFinding) {
              notify("Select a finding to attach an image");
              return;
            }
            fileRef.current?.click();
          }}
          title="Attach image to finding"
          disabled={!hasFinding}
        >
          <ImagePlus size={16} />
        </ToolBtn>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={onPickImage} />
        {/* Box around text */}
        <ToolBtn onClick={() => fmt("box")} title="Box around text">
          <Square size={16} />
        </ToolBtn>
      </div>
    </div>
  );
}
