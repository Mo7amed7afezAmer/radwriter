"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Moon, Sun, CircleUserRound } from "lucide-react";
import PageContainer from "@/components/layout/PageContainer";
import Header from "@/components/layout/Header";
import { useReportStore } from "@/store/reportStore";
import { useUiStore } from "@/store/uiStore";
import { BULLET_SHAPES } from "@/lib/bullets";
import type { DictationMode, BulletShape } from "@/types";

const FONTS = ["Georgia", "Times New Roman", "Calibri", "Arial", "Helvetica", "System"];
const SIZES = [12, 13, 14, 15, 16, 18, 20];
const MODES: DictationMode[] = ["verbatim", "concise"];

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4 px-4 py-3.5">
      <div className="min-w-0">
        <div className="text-[14px] font-medium" style={{ color: "var(--text)" }}>{label}</div>
        {hint && <div className="text-[12px]" style={{ color: "var(--text-muted)" }}>{hint}</div>}
      </div>
      <div className="ml-auto">{children}</div>
    </div>
  );
}

function Toggle({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="relative h-6 w-11 rounded-full transition"
      style={{ background: on ? "var(--accent)" : "var(--ring)" }}
      aria-pressed={on}
    >
      <span
        className="absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all"
        style={{ left: on ? 22 : 2 }}
      />
    </button>
  );
}

const selectCls = "h-9 rounded-lg px-2 text-[13px] outline-none";

export default function SettingsPage() {
  const settings = useReportStore((s) => s.settings);
  const patchSettings = useReportStore((s) => s.patchSettings);
  const hydrateSettings = useReportStore((s) => s.hydrateSettings);
  const theme = useUiStore((s) => s.theme);
  const toggleTheme = useUiStore((s) => s.toggleTheme);

  useEffect(() => {
    hydrateSettings();
  }, [hydrateSettings]);

  return (
    <PageContainer>
      <Header title="Settings" subtitle="Report formatting defaults and appearance." />

      <div className="overflow-hidden rounded-2xl divide-y" style={{ background: "var(--panel)", boxShadow: "var(--shadow-card)", borderColor: "var(--ring)" }}>
        <Row label="Font family" hint="Applies to the whole report body">
          <select value={settings.fontFamily} onChange={(e) => patchSettings({ fontFamily: e.target.value })} className={selectCls} style={{ background: "var(--canvas)", color: "var(--text)" }}>
            {FONTS.map((f) => <option key={f}>{f}</option>)}
          </select>
        </Row>
        <Row label="Font size">
          <select value={settings.fontSize} onChange={(e) => patchSettings({ fontSize: Number(e.target.value) })} className={selectCls} style={{ background: "var(--canvas)", color: "var(--text)" }}>
            {SIZES.map((s) => <option key={s} value={s}>{s}px</option>)}
          </select>
        </Row>
        <Row label="Line spacing">
          <select value={settings.lineSpacing} onChange={(e) => patchSettings({ lineSpacing: Number(e.target.value) })} className={selectCls} style={{ background: "var(--canvas)", color: "var(--text)" }}>
            {[1.3, 1.4, 1.5, 1.6, 1.8, 2].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </Row>
        <Row label="Section separators" hint="Show the thin divider under the report header">
          <Toggle on={settings.showSeparators} onClick={() => patchSettings({ showSeparators: !settings.showSeparators })} />
        </Row>
        <Row label="Italic by default" hint="Report body renders italic; new/dictated text starts italic">
          <Toggle on={settings.defaultItalic} onClick={() => patchSettings({ defaultItalic: !settings.defaultItalic })} />
        </Row>
        <Row label="Default structuring mode">
          <select value={settings.defaultMode} onChange={(e) => patchSettings({ defaultMode: e.target.value as DictationMode })} className={selectCls} style={{ background: "var(--canvas)", color: "var(--text)" }}>
            {MODES.map((m) => <option key={m} value={m}>{m[0].toUpperCase() + m.slice(1)}</option>)}
          </select>
        </Row>
        <Row label="Organ bullet" hint="Marker before each organ heading">
          <select value={settings.organBullet} onChange={(e) => patchSettings({ organBullet: e.target.value as BulletShape, listPreset: undefined })} className={selectCls} style={{ background: "var(--canvas)", color: "var(--text)" }}>
            {BULLET_SHAPES.map((b) => <option key={b.key} value={b.key}>{b.glyph}  {b.label}</option>)}
          </select>
        </Row>
        <Row label="Finding bullet" hint="Marker before each finding">
          <select value={settings.findingBullet} onChange={(e) => patchSettings({ findingBullet: e.target.value as BulletShape, listPreset: undefined })} className={selectCls} style={{ background: "var(--canvas)", color: "var(--text)" }}>
            {BULLET_SHAPES.map((b) => <option key={b.key} value={b.key}>{b.glyph}  {b.label}</option>)}
          </select>
        </Row>
        <Row label="Parameter bullet" hint="Marker before each subpoint / parameter">
          <select value={settings.subpointBullet} onChange={(e) => patchSettings({ subpointBullet: e.target.value as BulletShape, listPreset: undefined })} className={selectCls} style={{ background: "var(--canvas)", color: "var(--text)" }}>
            {BULLET_SHAPES.map((b) => <option key={b.key} value={b.key}>{b.glyph}  {b.label}</option>)}
          </select>
        </Row>
        <Row label="Appearance" hint="Light or dark theme">
          <button onClick={toggleTheme} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] transition hover:bg-[var(--hover)]" style={{ color: "var(--text)" }}>
            {theme === "dark" ? <><Sun size={15} /> Dark</> : <><Moon size={15} /> Light</>}
          </button>
        </Row>
        <Row label="Account">
          <Link href="/users" className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] transition hover:bg-[var(--hover)]" style={{ color: "var(--text)" }}>
            <CircleUserRound size={15} /> Manage
          </Link>
        </Row>
      </div>
    </PageContainer>
  );
}
