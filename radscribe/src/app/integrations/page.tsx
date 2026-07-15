"use client";

import { useEffect, useState } from "react";
import { HeartPulse, Activity, Layers, Webhook, Plug, CheckCircle2, XCircle, CircleDashed } from "lucide-react";
import PageContainer from "@/components/layout/PageContainer";
import Header from "@/components/layout/Header";
import { useIntegrationStore } from "@/store/integrationStore";
import { useUiStore } from "@/store/uiStore";
import { timeAgo, uid } from "@/lib/utils";
import type { Integration, IntegrationType } from "@/types";

const CATALOG: { type: IntegrationType; name: string; desc: string; icon: typeof HeartPulse; fields: string[] }[] = [
  { type: "fhir", name: "EHR (FHIR R4)", desc: "Pull worklist & push reports as FHIR DiagnosticReport.", icon: HeartPulse, fields: ["Base URL", "Client ID", "Client secret"] },
  { type: "hl7", name: "RIS (HL7 v2)", desc: "MLLP/HL7 v2 ORM/ORU messaging with your RIS.", icon: Activity, fields: ["Host:Port", "Sending app", "Facility"] },
  { type: "dicom", name: "PACS (DICOM SR)", desc: "Send structured reports as DICOM SR objects.", icon: Layers, fields: ["AE Title", "Host:Port", "Called AE"] },
  { type: "generic", name: "Generic / Webhook", desc: "POST report JSON to any endpoint.", icon: Webhook, fields: ["Webhook URL", "API key"] },
];

function StatusBadge({ status }: { status: Integration["status"] }) {
  const map = {
    connected: { icon: CheckCircle2, label: "Connected", color: "#16a34a" },
    error: { icon: XCircle, label: "Error", color: "var(--abnormal)" },
    disconnected: { icon: CircleDashed, label: "Disconnected", color: "var(--text-subtle)" },
  } as const;
  const m = map[status];
  const Icon = m.icon;
  return (
    <span className="inline-flex items-center gap-1 text-[12px] font-medium" style={{ color: m.color }}>
      <Icon size={14} /> {m.label}
    </span>
  );
}

export default function IntegrationsPage() {
  const { integrations, loaded, load, upsert, test } = useIntegrationStore();
  const notify = useUiStore((s) => s.notify);
  const [editingType, setEditingType] = useState<IntegrationType | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [name, setName] = useState("");

  useEffect(() => {
    if (!loaded) load();
  }, [loaded, load]);

  const byType = (t: IntegrationType) => integrations.find((i) => i.type === t);

  const openEdit = (t: IntegrationType, existing?: Integration) => {
    setEditingType(t);
    setDraft(existing?.config || {});
    setName(existing?.name || CATALOG.find((c) => c.type === t)!.name);
  };

  const onSave = async (t: IntegrationType) => {
    const existing = byType(t);
    const integration: Integration = {
      id: existing?.id || uid("int"),
      type: t,
      name,
      status: existing?.status || "disconnected",
      config: draft,
      enabled: existing?.enabled ?? true,
      lastSyncAt: existing?.lastSyncAt,
    };
    await upsert(integration);
    notify("Integration saved");
    setEditingType(null);
  };

  const onTest = async (t: IntegrationType) => {
    const existing = byType(t);
    if (!existing) {
      notify("Save the integration first");
      return;
    }
    const ok = await test(existing.id);
    notify(ok ? "Connection successful" : "Connection failed");
  };

  const onToggle = async (t: IntegrationType) => {
    const existing = byType(t);
    if (!existing) return;
    await upsert({ ...existing, enabled: !existing.enabled });
  };

  return (
    <PageContainer>
      <Header
        title="Integrations"
        subtitle="Connection-ready for EHR, RIS, PACS and generic endpoints. Report Send routes through these adapters."
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 px-6">
        {CATALOG.map((c) => {
          const existing = byType(c.type);
          const Icon = c.icon;
          const isEditing = editingType === c.type;
          return (
            <div key={c.type} className="rounded-2xl p-4" style={{ background: "var(--canvas)", boxShadow: "var(--shadow-card)" }}>
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}>
                  <Icon size={19} />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="text-[14px] font-semibold" style={{ color: "var(--text)" }}>{existing?.name || c.name}</h3>
                  <StatusBadge status={existing?.status || "disconnected"} />
                </div>
                <label className="flex cursor-pointer items-center gap-1 text-[11px]" style={{ color: "var(--text-muted)" }}>
                  <input type="checkbox" checked={existing?.enabled ?? false} onChange={() => onToggle(c.type)} disabled={!existing} />
                  Enabled
                </label>
              </div>
              <p className="mt-2 text-[12px]" style={{ color: "var(--text-muted)" }}>{c.desc}</p>
              {existing?.lastSyncAt && (
                <p className="mt-1 text-[11px]" style={{ color: "var(--text-subtle)" }}>Last sync {timeAgo(existing.lastSyncAt)}</p>
              )}

              {isEditing ? (
                <div className="mt-3 space-y-2">
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Display name"
                    className="h-9 w-full rounded-lg px-2.5 text-[13px] outline-none"
                    style={{ background: "var(--canvas)", color: "var(--text)" }}
                  />
                  {c.fields.map((f) => (
                    <input
                      key={f}
                      value={draft[f] || ""}
                      onChange={(e) => setDraft({ ...draft, [f]: e.target.value })}
                      placeholder={f}
                      className="h-9 w-full rounded-lg px-2.5 text-[13px] outline-none"
                      style={{ background: "var(--canvas)", color: "var(--text)" }}
                    />
                  ))}
                  <div className="flex justify-end gap-2 pt-1">
                    <button onClick={() => setEditingType(null)} className="rounded-lg px-3 py-1.5 text-[12px] hover:bg-[var(--hover)]" style={{ color: "var(--text)" }}>Cancel</button>
                    <button onClick={() => onSave(c.type)} className="rounded-lg px-3 py-1.5 text-[12px] font-medium text-white" style={{ background: "var(--accent)" }}>Save</button>
                  </div>
                </div>
              ) : (
                <div className="mt-3 flex gap-1">
                  <button onClick={() => openEdit(c.type, existing)} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[12px] transition hover:bg-[var(--hover)]" style={{ color: "var(--text)" }}>
                    <Plug size={13} /> {existing ? "Configure" : "Connect"}
                  </button>
                  <button onClick={() => onTest(c.type)} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[12px] transition hover:bg-[var(--hover)]" style={{ color: "var(--text)" }}>
                    Test connection
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <p className="mt-4 text-[12px] p-6" style={{ color: "var(--text-subtle)" }}>
        Credentials are stored encrypted server-side and never returned in plaintext. Each type has a typed adapter
        (test / fetchWorklist / pushReport) so a real system can be wired in without UI or schema changes.
      </p>
    </PageContainer>
  );
}
