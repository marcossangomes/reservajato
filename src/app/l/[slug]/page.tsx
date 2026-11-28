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
import { PublicFooter } from "@/components/carwash/PublicFooter";
import type { CarWashData } from "./_lib/api";
import { buildCarWashWhatsappUrl, formatLocation } from "./_lib/contact";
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
  };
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
  return {
    title: copy.title(profile.name),
    description: copy.description(profile.name, profile.place),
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
  return (
    <>
      <CarWashHeader carWash={carWash} />
      <main className="container-site grid flex-1 gap-6 py-6 lg:grid-cols-[minmax(0,1fr)_440px] lg:items-start lg:gap-10 lg:py-10">
        <section
          aria-label={copy.bookingCard.title}
          className="rounded-card border border-line bg-white p-5 shadow-raised lg:sticky lg:top-24 lg:order-2 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto"
        >
          {carWash.acceptingBookings ? (
            <BookingFlow slug={slug} data={data} />
          ) : (
            <CarWashUnavailable whatsappUrl={buildCarWashWhatsappUrl(carWash)} />
          )}
        </section>
        <div className="lg:order-1">
          <CarWashInfo carWash={carWash} services={data.services} businessHours={data.businessHours} />
        </div>
      </main>
      <PublicFooter />
    </>
  );
}
