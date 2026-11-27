"use client";

import { useState } from "react";
import {
  digitsOnly,
  displayPlate,
  isValidPlate,
  isValidWhatsapp,
  maskWhatsapp,
  normalizePlate,
} from "@/app/l/[slug]/_lib/format";
import Link from "next/link";
import { copy } from "@/app/l/[slug]/copy";
import { StepHeading } from "./StepHeading";

export interface CustomerFormValues {
  name: string;
  /** masked, as typed */
  whatsapp: string;
  /** normalized: uppercase letters/digits */
  plate: string;
  carModel: string;
  /** accepted WhatsApp notices (unchecked by default) */
  whatsappOptIn: boolean;
}

export type CustomerFormErrors = Partial<Record<Exclude<keyof CustomerFormValues, "whatsappOptIn">, string>>;

interface CustomerFormProps {
  values: CustomerFormValues;
  onChange: (values: CustomerFormValues) => void;
  /** Errors returned by the API (400 fields). */
  serverErrors: CustomerFormErrors;
  generalError: string | null;
  /** One-line recap (service · day · time · price) shown above the fields. */
  summaryLine?: string;
  /** WhatsApp link of the car wash, shown under the error when the customer needs to talk to them. */
  contactUrl?: string | null;
  /** The car wash confirms bookings automatically. */
  autoConfirm: boolean;
  /** Show the WhatsApp notices checkbox. */
  showWhatsappOptIn: boolean;
  submitting: boolean;
  onSubmit: () => void;
}

function validate(values: CustomerFormValues): CustomerFormErrors {
  const errors: CustomerFormErrors = {};
  if (!values.name.trim()) errors.name = copy.details.errors.nameRequired;
  if (!isValidWhatsapp(digitsOnly(values.whatsapp))) {
    errors.whatsapp = copy.details.errors.whatsappInvalid;
  }
  if (values.plate && !isValidPlate(values.plate)) {
    errors.plate = copy.details.errors.plateInvalid;
  }
  return errors;
}

