import type { Service } from "@/app/l/[slug]/_lib/api";
import { formatPrice } from "@/app/l/[slug]/_lib/format";
import { copy } from "@/app/l/[slug]/copy";
import { buttonClass } from "@/components/ui/buttonStyles";

/** Fixed bottom bar on small screens: lowest price and a jump to the booking card. Hidden on desktop. */
export function MobileBookingBar({ services }: { services: Service[] }) {
  if (services.length === 0) return null;
  const lowestPriceCents = Math.min(...services.map((service) => service.priceCents));
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white shadow-raised lg:hidden [html[data-booking-step='details']_&]:hidden">
      <div className="container-site flex items-center justify-between gap-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <p className="min-w-0 text-base font-bold text-ink">{copy.stickyBar.from(formatPrice(lowestPriceCents))}</p>
        <a
          href="#reservar"
          aria-label={copy.stickyBar.ctaLabel}
          className={`${buttonClass("primary", "md")} min-h-12 shrink-0 sm:px-6 sm:text-lg`}
        >
          {copy.stickyBar.cta}
        </a>
      </div>
    </div>
  );
}
