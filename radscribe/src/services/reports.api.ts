import { apiFetch } from "@/lib/api/client";

// reports.api (§13). All calls are best-effort; useReportSync swallows
// NetworkErrors so the app keeps working when the backend is offline.

export interface CreateReportDto {
  studyDescription: string;
  modality: string;
  bodyPart: string;
  clinicalInfo: string;
}

export interface BackendSection {
  sectionId: string;
  name: string;
  kind: "PROSE" | "FINDINGS";
  grouped: boolean;
  orderIndex: number;
  html?: string;
}

export interface BackendItem {
  sectionId: string;
  region: string;
  text: string;
  impressionLine: string;
  abnormal: boolean;
  score?: string;
  images?: { id: string; src: string }[];
  subpoints?: { id: string; text: string }[];
  orderIndex: number;
}

export interface ReportContent {
  clinicalInfo?: string;
  sections: BackendSection[];
  items: BackendItem[];
}

export const reportsApi = {
  create: (dto: CreateReportDto) =>
    apiFetch<{ id: string }>("/reports", { method: "POST", body: dto }),
  update: (id: string, dto: { clinicalInfo: string }) =>
    apiFetch<{ id: string }>(`/reports/${id}`, { method: "PATCH", body: dto }),
  setSections: (id: string, sections: BackendSection[]) =>
    apiFetch<void>(`/reports/${id}/sections`, { method: "PUT", body: { sections } }),
  setItems: (id: string, items: BackendItem[]) =>
    apiFetch<void>(`/reports/${id}/items`, { method: "PUT", body: { items } }),
  // one call, one transaction — the autosave path
  setContent: (id: string, content: ReportContent) =>
    apiFetch<void>(`/reports/${id}/content`, { method: "PUT", body: content }),
  sign: (id: string) => apiFetch<void>(`/reports/${id}/sign`, { method: "POST" }),
  get: (id: string) => apiFetch<any>(`/reports/${id}`),
  list: (opts: { take?: number; cursor?: string } = {}) => {
    const q = new URLSearchParams();
    if (opts.take) q.set("take", String(opts.take));
    if (opts.cursor) q.set("cursor", opts.cursor);
    const qs = q.toString();
    return apiFetch<{ reports: any[]; nextCursor: string | null }>(
      `/reports${qs ? `?${qs}` : ""}`
    );
  },
};
