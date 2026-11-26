interface FormFieldProps {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}

export const inputClass = (hasError = false) =>
  `min-h-12 w-full rounded-lg border-2 bg-white px-3 text-base text-slate-900 ${
    hasError ? "border-red-700" : "border-slate-400"
  }`;

export function FormField({ id, label, hint, error, children }: FormFieldProps) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-semibold">
        {label}
      </label>
      {hint && <p className="mb-1 text-sm text-slate-700">{hint}</p>}
      {children}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm font-medium text-red-800">
          {error}
        </p>
      )}
    </div>
  );
}

export function ErrorNotice({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-lg bg-red-100 px-3 py-2 text-red-900">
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
      className={`min-h-12 rounded-xl bg-blue-700 px-5 text-base font-bold text-white disabled:bg-slate-600 ${props.className ?? ""}`}
    />
  );
}

export function SecondaryButton(
  props: React.ButtonHTMLAttributes<HTMLButtonElement>,
) {
  return (
    <button
      {...props}
      className={`min-h-12 rounded-xl border-2 border-slate-500 bg-white px-4 text-base font-semibold text-slate-900 disabled:text-slate-600 ${props.className ?? ""}`}
    />
  );
}
