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
        <p role="alert" className="mb-3 rounded-lg bg-amber-100 px-3 py-2 text-amber-950">
          {notice}
        </p>
      )}
      <ul className="grid grid-cols-3 gap-2">
        {slots.map((slot) => (
          <li key={slot.startsAt}>
            <button
              type="button"
              onClick={() => onSelect(slot)}
              className="min-h-12 w-full rounded-xl border-2 border-slate-300 bg-white text-base font-semibold active:bg-blue-50"
            >
              {slot.localTime}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
