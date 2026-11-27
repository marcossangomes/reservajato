import type { Day } from "@/app/l/[slug]/_lib/api";
import { parseCalendarDate } from "@/app/l/[slug]/_lib/format";
import { copy } from "@/app/l/[slug]/copy";
import { StepHeading } from "./StepHeading";

interface DayStepProps {
  days: Day[];
  notice?: string | null;
  onSelect: (day: Day) => void;
}

export function DayStep({ days, notice, onSelect }: DayStepProps) {
  return (
    <section>
      <StepHeading>{copy.day.title}</StepHeading>
      {notice && (
        <p role="alert" className="mb-3 rounded-lg bg-amber-100 px-3 py-2 text-amber-950">
          {notice}
        </p>
      )}
      <ul className="grid grid-cols-3 gap-2">
        {days.map((day, index) => {
          const { month, day: dayOfMonth } = parseCalendarDate(day.date);
          const disabled = day.status !== "available";
          const reason =
            day.status === "closed"
              ? copy.day.closed
              : day.status === "full"
                ? copy.day.full
                : null;
          const ariaLabel = copy.day.ariaLabel(
            copy.day.weekdaysLong[day.weekday],
            dayOfMonth,
            copy.day.monthsLong[month - 1],
            reason ?? copy.day.available,
          );
          return (
            <li key={day.date}>
              <button
                type="button"
                aria-label={ariaLabel}
                disabled={disabled}
                onClick={() => onSelect(day)}
                className="flex min-h-20 w-full flex-col items-center justify-center rounded-xl border-2 border-slate-300 bg-white px-1 py-2 text-center active:bg-blue-50 disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-600"
              >
                <span className="text-sm font-medium">
                  {index === 0 ? copy.day.today : copy.day.weekdays[day.weekday]}
                </span>
                <span className="text-lg font-bold">
                  {dayOfMonth}/{copy.day.months[month - 1]}
                </span>
                {reason && <span className="text-xs">{reason}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
