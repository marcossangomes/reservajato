"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { homeCopy } from "@/app/home-copy";
import { formatPrice } from "@/app/l/[slug]/_lib/format";
import { formatLocation } from "@/app/l/[slug]/_lib/contact";
import { buttonClass } from "@/components/ui/buttonStyles";
import { CloseIcon } from "@/components/ui/icons";
import type { PublicCarWashSummary } from "@/server/public/carWash";

const distanceKmFormatter = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** Same `distanceKm` value as the list, formatted "2,3 km de você" / "850 m de você". */
export function formatMapDistance(distanceKm: number): string {
  const { map } = homeCopy.directory;
  if (distanceKm > 0 && distanceKm < 1) {
    const meters = Math.round((distanceKm * 1000) / 10) * 10;
    return map.distanceMeters(Math.max(10, meters));
  }
  return map.distanceKm(distanceKmFormatter.format(distanceKm));
}

/** "R$ 40" for whole amounts, "R$ 40,50" otherwise. */
function formatShortPrice(priceCents: number): string {
  return formatPrice(priceCents).replace(/,00$/, "");
}

interface MapPinCardProps {
  carWash: PublicCarWashSummary;
  onClose: () => void;
}

/** Content of the selected pin: bottom sheet on mobile, popup on desktop. */
export function MapPinCard({ carWash, onClose }: MapPinCardProps) {
  const { map: copy } = homeCopy.directory;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const headingId = `map-card-${carWash.slug}`;
  const isUnclaimed = carWash.status !== "ACTIVE";
  const place = carWash.neighborhood ?? formatLocation({ ...carWash, neighborhood: null });

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [carWash.slug]);

  return (
    <div role="dialog" aria-modal="false" aria-labelledby={headingId} className="relative p-4">
      <button
        type="button"
        onClick={onClose}
        aria-label={copy.closeCard}
        className="absolute right-1.5 top-1.5 inline-flex size-11 items-center justify-center rounded-control text-muted hover:bg-surface hover:text-ink"
      >
        <CloseIcon className="size-5" />
      </button>
      <h3 id={headingId} ref={headingRef} tabIndex={-1} className="line-clamp-2 pr-12 text-lg font-bold text-ink outline-none">
        {carWash.name}
      </h3>
      {(carWash.distanceKm != null || place) && (
        <p className="mt-1 text-sm text-muted">
          {carWash.distanceKm != null && (
            <span className="font-semibold tabular-nums text-ink">{formatMapDistance(carWash.distanceKm)}</span>
          )}
          {carWash.distanceKm != null && place && " · "}
          {place}
        </p>
      )}
      {isUnclaimed ? (
        <>
          <span className="mt-2 inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-800">
            {copy.unclaimedBadge}
          </span>
          <Link href={`/l/${carWash.slug}`} className={`${buttonClass("secondary", "lg")} mt-4 h-12 w-full`}>
            {copy.profileCta}
          </Link>
        </>
      ) : (
        <>
          {carWash.minPriceCents != null && carWash.serviceCount > 0 && (
            <p className="mt-1 text-sm text-muted">
              {copy.fromPrice}{" "}
              <span className="font-bold tabular-nums text-ink">{formatShortPrice(carWash.minPriceCents)}</span>
            </p>
          )}
          <Link
            href={`/l/${carWash.slug}`}
            className={`${buttonClass("primary", "lg").replace("shadow-brand", "")} mt-4 h-12 w-full`}
          >
            {copy.bookCta}
          </Link>
        </>
      )}
    </div>
  );
}
