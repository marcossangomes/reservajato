"use client";

import { useState } from "react";
import {
  createTimeOff,
  deleteTimeOff,
  listTimeOff,
  type AffectedBooking,
  type TimeOff,
} from "@/app/dashboard/_lib/api";
import { formatDateTime, localToUtcIso } from "@/app/dashboard/_lib/format";
import { ownerCopy } from "@/app/dashboard/copy";
import { AffectedBookingsList } from "./AffectedBookingsList";
import { ErrorNotice, FormField, PrimaryButton, SecondaryButton, inputClass } from "./FormField";
import { useCarWash } from "./OwnerContext";
import { PanelState } from "./PanelState";
import { errorMessage } from "./messages";
import { useLoader } from "./useLoader";

export function TimeOffPanel() {
  const { timezone } = useCarWash();
  const { data, setData, status, reload } = useLoader(listTimeOff);
  const [error, setError] = useState<string | null>(null);
  const [affected, setAffected] = useState<AffectedBooking[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function handleDelete(item: TimeOff) {
    if (!window.confirm(ownerCopy.timeOff.removeConfirm)) return;
    setBusyId(item.id);
    setError(null);
    try {
      await deleteTimeOff(item.id);
      setData((current) => (current ?? []).filter((t) => t.id !== item.id));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <PanelState status={status} onRetry={reload}>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <TimeOffForm
        onCreated={(timeOff, affectedBookings) => {
          setData((current) => [...(current ?? []), timeOff]);
          setAffected(affectedBookings);
        }}
        onChange={() => setAffected(null)}
      />

      {affected && (
        <div role="status" className="mt-4 rounded-control bg-warning-100 px-3 py-2 text-warning-800">
          <p className="font-semibold">
            {affected.length > 0 ? ownerCopy.timeOff.affectedTitle : ownerCopy.timeOff.affectedNone}
          </p>
          {affected.length > 0 && <AffectedBookingsList bookings={affected} />}
        </div>
      )}

      {data && data.length === 0 && <p className="py-6 text-center">{ownerCopy.timeOff.empty}</p>}
      <ul className="mt-4 flex flex-col gap-3">
        {data?.map((item) => (
          <li key={item.id} className="flex items-center justify-between gap-3 rounded-control border border-line p-3">
            <div>
              <p className="font-semibold">
                {item.allDay
                  ? `${formatDateTime(item.startsAt, timezone).split(" ")[0]} · ${ownerCopy.timeOff.wholeDay}`
                  : `${formatDateTime(item.startsAt, timezone)} – ${formatDateTime(item.endsAt, timezone).split(" ")[1]}`}
              </p>
              {item.reason && <p className="text-muted">{item.reason}</p>}
            </div>
            <SecondaryButton type="button" disabled={busyId === item.id} onClick={() => void handleDelete(item)}>
              {ownerCopy.remove}
            </SecondaryButton>
          </li>
        ))}
      </ul>
    </PanelState>
  );
}

function TimeOffForm({
  onCreated,
  onChange,
}: {
  onCreated: (timeOff: TimeOff, affected: AffectedBooking[]) => void;
  onChange: () => void;
}) {
  const { timezone } = useCarWash();
  const [date, setDate] = useState("");
  const [allDay, setAllDay] = useState(true);
  const [startTime, setStartTime] = useState("14:00");
  const [endTime, setEndTime] = useState("16:00");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    const found: Record<string, string> = {};
    if (!date) found.date = ownerCopy.timeOff.dateRequired;
    if (!allDay && startTime >= endTime) found.endTime = ownerCopy.timeOff.timesInvalid;
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) return;

    const trimmed = reason.trim();
    const input = allDay
      ? { date, ...(trimmed ? { reason: trimmed } : {}) }
      : {
          startsAt: localToUtcIso(date, startTime, timezone),
          endsAt: localToUtcIso(date, endTime, timezone),
          ...(trimmed ? { reason: trimmed } : {}),
        };

    setSubmitting(true);
    try {
      const result = await createTimeOff(input);
      onCreated(result.timeOff, result.affectedBookings);
      setDate("");
      setReason("");
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="mt-2 flex flex-col gap-3">
      <h2 className="text-lg font-bold">{ownerCopy.timeOff.new}</h2>
      {formError && <ErrorNotice>{formError}</ErrorNotice>}
      <FormField id="timeoff-date" label={ownerCopy.timeOff.date} error={errors.date}>
        <input id="timeoff-date" type="date" value={date}
          onChange={(e) => { setDate(e.target.value); onChange(); }}
          aria-invalid={!!errors.date} className={inputClass(!!errors.date)} />
      </FormField>
      <label className="flex min-h-11 items-center gap-3">
        <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} className="h-6 w-6" />
        <span>{ownerCopy.timeOff.allDay}</span>
      </label>
      {!allDay && (
        <div className="grid grid-cols-2 gap-2">
          <FormField id="timeoff-start" label={ownerCopy.timeOff.startTime}>
            <input id="timeoff-start" type="time" value={startTime}
              onChange={(e) => setStartTime(e.target.value)} className={inputClass()} />
          </FormField>
          <FormField id="timeoff-end" label={ownerCopy.timeOff.endTime} error={errors.endTime}>
            <input id="timeoff-end" type="time" value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              aria-invalid={!!errors.endTime} className={inputClass(!!errors.endTime)} />
          </FormField>
        </div>
      )}
      <FormField id="timeoff-reason" label={ownerCopy.timeOff.reason}>
        <input id="timeoff-reason" type="text" value={reason}
          onChange={(e) => setReason(e.target.value)} className={inputClass()} />
      </FormField>
      <PrimaryButton type="submit" disabled={submitting}>
        {submitting ? ownerCopy.saving : ownerCopy.settings.add}
      </PrimaryButton>
    </form>
  );
}
