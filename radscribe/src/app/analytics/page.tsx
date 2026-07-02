"use client";

import { useEffect } from "react";
import { Clock, AlertTriangle, FileText, CheckCircle2, Copy, Download, Send } from "lucide-react";
import PageContainer from "@/components/layout/PageContainer";
import Header from "@/components/layout/Header";
import { useUsageStore } from "@/store/usageStore";
import { timeAgo } from "@/lib/utils";

const WEEK = [12, 18, 9, 22, 16, 25, 18];

const ACTION_META = {
  copy: { label: "Copied", icon: Copy },
  extract: { label: "Extracted", icon: Download },
  send: { label: "Sent", icon: Send },
} as const;

export default function AnalyticsPage() {
  const hydrate = useUsageStore((s) => s.hydrate);
  const entries = useUsageStore((s) => s.entries);
  const max = Math.max(...WEEK);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  const total = entries.length;
  const today = new Date().toDateString();
  const countToday = entries.filter((e) => new Date(e.at).toDateString() === today).length;
  const byAction = entries.reduce(
    (acc, e) => ({ ...acc, [e.action]: (acc[e.action] || 0) + 1 }),
    {} as Record<string, number>
  );

  // First two cards are REAL user usage; the rest stay illustrative.
  const STATS = [
    { label: "Reports completed today", value: String(countToday), delta: "you", icon: FileText },
    { label: "Reports completed (total)", value: String(total), delta: "you", icon: CheckCircle2 },
    { label: "Abnormal rate", value: "27%", delta: "+3%", icon: AlertTriangle },
    { label: "Avg. dictation → finish", value: "3m 42s", delta: "−18%", icon: Clock },
  ];

  return (
    <PageContainer>
      <Header title="Analytics" subtitle="Reporting throughput and quality at a glance." />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {STATS.map((s) => {
          const Icon = s.icon;
          return (
            <div key={s.label} className="rounded-2xl p-4" style={{ background: "var(--panel)", boxShadow: "var(--shadow-card)" }}>
              <div className="flex items-center justify-between">
                <span className="grid h-9 w-9 place-items-center rounded-xl" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}>
                  <Icon size={17} />
                </span>
                <span className="text-[11px] font-semibold" style={{ color: "var(--accent)" }}>{s.delta}</span>
              </div>
              <div className="mt-3 text-[22px] font-semibold" style={{ color: "var(--text)" }}>{s.value}</div>
              <div className="text-[12px]" style={{ color: "var(--text-muted)" }}>{s.label}</div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <div className="rounded-2xl p-5 lg:col-span-2" style={{ background: "var(--panel)", boxShadow: "var(--shadow-card)" }}>
          <h3 className="mb-4 text-[14px] font-semibold" style={{ color: "var(--text)" }}>Reports this week</h3>
          <div className="flex h-44 items-end gap-3">
            {WEEK.map((v, i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-2">
                <div className="w-full rounded-t-lg transition-all" style={{ height: `${(v / max) * 100}%`, background: "var(--accent)", opacity: 0.85 }} />
                <span className="text-[11px]" style={{ color: "var(--text-subtle)" }}>{["M", "T", "W", "T", "F", "S", "S"][i]}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl p-5" style={{ background: "var(--panel)", boxShadow: "var(--shadow-card)" }}>
          <h3 className="mb-3 text-[14px] font-semibold" style={{ color: "var(--text)" }}>Your usage</h3>
          <div className="mb-4 grid grid-cols-3 gap-2">
            {(["copy", "extract", "send"] as const).map((a) => {
              const Icon = ACTION_META[a].icon;
              return (
                <div key={a} className="rounded-xl p-2.5 text-center" style={{ background: "var(--canvas)" }}>
                  <Icon size={15} style={{ color: "var(--accent)", margin: "0 auto" }} />
                  <div className="mt-1 text-[18px] font-semibold" style={{ color: "var(--text)" }}>{byAction[a] || 0}</div>
                  <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>{ACTION_META[a].label}</div>
                </div>
              );
            })}
          </div>
          <div className="mb-2 text-[12px] font-medium" style={{ color: "var(--text-muted)" }}>Recent</div>
          {entries.length === 0 ? (
            <p className="text-[12px]" style={{ color: "var(--text-subtle)" }}>
              No completed reports yet. Click <strong>Finish</strong> on a report to record usage.
            </p>
          ) : (
            <div className="space-y-2">
              {entries.slice(0, 6).map((e) => {
                const Icon = ACTION_META[e.action].icon;
                return (
                  <div key={e.id} className="flex items-center gap-2">
                    <Icon size={13} style={{ color: "var(--text-muted)" }} />
                    <span className="truncate text-[12px]" style={{ color: "var(--text)" }}>{e.title}</span>
                    <span className="ml-auto shrink-0 text-[11px]" style={{ color: "var(--text-subtle)" }}>{timeAgo(e.at)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </PageContainer>
  );
}
