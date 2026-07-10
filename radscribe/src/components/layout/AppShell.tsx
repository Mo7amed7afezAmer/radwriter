"use client";

import { useEffect, type ReactNode } from "react";
import Sidebar from "./Sidebar";
import Splash from "./Splash";
import Toast from "./Toast";
import ErrorBoundary from "./ErrorBoundary";
import LoginView from "@/features/auth/LoginView";
import ChangePasswordView from "@/features/auth/ChangePasswordView";
import SettingsModal from "@/features/settings/SettingsModal";
import { useUiStore } from "@/store/uiStore";
import { useAuthStore } from "@/store/authStore";
import { useReportStore } from "@/store/reportStore";

export default function AppShell({ children }: { children: ReactNode }) {
  const hydrateUi = useUiStore((s) => s.hydrate);
  const mounted = useUiStore((s) => s.mounted);
  const hydrateAuth = useAuthStore((s) => s.hydrate);
  const status = useAuthStore((s) => s.status);
  const mustChangePassword = useAuthStore((s) => s.user?.mustChangePassword);
  const userId = useAuthStore((s) => s.user?.id);

  useEffect(() => {
    hydrateUi();
    hydrateAuth();
  }, [hydrateUi, hydrateAuth]);

  // Once signed in (and on account switch), pull the user's templates and
  // settings from the backend.
  useEffect(() => {
    if (status !== "authenticated" || !userId) return;
    const rs = useReportStore.getState();
    rs.hydrateSettings();
    void rs.hydrateTemplates();
  }, [status, userId]);

  if (!mounted || status === "loading") return <Splash />;
  if (status === "unauthenticated") return <LoginView />;
  if (mustChangePassword) return <ChangePasswordView />;

  return (
    <div className="flex" style={{ background: "var(--canvas)" }}>
      <Sidebar />
      <main className="h-screen min-w-0 flex-1 overflow-hidden">
        <ErrorBoundary>{children}</ErrorBoundary>
      </main>
      <SettingsModal />
      <Toast />
    </div>
  );
}
