"use client";

import { useState } from "react";
import { ownerCopy } from "@/app/dashboard/copy";
import { BaysPanel } from "./BaysPanel";
import { BusinessHoursPanel } from "./BusinessHoursPanel";
import { ServicesPanel } from "./ServicesPanel";
import { TimeOffPanel } from "./TimeOffPanel";

const TABS = ["services", "bays", "hours", "timeOff"] as const;
type Tab = (typeof TABS)[number];

export function SettingsView() {
  const [tab, setTab] = useState<Tab>("services");

  return (
    <div>
      <h1 className="text-xl font-bold">{ownerCopy.settings.title}</h1>
      <div role="tablist" aria-label={ownerCopy.settings.title} className="mt-3 grid grid-cols-2 gap-2">
        {TABS.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={`tab-${key}`}
            aria-selected={tab === key}
            aria-controls="settings-panel"
            onClick={() => setTab(key)}
            className={`min-h-12 rounded-xl border-2 px-2 font-semibold ${
              tab === key
                ? "border-blue-700 bg-blue-700 text-white"
                : "border-slate-400 bg-white text-slate-900"
            }`}
          >
            {ownerCopy.settings.tabs[key]}
          </button>
        ))}
      </div>
      <div id="settings-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="mt-4">
        {tab === "services" && <ServicesPanel />}
        {tab === "bays" && <BaysPanel />}
        {tab === "hours" && <BusinessHoursPanel />}
        {tab === "timeOff" && <TimeOffPanel />}
      </div>
    </div>
  );
}
