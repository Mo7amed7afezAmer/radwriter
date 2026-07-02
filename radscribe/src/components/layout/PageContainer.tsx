"use client";

import type { ReactNode } from "react";

// Scrolling page wrapper for the non-workspace pages.
export default function PageContainer({ children }: { children: ReactNode }) {
  return (
    <div className="h-screen overflow-auto" style={{ background: "var(--canvas)" }}>
      <div className="mx-auto max-w-5xl px-8 py-8">{children}</div>
    </div>
  );
}
