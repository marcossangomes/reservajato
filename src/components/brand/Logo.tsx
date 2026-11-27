import Image from "next/image";

/** Symbol only (square). */
export function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <Image src="/brand/logo-mark.svg" width={size} height={size} alt="" aria-hidden="true" unoptimized />
  );
}

/** Full logo. `variant="white"` is for dark or brand-colored backgrounds. */
export function Logo({
  variant = "default",
  height = 30,
  className = "",
}: {
  variant?: "default" | "white";
  /** Height in px; the width follows the logo proportion (719:107). */
  height?: number;
  className?: string;
}) {
  const src = variant === "white" ? "/brand/logo-white.svg" : "/brand/logo.svg";
  return (
    <Image
      src={src}
      width={Math.round((height * 719) / 107)}
      height={height}
      alt="Lavajato.app"
      priority
      unoptimized
      className={className}
    />
  );
}
