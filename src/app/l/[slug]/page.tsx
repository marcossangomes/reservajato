import { Suspense } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { connection } from "next/server";
import { BookingFlow } from "@/components/booking/BookingFlow";
import { CarWashUnavailable } from "@/components/booking/CarWashUnavailable";
import { LoadError } from "@/components/booking/LoadError";
import { Spinner } from "@/components/booking/Spinner";
import { CarWashHeader } from "@/components/carwash/CarWashHeader";
import { CarWashInfo } from "@/components/carwash/InfoSections";
import { MobileBookingBar } from "@/components/carwash/MobileBookingBar";
import { UnclaimedProfile } from "@/components/carwash/UnclaimedProfile";
import { PublicFooter } from "@/components/carwash/PublicFooter";
import { IosInstallHint } from "@/components/pwa/IosInstallHint";
import { JsonLd } from "@/components/seo/JsonLd";
import { SITE_NAME, SITE_URL } from "@/app/site";
import { isActiveCarWashData, type CarWash, type CarWashData } from "./_lib/api";
import { buildCarWashWhatsappUrl, buildInstagramUrl, formatLocation } from "./_lib/contact";
import { loadCarWash } from "./_lib/server";
import { copy } from "./copy";

/**
 * Lookup used to decide 404 vs. page and to build the metadata.
 * It is cached for a few minutes ("use cache") on purpose: with Cache Components the
 * response only gets a 404 status when notFound() runs while the page is being prerendered,
 * before streaming starts. A request-time check inside Suspense would answer 200.
 * Only identity data lives here; services and availability stay uncached.
 */
async function getCarWashProfile(slug: string) {
  "use cache";
  cacheLife("minutes");
  // The backend invalidates this tag whenever the owner changes profile, services, hours, etc.
  cacheTag(`car-wash:${slug}`);
  const data = await loadCarWash(slug);
  if (!data) return null;
  const { carWash } = data;
  return {
    name: carWash.name,
    place: formatLocation(carWash),
    unclaimed: isUnclaimed(carWash.status),
  };
}

/** Car washes without an owner get a different page and stay out of search engines. */
function isUnclaimed(status: CarWash["status"]): boolean {
  return status === "UNCLAIMED" || status === "CLAIM_PENDING";
}

// One placeholder param so the route is prerendered; real slugs are rendered on first request.
export function generateStaticParams() {
  return [{ slug: "_" }];
}

export async function generateMetadata({
  params,
}: PageProps<"/l/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const profile = await getCarWashProfile(slug);
  if (!profile) notFound();
  const url = `/l/${slug}`;
  if (profile.unclaimed) {
    const description = copy.unclaimed.description(profile.name, profile.place);
    return {
      title: profile.name,
      description,
      alternates: { canonical: url },
      robots: { index: false, follow: false },
    };
  }
  const title = copy.title(profile.name);
  const description = copy.description(profile.name, profile.place);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title: `${title} · ${SITE_NAME}`,
      description,
      url,
    },
  };
}

export default async function PublicBookingPage({ params }: PageProps<"/l/[slug]">) {
  const { slug } = await params;
  const profile = await getCarWashProfile(slug);
  if (!profile) notFound();

  return (
    <div className="flex flex-1 flex-col bg-surface">
      <Suspense fallback={<PageSkeleton />}>
        <CarWashContent slug={slug} />
      </Suspense>
    </div>
  );
}

function PageSkeleton() {
  return (
    <>
      <div className="h-[88px] border-b border-line bg-white" />
      <div className="container-site flex-1 py-10">
        <Spinner label={copy.loading} />
      </div>
    </>
  );
}

const SCHEMA_WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

