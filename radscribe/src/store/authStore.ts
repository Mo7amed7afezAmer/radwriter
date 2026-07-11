import { create } from "zustand";
import {
  apiFetch,
  setTokens,
  clearTokens,
  getAccessToken,
  getRefreshToken,
  setAuthFailureHandler,
  NetworkError,
} from "@/lib/api/client";
import type { AccountType, User } from "@/types";

type Status = "loading" | "unauthenticated" | "authenticated";

export interface RegisterInput {
  email: string;
  password: string;
  name: string;
  accountType: AccountType;
  organizationName?: string;
}

interface AuthState {
  status: Status;
  user: User | null;
  offline: boolean; // backend currently unreachable (session continues locally)
  login: (email: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  loginWithGoogle: (
    idToken: string,
    opts?: { accountType?: AccountType; organizationName?: string }
  ) => Promise<void>;
  logout: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  hydrate: () => Promise<void>;
}

// Cached snapshot of the signed-in user so an existing session survives a
// backend blip across reloads (editing keeps working; AI features error).
const USER_CACHE = "rs_user";

function cacheUser(user: User | null) {
  if (typeof window === "undefined") return;
  if (user) window.localStorage.setItem(USER_CACHE, JSON.stringify(user));
  else window.localStorage.removeItem(USER_CACHE);
}

function cachedUser(): User | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(USER_CACHE);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

interface TokenUserResponse {
  accessToken: string;
  refreshToken: string;
  user: User;
}

export const useAuthStore = create<AuthState>((set) => ({
  status: "loading",
  user: null,
  offline: false,

  login: async (email, password) => {
    // No offline/demo login: production auth requires the backend.
    const data = await apiFetch<TokenUserResponse>("/auth/login", {
      method: "POST",
      auth: false,
      body: { email, password },
    });
    setTokens(data.accessToken, data.refreshToken);
    cacheUser(data.user);
    set({ status: "authenticated", user: data.user, offline: false });
  },

  register: async (input) => {
    const data = await apiFetch<TokenUserResponse>("/auth/register", {
      method: "POST",
      auth: false,
      body: input,
    });
    setTokens(data.accessToken, data.refreshToken);
    cacheUser(data.user);
    set({ status: "authenticated", user: data.user, offline: false });
  },

  loginWithGoogle: async (idToken, opts) => {
    const data = await apiFetch<TokenUserResponse>("/auth/google", {
      method: "POST",
      auth: false,
      body: { idToken, ...opts },
    });
    setTokens(data.accessToken, data.refreshToken);
    cacheUser(data.user);
    set({ status: "authenticated", user: data.user, offline: false });
  },

  logout: async () => {
    const refreshToken = getRefreshToken();
    // revoke server-side; best-effort (still log out locally if unreachable)
    if (refreshToken) {
      try {
        await apiFetch("/auth/logout", { method: "POST", auth: false, body: { refreshToken } });
      } catch {
        /* ignore */
      }
    }
    clearTokens();
    cacheUser(null);
    // PHI hygiene on shared workstations: cached patient rows (names, MRNs)
    // and the draft pointer must not outlive the session
    try {
      window.localStorage.removeItem("radscribe-local-patients");
      window.localStorage.removeItem("rs_draft_report_id");
    } catch {
      /* storage unavailable */
    }
    set({ status: "unauthenticated", user: null, offline: false });
  },

  changePassword: async (currentPassword, newPassword) => {
    const data = await apiFetch<TokenUserResponse>("/auth/change-password", {
      method: "POST",
      body: { currentPassword, newPassword },
    });
    // server revoked all sessions and issued a fresh pair for this device
    setTokens(data.accessToken, data.refreshToken);
    cacheUser(data.user);
    set({ user: data.user });
  },

  hydrate: async () => {
    // Drop a stale session and bounce to login if a request ever 401s with no
    // way to recover.
    setAuthFailureHandler(() => {
      clearTokens();
      cacheUser(null);
      set({ status: "unauthenticated", user: null, offline: false });
    });

    const token = getAccessToken();
    if (!token) {
      set({ status: "unauthenticated", user: null });
      return;
    }
    try {
      const user = await apiFetch<User>("/auth/me");
      cacheUser(user);
      set({ status: "authenticated", user, offline: false });
    } catch (err) {
      if (err instanceof NetworkError) {
        // Backend unreachable but we hold tokens — keep the session alive
        // locally so editing continues; AI/sync will error until it's back.
        const user = cachedUser();
        if (user) {
          set({ status: "authenticated", user, offline: true });
          return;
        }
      }
      clearTokens();
      cacheUser(null);
      set({ status: "unauthenticated", user: null });
    }
  },
}));
