"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ApiError,
  getCarWashProfile,
  saveCarWashProfile,
  type CarWashProfile,
} from "@/app/dashboard/_lib/api";
import { ownerCopy } from "@/app/dashboard/copy";
import { digitsOnly, isValidWhatsapp, maskWhatsapp } from "@/app/l/[slug]/_lib/format";
import { ErrorNotice, FormField, PrimaryButton, inputClass } from "./FormField";
import { PanelState } from "./PanelState";
import { errorMessage } from "./messages";
import { useLoader } from "./useLoader";
import { DeleteAccountDialog } from "./DeleteAccountDialog";
import { buttonClass } from "@/components/ui/buttonStyles";

type FieldName =
  | "name"
  | "ownerWhatsapp"
  | "addressLine"
  | "neighborhood"
  | "city"
  | "state"
  | "instagram"
  | "about"
  | "autoConfirmBookings";
type Errors = Partial<Record<FieldName, string>>;

const ABOUT_MAX = 280;

export function CarWashProfilePanel() {
  const { data, status, reload } = useLoader(getCarWashProfile);
  return (
    <PanelState status={status} onRetry={reload}>
      {data && (
        <>
          <ProfileForm initial={data} />
          <DangerZone />
        </>
      )}
    </PanelState>
  );
}

function ProfileForm({ initial }: { initial: CarWashProfile }) {
  const router = useRouter();
  const copy = ownerCopy.profile;
  const [values, setValues] = useState({
    name: initial.name,
    ownerWhatsapp: maskWhatsapp(initial.ownerWhatsapp),
    addressLine: initial.addressLine ?? "",
    neighborhood: initial.neighborhood ?? "",
    city: initial.city ?? "",
    state: initial.state ?? "",
    instagram: initial.instagram ? `@${initial.instagram}` : "",
    about: initial.about ?? "",
  });
  const [autoConfirm, setAutoConfirm] = useState(initial.autoConfirmBookings === true);
  const [whatsappNotifications, setWhatsappNotifications] = useState(
    initial.whatsappNotificationsEnabled !== false,
  );
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  function update(field: keyof typeof values, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setSaved(false);
  }

  function validate(): Errors {
    const found: Errors = {};
    if (!values.name.trim()) found.name = copy.nameRequired;
    if (!isValidWhatsapp(digitsOnly(values.ownerWhatsapp))) {
      found.ownerWhatsapp = ownerCopy.auth.whatsappInvalid;
    }
    // Address is all-or-nothing: street, city and state go together.
    const address = [values.addressLine, values.city, values.state].map((value) => value.trim());
    if (address.some(Boolean) && !address.every(Boolean)) {
      if (!address[0]) found.addressLine = copy.addressIncomplete;
      if (!address[1]) found.city = copy.addressIncomplete;
      if (!address[2]) found.state = copy.addressIncomplete;
    }
    if (values.state.trim() && !/^[A-Za-z]{2}$/.test(values.state.trim())) {
      found.state = copy.stateInvalid;
    }
    if (values.about.length > ABOUT_MAX) found.about = copy.aboutTooLong;
    return found;
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    const found = validate();
    setErrors(found);
    setFormError(null);
    setSaved(false);
    const first = Object.keys(found)[0];
    if (first) {
      document.getElementById(`profile-${first}`)?.focus();
      return;
    }

    setSubmitting(true);
    try {
      await saveCarWashProfile({
        name: values.name.trim(),
        ownerWhatsapp: digitsOnly(values.ownerWhatsapp),
        autoConfirmBookings: autoConfirm,
        whatsappNotificationsEnabled: whatsappNotifications,
        addressLine: values.addressLine.trim(),
        neighborhood: values.neighborhood.trim(),
        city: values.city.trim(),
        state: values.state.trim().toUpperCase(),
        instagram: values.instagram.trim(),
        about: values.about.trim(),
      });
      setSaved(true);
      router.refresh(); // the header shows the car wash name
    } catch (err) {
      if (err instanceof ApiError && err.fields) setErrors(err.fields as Errors);
      setFormError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  const describe = (field: FieldName) => (errors[field] ? `profile-${field}-error` : undefined);
  const text = (field: keyof typeof values, label: string, extra?: { hint?: string; maxLength?: number; autoComplete?: string; className?: string }) => (
    <div className={extra?.className}>
      <FormField id={`profile-${field}`} label={label} hint={extra?.hint} error={errors[field]}>
        <input
          id={`profile-${field}`}
          type="text"
          value={values[field]}
          maxLength={extra?.maxLength}
          autoComplete={extra?.autoComplete ?? "off"}
          onChange={(e) => update(field, e.target.value)}
          aria-invalid={!!errors[field]}
          aria-describedby={describe(field)}
          className={inputClass(!!errors[field])}
        />
      </FormField>
    </div>
  );

  return (
    <form onSubmit={handleSubmit} noValidate className="flex max-w-3xl flex-col gap-5">
      <div>
        <h2 className="text-lg font-bold">{copy.title}</h2>
        <p className="text-muted">{copy.intro}</p>
      </div>
      {formError && <ErrorNotice>{formError}</ErrorNotice>}
      {saved && (
        <p role="status" className="rounded-control bg-success-100 px-3 py-2 font-semibold text-success-800">
          {copy.saved}
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {text("name", copy.name, { autoComplete: "organization" })}
        <FormField id="profile-ownerWhatsapp" label={copy.whatsapp} error={errors.ownerWhatsapp}>
          <input
            id="profile-ownerWhatsapp"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            value={values.ownerWhatsapp}
            onChange={(e) => update("ownerWhatsapp", maskWhatsapp(e.target.value))}
            aria-invalid={!!errors.ownerWhatsapp}
            aria-describedby={describe("ownerWhatsapp")}
            className={inputClass(!!errors.ownerWhatsapp)}
          />
        </FormField>
        {text("addressLine", copy.addressLine, { hint: copy.addressHint, className: "md:col-span-2" })}
        {text("neighborhood", copy.neighborhood)}
        <div className="grid grid-cols-[1fr_6rem] gap-3">
          {text("city", copy.city)}
          {text("state", copy.state, { maxLength: 2 })}
        </div>
        {text("instagram", copy.instagram, { hint: copy.instagramHint, className: "md:col-span-2" })}
        <div className="md:col-span-2">
          <FormField id="profile-about" label={copy.about} hint={copy.aboutHint} error={errors.about}>
            <textarea
              id="profile-about"
              rows={4}
              value={values.about}
              onChange={(e) => update("about", e.target.value)}
              aria-invalid={!!errors.about}
              aria-describedby={describe("about")}
              className={`${inputClass(!!errors.about)} py-2`}
            />
            <p className="mt-1 text-right text-sm text-muted">
              {values.about.length}/{ABOUT_MAX}
            </p>
          </FormField>
        </div>
      </div>

      <div className="flex items-start justify-between gap-4 rounded-control border border-line-strong bg-white p-4">
        <div>
          <p id="auto-confirm-label" className="font-bold">
            {copy.autoConfirm}
          </p>
          <p id="auto-confirm-hint" className="mt-1 text-muted">
            {copy.autoConfirmHint}
          </p>
          {errors.autoConfirmBookings && (
            <p className="mt-1 text-sm font-medium text-danger-700">{errors.autoConfirmBookings}</p>
          )}
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={autoConfirm}
          aria-labelledby="auto-confirm-label"
          aria-describedby="auto-confirm-hint"
          onClick={() => {
            setAutoConfirm((current) => !current);
            setSaved(false);
          }}
          className="flex h-11 w-16 shrink-0 items-center justify-center rounded-full"
        >
          <span
            aria-hidden="true"
            className={`relative block h-8 w-14 rounded-full transition-colors ${
              autoConfirm ? "bg-brand-700" : "bg-slate-500"
            }`}
          >
            <span
              className={`absolute top-1 size-6 rounded-full bg-white transition-all ${
                autoConfirm ? "left-7" : "left-1"
              }`}
            />
          </span>
        </button>
      </div>

      <div className="flex items-start justify-between gap-4 rounded-control border border-line-strong bg-white p-4">
        <div>
          <p id="whatsapp-notifications-label" className="font-bold">
            {copy.whatsappNotifications}
          </p>
          <p id="whatsapp-notifications-hint" className="mt-1 text-muted">
            {copy.whatsappNotificationsHint}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={whatsappNotifications}
          aria-labelledby="whatsapp-notifications-label"
          aria-describedby="whatsapp-notifications-hint"
          onClick={() => {
            setWhatsappNotifications((current) => !current);
            setSaved(false);
          }}
          className="flex h-11 w-16 shrink-0 items-center justify-center rounded-full"
        >
          <span
            aria-hidden="true"
            className={`relative block h-8 w-14 rounded-full transition-colors ${
              whatsappNotifications ? "bg-brand-700" : "bg-slate-500"
            }`}
          >
            <span
              className={`absolute top-1 size-6 rounded-full bg-white transition-all ${
                whatsappNotifications ? "left-7" : "left-1"
              }`}
            />
          </span>
        </button>
      </div>

      <PrimaryButton type="submit" disabled={submitting} className="md:self-start">
        {submitting ? ownerCopy.saving : ownerCopy.save}
      </PrimaryButton>
    </form>
  );
}

/** Account deletion lives apart from the form, under a clear warning. */
function DangerZone() {
  const copy = ownerCopy.profile;
  const [open, setOpen] = useState(false);
  return (
    <section
      aria-labelledby="danger-zone-title"
      className="mt-10 max-w-3xl rounded-card border border-danger-200 bg-danger-50 p-5"
    >
      <h2 id="danger-zone-title" className="text-lg font-bold text-danger-800">
        {copy.dangerTitle}
      </h2>
      <p className="mt-1 text-danger-800">{copy.dangerText}</p>
      <button type="button" onClick={() => setOpen(true)} className={`${buttonClass("danger")} mt-4`}>
        {copy.deleteAccount}
      </button>
      {open && <DeleteAccountDialog onClose={() => setOpen(false)} />}
    </section>
  );
}
