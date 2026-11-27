type Variant = "primary" | "secondary" | "whatsapp" | "light" | "danger";
type Size = "md" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 rounded-control font-semibold transition-colors disabled:cursor-not-allowed";

const variants: Record<Variant, string> = {
  primary: "bg-brand-600 text-white shadow-brand hover:bg-brand-700 disabled:bg-slate-600 disabled:shadow-none",
  secondary:
    "border border-line-strong bg-white text-brand-700 hover:bg-brand-50 disabled:text-muted",
  // WhatsApp is a secondary action: only the booking flow gets a solid color.
  whatsapp: "border border-line-strong bg-white text-ink hover:bg-success-50",
  // White button on the brand-colored band.
  light: "bg-white text-brand-700 hover:bg-brand-50",
  danger: "bg-danger-600 text-white hover:bg-danger-700 disabled:bg-slate-600",
};

const sizes: Record<Size, string> = {
  md: "min-h-11 px-4 text-base",
  lg: "min-h-12 px-6 text-lg",
};

/** Class names shared by links and buttons that look like buttons. */
export function buttonClass(variant: Variant = "primary", size: Size = "md"): string {
  return `${base} ${variants[variant]} ${sizes[size]}`;
}
