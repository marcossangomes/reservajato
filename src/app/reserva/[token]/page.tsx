import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { AppMessageOnMount } from "@/components/app-bridge/AppMessageOnMount";
import { AppPushBridge } from "@/components/app-bridge/AppPushBridge";
import { Spinner } from "@/components/booking/Spinner";
import { CarWashBar } from "@/components/carwash/CarWashBar";
import { PublicFooter } from "@/components/carwash/PublicFooter";
import { loadBooking } from "./_lib/server";
import { ManageBooking } from "./ManageBooking";
import { manageCopy } from "./copy";

// The link is private: keep it out of search engines and do not leak it through the Referer header.
export const metadata: Metadata = {
  title: manageCopy.title,
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

// One placeholder param so the route is prerendered; real tokens render on first request.
export function generateStaticParams() {
  return [{ token: "_" }];
}

export default async function BookingPage({ params }: PageProps<"/reserva/[token]">) {
  const { token } = await params;
  return (
    <div className="flex flex-1 flex-col bg-surface">
      <Suspense
        fallback={
          <div className="container-site flex-1 py-8">
            <Spinner label={manageCopy.loading} />
          </div>
        }
      >
        <BookingContent token={token} />
      </Suspense>
    </div>
  );
}

async function BookingContent({ token }: { token: string }) {
  // The booking depends on the current time (expiry, cancel window): read it at request time only.
  // A missing or expired link already gets a real 404 from src/proxy.ts before rendering.
  await connection();
  const booking = await loadBooking(token);
  if (!booking) notFound();
  return (
    <>
      <CarWashBar name={booking.carWash.name} slug={booking.carWash.slug} />
      <main className="container-site flex-1 py-6 md:py-10">
        <ManageBooking token={token} initial={booking} />
      </main>
      <PublicFooter />
      <AppMessageOnMount
        message={{
          type: "booking-viewed",
          bookingToken: token,
          carWashName: booking.carWash.name,
          startsAt: booking.startsAt,
          timezone: booking.carWash.timezone,
          status: booking.status,
        }}
      />
      <AppPushBridge bookingToken={token} />
    </>
  );
}
