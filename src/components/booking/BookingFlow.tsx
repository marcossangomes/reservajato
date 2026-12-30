"use client";

import { useEffect, useRef, useState } from "react";
import {
  ApiError,
  NetworkError,
  createBooking,
  getDays,
  getSlots,
  type Booking,
  type ActiveCarWashData,
  type Day,
  type Service,
  type Slot,
} from "@/app/l/[slug]/_lib/api";
import { buildCarWashWhatsappUrl } from "@/app/l/[slug]/_lib/contact";
import { digitsOnly, formatPrice, formatShortDate } from "@/app/l/[slug]/_lib/format";
import { copy } from "@/app/l/[slug]/copy";
import { AppMessageOnMount } from "@/components/app-bridge/AppMessageOnMount";
import { AppPushBridge } from "@/components/app-bridge/AppPushBridge";
import { BookingSummary } from "./BookingSummary";
import {
  CustomerForm,
  type CustomerFormErrors,
  type CustomerFormValues,
} from "./CustomerForm";
import { DayStep } from "./DayStep";
import { LoadError } from "./LoadError";
import { ProgressBar } from "./ProgressBar";
import { ServiceStep } from "./ServiceStep";
import { SlotPicker } from "./SlotPicker";
import { Spinner } from "./Spinner";

type Step = "service" | "day" | "slot" | "details" | "done";
type LoadState = "loading" | "error" | "ready";

const STEP_ORDER: Step[] = ["service", "day", "slot", "details"];
const EMPTY_FORM: CustomerFormValues = {
  name: "",
  whatsapp: "",
  plate: "",
  carModel: "",
};

interface BookingFlowProps {
  slug: string;
  data: ActiveCarWashData;
}

