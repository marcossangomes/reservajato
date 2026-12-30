import { Fragment, Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Spinner } from "@/components/booking/Spinner";
import { JsonLd, buildFaqJsonLd } from "@/components/seo/JsonLd";
import { CarWashDirectorySearch } from "@/components/site/CarWashDirectorySearch";
import { SiteShell } from "@/components/site/SiteShell";
import { buttonClass } from "@/components/ui/buttonStyles";
import { CheckIcon, ChevronDownIcon } from "@/components/ui/icons";
import { normalizeSearchText as normalizeCityKey } from "@/lib/text";
import { listPublicCarWashes, listPublicCities } from "@/server/public/carWash";
import { homeCopy } from "./home-copy";
import { SITE_NAME, SITE_URL } from "./site";

function hasQueryValue(value: string | string[] | undefined): boolean {
  const raw = Array.isArray(value) ? value[0] : value;
  return Boolean(raw?.trim());
}

export async function generateMetadata({ searchParams }: PageProps<"/">): Promise<Metadata> {
  const resolved = await searchParams;
  const hasFilter = hasQueryValue(resolved.q) || hasQueryValue(resolved.city) || hasQueryValue(resolved.view);

  return {
    title: { absolute: homeCopy.meta.title },
    description: homeCopy.meta.description,
    alternates: { canonical: "/" },
    openGraph: {
      title: homeCopy.meta.title,
      description: homeCopy.meta.description,
      url: "/",
    },
    ...(hasFilter ? { robots: { index: false, follow: true } } : {}),
  };
}

const websiteJsonLd: Record<string, unknown> = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: SITE_NAME,
  url: SITE_URL,
  potentialAction: {
    "@type": "SearchAction",
    target: `${SITE_URL}/?q={search_term_string}`,
    "query-input": "required name=search_term_string",
  },
};

export default function Home({ searchParams }: PageProps<"/">) {
  const { how, partners, faq, finalCta } = homeCopy;

  return (
    <SiteShell hasPrimaryCta showInstallHint>
      <JsonLd data={websiteJsonLd} />
      <JsonLd data={buildFaqJsonLd(faq.items)} />
      <Suspense fallback={<MarketplaceFallback />}>
        <MarketplaceHeroAndDirectory searchParams={searchParams} />
      </Suspense>

      {/* How it works for drivers */}
      <section id="como-funciona" className="bg-white py-section-sm md:py-section">
        <div className="container-site">
          <h2 className="text-3xl font-extrabold tracking-tight">{how.title}</h2>
          <p className="mt-2 max-w-2xl text-lg text-muted">{how.subtitle}</p>
          <ol className="mt-10 grid gap-6 md:grid-cols-3">
            {how.steps.map((step, index) => (
              <li key={step.title} className="rounded-card border border-line bg-surface p-6">
                <span className="flex size-11 items-center justify-center rounded-full bg-brand-700 text-lg font-extrabold text-white">
                  {index + 1}
                </span>
                <h3 className="mt-4 text-xl font-bold">{step.title}</h3>
                <p className="mt-2 text-muted">{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Partner callout */}
      <section className="bg-surface py-section-sm">
        <div className="container-site">
          <div className="flex flex-col justify-between gap-6 rounded-card border border-line bg-white p-6 shadow-card md:flex-row md:items-center sm:p-8">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-wider text-brand-700">{partners.eyebrow}</p>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-ink">{partners.title}</h2>
              <p className="mt-2 text-muted">{partners.text}</p>
            </div>
            <Link href="/para-lava-jatos" className={`${buttonClass("secondary", "lg")} shrink-0`}>
              {partners.cta}
            </Link>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="perguntas" className="bg-white py-section-sm md:py-section">
        <div className="container-site grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
          <h2 className="text-3xl font-extrabold tracking-tight">{faq.title}</h2>
          <div className="flex flex-col gap-3">
            {faq.items.map((item) => (
              <details
                key={item.question}
                className="group rounded-card border border-line bg-white open:bg-surface"
              >
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded-card px-5 py-3 text-lg font-bold [&::-webkit-details-marker]:hidden">
                  {item.question}
                  <ChevronDownIcon className="shrink-0 transition-transform group-open:rotate-180" />
                </summary>
                <p className="px-5 pb-5 text-muted">{item.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="px-4 pb-section-sm sm:px-6 md:pb-section">
        <div className="mx-auto max-w-site rounded-panel bg-brand-600 px-6 py-12 text-center text-white sm:px-12">
          <h2 className="mx-auto max-w-2xl text-balance text-3xl font-extrabold tracking-tight">
            {finalCta.title.split("lava-jato").map((part, index, parts) => (
              <Fragment key={index}>
                {part}
                {index < parts.length - 1 && <span className="whitespace-nowrap">lava-jato</span>}
              </Fragment>
            ))}
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-lg text-brand-100">{finalCta.text}</p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Link
              href="/cadastro"
              className="inline-flex min-h-12 items-center justify-center rounded-control bg-white px-6 text-lg font-bold text-brand-700 hover:bg-brand-50"
            >
              {finalCta.button}
            </Link>
            <Link
              href="/entrar"
              className="inline-flex min-h-12 items-center justify-center rounded-control border border-white/70 px-6 text-lg font-semibold text-white hover:bg-white/10"
            >
              {finalCta.login}
            </Link>
          </div>
        </div>
      </section>
    </SiteShell>
  );
}

function MarketplaceFallback() {
  const { hero } = homeCopy;

  return (
    <>
      <section className="border-b border-line bg-white">
        <div className="container-site py-10 md:py-14">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-wider text-brand-700">{hero.badge}</p>
            <h1 className="mt-3 text-4xl font-extrabold leading-tight tracking-tight text-ink sm:text-display">
              {hero.headline}
            </h1>
            <p className="mt-4 max-w-2xl text-lg text-muted sm:text-xl">{hero.subheadline}</p>
            <ul className="mt-6 flex flex-col gap-2 text-slate-800 sm:flex-row sm:flex-wrap sm:gap-x-6">
              {hero.points.map((point) => (
                <li key={point} className="flex items-center gap-2 font-semibold">
                  <CheckIcon className="shrink-0 text-brand-700" />
                  {point}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
      <section className="bg-surface py-section-sm">
        <div className="container-site">
          <Spinner label={homeCopy.directory.loading} />
        </div>
      </section>
    </>
  );
}

async function MarketplaceHeroAndDirectory({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  await connection();
  const resolved = await searchParams;
  const rawQuery = Array.isArray(resolved.q) ? resolved.q[0] : resolved.q;
  const rawCity = Array.isArray(resolved.city) ? resolved.city[0] : resolved.city;
  const rawView = Array.isArray(resolved.view) ? resolved.view[0] : resolved.view;
  const query = rawQuery?.trim() ?? "";
  const city = rawCity?.trim() ?? "";
  const initialView = rawView?.trim() === "map" ? "map" : "list";

  const [carWashes, cities] = await Promise.all([
    listPublicCarWashes({ query, city }),
    listPublicCities(),
  ]);

  const matchedCity = city
    ? cities.find((item) => normalizeCityKey(item.city) === normalizeCityKey(city))
    : undefined;
  const selectedCityValue = matchedCity?.city ?? city;

  return (
    <CarWashDirectorySearch
      initialCarWashes={carWashes}
      cities={cities}
      initialQuery={query}
      initialCity={selectedCityValue}
      initialView={initialView}
    />
  );
}
