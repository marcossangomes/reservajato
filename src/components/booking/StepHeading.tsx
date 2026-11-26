"use client";

import { useEffect, useRef } from "react";

/** Step title; takes focus on mount so screen readers announce the new step. */
export function StepHeading({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  return (
    <h2
      ref={ref}
      tabIndex={-1}
      className="mb-3 text-xl font-bold outline-none"
    >
      {children}
    </h2>
  );
}