export function CustomerForm({
  values,
  onChange,
  serverErrors,
  generalError,
  summaryLine,
  contactUrl,
  autoConfirm,
  showWhatsappOptIn,
  submitting,
  onSubmit,
}: CustomerFormProps) {
  const [clientErrors, setClientErrors] = useState<CustomerFormErrors>({});
  const errors = { ...serverErrors, ...clientErrors };

  function update(patch: Partial<CustomerFormValues>) {
    onChange({ ...values, ...patch });
    // Clear the error of the field being edited
    const key = Object.keys(patch)[0] as keyof CustomerFormErrors;
    setClientErrors((current) => ({ ...current, [key]: undefined }));
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const found = validate(values);
    setClientErrors(found);
    if (Object.keys(found).length > 0) {
      const first = Object.keys(found)[0];
      document.getElementById(`field-${first}`)?.focus();
      return;
    }
    onSubmit();
  }

  const inputClass = (hasError: boolean) =>
    `min-h-12 w-full rounded-control border bg-white px-3 text-base text-ink focus:ring-4 ${
      hasError
      ? "border-danger-600 focus:border-danger-600 focus:ring-danger-100 focus-visible:outline-danger-600"
      : "border-line-strong focus:border-brand-600 focus:ring-brand-100"
    }`;

  return (
    <form onSubmit={handleSubmit} noValidate>
      <StepHeading>{copy.details.title}</StepHeading>

      {summaryLine && (
        <p className="mb-4 rounded-control bg-surface px-3 py-2 text-sm font-semibold tabular-nums text-ink">
          {summaryLine}
        </p>
      )}

      {generalError && (
        <div role="alert" className="mb-3 rounded-control bg-danger-50 px-3 py-2 text-danger-800">
          <p>{generalError}</p>
          {contactUrl && (
            <a
              href={contactUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex min-h-11 items-center font-bold underline underline-offset-4"
            >
              {copy.details.contactOwner}
            </a>
          )}
        </div>
      )}

      <div className="flex flex-col gap-4">
        <Field id="field-name" label={copy.details.name} error={errors.name}>
          <input
            id="field-name"
            type="text"
            autoComplete="name"
            value={values.name}
            onChange={(e) => update({ name: e.target.value })}
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? "field-name-error" : undefined}
            className={inputClass(!!errors.name)}
          />
        </Field>

        <Field
          id="field-whatsapp"
          label={copy.details.whatsapp}
          hint={copy.details.whatsappHint}
          error={errors.whatsapp}
        >
          <input
            id="field-whatsapp"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            placeholder="(11) 98888-7777"
            value={values.whatsapp}
            onChange={(e) => update({ whatsapp: maskWhatsapp(e.target.value) })}
            aria-invalid={!!errors.whatsapp}
            aria-describedby={errors.whatsapp ? "field-whatsapp-error" : undefined}
            className={inputClass(!!errors.whatsapp)}
          />
        </Field>

        <Field id="field-plate" label={copy.details.plate} error={errors.plate}>
          <input
            id="field-plate"
            type="text"
            autoCapitalize="characters"
            autoComplete="off"
            placeholder="ABC-1234"
            value={displayPlate(values.plate)}
            onChange={(e) => update({ plate: normalizePlate(e.target.value) })}
            aria-invalid={!!errors.plate}
            aria-describedby={errors.plate ? "field-plate-error" : undefined}
            className={inputClass(!!errors.plate)}
          />
        </Field>

        <Field id="field-carModel" label={copy.details.carModel} error={errors.carModel}>
          <input
            id="field-carModel"
            type="text"
            autoComplete="off"
            value={values.carModel}
            onChange={(e) => update({ carModel: e.target.value })}
            className={inputClass(!!errors.carModel)}
          />
        </Field>

        {showWhatsappOptIn && (
          <label className="flex min-h-11 cursor-pointer items-start gap-3">
            <input
              id="field-whatsappOptIn"
              type="checkbox"
              checked={values.whatsappOptIn}
              onChange={(e) => onChange({ ...values, whatsappOptIn: e.target.checked })}
              aria-describedby="field-whatsappOptIn-hint"
              className="mt-0.5 size-6 shrink-0 accent-brand-700"
            />
            <span>
              <span className="block font-semibold">{copy.details.whatsappOptIn}</span>
              <span id="field-whatsappOptIn-hint" className="block text-sm text-muted">
                {copy.details.whatsappOptInHint}
              </span>
            </span>
          </label>
        )}
      </div>

      <div className="mt-5 rounded-control bg-brand-50 px-4 py-3 text-sm text-ink">
        <p className="font-semibold">
          {autoConfirm ? copy.details.autoConfirmNotice : copy.details.manualConfirmNotice}
        </p>
        <p className="mt-1">{copy.details.trustNoPrepayment}</p>
        <p className="mt-1">{copy.details.trustPrivacy}</p>
        <Link
          href="/privacidade"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center font-bold text-brand-800 underline underline-offset-4"
        >
          {copy.details.privacyLink}
          <span className="sr-only"> {copy.details.newTab}</span>
        </Link>
      </div>

      <div className="sticky bottom-0 -mx-5 mt-3 rounded-b-2xl border-t border-line bg-white px-5 py-3">
        <button
          type="submit"
          disabled={submitting}
          className="min-h-12 w-full rounded-control bg-brand-600 text-lg font-semibold text-white shadow-brand hover:bg-brand-700 disabled:bg-slate-600 disabled:shadow-none"
        >
          {submitting ? copy.details.submitting : copy.details.submit}
        </button>
      </div>
    </form>
  );
}

interface FieldProps {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}

function Field({ id, label, hint, error, children }: FieldProps) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-semibold">
        {label}
      </label>
      {hint && <p className="mb-1 text-sm text-muted">{hint}</p>}
      {children}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm font-medium text-danger-800">
          {error}
        </p>
      )}
    </div>
  );
}
