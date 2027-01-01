"use client";

import { useEffect, type ReactNode, type Ref } from "react";

type ReportShellProps = {
  children: ReactNode;
  reportRef?: Ref<HTMLDivElement>;
};

export function ReportShell({ children, reportRef }: ReportShellProps) {
  // The full-width backdrop is as wide as the window including its scrollbar, which made the
  // page slide sideways on computers. Clip that while a report is open.
  useEffect(() => {
    const root = document.documentElement;
    const before = root.style.overflowX;
    root.style.overflowX = "clip";
    return () => {
      root.style.overflowX = before;
    };
  }, []);

  return (
    <div
      ref={reportRef}
      className="relative left-1/2 w-screen max-w-[100vw] -translate-x-1/2 -mt-6 min-h-[calc(100dvh-4rem)] bg-[#1E1B31]"
    >
      {children}
    </div>
  );
}
