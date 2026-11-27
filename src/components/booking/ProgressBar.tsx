import { copy } from "@/app/l/[slug]/copy";

interface ProgressBarProps {
  /** 1-based current step */
  current: number;
  total: number;
}

export function ProgressBar({ current, total }: ProgressBarProps) {
  return (
    <div
      role="progressbar"
      aria-valuemin={1}
      aria-valuemax={total}
      aria-valuenow={current}
      aria-label={copy.progressLabel(current, total)}
      className="flex gap-1.5"
    >
      {Array.from({ length: total }, (_, index) => (
        <span
          key={index}
          className={`h-2 flex-1 rounded-full ${
            index < current ? "bg-brand-700" : "bg-slate-300"
          }`}
        />
      ))}
    </div>
  );
}
