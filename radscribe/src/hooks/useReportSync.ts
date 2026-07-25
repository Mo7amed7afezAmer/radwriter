"use client";

import { useEffect, useRef } from "react";
import { useReportStore } from "@/store/reportStore";
import { useAuthStore } from "@/store/authStore";
import { useUiStore } from "@/store/uiStore";
import { usePatientStore } from "@/store/patientStore";
import {
  reportsApi,
  type BackendItem,
  type BackendSection,
  type ReportContent,
} from "@/services/reports.api";
import { ApiError, NetworkError } from "@/lib/api/client";
import { flushProjection } from "@/components/report-editor/projection-bridge";
import type { Finding, ReportSection } from "@/types";

const DRAFT_KEY = "rs_draft_report_id";
let activeSave: (() => Promise<boolean>) | null = null;

export async function flushReportSave(): Promise<boolean> {
  return activeSave ? activeSave() : false;
}

function draftKey() {
  const userId = useAuthStore.getState().user?.id;
  return userId ? `${DRAFT_KEY}:${userId}` : DRAFT_KEY;
}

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
          subpoints: first
            ? f.subpoints?.map((sp) => ({
                id: sp.id,
                text: sp.text,
                ...(sp.level ? { level: sp.level } : {}),
              }))
            : undefined,
          orderIndex: order++,
        });
        first = false;
      }
    }
  }
  return items;
}

function currentContent(): ReportContent {
  flushProjection();
  const { sections, clinicalInfo, revision } = useReportStore.getState();
  return {
    expectedRevision: revision,
    clinicalInfo: clinicalInfo || "",
    sections: toBackendSections(sections),
    items: buildItems(sections),
  };
}

function restoreSections(report: any): ReportSection[] {
  const items = Array.isArray(report.items) ? report.items : [];
  return (report.sections || []).map((section: any) => {
    if (section.kind === "PROSE") {
      return {
        id: section.sectionId,
        name: section.name,
        kind: "prose" as const,
        grouped: section.grouped,
        html: section.html || "<p></p>",
      };
    }
    const byRegion = new Map<string, Finding>();
    for (const item of items.filter((entry: any) => entry.sectionId === section.sectionId)) {
      const key = item.region || "";
      const finding: Finding = byRegion.get(key) || {
        id: `restored-${section.sectionId}-${byRegion.size}`,
        region: key,
        normalText: "",
        abnormal: false,
        items: [],
        images: item.images || [],
      };
      finding.abnormal ||= !!item.abnormal;
      finding.score ||= item.score || undefined;
      finding.items.push({
        id: item.id || `restored-item-${finding.items.length}`,
        text: item.text,
        impression: item.impressionLine || undefined,
        score: item.score || undefined,
      });
      if (!finding.subpoints && Array.isArray(item.subpoints)) {
        finding.subpoints = item.subpoints.map((subpoint: any, index: number) => ({
          id: subpoint.id || `restored-subpoint-${index}`,
          text: subpoint.text,
          level: subpoint.level,
        }));
      }
      byRegion.set(key, finding);
    }
    return {
      id: section.sectionId,
      name: section.name,
      kind: "findings" as const,
      grouped: section.grouped,
      findings: [...byRegion.values()],
    };
  });
}

