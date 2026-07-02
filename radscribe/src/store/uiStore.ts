import { create } from "zustand";

type Theme = "light" | "dark";
// Dictation workflow: "instant" = transcribe → structure → insert automatically
// on mic stop; "review" = the transcript collects in an editable box and is only
// structured + inserted when the radiologist clicks Apply.
export type DictationWorkflow = "instant" | "review";

interface UiState {
  mounted: boolean;
  theme: Theme;
  sidebarExpanded: boolean;
  workflow: DictationWorkflow;
  toast: string | null;
  _toastTimer: ReturnType<typeof setTimeout> | null;

  hydrate: () => void;
  toggleTheme: () => void;
  setTheme: (t: Theme) => void;
  toggleSidebar: () => void;
  setWorkflow: (w: DictationWorkflow) => void;
  notify: (msg: string) => void;
}

const THEME_KEY = "radscribe-theme";
const WORKFLOW_KEY = "radscribe-workflow";

function applyTheme(theme: Theme) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", theme === "dark");
}

export const useUiStore = create<UiState>((set, get) => ({
  mounted: false,
  theme: "light",
  sidebarExpanded: false, // collapsed/compact by default (§4, §5)
  workflow: "instant",
  toast: null,
  _toastTimer: null,

  hydrate: () => {
    if (typeof window === "undefined") return;
    const stored = (window.localStorage.getItem(THEME_KEY) as Theme) || null;
    const prefersDark =
      window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const theme: Theme = stored || (prefersDark ? "dark" : "light");
    // any legacy value (old ptt/live/ambient modes) maps to "instant"
    const workflow: DictationWorkflow =
      window.localStorage.getItem(WORKFLOW_KEY) === "review" ? "review" : "instant";
    applyTheme(theme);
    set({ theme, workflow, mounted: true });
  },

  toggleTheme: () => {
    const next: Theme = get().theme === "light" ? "dark" : "light";
    window.localStorage.setItem(THEME_KEY, next);
    applyTheme(next);
    set({ theme: next });
  },

  setTheme: (t) => {
    window.localStorage.setItem(THEME_KEY, t);
    applyTheme(t);
    set({ theme: t });
  },

  toggleSidebar: () => set((s) => ({ sidebarExpanded: !s.sidebarExpanded })),

  setWorkflow: (w) => {
    window.localStorage.setItem(WORKFLOW_KEY, w);
    set({ workflow: w });
  },

  notify: (msg) => {
    const prev = get()._toastTimer;
    if (prev) clearTimeout(prev);
    const timer = setTimeout(() => set({ toast: null, _toastTimer: null }), 2200);
    set({ toast: msg, _toastTimer: timer });
  },
}));
