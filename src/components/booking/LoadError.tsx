import { copy } from "@/app/l/[slug]/copy";

interface LoadErrorProps {
  message: string;
  onRetry?: () => void;
}

export function LoadError({ message, onRetry }: LoadErrorProps) {
  return (
    <div role="alert" className="py-8 text-center">
      <p className="text-slate-900">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 min-h-12 rounded-control bg-brand-700 px-6 font-semibold text-white"
        >
          {copy.retry}
        </button>
      )}
    </div>
  );
}
