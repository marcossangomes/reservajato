import { formatDuration, formatPrice } from "@/app/l/[slug]/_lib/format";
import type { Service } from "@/app/l/[slug]/_lib/api";
import { copy } from "@/app/l/[slug]/copy";
import { StepHeading } from "./StepHeading";

interface ServiceStepProps {
  services: Service[];
  onSelect: (service: Service) => void;
}

export function ServiceStep({ services, onSelect }: ServiceStepProps) {
  return (
    <section>
      <StepHeading>{copy.service.title}</StepHeading>
      <ul className="flex flex-col gap-3">
        {services.map((service) => (
          <li key={service.id}>
            <button
              type="button"
              onClick={() => onSelect(service)}
              className="flex min-h-16 w-full items-center justify-between gap-3 rounded-control border border-line-strong bg-white px-4 py-3 text-left hover:border-brand-700 active:bg-brand-50"
            >
              <span className="min-w-0">
                <span className="block text-base font-semibold">{service.name}</span>
                <span className="block text-sm text-muted">
                  {formatDuration(service.durationMinutes)}
                </span>
              </span>
              <span className="shrink-0 text-base font-bold tabular-nums text-brand-800">
                {formatPrice(service.priceCents)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
