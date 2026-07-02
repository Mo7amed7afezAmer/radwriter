import { create } from "zustand";
import { uid } from "@/lib/utils";
import { apiFetch } from "@/lib/api/client";
import { useAuthStore } from "@/store/authStore";

// usageStore — tracks the radiologist's completed reports. Each Finish action
// (Copy / Extract / Send) counts as one completed report for the signed-in user
// and is surfaced on the Analytics page. Source of truth is the backend
// (/usage); localStorage keeps a per-user cache so the page still works offline.

export type FinishAction = "copy" | "extract" | "send";

export interface UsageEntry {
  id: string;
  action: FinishAction;
  title: string;
  at: string; // ISO timestamp
}

export interface UsageSummary {
  total: number;
  today: number;
  byAction: Record<FinishAction, number>;
  recent: UsageEntry[];
}

interface UsageState {
  summary: UsageSummary;
  hydrated: boolean;
  serverBacked: boolean; // false = showing the offline local cache
  hydrate: () => Promise<void>;
  record: (action: FinishAction, title: string) => void;
}

const EMPTY: UsageSummary = {
  total: 0,
  today: 0,
  byAction: { copy: 0, extract: 0, send: 0 },
  recent: [],
};

function storageKey(): string {
  const email = useAuthStore.getState().user?.email || "anon";
  return `radscribe-usage:${email}`;
}

function loadLocal(): UsageEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey());
    return raw ? (JSON.parse(raw) as UsageEntry[]) : [];
  } catch {
    return [];
  }
}

function saveLocal(entries: UsageEntry[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(storageKey(), JSON.stringify(entries));
}

function summarize(entries: UsageEntry[]): UsageSummary {
  const today = new Date().toDateString();
  const byAction: Record<FinishAction, number> = { copy: 0, extract: 0, send: 0 };
  let todayCount = 0;
  for (const e of entries) {
    byAction[e.action] = (byAction[e.action] || 0) + 1;
    if (new Date(e.at).toDateString() === today) todayCount++;
  }
  return { total: entries.length, today: todayCount, byAction, recent: entries.slice(0, 50) };
}

interface ServerSummary {
  total: number;
  today: number;
  byAction: Partial<Record<FinishAction, number>>;
  recent: { id: string; action: FinishAction; title: string; createdAt: string }[];
}

// The storage key the local cache was written under; a user switch invalidates
// the in-memory state (prevents cross-account leaks).
let hydratedKey: string | null = null;

export const useUsageStore = create<UsageState>((set) => ({
  summary: EMPTY,
  hydrated: false,
  serverBacked: false,

  hydrate: async () => {
    hydratedKey = storageKey();
    // local cache first for instant paint …
    set({ summary: summarize(loadLocal()), hydrated: true, serverBacked: false });
    // … then the backend truth
    try {
      const s = await apiFetch<ServerSummary>("/usage/summary");
      set({
        summary: {
          total: s.total,
          today: s.today,
          byAction: { copy: 0, extract: 0, send: 0, ...s.byAction },
          recent: s.recent.map((r) => ({
            id: r.id,
            action: r.action,
            title: r.title,
            at: r.createdAt,
          })),
        },
        serverBacked: true,
      });
    } catch {
      /* offline — local cache remains */
    }
  },

  record: (action, title) => {
    const key = storageKey();
    const base = key === hydratedKey ? loadLocal() : [];
    hydratedKey = key;
    const entry: UsageEntry = {
      id: uid("use"),
      action,
      title: title || "Report",
      at: new Date().toISOString(),
    };
    const entries = [entry, ...base].slice(0, 500);
    saveLocal(entries);
    set((s) => ({
      summary: {
        total: s.summary.total + 1,
        today: s.summary.today + 1,
        byAction: { ...s.summary.byAction, [action]: (s.summary.byAction[action] || 0) + 1 },
        recent: [entry, ...s.summary.recent].slice(0, 50),
      },
    }));
    // server is the source of truth — best-effort, offline just keeps the cache
    apiFetch("/usage", { method: "POST", body: { action, title: entry.title } }).catch(() => {});
  },
}));
