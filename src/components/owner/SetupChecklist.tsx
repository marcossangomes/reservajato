"use client";

import Link from "next/link";
import { ownerCopy } from "@/app/dashboard/copy";
import { CheckIcon } from "@/components/ui/icons";
import { useReadiness } from "./ReadinessContext";

/** "Falta pouco" card on top of the agenda. Hidden once the three required steps are done. */
export function SetupChecklist() {
  const readiness = useReadiness();
  if (readiness.status !== "ready" || readiness.acceptingBookings) return null;

  const copy = ownerCopy.setup;
  const items = [
    { key: "services", done: readiness.services, tab: "services", required: true },
    { key: "bays", done: readiness.bays, tab: "bays", required: true },
    { key: "hours", done: readiness.hours, tab: "hours", required: true },
    { key: "profile", done: readiness.profile, tab: "profile", required: false },
  ] as const;

  return (
    <section
      aria-labelledby="setup-title"
      className="mb-5 rounded-card border border-warning-200 bg-warning-50 p-5"
    >
      <h2 id="setup-title" className="text-lg font-bold text-warning-800">
        {copy.title}
      </h2>
      <p className="mt-1 text-slate-800">{copy.intro}</p>
      <ul className="mt-4 grid gap-2 md:grid-cols-2">
        {items.map((item) => (
          <li key={item.key}>
            <Link
              href={`/dashboard/configuracoes?tab=${item.tab}`}
              className="flex min-h-14 items-center gap-3 rounded-control border border-warning-200 bg-white px-3 py-2 hover:border-brand-700"
            >
              <span
                aria-hidden="true"
                className={`flex size-8 shrink-0 items-center justify-center rounded-full ${
                  item.done ? "bg-success-700 text-white" : "border border-line-strong bg-white"
                }`}
              >
                {item.done && <CheckIcon className="size-4" />}
              </span>
              <span className="flex-1 font-semibold">
                {copy.items[item.key]}
                {!item.required && (
                  <span className="ml-2 text-sm font-normal text-muted">({copy.recommended})</span>
                )}
              </span>
              <span
                className={`rounded-full px-2.5 py-1 text-sm font-bold ${
                  item.done ? "bg-success-100 text-success-800" : "bg-warning-100 text-warning-800"
                }`}
              >
                {item.done ? copy.done : copy.pending}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
