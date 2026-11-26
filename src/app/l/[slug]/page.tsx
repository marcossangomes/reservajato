import { Suspense } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { BookingFlow } from "@/components/booking/BookingFlow";
import { CarWashUnavailable } from "@/components/booking/CarWashUnavailable";
import { LoadError } from "@/components/booking/LoadError";
import { Spinner } from "@/components/booking/Spinner";
import type { CarWashData } from "./_lib/api";
import { loadCarWash } from "./_lib/server";
import { copy } from "./copy";

export async function generateMetadata({
  params,
}: PageProps<"/l/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  try {
    const data = await loadCarWash(slug);
    if (data) return { title: `Reserve seu horário - ${data.carWash.name}` };
  } catch {
    // Fall through to the generic title.
  }
  return { title: "Reserve seu horário" };
}

export default function PublicBookingPage(props: PageProps<"/l/[slug]">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col bg-white px-4 py-4 text-slate-900">
      <Suspense fallback={<Spinner label={copy.loading} />}>
        <CarWashLoader params={props.params} />
      </Suspense>
    </main>
  );
}

async function CarWashLoader({
  params,
}: {
  params: PageProps<"/l/[slug]">["params"];
}) {
  const { slug } = await params;

  let data: CarWashData | null;
  try {
    data = await loadCarWash(slug);
  } catch {
    return <LoadError message={copy.genericError} />;
  }
  if (!data) notFound();

  if (!data.carWash.acceptingBookings) {
    return <CarWashUnavailable name={data.carWash.name} />;
  }
  return <BookingFlow slug={slug} data={data} />;
}
