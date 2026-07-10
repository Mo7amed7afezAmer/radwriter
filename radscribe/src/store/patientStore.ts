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
    try {
      // Two API reads: DB-persisted patients (manually added, source LOCAL) plus
      // the live worklist from a connected integration. Both round-trip through
      // the backend so patients sync across devices — localStorage is only an
      // offline fallback below.
      const [saved, worklist] = await Promise.all([
        apiFetch<Patient[]>("/patients"),
        apiFetch<Patient[]>("/patients?source=integration").catch(() => [] as Patient[]),
      ]);
      const patients = [
        ...worklist.map((p) => ({ ...p, source: "integration" as const })),
        ...saved.map((p) => ({ ...p, source: "local" as const })),
      ];
      saveLocal(patients); // cache the manual ones for offline
      set({ patients, loading: false, loaded: true });
    } catch (err) {
      // Backend unreachable → last cached manual patients (§10b). A missing
      // integration is NOT an error (backend returns []), so this only fires
      // when the API itself is down.
      void (err instanceof NetworkError);
      set({ patients: loadLocal(), loading: false, loaded: true });
    }
  },

  addPatient: async (p) => {
    try {
      // Persist to the backend and use the server's canonical row (real id).
      const created = await apiFetch<Patient>("/patients", { method: "POST", body: p });
      const merged: Patient = { ...created, source: "local" };
      set((s) => {
        const list = [merged, ...s.patients];
        saveLocal(list);
        return { patients: list };
      });
    } catch {
      // Offline → optimistic local row with a temp id, cached for this device.
      const local: Patient = { ...p, id: uid("pt"), source: "local" };
      set((s) => {
        const list = [local, ...s.patients];
        saveLocal(list);
        return { patients: list };
      });
    }
  },

  selectPatient: (id) => set({ activePatientId: id }),
}));
