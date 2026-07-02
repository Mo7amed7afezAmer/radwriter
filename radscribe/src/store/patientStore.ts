import { create } from "zustand";
import { apiFetch, NetworkError } from "@/lib/api/client";
import { uid } from "@/lib/utils";
import type { Patient } from "@/types";

interface PatientState {
  patients: Patient[];
  activePatientId: string | null;
  loading: boolean;
  loaded: boolean;
  getActive: () => Patient | null;
  loadWorklist: () => Promise<void>;
  addPatient: (p: Omit<Patient, "id" | "source">) => Promise<void>;
  selectPatient: (id: string | null) => void;
}

const LOCAL_KEY = "radscribe-local-patients";

function loadLocal(): Patient[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(window.localStorage.getItem(LOCAL_KEY) || "[]");
  } catch {
    return [];
  }
}
function saveLocal(list: Patient[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(LOCAL_KEY, JSON.stringify(list.filter((p) => p.source === "local")));
}

export const usePatientStore = create<PatientState>((set, get) => ({
  patients: [],
  activePatientId: null,
  loading: false,
  loaded: false,

  getActive: () => {
    const id = get().activePatientId;
    return id ? get().patients.find((p) => p.id === id) || null : null;
  },

  loadWorklist: async () => {
    set({ loading: true });
    const local = loadLocal();
    try {
      const remote = await apiFetch<Patient[]>("/patients?source=integration");
      set({
        patients: [...remote.map((p) => ({ ...p, source: "integration" as const })), ...local],
        loading: false,
        loaded: true,
      });
    } catch (err) {
      // Backend / integration offline → just show locally added patients (§10b)
      if (!(err instanceof NetworkError)) {
        // non-network errors (e.g. no integration) still yield local-only list
      }
      set({ patients: local, loading: false, loaded: true });
    }
  },

  addPatient: async (p) => {
    const local: Patient = { ...p, id: uid("pt"), source: "local" };
    try {
      const created = await apiFetch<Patient>("/patients", { method: "POST", body: p });
      const merged: Patient = { ...created, source: "local" };
      set((s) => {
        const list = [merged, ...s.patients];
        saveLocal(list);
        return { patients: list };
      });
    } catch {
      set((s) => {
        const list = [local, ...s.patients];
        saveLocal(list);
        return { patients: list };
      });
    }
  },

  selectPatient: (id) => set({ activePatientId: id }),
}));
