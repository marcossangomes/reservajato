interface FormFieldProps {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}

export const inputClass = (hasError = false) =>
  `min-h-12 w-full rounded-control border bg-white px-3 text-base text-ink focus:ring-4 ${
    hasError
      ? "border-danger-600 focus:border-danger-600 focus:ring-danger-100 focus-visible:outline-danger-600"
      : "border-line-strong focus:border-brand-600 focus:ring-brand-100"
  }`;

export function FormField({ id, label, hint, error, children }: FormFieldProps) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-semibold">
        {label}
      </label>
      {hint && <p className="mb-1 text-sm text-muted">{hint}</p>}
      {children}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm font-medium text-danger-800">
          {error}
        </p>
      )}
    </div>
  );
}

export function ErrorNotice({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-control border border-danger-200 bg-danger-50 px-3 py-2 text-danger-800">
      {children}
    </p>
  );
}

export function PrimaryButton(
  props: React.ButtonHTMLAttributes<HTMLButtonElement>,
) {
  return (
    <button
      {...props}
      className={`min-h-12 rounded-control bg-brand-600 px-5 text-base font-semibold text-white shadow-brand hover:bg-brand-700 disabled:bg-slate-600 disabled:shadow-none ${props.className ?? ""}`}
    />
  );
}

export function SecondaryButton(
  props: React.ButtonHTMLAttributes<HTMLButtonElement>,
) {
  return (
    <button
      {...props}
      className={`min-h-12 rounded-control border border-line-strong bg-white px-4 text-base font-semibold text-brand-700 hover:bg-brand-50 disabled:text-muted ${props.className ?? ""}`}
    />
  );
}
