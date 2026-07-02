"use client";

import { useEffect, type ReactNode } from "react";
import Sidebar from "./Sidebar";
import Splash from "./Splash";
import Toast from "./Toast";
import LoginView from "@/features/auth/LoginView";
import { useUiStore } from "@/store/uiStore";
import { useAuthStore } from "@/store/authStore";

export default function AppShell({ children }: { children: ReactNode }) {
  const hydrateUi = useUiStore((s) => s.hydrate);
  const mounted = useUiStore((s) => s.mounted);
  const hydrateAuth = useAuthStore((s) => s.hydrate);
  const status = useAuthStore((s) => s.status);

  useEffect(() => {
    hydrateUi();
    hydrateAuth();
  }, [hydrateUi, hydrateAuth]);

  if (!mounted || status === "loading") return <Splash />;
  if (status === "unauthenticated") return <LoginView />;

  return (
    <div className="flex" style={{ background: "var(--canvas)" }}>
      <Sidebar />
      <main className="h-screen min-w-0 flex-1 overflow-hidden">{children}</main>
      <Toast />
    </div>
  );
}
