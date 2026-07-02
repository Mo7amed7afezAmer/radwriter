"use client";

import { useEffect } from "react";
import ReportingWorkspace from "./ReportingWorkspace";
import { useReportSync } from "@/hooks/useReportSync";
import { useReportStore } from "@/store/reportStore";

export default function ReportingPage() {
  const hydrateSettings = useReportStore((s) => s.hydrateSettings);
  useEffect(() => {
    hydrateSettings();
  }, [hydrateSettings]);
  useReportSync();
  return <ReportingWorkspace />;
}
