// ============================================================
// API client (§4) — apiFetch with token helpers + refresh-on-401.
// Designed to degrade gracefully: when the backend is unreachable
// the app keeps working locally (§13).
// ============================================================

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";

const ACCESS_KEY = "rs_access";
const REFRESH_KEY = "rs_refresh";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

// Distinguishes "backend not running" from a real HTTP error so callers
// can decide whether to fall back to local behaviour.
export class NetworkError extends Error {
  constructor(message = "Network error") {
    super(message);
    this.name = "NetworkError";
  }
}

export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(ACCESS_KEY);
}
export function getRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(REFRESH_KEY);
}
export function setTokens(access: string, refresh: string) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(ACCESS_KEY, access);
  window.localStorage.setItem(REFRESH_KEY, refresh);
}
export function clearTokens() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(ACCESS_KEY);
  window.localStorage.removeItem(REFRESH_KEY);
}

interface FetchOpts extends Omit<RequestInit, "body"> {
  auth?: boolean;
  body?: unknown;
}

async function rawFetch<T>(path: string, opts: FetchOpts = {}): Promise<T> {
  const { auth = true, body, headers, ...rest } = opts;
  const h: Record<string, string> = {
    "Content-Type": "application/json",
    ...(headers as Record<string, string>),
  };
  if (auth) {
    const t = getAccessToken();
    if (t) h["Authorization"] = `Bearer ${t}`;
  }

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...rest,
      headers: h,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new NetworkError(`Cannot reach API at ${API_URL}`);
  }

  if (res.status === 204) return undefined as T;

  const text = await res.text();
  const data = text ? safeJson(text) : null;

  if (!res.ok) {
    const msg =
      (data && (data.message || data.error)) || res.statusText || "Request failed";
    throw new ApiError(Array.isArray(msg) ? msg.join(", ") : String(msg), res.status);
  }
  return data as T;
}

function safeJson(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

let refreshing: Promise<boolean> | null = null;

export async function tryRefresh(): Promise<boolean> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const refreshToken = getRefreshToken();
    if (!refreshToken) return false;
    try {
      const data = await rawFetch<{ accessToken: string; refreshToken: string }>(
        "/auth/refresh",
        { method: "POST", auth: false, body: { refreshToken } }
      );
      setTokens(data.accessToken, data.refreshToken);
      return true;
    } catch (err) {
      if (err instanceof NetworkError) return false; // offline ≠ invalid session
      // Refresh tokens rotate atomically server-side: when two tabs race, one
      // loses. If the stored token changed while we were refreshing, the other
      // tab already rotated it — adopt that session instead of logging out.
      const current = getRefreshToken();
      if (current && current !== refreshToken) return true;
      clearTokens();
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

// Notified when an authenticated request hits an unrecoverable 401 (no token or
// refresh failed) — the auth store uses this to drop a stale session and show
// the login screen instead of leaving the user stuck on "unauthorized".
let onAuthFailure: (() => void) | null = null;
export function setAuthFailureHandler(fn: (() => void) | null) {
  onAuthFailure = fn;
}

// Is the backend reachable at all? (any HTTP response = reachable; only a
// NetworkError means it's down). Used to decide whether a local demo session is
// still valid.
export async function backendReachable(): Promise<boolean> {
  try {
    await rawFetch("/auth/me", { auth: false });
    return true;
  } catch (err) {
    return !(err instanceof NetworkError);
  }
}

export async function apiFetch<T>(path: string, opts: FetchOpts = {}): Promise<T> {
  try {
    return await rawFetch<T>(path, opts);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401 && opts.auth !== false) {
      const ok = await tryRefresh();
      if (ok) return rawFetch<T>(path, opts);
      onAuthFailure?.(); // unrecoverable → drop session, force re-login
    }
    throw err;
  }
}
