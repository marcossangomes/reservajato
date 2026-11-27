"use client";

import { useState } from "react";
import {
  ApiError,
  getBusinessHours,
  saveBusinessHours,
  type BusinessHoursRule,
} from "@/app/dashboard/_lib/api";
import { ownerCopy } from "@/app/dashboard/copy";
import { ErrorNotice, PrimaryButton, inputClass } from "./FormField";
import { PanelState } from "./PanelState";
import { errorMessage } from "./messages";
import { useLoader } from "./useLoader";

/** Display order: Monday first, Sunday last. */
const DISPLAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

interface DayDraft {
  open: boolean;
  opensAt: string;
  closesAt: string;
  hasBreak: boolean;
  breakStart: string;
  breakEnd: string;
}

const DEFAULT_DRAFT: DayDraft = {
  open: false,
  opensAt: "08:00",
  closesAt: "18:00",
  hasBreak: false,
  breakStart: "12:00",
  breakEnd: "13:00",
};

function toDrafts(rules: BusinessHoursRule[]): Record<number, DayDraft> {
  const drafts: Record<number, DayDraft> = {};
  for (const weekday of DISPLAY_ORDER) {
    const rule = rules.find((r) => r.weekday === weekday);
    drafts[weekday] = rule
      ? {
          open: true,
          opensAt: rule.opensAt,
          closesAt: rule.closesAt,
          hasBreak: !!(rule.breakStart && rule.breakEnd),
          breakStart: rule.breakStart ?? DEFAULT_DRAFT.breakStart,
          breakEnd: rule.breakEnd ?? DEFAULT_DRAFT.breakEnd,
        }
      : { ...DEFAULT_DRAFT };
  }
  return drafts;
}

export function BusinessHoursPanel() {
  const { data, status, reload } = useLoader(getBusinessHours);
  return (
    <PanelState status={status} onRetry={reload}>
      {data && <HoursForm initialRules={data} />}
    </PanelState>
  );
}

function HoursForm({ initialRules }: { initialRules: BusinessHoursRule[] }) {
  const [drafts, setDrafts] = useState(() => toDrafts(initialRules));
  const [error, setError] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [saved, setSaved] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  function patch(weekday: number, change: Partial<DayDraft>) {
    setDrafts((current) => ({ ...current, [weekday]: { ...current[weekday], ...change } }));
    setSaved(false);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setRowErrors({});
    setSaved(false);

    const rules: BusinessHoursRule[] = [];
    // Weekday of each rule, in the order sent (API errors use "rules.{index}.{field}").
    const weekdayByIndex: number[] = [];
    for (const weekday of DISPLAY_ORDER) {
      const day = drafts[weekday];
      if (!day.open) continue;
      const validBreak =
        !day.hasBreak ||
        (day.breakStart < day.breakEnd && day.breakStart > day.opensAt && day.breakEnd < day.closesAt);
      if (!day.opensAt || !day.closesAt || day.opensAt >= day.closesAt || !validBreak) {
        setError(ownerCopy.hours.invalidTimes(ownerCopy.hours.weekdays[weekday]));
        return;
      }
      weekdayByIndex.push(weekday);
      rules.push({
        weekday,
        opensAt: day.opensAt,
        closesAt: day.closesAt,
        ...(day.hasBreak ? { breakStart: day.breakStart, breakEnd: day.breakEnd } : {}),
      });
    }

    setSubmitting(true);
    try {
      await saveBusinessHours(rules);
      setSaved(true);
    } catch (err) {
      const mapped: Record<number, string> = {};
      if (err instanceof ApiError && err.fields) {
        for (const [key, text] of Object.entries(err.fields)) {
          const match = /^rules\.(\d+)\./.exec(key);
          const weekday = match ? weekdayByIndex[Number(match[1])] : undefined;
          if (weekday !== undefined) mapped[weekday] = text;
        }
      }
      setRowErrors(mapped);
      // Without a row to blame, show the general message.
      if (Object.keys(mapped).length === 0) setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3">
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {saved && (
        <p role="status" className="rounded-control bg-success-100 px-3 py-2 text-success-800">
          {ownerCopy.hours.saved}
        </p>
      )}

      {DISPLAY_ORDER.map((weekday) => {
        const day = drafts[weekday];
        const name = ownerCopy.hours.weekdays[weekday];
        return (
          <fieldset key={weekday} className="rounded-control border border-line p-3">
            <legend className="px-1 font-bold">{name}</legend>
            <label className="flex min-h-11 items-center gap-3">
              <input type="checkbox" checked={day.open}
                onChange={(e) => patch(weekday, { open: e.target.checked })} className="h-6 w-6" />
              <span>{day.open ? ownerCopy.hours.open : ownerCopy.hours.closed}</span>
            </label>
            {day.open && (
              <div className="mt-2 flex flex-col gap-3">
                <div className="grid grid-cols-2 gap-2">
                  <TimeInput id={`opens-${weekday}`} label={ownerCopy.hours.opensAt} value={day.opensAt}
                    onChange={(v) => patch(weekday, { opensAt: v })} />
                  <TimeInput id={`closes-${weekday}`} label={ownerCopy.hours.closesAt} value={day.closesAt}
                    onChange={(v) => patch(weekday, { closesAt: v })} />
                </div>
                <label className="flex min-h-11 items-center gap-3">
                  <input type="checkbox" checked={day.hasBreak}
                    onChange={(e) => patch(weekday, { hasBreak: e.target.checked })} className="h-6 w-6" />
                  <span>{ownerCopy.hours.hasBreak}</span>
                </label>
                {day.hasBreak && (
                  <div className="grid grid-cols-2 gap-2">
                    <TimeInput id={`break-start-${weekday}`} label={ownerCopy.hours.breakStart} value={day.breakStart}
                      onChange={(v) => patch(weekday, { breakStart: v })} />
                    <TimeInput id={`break-end-${weekday}`} label={ownerCopy.hours.breakEnd} value={day.breakEnd}
                      onChange={(v) => patch(weekday, { breakEnd: v })} />
                  </div>
                )}
              </div>
            )}
            {rowErrors[weekday] && (
              <p role="alert" className="mt-2 text-sm font-medium text-danger-700">
                {rowErrors[weekday]}
              </p>
            )}
          </fieldset>
        );
      })}

      <div className="sticky bottom-0 -mx-4 border-t border-line bg-white px-4 py-3">
        <PrimaryButton type="submit" disabled={submitting} className="w-full">
          {submitting ? ownerCopy.saving : ownerCopy.save}
        </PrimaryButton>
      </div>
    </form>
  );
}

function TimeInput({
  id, label, value, onChange,
}: { id: string; label: string; value: string; onChange: (value: string) => void }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold">{label}</label>
      <input id={id} type="time" value={value} onChange={(e) => onChange(e.target.value)} className={inputClass()} />
    </div>
  );
}
