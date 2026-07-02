import { create } from "zustand";
import { uid } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";

// usageStore — tracks the radiologist's completed reports. Each Finish action
// (Copy / Extract / Send) counts as one completed report ("one template") for
// the signed-in user and is surfaced on the Analytics (user usage) page.

export type FinishAction = "copy" | "extract" | "send";

export interface UsageEntry {
  id: string;
  action: FinishAction;
  title: string;
  at: string; // ISO timestamp
}

interface UsageState {
  entries: UsageEntry[];
  hydrated: boolean;
  hydrate: () => void;
  record: (action: FinishAction, title: string) => void;
  total: () => number;
  countToday: () => number;
  byAction: () => Record<FinishAction, number>;
}

function storageKey(): string {
  const email = useAuthStore.getState().user?.email || "anon";
  return `radscribe-usage:${email}`;
}

function load(): UsageEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey());
    return raw ? (JSON.parse(raw) as UsageEntry[]) : [];
  } catch {
    return [];
  }
}

function save(entries: UsageEntry[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(storageKey(), JSON.stringify(entries));
}

// The storage key the in-memory entries were loaded from. If the signed-in user
// changed since (different key), the state belongs to the previous user and must
// be reloaded before reading or appending — otherwise one user's entries would
// be written under another user's key.
let hydratedKey: string | null = null;

export const useUsageStore = create<UsageState>((set, get) => ({
  entries: [],
  hydrated: false,

  hydrate: () => {
    hydratedKey = storageKey();
    set({ entries: load(), hydrated: true });
  },

  record: (action, title) =>
    set((s) => {
      const key = storageKey();
      const base = key === hydratedKey ? s.entries : load();
      hydratedKey = key;
      const entries = [
        { id: uid("use"), action, title: title || "Report", at: new Date().toISOString() },
        ...base,
      ].slice(0, 500);
      save(entries);
      return { entries };
    }),

  total: () => get().entries.length,

  countToday: () => {
    const today = new Date().toDateString();
    return get().entries.filter((e) => new Date(e.at).toDateString() === today).length;
  },

  byAction: () =>
    get().entries.reduce(
      (acc, e) => {
        acc[e.action] = (acc[e.action] || 0) + 1;
        return acc;
      },
      { copy: 0, extract: 0, send: 0 } as Record<FinishAction, number>
    ),
}));