function buildAutoWashJsonLd(data: CarWashData): Record<string, unknown> {
  const { carWash, services } = data;
  const hours = data.businessHours ?? carWash.businessHours ?? [];
  const prices = services.map((s) => s.priceCents);
  const formatBrl = (cents: number) => `R$ ${(cents / 100).toFixed(2).replace(".", ",")}`;
  const priceRange =
    prices.length > 0
      ? Math.min(...prices) === Math.max(...prices)
        ? formatBrl(Math.min(...prices))
        : `${formatBrl(Math.min(...prices))} - ${formatBrl(Math.max(...prices))}`
      : undefined;

  return {
    "@context": "https://schema.org",
    "@type": "AutoWash",
    name: carWash.name,
    url: `${SITE_URL}/l/${carWash.slug}`,
    description: carWash.about || copy.description(carWash.name, formatLocation(carWash)),
    ...(carWash.ownerWhatsapp ? { telephone: `+55${carWash.ownerWhatsapp}` } : {}),
    ...(carWash.instagram ? { sameAs: [buildInstagramUrl(carWash.instagram)] } : {}),
    ...(carWash.city && carWash.state
      ? {
          address: {
            "@type": "PostalAddress",
            ...(carWash.addressLine ? { streetAddress: carWash.addressLine } : {}),
            addressLocality: carWash.city,
            addressRegion: carWash.state,
            addressCountry: "BR",
          },
        }
      : {}),
    ...(hours.length > 0
      ? {
          openingHoursSpecification: hours
            .filter((h) => h.weekday >= 0 && h.weekday <= 6)
            .map((h) => ({
              "@type": "OpeningHoursSpecification",
              dayOfWeek: SCHEMA_WEEKDAYS[h.weekday],
              opens: h.opensAt,
              closes: h.closesAt,
            })),
        }
      : {}),
    ...(priceRange ? { priceRange } : {}),
    ...(services.length > 0
      ? {
          makesOffer: services.map((s) => ({
            "@type": "Offer",
            priceCurrency: "BRL",
            price: (s.priceCents / 100).toFixed(2),
            itemOffered: {
              "@type": "Service",
              name: s.name,
            },
          })),
        }
      : {}),
  };
}

async function CarWashContent({ slug }: { slug: string }) {
  // Everything below depends on "now" (open today, free days): render per request, not at prerender.
  await connection();
  let data: CarWashData | null;
  try {
    data = await loadCarWash(slug);
  } catch {
    return (
      <div className="container-site flex-1 py-10">
        <LoadError message={copy.genericError} />
      </div>
    );
  }
  if (!data) notFound();

  const { carWash } = data;
  if (isUnclaimed(carWash.status)) {
    return (
      <>
        <UnclaimedProfile carWash={carWash} />
        <PublicFooter />
      </>
    );
  }
  return (
    <>
      <JsonLd data={buildAutoWashJsonLd(data)} />
      <CarWashHeader carWash={carWash} businessHours={data.businessHours} />
      <IosInstallHint />
      <main className="container-site grid flex-1 grid-cols-[minmax(0,1fr)] gap-6 py-6 pb-28 lg:grid-cols-[minmax(0,1fr)_440px] lg:items-start lg:gap-10 lg:py-10 lg:pb-10">
        <section
          id="reservar"
          aria-label={copy.bookingCard.title}
          className="min-w-0 rounded-card border border-line bg-white p-5 shadow-raised scroll-mt-4 lg:sticky lg:top-24 lg:order-2 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto"
        >
          {carWash.acceptingBookings && isActiveCarWashData(data) ? (
            <BookingFlow slug={slug} data={data} />
          ) : (
            <CarWashUnavailable whatsappUrl={buildCarWashWhatsappUrl(carWash)} />
          )}
        </section>
        <div className="min-w-0 lg:order-1">
          <CarWashInfo carWash={carWash} services={data.services} businessHours={data.businessHours} showServices={!carWash.acceptingBookings} />
        </div>
      </main>
      {carWash.acceptingBookings && <MobileBookingBar services={data.services} />}
      <PublicFooter />
    </>
  );
}
