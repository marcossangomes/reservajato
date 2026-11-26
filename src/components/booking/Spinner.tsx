export function Spinner({ label }: { label: string }) {
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-3 py-10 text-slate-700"
    >
      <span
        aria-hidden="true"
        className="h-6 w-6 animate-spin rounded-full border-4 border-slate-300 border-t-blue-700"
      />
      <span>{label}</span>
    </div>
  );
}
