import { create } from "zustand";
import {
  apiFetch,
  setTokens,
  clearTokens,
  getAccessToken,
  backendReachable,
  setAuthFailureHandler,
  ApiError,
  NetworkError,
} from "@/lib/api/client";
import type { User } from "@/types";

type Status = "loading" | "unauthenticated" | "authenticated";

interface AuthState {
  status: Status;
  user: User | null;
  offline: boolean; // backend unreachable → running in local demo mode
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  hydrate: () => Promise<void>;
}

const DEMO_USER: User = {
  id: "local-admin",
  email: "admin@radscribe.local",
  name: "Dr. Admin",
  role: "ADMIN",
};

const LOCAL_FLAG = "rs_local_session";

export const useAuthStore = create<AuthState>((set) => ({
  status: "loading",
  user: null,
  offline: false,

  login: async (email, password) => {
    try {
      const data = await apiFetch<{
        accessToken: string;
        refreshToken: string;
        user: User;
      }>("/auth/login", { method: "POST", auth: false, body: { email, password } });
      setTokens(data.accessToken, data.refreshToken);
      set({ status: "authenticated", user: data.user, offline: false });
    } catch (err) {
      // Backend offline → allow a local demo session so the app is usable
      // standalone (§13 resilience). Real credentials still validated locally.
      if (err instanceof NetworkError) {
        if (
          email.trim().toLowerCase() === DEMO_USER.email &&
          password === "Admin123!"
        ) {
          window.localStorage.setItem(LOCAL_FLAG, "1");
          set({ status: "authenticated", user: DEMO_USER, offline: true });
          return;
        }
        throw new ApiError(
          "Backend offline — sign in with admin@radscribe.local / Admin123! to use local mode",
          0
        );
      }
      throw err;
    }
  },

  logout: () => {
    clearTokens();
    window.localStorage.removeItem(LOCAL_FLAG);
    set({ status: "unauthenticated", user: null, offline: false });
  },

  hydrate: async () => {
    // Drop a stale session and bounce to login if a request ever 401s with no
    // way to recover (e.g. a local demo session lingering after the backend
    // came back online) — this is what caused "transcription failed: unauthorized".
    setAuthFailureHandler(() => {
      clearTokens();
      window.localStorage.removeItem(LOCAL_FLAG);
      set({ status: "unauthenticated", user: null, offline: false });
    });

    const token = getAccessToken();
    const localFlag =
      typeof window !== "undefined" && window.localStorage.getItem(LOCAL_FLAG);

    if (!token) {
      if (localFlag) {
        // A local demo session is only valid while the backend is offline.
        // If it's reachable now, force a real login so requests carry a token.
        const up = await backendReachable();
        if (up) {
          window.localStorage.removeItem(LOCAL_FLAG);
          set({ status: "unauthenticated", user: null, offline: false });
          return;
        }
        set({ status: "authenticated", user: DEMO_USER, offline: true });
        return;
      }
      set({ status: "unauthenticated", user: null });
      return;
    }
    try {
      const user = await apiFetch<User>("/auth/me");
      set({ status: "authenticated", user, offline: false });
    } catch (err) {
      if (err instanceof NetworkError && localFlag) {
        set({ status: "authenticated", user: DEMO_USER, offline: true });
        return;
      }
      clearTokens();
      window.localStorage.removeItem(LOCAL_FLAG);
      set({ status: "unauthenticated", user: null });
    }
  },
}));
