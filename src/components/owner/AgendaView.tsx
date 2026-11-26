"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiError,
  NetworkError,
  changeBookingStatus,
  getAgenda,
  type BookingAction,
  type DayAgenda,
  type OwnerBooking,
} from "@/app/dashboard/_lib/api";
import { addDays, formatAgendaDate, todayIn } from "@/app/dashboard/_lib/format";
import { ownerCopy } from "@/app/dashboard/copy";
import { Spinner } from "@/components/booking/Spinner";
import { BookingCard } from "./BookingCard";
import { CancelDialog } from "./CancelDialog";
import { SecondaryButton } from "./FormField";
import { useCarWash } from "./OwnerContext";
import { PublicLinkCard } from "./PublicLinkCard";
import { errorMessage } from "./messages";

const REFRESH_INTERVAL_MS = 30_000;

export function AgendaView() {
  const carWash = useCarWash();
  const [today] = useState(() => todayIn(carWash.timezone));
  const [date, setDate] = useState(today);
  const [agenda, setAgenda] = useState<DayAgenda | null>(null);
  const [status, setStatus] = useState<"loading" | "error" | "ready">("loading");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cardErrors, setCardErrors] = useState<Record<string, string>>({});
  const [cancelTarget, setCancelTarget] = useState<OwnerBooking | null>(null);
  const requestRef = useRef(0);

  /** Fetches the day. `silent` keeps the current list on screen (background refresh). */
  const fetchDay = useCallback(
    async (targetDate: string, silent: boolean) => {
      const requestId = ++requestRef.current;
      try {
        const result = await getAgenda(targetDate);
        if (requestId !== requestRef.current) return;
        setAgenda(result);
        setStatus("ready");
      } catch {
        if (requestId !== requestRef.current) return;
        if (!silent) setStatus("error");
      }
    },
    [],
  );

  /** Same as fetchDay, but shows the loading state first. */
  function load(targetDate: string, silent: boolean) {
    if (!silent) setStatus("loading");
    return fetchDay(targetDate, silent);
  }

  function changeDate(newDate: string) {
    setDate(newDate);
    setStatus("loading");
  }

  useEffect(() => {
    // State is only set after the awaited request, not synchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchDay(date, false);
    const refresh = () => void fetchDay(date, true);
    const interval = setInterval(refresh, REFRESH_INTERVAL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [date, fetchDay]);

  async function runAction(booking: OwnerBooking, action: BookingAction, reason?: string) {
    setBusyId(booking.id);
    setCardErrors((current) => ({ ...current, [booking.id]: "" }));
    try {
      const updated = await changeBookingStatus(booking.id, action, reason);
      // Only now does the screen show the new status.
      setAgenda((current) =>
        current
          ? {
              ...current,
              bookings: current.bookings.map((b) =>
                b.id === booking.id ? updated : b,
              ),
            }
          : current,
      );
      setCancelTarget(null);
      void load(date, true); // refresh counters from the server
    } catch (error) {
      const message =
        error instanceof NetworkError
          ? ownerCopy.offline
          : error instanceof ApiError && error.code === "INVALID_TRANSITION"
            ? ownerCopy.booking.transitionError
            : errorMessage(error);
      setCardErrors((current) => ({ ...current, [booking.id]: message }));
      setCancelTarget(null);
      // The real status may have changed elsewhere; show what the server has.
      if (error instanceof ApiError) void load(date, true);
    } finally {
      setBusyId(null);
    }
  }

  function handleAction(booking: OwnerBooking, action: BookingAction) {
    if (action === "cancel") setCancelTarget(booking);
    else void runAction(booking, action);
  }

  const pendingCount = agenda?.pendingCount ?? 0;

  return (
    <div>
      <div className="flex items-center gap-2">
        <SecondaryButton
          type="button"
          onClick={() => changeDate(addDays(date, -1))}
          aria-label={ownerCopy.agenda.previous}
          className="min-w-12"
        >
          <span aria-hidden="true">&larr;</span>
        </SecondaryButton>
        <div className="flex-1 text-center">
          <h1 className="text-lg font-bold">
            {date === today ? `${ownerCopy.agenda.today}, ` : ""}
            {formatAgendaDate(date)}
          </h1>
        </div>
        <SecondaryButton
          type="button"
          onClick={() => changeDate(addDays(date, 1))}
          aria-label={ownerCopy.agenda.next}
          className="min-w-12"
        >
          <span aria-hidden="true">&rarr;</span>
        </SecondaryButton>
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <SecondaryButton type="button" onClick={() => changeDate(today)} disabled={date === today}>
          {ownerCopy.agenda.today}
        </SecondaryButton>
        <SecondaryButton type="button" onClick={() => void load(date, false)}>
          {ownerCopy.agenda.refresh}
        </SecondaryButton>
      </div>

      {status === "ready" && (
        <p
          role="status"
          className={`mt-3 rounded-lg px-3 py-2 font-semibold ${
            pendingCount > 0 ? "bg-amber-200 text-amber-950" : "bg-slate-100 text-slate-800"
          }`}
        >
          {pendingCount > 0 ? ownerCopy.agenda.pending(pendingCount) : ownerCopy.agenda.noPending}
        </p>
      )}

      <div className="mt-3">
        {status === "loading" && <Spinner label={ownerCopy.loading} />}
        {status === "error" && (
          <div role="alert" className="py-6 text-center">
            <p>{ownerCopy.agenda.loadError}</p>
            <SecondaryButton type="button" onClick={() => void load(date, false)} className="mt-3">
              {ownerCopy.retry}
            </SecondaryButton>
          </div>
        )}
        {status === "ready" && agenda && agenda.bookings.length === 0 && (
          <p className="py-8 text-center text-slate-800">{ownerCopy.agenda.empty}</p>
        )}
        {status === "ready" && agenda && agenda.bookings.length > 0 && (
          <ul className="flex flex-col gap-3">
            {agenda.bookings.map((booking) => (
              <BookingCard
                key={booking.id}
                booking={booking}
                busy={busyId === booking.id}
                error={cardErrors[booking.id] || undefined}
                onAction={handleAction}
              />
            ))}
          </ul>
        )}
      </div>

      <PublicLinkCard />

      {cancelTarget && (
        <CancelDialog
          customerName={cancelTarget.customer.name}
          time={cancelTarget.localTime}
          submitting={busyId === cancelTarget.id}
          onConfirm={(reason) => void runAction(cancelTarget, "cancel", reason || undefined)}
          onClose={() => busyId === null && setCancelTarget(null)}
        />
      )}
    </div>
  );
}
