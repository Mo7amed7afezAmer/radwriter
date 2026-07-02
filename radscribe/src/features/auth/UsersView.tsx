"use client";

import { CircleUserRound, LogOut, ShieldCheck, KeyRound, Wifi, WifiOff } from "lucide-react";
import PageContainer from "@/components/layout/PageContainer";
import Header from "@/components/layout/Header";
import { useAuthStore } from "@/store/authStore";

export default function UsersView() {
  const user = useAuthStore((s) => s.user);
  const offline = useAuthStore((s) => s.offline);
  const logout = useAuthStore((s) => s.logout);

  return (
    <PageContainer>
      <Header title="Account" subtitle="Your RadScribe identity and session." />

      <div className="rounded-2xl p-5" style={{ background: "var(--panel)", boxShadow: "var(--shadow-card)" }}>
        <div className="flex items-center gap-4">
          <span className="grid h-14 w-14 place-items-center rounded-2xl" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}>
            <CircleUserRound size={28} />
          </span>
          <div>
            <div className="text-[16px] font-semibold" style={{ color: "var(--text)" }}>{user?.name || "Radiologist"}</div>
            <div className="text-[13px]" style={{ color: "var(--text-muted)" }}>{user?.email}</div>
          </div>
          <button
            onClick={logout}
            className="ml-auto inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[13px] font-medium transition hover:bg-[var(--hover)]"
            style={{ color: "var(--abnormal)" }}
          >
            <LogOut size={15} /> Sign out
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Info icon={ShieldCheck} label="Role" value={user?.role || "ADMIN"} />
          <Info icon={KeyRound} label="Permissions" value="manage:*" />
          <Info
            icon={offline ? WifiOff : Wifi}
            label="Session"
            value={offline ? "Local (backend offline)" : "Server-backed"}
          />
        </div>
      </div>

      <p className="mt-4 text-[12px]" style={{ color: "var(--text-subtle)" }}>
        Access &amp; refresh tokens are stored in localStorage and rotated on 401. Roles flatten to
        <code className="mx-1">action:resource</code> permissions enforced by the backend RBAC guard.
      </p>
    </PageContainer>
  );
}

function Info({ icon: Icon, label, value }: { icon: typeof ShieldCheck; label: string; value: string }) {
  return (
    <div className="rounded-xl p-3" style={{ background: "var(--canvas)" }}>
      <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>
        <Icon size={13} /> {label}
      </div>
      <div className="mt-1 text-[14px] font-medium" style={{ color: "var(--text)" }}>{value}</div>
    </div>
  );
}