// The server is the source of truth for report content. The only browser
// persistence is a non-PHI, user-scoped draft identifier used to reopen a
// report after refresh; report bodies are never cached locally.
export function useReportSync() {
  const status = useAuthStore((s) => s.status);
  const notify = useUiStore((s) => s.notify);
  const reportNonce = useReportStore((s) => s.reportNonce);
  const activeReportId = useReportStore((s) => s.activeReportId);
  const activePatientId = usePatientStore((s) => s.activePatientId);
  const reportIdRef = useRef<string | null>(null);
  const initializedNonceRef = useRef<number | null>(null);
  // Kept until the requested report is actually created. React development
  // Strict Mode runs effect setup → cleanup → setup once; without a durable
  // pending marker, the second setup mistakes the previous draft for the
  // requested template and restores it over the new document.
  const pendingNewNonceRef = useRef<number | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savingRef = useRef(false);
  const dirtyRef = useRef(false);
  const notifiedRef = useRef(false);
  const suppressAutosaveRef = useRef(false);

  useEffect(() => {
    if (status !== "authenticated") return;
    const nonceChanged =
      initializedNonceRef.current !== null && initializedNonceRef.current !== reportNonce;
    // A template may be chosen on /templates before this hook mounts. In that
    // case the nonce is already non-zero and there is deliberately no active
    // report: create from the chosen template instead of restoring the old
    // draft id from localStorage.
    const queuedBeforeMount =
      initializedNonceRef.current === null &&
      reportNonce > 0 &&
      !useReportStore.getState().activeReportId;
    if (nonceChanged || queuedBeforeMount) pendingNewNonceRef.current = reportNonce;
    initializedNonceRef.current = reportNonce;
    const isNewReport = pendingNewNonceRef.current === reportNonce;
    let cancelled = false;

    const createReport = async () => {
      // Let Strict Mode's immediate cleanup cancel its probe setup before any
      // network mutation, preventing an orphan draft from that probe.
      await Promise.resolve();
      if (cancelled) return;
      const state = useReportStore.getState();
      const template = state.getTemplate();
      const patientId = usePatientStore.getState().activePatientId || undefined;
      const created = await reportsApi.create({
        studyDescription: template?.name || "Report",
        modality: template?.modality || "",
        bodyPart: template?.bodyPart || "",
        clinicalInfo: state.clinicalInfo || "",
        ...(template ? { templateId: template.id } : {}),
        ...(patientId ? { patientId } : {}),
      });
      if (cancelled) return;
      reportIdRef.current = created.id;
      useReportStore.getState().setPersistence(created.id, created.revision);
      window.localStorage.setItem(draftKey(), created.id);
      const saved = await reportsApi.setContent(created.id, currentContent());
      if (!cancelled) {
        useReportStore.getState().setPersistence(created.id, saved.revision);
        if (pendingNewNonceRef.current === reportNonce) pendingNewNonceRef.current = null;
      }
    };

    (async () => {
      try {
        const stored = !isNewReport ? window.localStorage.getItem(draftKey()) : null;
        if (stored) {
          try {
            const report = await reportsApi.get(stored);
            if (cancelled) return;
            reportIdRef.current = report.id;
            suppressAutosaveRef.current = true;
            useReportStore.getState().restoreReport({
              id: report.id,
              revision: report.revision,
              clinicalInfo: report.clinicalInfo || "",
              sections: restoreSections(report),
              templateId: report.templateId,
            });
            return;
          } catch (err) {
            if (err instanceof NetworkError) throw err;
            window.localStorage.removeItem(draftKey());
          }
        }
        await createReport();
      } catch (err) {
        reportIdRef.current = null;
        if (!(err instanceof NetworkError)) notify("Could not create or reopen the report");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status, reportNonce, notify]);

  useEffect(() => {
    if (status !== "authenticated" || !activeReportId || !activePatientId) return;
    reportsApi.update(activeReportId, { patientId: activePatientId }).catch(() => {
      notify("Could not associate the selected patient with this report");
    });
  }, [status, activeReportId, activePatientId, notify]);

  useEffect(() => {
    if (status !== "authenticated") return;
    const save = async (): Promise<boolean> => {
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
      const id = reportIdRef.current;
      if (!id) return false;
      if (savingRef.current) {
        dirtyRef.current = true;
        while (savingRef.current) {
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        return dirtyRef.current ? save() : true;
      }
      savingRef.current = true;
      let saved = false;
      try {
        const response = await reportsApi.setContent(id, currentContent());
        useReportStore.getState().setPersistence(id, response.revision);
        saved = true;
        if (!notifiedRef.current) {
          notifiedRef.current = true;
          notify("Report saved securely");
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          try {
            const latest = await reportsApi.get(id);
            suppressAutosaveRef.current = true;
            useReportStore.getState().restoreReport({
              id: latest.id,
              revision: latest.revision,
              clinicalInfo: latest.clinicalInfo || "",
              sections: restoreSections(latest),
              templateId: latest.templateId,
            });
            notify("This report changed in another session and was reloaded");
          } catch {
            notify("This report changed in another session; reload before editing");
          }
        }
      } finally {
        savingRef.current = false;
        if (dirtyRef.current) {
          dirtyRef.current = false;
          return save();
        }
      }
      return saved;
    };

    activeSave = save;

    const unsubscribe = useReportStore.subscribe((state, previous) => {
      if (suppressAutosaveRef.current) {
        suppressAutosaveRef.current = false;
        return;
      }
      if (
        state.sections === previous.sections &&
        state.clinicalInfo === previous.clinicalInfo &&
        state.reportNonce === previous.reportNonce
      ) {
        return;
      }
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => void save(), 800);
    });
    return () => {
      if (activeSave === save) activeSave = null;
      unsubscribe();
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [status, notify]);

  const loaded = usePatientStore((s) => s.loaded);
  const loadWorklist = usePatientStore((s) => s.loadWorklist);
  useEffect(() => {
    if (status === "authenticated" && !loaded) void loadWorklist();
  }, [status, loaded, loadWorklist]);
}
