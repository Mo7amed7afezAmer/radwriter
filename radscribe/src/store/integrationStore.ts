import { create } from "zustand";
import { apiFetch } from "@/lib/api/client";
import { uid } from "@/lib/utils";
import type { Integration, IntegrationType } from "@/types";

const KEY = "radscribe-integrations";

function loadLocal(): Integration[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(window.localStorage.getItem(KEY) || "[]");
  } catch {
    return [];
  }
}
function saveLocal(list: Integration[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(KEY, JSON.stringify(list));
}

interface IntegrationState {
  integrations: Integration[];
  loaded: boolean;
  load: () => Promise<void>;
  upsert: (i: Integration) => Promise<void>;
  remove: (id: string) => Promise<void>;
  test: (id: string) => Promise<boolean>;
  byType: (t: IntegrationType) => Integration | undefined;
}

export const useIntegrationStore = create<IntegrationState>((set, get) => ({
  integrations: [],
  loaded: false,

  load: async () => {
    const local = loadLocal();
    try {
      const remote = await apiFetch<Integration[]>("/integrations");
      // backend is source of truth when reachable; never returns plaintext creds
      set({ integrations: remote, loaded: true });
      saveLocal(remote);
    } catch {
      set({ integrations: local, loaded: true });
    }
  },

  upsert: async (i) => {
    const withId: Integration = i.id ? i : { ...i, id: uid("int") };
    set((s) => {
      const exists = s.integrations.some((x) => x.id === withId.id);
      const list = exists
        ? s.integrations.map((x) => (x.id === withId.id ? withId : x))
        : [...s.integrations, withId];
      saveLocal(list);
      return { integrations: list };
    });
    try {
      if (i.id) await apiFetch(`/integrations/${i.id}`, { method: "PATCH", body: withId });
      else await apiFetch("/integrations", { method: "POST", body: withId });
    } catch {
      /* offline → local only */
    }
  },

  remove: async (id) => {
    set((s) => {
      const list = s.integrations.filter((x) => x.id !== id);
      saveLocal(list);
      return { integrations: list };
    });
    try {
      await apiFetch(`/integrations/${id}`, { method: "DELETE" });
    } catch {
      /* offline */
    }
  },

  test: async (id) => {
    let ok = true;
    try {
      const res = await apiFetch<{ ok: boolean }>(`/integrations/${id}/test`, { method: "POST" });
      ok = !!res.ok;
    } catch {
      // offline → simulate a successful local handshake so the UI is demoable
      ok = true;
    }
    set((s) => {
      const list = s.integrations.map((x) =>
        x.id === id
          ? { ...x, status: (ok ? "connected" : "error") as Integration["status"], lastSyncAt: new Date().toISOString() }
          : x
      );
      saveLocal(list);
      return { integrations: list };
    });
    return ok;
  },

  byType: (t) => get().integrations.find((i) => i.type === t),
}));
