import type { CarWash, PublicBusinessHours } from "@/app/l/[slug]/_lib/api";
import {
  buildCarWashWhatsappUrl,
  buildInstagramUrl,
  formatLocation,
  getInitials,
  formatOpenStatus,
  getOpenStatus,
} from "@/app/l/[slug]/_lib/contact";
import { copy } from "@/app/l/[slug]/copy";
import { InstagramIcon, WhatsappIcon } from "@/components/ui/icons";
import { buttonClass } from "@/components/ui/buttonStyles";

/** Initials in a solid brand-colored circle. */
export function Avatar({ name, size = "md" }: { name: string; size?: "md" | "lg" }) {
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full bg-brand-600 font-extrabold text-white ${
        size === "lg" ? "size-14 text-xl" : "size-11 text-base"
      }`}
    >
      {getInitials(name)}
    </span>
  );
}

/**
 * Top block of the car wash page: avatar, name (the page h1), location and contact buttons.
 * Below 640px the contact buttons are icon-only (with an aria-label).
 */
export function CarWashHeader({
  carWash,
  businessHours,
}: {
  carWash: CarWash;
  businessHours?: PublicBusinessHours[];
}) {
  const location = formatLocation(carWash);
  const hours = businessHours ?? carWash.businessHours ?? [];
  const status = hours.length > 0 ? getOpenStatus(hours, "timezone" in carWash ? carWash.timezone : "America/Sao_Paulo") : null;
  return (
    <header className="border-b border-line bg-white">
      <div className="container-site flex items-center gap-3 py-4 sm:gap-4 sm:py-5">
        <Avatar name={carWash.name} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="line-clamp-2 text-2xl leading-tight sm:text-headline text-ink">
            {carWash.name}
          </h1>
          {location && <p className="truncate text-sm text-muted">{location}</p>}
          {status && (
            <p className={`text-sm font-bold ${status.isOpen ? "text-success-700" : "text-danger-700"}`}>
              {formatOpenStatus(status)}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {carWash.instagram && (
            <a
              href={buildInstagramUrl(carWash.instagram)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={copy.header.instagramLabel(carWash.name)}
              className={`${buttonClass("secondary")} size-11 !px-0 sm:size-auto sm:!px-4`}
            >
              <InstagramIcon />
              <span className="hidden sm:inline">{copy.header.instagram}</span>
            </a>
          )}
          <a
            href={buildCarWashWhatsappUrl(carWash)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={copy.header.whatsapp}
            className={`${buttonClass("whatsapp")} size-11 !px-0 sm:size-auto sm:!px-4`}
          >
            <WhatsappIcon />
            <span className="hidden sm:inline">{copy.header.whatsapp}</span>
          </a>
        </div>
      </div>
    </header>
  );
}
