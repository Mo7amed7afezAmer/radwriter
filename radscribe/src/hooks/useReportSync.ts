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
  type ReportContent,
} from "@/services/reports.api";
import { NetworkError } from "@/lib/api/client";
import type { ReportSection } from "@/types";

// The backend draft this browser is writing to. Persisted so a page reload
// keeps saving into the SAME row instead of provisioning a fresh draft per
// load (which used to accumulate abandoned rows without bound).
const DRAFT_KEY = "rs_draft_report_id";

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

function currentContent(): ReportContent {
  const { sections, clinicalInfo } = useReportStore.getState();
  return {
    clinicalInfo: clinicalInfo || "",
    sections: toBackendSections(sections),
    items: buildItems(sections),
  };
}

// useReportSync (§13). Attaches to the persisted backend draft on auth (or
// provisions one), provisions a FRESH draft when the user starts a new report
// (reportNonce), then debounce-saves on every store change through the atomic
// /content endpoint. Fully resilient: backend offline → keep editing locally.
export function useReportSync() {
  const status = useAuthStore((s) => s.status);
  const notify = useUiStore((s) => s.notify);
  const reportIdRef = useRef<string | null>(null);
  const savedOnceRef = useRef(false);
  const offlineRef = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // saves are serialized: never two in flight, latest state always wins
  const savingRef = useRef(false);
  const dirtyRef = useRef(false);
  const prevNonceRef = useRef<number | null>(null);

  const reportNonce = useReportStore((s) => s.reportNonce);
  useEffect(() => {
    if (status !== "authenticated") return;
    // first run after mount/auth = reattach; a nonce CHANGE = "New report"
    const isNewReport =
      prevNonceRef.current !== null && prevNonceRef.current !== reportNonce;
    prevNonceRef.current = reportNonce;

    let cancelled = false;
    (async () => {
      const content = currentContent();
      try {
        // Reuse this browser's existing draft unless the user explicitly
        // started a new report.
        const stored = !isNewReport ? window.localStorage.getItem(DRAFT_KEY) : null;
        if (stored) {
          try {
            await reportsApi.setContent(stored, content);
            if (!cancelled) {
              reportIdRef.current = stored;
              offlineRef.current = false;
            }
            return;
          } catch (err) {
            if (err instanceof NetworkError) throw err;
            // 404 (deleted) / 409 (signed) → this draft is done; provision fresh
            window.localStorage.removeItem(DRAFT_KEY);
          }
        }

        const { getTemplate, clinicalInfo } = useReportStore.getState();
        const tpl = getTemplate();
        const created = await reportsApi.create({
          studyDescription: tpl?.name || "Report",
          modality: tpl?.modality || "",
          bodyPart: tpl?.bodyPart || "",
          clinicalInfo: clinicalInfo || "",
        });
        if (cancelled) return;
        reportIdRef.current = created.id;
        window.localStorage.setItem(DRAFT_KEY, created.id);
        await reportsApi.setContent(created.id, content);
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

  // Debounced save on store changes — one atomic request, never two in flight.
  useEffect(() => {
    if (status !== "authenticated") return;
    const save = async () => {
      const id = reportIdRef.current;
      if (!id) return;
      if (savingRef.current) {
        // a save is running — remember to re-save the (newer) state after it
        dirtyRef.current = true;
        return;
      }
      savingRef.current = true;
      try {
        await reportsApi.setContent(id, currentContent());
        if (!savedOnceRef.current) {
          savedOnceRef.current = true;
          notify("Report saved to server");
        }
      } catch {
        // offline → keep local
      } finally {
        savingRef.current = false;
        if (dirtyRef.current) {
          dirtyRef.current = false;
          void save();
        }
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
