import type { Slot } from "@/app/l/[slug]/_lib/api";
import { copy } from "@/app/l/[slug]/copy";
import { StepHeading } from "./StepHeading";

interface SlotPickerProps {
  slots: Slot[];
  notice?: string | null;
  onSelect: (slot: Slot) => void;
}

export function SlotPicker({ slots, notice, onSelect }: SlotPickerProps) {
  return (
    <section>
      <StepHeading>{copy.slot.title}</StepHeading>
      {notice && (
        <p role="alert" className="mb-3 rounded-control bg-warning-100 px-3 py-2 text-warning-800">
          {notice}
        </p>
      )}
      <p className="mb-3 text-sm text-muted">{copy.bookingCard.minLeadTime}</p>
      <ul className="grid grid-cols-3 gap-2 lg:grid-cols-4">
        {slots.map((slot) => (
          <li key={slot.startsAt}>
            <button
              type="button"
              onClick={() => onSelect(slot)}
              className="min-h-12 w-full rounded-control border border-line-strong bg-white text-base font-semibold tabular-nums hover:border-brand-700 active:bg-brand-50"
            >
              {slot.localTime}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