export function BookingFlow({ slug, data }: BookingFlowProps) {
  const { carWash, services } = data;

  const [step, setStep] = useState<Step>("service");
  // Lets the install hint hide itself during the details step (see IosInstallHint).
  useEffect(() => {
    document.documentElement.dataset.bookingStep = step;
    return () => {
      delete document.documentElement.dataset.bookingStep;
    };
  }, [step]);
  const [service, setService] = useState<Service | null>(null);
  const [days, setDays] = useState<Day[]>([]);
  const [daysState, setDaysState] = useState<LoadState>("ready");
  const [day, setDay] = useState<Day | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slotsState, setSlotsState] = useState<LoadState>("ready");
  const [slot, setSlot] = useState<Slot | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [form, setForm] = useState<CustomerFormValues>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<CustomerFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [booking, setBooking] = useState<Booking | null>(null);
  /** The customer hit the limit of active bookings: offer the car wash WhatsApp. */
  const [showContact, setShowContact] = useState(false);

  // One key per booking attempt, reused on resends (double tap, bad network).
  const idempotencyKeyRef = useRef<string | null>(null);
  const submittingRef = useRef(false);
  const slotsRequestRef = useRef(0);

  async function loadDays(serviceId: string) {
    setDaysState("loading");
    try {
      setDays(await getDays(slug, serviceId));
      setDaysState("ready");
    } catch {
      setDaysState("error");
    }
  }

  /** Loads slots from the API; an empty answer sends the user back to the day step. */
  async function loadSlots(serviceId: string, date: string, message: string | null) {
    const requestId = ++slotsRequestRef.current;
    setSlotsState("loading");
    setNotice(message);
    try {
      const result = await getSlots(slug, serviceId, date);
      if (requestId !== slotsRequestRef.current) return;
      if (result.length === 0) {
        setNotice(copy.slot.empty);
        setStep("day");
        void loadDays(serviceId);
        return;
      }
      setSlots(result);
      setSlotsState("ready");
    } catch {
      if (requestId !== slotsRequestRef.current) return;
      setSlotsState("error");
    }
  }

  function selectService(selected: Service) {
    setService(selected);
    setDay(null);
    setSlot(null);
    setNotice(null);
    idempotencyKeyRef.current = null;
    setStep("day");
    void loadDays(selected.id);
  }

  function selectDay(selected: Day) {
    if (!service) return;
    setDay(selected);
    setSlot(null);
    idempotencyKeyRef.current = null;
    setStep("slot");
    void loadSlots(service.id, selected.date, null);
  }

  function selectSlot(selected: Slot) {
    setSlot(selected);
    setNotice(null);
    setFormError(null);
    setFieldErrors({});
    idempotencyKeyRef.current = null;
    setStep("details");
  }

  function goBack() {
    setNotice(null);
    setFormError(null);
    setFieldErrors({});
    if (step === "details") setStep("slot");
    else if (step === "slot") {
      slotsRequestRef.current++;
      setStep("day");
    } else if (step === "day") setStep("service");
  }

  async function submit() {
    if (!service || !slot || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setFormError(null);
    setShowContact(false);
    setFieldErrors({});

    idempotencyKeyRef.current ??= crypto.randomUUID();

    try {
      const created = await createBooking(slug, {
        serviceId: service.id,
        startsAt: slot.startsAt,
        customer: {
          name: form.name.trim(),
          whatsapp: digitsOnly(form.whatsapp),
        },
        ...(form.plate ? { plate: form.plate } : {}),
        ...(form.carModel.trim() ? { carModel: form.carModel.trim() } : {}),
        idempotencyKey: idempotencyKeyRef.current,
      });
      setBooking(created);
      setStep("done");
    } catch (error) {
      if (error instanceof NetworkError) {
        // Keep the same key: the server may have received the first try.
        setFormError(copy.offline);
      } else if (error instanceof ApiError) {
        // The server answered, so this attempt is over: next send gets a new key.
        idempotencyKeyRef.current = null;
        const message = error.message || copy.genericError;
        if (error.code === "TOO_MANY_ACTIVE_BOOKINGS" || error.code === "TOO_MANY_ATTEMPTS" || error.status === 429) {
          // Not a slot problem: keep the form and show the API message with a way out.
          setFormError(message);
          setShowContact(true);
        } else if (error.status === 413 || error.code === "PAYLOAD_TOO_LARGE") {
          setFormError(copy.details.errors.tooLarge);
        } else if (error.code === "SLOT_TAKEN" || error.code === "SLOT_UNAVAILABLE" || error.status === 409) {
          // Slot is gone or was never valid: show fresh times.
          setStep("slot");
          if (day) void loadSlots(service.id, day.date, message);
        } else if (error.fields) {
          const known = ["name", "whatsapp", "plate", "carModel"] as const;
          const mapped: CustomerFormErrors = {};
          for (const [field, text] of Object.entries(error.fields)) {
            if ((known as readonly string[]).includes(field)) {
              mapped[field as keyof CustomerFormErrors] = text;
            }
          }
          setFieldErrors(mapped);
          setFormError(message);
        } else {
          setFormError(message);
        }
      } else {
        setFormError(copy.genericError);
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  const stepIndex = STEP_ORDER.indexOf(step);

  return (
    <div className="flex flex-col gap-4">
      <header>
        {step !== "done" && (
          <div className="flex items-center gap-3">
            {step !== "service" && (
              <button
                type="button"
                onClick={goBack}
                disabled={submitting}
                className="min-h-11 min-w-11 rounded-control border border-line-strong px-3 font-semibold"
              >
                <span aria-hidden="true">&larr; </span>
                {copy.back}
              </button>
            )}
            <div className="min-w-0 flex-1">
              <ProgressBar current={stepIndex + 1} total={STEP_ORDER.length} />
              <p className="mt-1 text-sm text-muted">
                {copy.progressLabel(stepIndex + 1, STEP_ORDER.length)}
                {" · "}
                {copy.steps[step]}
              </p>
            </div>
          </div>
        )}
      </header>

      {step === "service" && (
        <ServiceStep services={services} onSelect={selectService} />
      )}

      {step === "day" &&
        (daysState === "loading" ? (
          <Spinner label={copy.loading} />
        ) : daysState === "error" ? (
          <LoadError
            message={copy.day.loadError}
            onRetry={() => service && void loadDays(service.id)}
          />
        ) : (
          <DayStep days={days} notice={notice} onSelect={selectDay} />
        ))}

      {step === "slot" &&
        (slotsState === "loading" ? (
          <Spinner label={copy.loading} />
        ) : slotsState === "error" ? (
          <LoadError
            message={copy.slot.loadError}
            onRetry={() => service && day && void loadSlots(service.id, day.date, null)}
          />
        ) : (
          <SlotPicker slots={slots} notice={notice} onSelect={selectSlot} />
        ))}

      {step === "details" && (
        <CustomerForm
          values={form}
          onChange={setForm}
          serverErrors={fieldErrors}
          generalError={formError}
          summaryLine={
            service && day && slot
              ? [
                  service.name,
                  formatShortDate(day.date, day.weekday),
                  slot.localTime,
                  formatPrice(service.priceCents),
                ].join(" · ")
              : undefined
          }
          contactUrl={showContact ? buildCarWashWhatsappUrl(carWash) : null}
          autoConfirm={carWash.autoConfirmBookings === true}
          submitting={submitting}
          onSubmit={() => void submit()}
        />
      )}

      {step === "done" && booking && (
        <>
          <BookingSummary
            booking={booking}
            carWash={carWash}
            customerName={form.name.trim()}
            weekday={day?.weekday}
          />
          {booking.manageToken && (
            <>
              <AppMessageOnMount
                message={{
                  type: "booking-created",
                  bookingToken: booking.manageToken,
                  carWashName: carWash.name,
                  startsAt: booking.startsAt,
                  timezone: carWash.timezone,
                }}
              />
              <AppPushBridge bookingToken={booking.manageToken} />
            </>
          )}
        </>
      )}
    </div>
  );
}
