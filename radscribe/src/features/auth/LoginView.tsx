"use client";

import { useState } from "react";
import { AudioLines, ShieldCheck } from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import { ApiError } from "@/lib/api/client";

// Convenience prefill for local development only — production builds show
// empty fields.
const DEV = process.env.NODE_ENV === "development";

export default function LoginView() {
  const login = useAuthStore((s) => s.login);
  const [email, setEmail] = useState(DEV ? "admin@radscribe.local" : "");
  const [password, setPassword] = useState(DEV ? "Admin123!" : "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await login(email, password);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid h-screen w-screen place-items-center" style={{ background: "var(--canvas)" }}>
      <form
        onSubmit={onSubmit}
        className="animate-in w-[380px] rounded-3xl p-7"
        style={{ background: "var(--panel)", boxShadow: "var(--shadow-card)" }}
      >
        <div className="mb-5 flex flex-col items-center gap-2">
          <span
            className="grid h-12 w-12 place-items-center rounded-2xl"
            style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
          >
            <AudioLines size={24} />
          </span>
          <h1 className="text-[20px] font-semibold" style={{ color: "var(--text)" }}>
            RadScribe
          </h1>
          <p className="text-[13px]" style={{ color: "var(--text-muted)" }}>
            Voice-driven radiology reporting
          </p>
        </div>

        <label className="mb-1 block text-[12px] font-medium" style={{ color: "var(--text-muted)" }}>
          Email
        </label>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="mb-3 h-11 w-full rounded-xl px-3 text-[14px] outline-none"
          style={{ background: "var(--canvas)", color: "var(--text)" }}
        />
        <label className="mb-1 block text-[12px] font-medium" style={{ color: "var(--text-muted)" }}>
          Password
        </label>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mb-4 h-11 w-full rounded-xl px-3 text-[14px] outline-none"
          style={{ background: "var(--canvas)", color: "var(--text)" }}
        />

        {error && (
          <div
            className="mb-3 rounded-lg px-3 py-2 text-[12px]"
            style={{ background: "var(--abnormal-soft)", color: "var(--abnormal)" }}
          >
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="h-11 w-full rounded-xl text-[14px] font-semibold text-white transition disabled:opacity-60"
          style={{ background: "var(--accent)" }}
        >
          {busy ? "Signing in…" : "Sign in"}
        </button>

        <div className="mt-4 flex items-center justify-center gap-1.5 text-[11px]" style={{ color: "var(--text-subtle)" }}>
          <ShieldCheck size={13} /> HIPAA-oriented · tokens stored locally
        </div>
      </form>
    </div>
  );
}
