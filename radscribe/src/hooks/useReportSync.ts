"use client";

import { useEffect, useRef } from "react";
import { useReportStore } from "@/store/reportStore";
import { useAuthStore } from "@/store/authStore";
import { useUiStore } from "@/store/uiStore";
import { usePatientStore } from "@/store/patientStore";
import {
  reportsApi,
  type BackendSection,
  type BackendItem,
} from "@/services/reports.api";
import { NetworkError } from "@/lib/api/client";
import { htmlToText } from "@/lib/utils";
import type { ReportSection } from "@/types";

function toBackendSections(sections: ReportSection[]): BackendSection[] {
  return sections.map((s, i) => ({
    sectionId: s.id,
    name: s.name,
    kind: s.kind === "findings" ? "FINDINGS" : "PROSE",
    grouped: !!s.grouped,
    orderIndex: i,
    html: s.kind === "prose" ? s.html || "" : undefined,
  }));
}

function buildItems(sections: ReportSection[]): BackendItem[] {
  const items: BackendItem[] = [];
  let order = 0;
  for (const s of sections) {
    if (s.kind !== "findings" || !s.findings) continue;
    for (const f of s.findings) {
      // subpoints belong to the finding — attach them to its first bullet
      let first = true;
      for (const it of f.items) {
        items.push({
          sectionId: s.id,
          region: f.region,
          text: it.text,
          impressionLine: it.impression || "",
          abnormal: f.abnormal,
          score: it.score || f.score,
          images: f.images,
          subpoints:
            first && f.subpoints?.length
              ? f.subpoints.map((sp) => ({ id: sp.id, text: sp.text }))
              : undefined,
          orderIndex: order++,
        });
        first = false;
      }
    }
  }
  return items;
}

// useReportSync (§13). Provisions a fresh backend draft on auth and whenever
// reportNonce changes, then debounced-saves on every store change. Fully
// resilient: backend offline → keep editing locally.
export function useReportSync() {
  const status = useAuthStore((s) => s.status);
  const notify = useUiStore((s) => s.notify);
  const reportIdRef = useRef<string | null>(null);
  const savedOnceRef = useRef(false);
  const offlineRef = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Provision a new draft on auth + nonce change.
  const reportNonce = useReportStore((s) => s.reportNonce);
  useEffect(() => {
    if (status !== "authenticated") return;
    let cancelled = false;
    (async () => {
      try {
        const { sections, clinicalInfo, getTemplate } = useReportStore.getState();
        const tpl = getTemplate();
        const created = await reportsApi.create({
          studyDescription: tpl?.name || "Report",
          modality: tpl?.modality || "",
          bodyPart: tpl?.bodyPart || "",
          clinicalInfo: clinicalInfo || "",
        });
        if (cancelled) return;
        reportIdRef.current = created.id;
        await reportsApi.setSections(created.id, toBackendSections(sections));
        await reportsApi.setItems(created.id, buildItems(sections));
        offlineRef.current = false;
      } catch (err) {
        if (err instanceof NetworkError) offlineRef.current = true;
        reportIdRef.current = null;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status, reportNonce]);

  // Debounced save on store changes.
  useEffect(() => {
    if (status !== "authenticated") return;
    const save = async () => {
      const id = reportIdRef.current;
      if (!id) return;
      const { sections, clinicalInfo } = useReportStore.getState();
      try {
        await reportsApi.update(id, { clinicalInfo: clinicalInfo || "" });
        await reportsApi.setSections(id, toBackendSections(sections));
        await reportsApi.setItems(id, buildItems(sections));
        if (!savedOnceRef.current) {
          savedOnceRef.current = true;
          notify("Report saved to server");
        }
      } catch {
        // offline → keep local
      }
    };

    const unsub = useReportStore.subscribe(() => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(save, 1000);
    });
    return () => {
      unsub();
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [status, notify]);

  // Load worklist patients once authenticated.
  const loaded = usePatientStore((s) => s.loaded);
  const loadWorklist = usePatientStore((s) => s.loadWorklist);
  useEffect(() => {
    if (status === "authenticated" && !loaded) loadWorklist();
  }, [status, loaded, loadWorklist]);
}
