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
import { copy } from "@/app/l/[slug]/copy";
import { StepHeading } from "./StepHeading";

export interface CustomerFormValues {
  name: string;
  /** masked, as typed */
  whatsapp: string;
  /** normalized: uppercase letters/digits */
  plate: string;
  carModel: string;
}

export type CustomerFormErrors = Partial<Record<keyof CustomerFormValues, string>>;

interface CustomerFormProps {
  values: CustomerFormValues;
  onChange: (values: CustomerFormValues) => void;
  /** Errors returned by the API (400 fields). */
  serverErrors: CustomerFormErrors;
  generalError: string | null;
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
  submitting,
  onSubmit,
}: CustomerFormProps) {
  const [clientErrors, setClientErrors] = useState<CustomerFormErrors>({});
  const errors = { ...serverErrors, ...clientErrors };

  function update(patch: Partial<CustomerFormValues>) {
    onChange({ ...values, ...patch });
    // Clear the error of the field being edited
    const key = Object.keys(patch)[0] as keyof CustomerFormValues;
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
    `min-h-12 w-full rounded-lg border-2 bg-white px-3 text-base text-slate-900 ${
      hasError ? "border-red-700" : "border-slate-400"
    }`;

  return (
    <form onSubmit={handleSubmit} noValidate>
      <StepHeading>{copy.details.title}</StepHeading>

      {generalError && (
        <p role="alert" className="mb-3 rounded-lg bg-red-100 px-3 py-2 text-red-900">
          {generalError}
        </p>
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
      </div>

      <div className="sticky bottom-0 -mx-4 mt-6 border-t border-slate-200 bg-white px-4 py-3">
        <button
          type="submit"
          disabled={submitting}
          className="min-h-12 w-full rounded-xl bg-blue-700 text-lg font-bold text-white disabled:bg-slate-600"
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
      {hint && <p className="mb-1 text-sm text-slate-700">{hint}</p>}
      {children}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm font-medium text-red-800">
          {error}
        </p>
      )}
    </div>
  );
}
