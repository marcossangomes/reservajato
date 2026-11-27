"use client";

import { useState } from "react";
import {
  ApiError,
  createService,
  listServices,
  updateService,
  type OwnerService,
} from "@/app/dashboard/_lib/api";
import { centsToInput, parsePriceToCents } from "@/app/dashboard/_lib/format";
import { ownerCopy } from "@/app/dashboard/copy";
import { formatDuration, formatPrice } from "@/app/l/[slug]/_lib/format";
import { ErrorNotice, FormField, PrimaryButton, SecondaryButton, inputClass } from "./FormField";
import { PanelState } from "./PanelState";
import { errorMessage } from "./messages";
import { useLoader } from "./useLoader";

export function ServicesPanel() {
  const { data, setData, status, reload } = useLoader(listServices);
  const [editing, setEditing] = useState<OwnerService | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  function upsert(service: OwnerService) {
    setData((current) => {
      const list = current ?? [];
      return list.some((s) => s.id === service.id)
        ? list.map((s) => (s.id === service.id ? service : s))
        : [...list, service];
    });
    setEditing(null);
  }

  async function toggleActive(service: OwnerService) {
    setBusyId(service.id);
    setError(null);
    try {
      upsert(await updateService(service.id, { active: !service.active }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <PanelState status={status} onRetry={reload}>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {editing ? (
        <ServiceForm
          key={editing === "new" ? "new" : editing.id}
          service={editing === "new" ? null : editing}
          onSaved={upsert}
          onCancel={() => setEditing(null)}
        />
      ) : (
        <>
          <div className="flex justify-end">
            <PrimaryButton type="button" onClick={() => setEditing("new")} className="w-auto">
              {ownerCopy.services.new}
            </PrimaryButton>
          </div>
          {data && data.length === 0 && <p className="py-6 text-center">{ownerCopy.services.empty}</p>}
          <ul className="mt-3 flex flex-col gap-3">
            {data?.map((service) => (
              <li
                key={service.id}
                className={`rounded-card border border-line bg-white p-4 shadow-card ${service.active ? "" : "bg-slate-100 text-muted"}`}
              >
                <div className="lg:flex lg:items-center lg:justify-between lg:gap-4">
                <div className="lg:min-w-0 lg:flex-1">
                  <div className="flex justify-between gap-2">
                    <p className="font-bold">{service.name}</p>
                    <p className="font-bold tabular-nums">{formatPrice(service.priceCents)}</p>
                  </div>
                  <p className="text-muted">
                    {formatDuration(service.durationMinutes)}
                    {!service.active && ` · ${ownerCopy.settings.inactive}`}
                  </p>
                </div>
                <div className="mt-3 flex gap-2 lg:mt-0">
                  <SecondaryButton type="button" onClick={() => setEditing(service)} className="flex-1 lg:min-h-10 lg:flex-none lg:px-3 lg:text-sm">
                    {ownerCopy.edit}
                  </SecondaryButton>
                  <SecondaryButton
                    type="button"
                    disabled={busyId === service.id}
                    onClick={() => void toggleActive(service)}
                    className="flex-1 lg:min-h-10 lg:flex-none lg:px-3 lg:text-sm"
                  >
                    {service.active ? ownerCopy.settings.deactivate : ownerCopy.settings.activate}
                  </SecondaryButton>
                </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </PanelState>
  );
}

interface ServiceFormProps {
  service: OwnerService | null;
  onSaved: (service: OwnerService) => void;
  onCancel: () => void;
}

function ServiceForm({ service, onSaved, onCancel }: ServiceFormProps) {
  const [name, setName] = useState(service?.name ?? "");
  const [duration, setDuration] = useState(service ? String(service.durationMinutes) : "");
  const [price, setPrice] = useState(service ? centsToInput(service.priceCents) : "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    const found: Record<string, string> = {};
    const durationMinutes = Number(duration);
    const priceCents = parsePriceToCents(price);
    if (!name.trim()) found.name = ownerCopy.services.nameRequired;
    if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 480) {
      found.durationMinutes = ownerCopy.services.durationInvalid;
    }
    if (priceCents === null) found.priceCents = ownerCopy.services.priceInvalid;
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0 || priceCents === null) return;

    setSubmitting(true);
    try {
      const payload = { name: name.trim(), durationMinutes, priceCents };
      onSaved(service ? await updateService(service.id, payload) : await createService(payload));
    } catch (err) {
      if (err instanceof ApiError && err.fields) setErrors(err.fields);
      setFormError(errorMessage(err));
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <h2 className="text-lg font-bold">{service ? service.name : ownerCopy.services.new}</h2>
      {formError && <ErrorNotice>{formError}</ErrorNotice>}
      <FormField id="service-name" label={ownerCopy.services.name} error={errors.name}>
        <input id="service-name" type="text" value={name} onChange={(e) => setName(e.target.value)}
          aria-invalid={!!errors.name} className={inputClass(!!errors.name)} />
      </FormField>
      <FormField id="service-duration" label={ownerCopy.services.duration} error={errors.durationMinutes}>
        <input id="service-duration" type="number" inputMode="numeric" min={1} max={480} value={duration}
          onChange={(e) => setDuration(e.target.value)}
          aria-invalid={!!errors.durationMinutes} className={inputClass(!!errors.durationMinutes)} />
      </FormField>
      <FormField id="service-price" label={ownerCopy.services.price} error={errors.priceCents}>
        <input id="service-price" type="text" inputMode="decimal" placeholder="40,00" value={price}
          onChange={(e) => setPrice(e.target.value)}
          aria-invalid={!!errors.priceCents} className={inputClass(!!errors.priceCents)} />
      </FormField>
      <div className="flex gap-2">
        <SecondaryButton type="button" onClick={onCancel} disabled={submitting} className="flex-1">
          {ownerCopy.cancel}
        </SecondaryButton>
        <PrimaryButton type="submit" disabled={submitting} className="flex-1">
          {submitting ? ownerCopy.saving : ownerCopy.save}
        </PrimaryButton>
      </div>
    </form>
  );
}
