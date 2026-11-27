"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { ownerCopy } from "@/app/dashboard/copy";
import { BaysPanel } from "./BaysPanel";
import { CarWashProfilePanel } from "./CarWashProfilePanel";
import { BusinessHoursPanel } from "./BusinessHoursPanel";
import { ServicesPanel } from "./ServicesPanel";
import { TimeOffPanel } from "./TimeOffPanel";

const TABS = ["services", "bays", "hours", "timeOff", "profile"] as const;
type Tab = (typeof TABS)[number];

export function SettingsView() {
  const requested = useSearchParams().get("tab");
  const [tab, setTab] = useState<Tab>(
    (TABS as readonly string[]).includes(requested ?? "") ? (requested as Tab) : "services",
  );

  return (
    <div>
      <h1 className="text-xl font-bold">{ownerCopy.settings.title}</h1>
      <div role="tablist" aria-label={ownerCopy.settings.title} className="mt-3 flex overflow-x-auto border-b border-line">
        {TABS.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={`tab-${key}`}
            aria-selected={tab === key}
            aria-controls="settings-panel"
            onClick={() => setTab(key)}
            className={`-mb-px min-h-12 shrink-0 whitespace-nowrap rounded-t-control border-b-2 px-4 font-semibold ${
              tab === key
                ? "border-brand-600 bg-white text-brand-700"
                : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {ownerCopy.settings.tabs[key]}
          </button>
        ))}
      </div>
      <div id="settings-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="mt-4 max-w-3xl">
        {tab === "services" && <ServicesPanel />}
        {tab === "bays" && <BaysPanel />}
        {tab === "hours" && <BusinessHoursPanel />}
        {tab === "timeOff" && <TimeOffPanel />}
        {tab === "profile" && <CarWashProfilePanel />}
      </div>
    </div>
  );
}
