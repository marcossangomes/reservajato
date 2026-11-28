"use client";

import { Fragment, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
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
import { CalendarIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/booking/Spinner";
import { BookingCard } from "./BookingCard";
import { CancelDialog } from "./CancelDialog";
import { SecondaryButton } from "./FormField";
import { useCarWash } from "./OwnerContext";
import { PublicLinkCard } from "./PublicLinkCard";
import { useReadiness } from "./ReadinessContext";
import { SetupChecklist } from "./SetupChecklist";
import { errorMessage } from "./messages";

const REFRESH_INTERVAL_MS = 30_000;
const DESKTOP_QUERY = "(min-width: 1024px)";

/** True on screens of 1024px or more (false while rendering on the server). */
function useIsDesktop(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia(DESKTOP_QUERY);
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => false,
  );
}

/** Current time, refreshed every minute (for the "now" line). */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(interval);
  }, []);
  return now;
}

interface BookingListProps {
  bookings: OwnerBooking[];
  /** Instant of the "now" line, or null when the day is not today. */
  nowLine: number | null;
  timezone: string;
  busyId: string | null;
  cardErrors: Record<string, string>;
  onAction: (booking: OwnerBooking, action: BookingAction) => void;
  hideBay?: boolean;
}

/** Bookings of one list (the whole day, or one bay) with the "now" line in the right place. */
function BookingList({ bookings, nowLine, timezone, busyId, cardErrors, onAction, hideBay }: BookingListProps) {
  const lineIndex =
    nowLine === null
      ? -1
      : bookings.findIndex((booking) => new Date(booking.startsAt).getTime() > nowLine);
  const nowLabel =
    nowLine === null
      ? ""
      : new Intl.DateTimeFormat("pt-BR", {
          timeZone: timezone,
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        }).format(nowLine);
  const marker = (
    <li aria-hidden="true" className="flex items-center gap-2 text-sm font-bold text-danger-700">
      <span className="size-2.5 rounded-full bg-danger-700" />
      <span>
        {ownerCopy.agenda.now} {nowLabel}
      </span>
      <span className="h-0.5 flex-1 bg-danger-700" />
    </li>
  );
  return (
    <ul className="flex flex-col gap-3">
      {bookings.map((booking, index) => (
        <Fragment key={booking.id}>
          {nowLine !== null && index === lineIndex && marker}
          <BookingCard
            booking={booking}
            timezone={timezone}
            busy={busyId === booking.id}
            error={cardErrors[booking.id] || undefined}
            onAction={onAction}
            hideBay={hideBay}
          />
        </Fragment>
      ))}
      {nowLine !== null && lineIndex === -1 && bookings.length > 0 && marker}
    </ul>
  );
}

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
  const isDesktop = useIsDesktop();
  const now = useNow();
  const readiness = useReadiness();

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

  // One column per active bay, plus any bay that still has bookings on this day.
  const columns: { id: string; name: string; bookings: OwnerBooking[] }[] = readiness.activeBays.map(
    (bay) => ({ ...bay, bookings: [] }),
  );
  for (const booking of agenda?.bookings ?? []) {
    let column = columns.find((item) => item.id === booking.bay.id);
    if (!column) {
      column = { id: booking.bay.id, name: booking.bay.name, bookings: [] };
      columns.push(column);
    }
    column.bookings.push(booking);
  }
  const listProps = {
    nowLine: date === today ? now : null,
    timezone: carWash.timezone,
    busyId,
    cardErrors,
    onAction: handleAction,
  };

  return (
    <div>
      <SetupChecklist />
      <div className="lg:flex lg:items-center lg:justify-between lg:gap-4">
      <div className="flex items-center gap-2 lg:flex-1">
        <SecondaryButton
          type="button"
          onClick={() => changeDate(addDays(date, -1))}
          aria-label={ownerCopy.agenda.previous}
          className="min-w-12"
        >
          <span aria-hidden="true">&larr;</span>
        </SecondaryButton>
        <div className="flex-1 text-center lg:text-left">
          <h1 className="text-lg font-bold lg:text-2xl">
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
      <div className="mt-2 flex items-center justify-between gap-2 lg:mt-0">
        <SecondaryButton type="button" onClick={() => changeDate(today)} disabled={date === today}>
          {ownerCopy.agenda.today}
        </SecondaryButton>
        <SecondaryButton type="button" onClick={() => void load(date, false)}>
          {ownerCopy.agenda.refresh}
        </SecondaryButton>
      </div>
      </div>

      {status === "ready" && (
        <p
          role="status"
          className={`mt-3 rounded-control px-3 py-2 font-semibold ${
            pendingCount > 0 ? "border border-warning-200 bg-warning-50 text-warning-800" : "bg-slate-100 text-slate-800"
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
          <div className="flex flex-col items-center gap-3 rounded-card border border-line bg-white px-6 py-10 text-center shadow-card">
            <span className="flex size-12 items-center justify-center rounded-full bg-brand-50 text-brand-700">
              <CalendarIcon className="size-6" />
            </span>
            <p className="text-slate-800">{ownerCopy.agenda.empty}</p>
          </div>
        )}
        {status === "ready" && agenda && agenda.bookings.length > 0 && (
          isDesktop ? (
            <div
              className="grid gap-4"
              style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}
            >
              {columns.map((column) => (
                <section
                  key={column.id}
                  aria-label={column.name}
                  className="rounded-card border border-line bg-white p-3"
                >
                  <h2 className="mb-3 text-lg font-extrabold">{column.name}</h2>
                  {column.bookings.length === 0 ? (
                    <p className="py-4 text-center text-muted">{ownerCopy.agenda.emptyBay}</p>
                  ) : (
                    <BookingList bookings={column.bookings} hideBay {...listProps} />
                  )}
                </section>
              ))}
            </div>
          ) : (
            <BookingList bookings={agenda.bookings} {...listProps} />
          )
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
