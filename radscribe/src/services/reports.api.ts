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

export const reportsApi = {
  create: (dto: CreateReportDto) =>
    apiFetch<{ id: string }>("/reports", { method: "POST", body: dto }),
  update: (id: string, dto: { clinicalInfo: string }) =>
    apiFetch<{ id: string }>(`/reports/${id}`, { method: "PATCH", body: dto }),
  setSections: (id: string, sections: BackendSection[]) =>
    apiFetch<void>(`/reports/${id}/sections`, { method: "PUT", body: { sections } }),
  setItems: (id: string, items: BackendItem[]) =>
    apiFetch<void>(`/reports/${id}/items`, { method: "PUT", body: { items } }),
  sign: (id: string) => apiFetch<void>(`/reports/${id}/sign`, { method: "POST" }),
  list: () => apiFetch<any[]>("/reports"),
};
