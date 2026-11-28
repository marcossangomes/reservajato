import Link from "next/link";
import type { Metadata } from "next";
import { OperationWalkthrough } from "@/components/site/OperationWalkthrough";
import { SiteShell } from "@/components/site/SiteShell";
import { CheckIcon } from "@/components/ui/icons";
import { howItWorksCopy } from "./copy";

export const metadata: Metadata = {
  title: { absolute: howItWorksCopy.meta.title },
  description: howItWorksCopy.meta.description,
  alternates: { canonical: "/como-funciona" },
  openGraph: {
    title: howItWorksCopy.meta.title,
    description: howItWorksCopy.meta.description,
    url: "/como-funciona",
    images: [
      {
        url: "/brand/og-image.png",
        width: 1200,
        height: 630,
        alt: "Reservajato",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: howItWorksCopy.meta.title,
    description: howItWorksCopy.meta.description,
    images: ["/brand/og-image.png"],
  },
};

export default function HowItWorksPage() {
  const { hero, walkthrough, goldenRules, finalCta } = howItWorksCopy;

  return (
    <SiteShell hasPrimaryCta>
      {/* Block 1 — Explanatory Hero */}
      <section className="border-b border-line bg-white py-section-sm sm:py-14">
        <div className="container-site">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-wider text-brand-700">
              {hero.badge}
            </p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-ink sm:text-headline">
              {hero.headline}
            </h1>
            <p className="mt-3 max-w-2xl text-base text-muted sm:text-lg">
              {hero.subheadline}
            </p>

            <ul className="mt-6 flex flex-col gap-2 text-ink sm:flex-row sm:flex-wrap sm:gap-x-6">
              {hero.points.map((point) => (
                <li key={point} className="flex items-center gap-2 text-sm font-semibold">
                  <CheckIcon className="shrink-0 text-brand-700" />
                  {point}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Block 2 — Interactive Operation Walkthrough Simulator */}
      <section id="simulador" className="bg-surface py-section-sm sm:py-section">
        <div className="container-site">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-wider text-brand-700">
              {walkthrough.eyebrow}
            </p>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
              {walkthrough.title}
            </h2>
            <p className="mt-2 text-base text-muted sm:text-lg">{walkthrough.subtitle}</p>
          </div>

          <div className="mt-6">
            <OperationWalkthrough />
          </div>
        </div>
      </section>

      {/* Block 3 — Summary of the 6 Golden Rules of the Operation */}
      <section
        id="regras-de-ouro"
        className="border-t border-line bg-white py-section-sm sm:py-section"
      >
        <div className="container-site">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-wider text-brand-700">
              {goldenRules.eyebrow}
            </p>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
              {goldenRules.title}
            </h2>
            <p className="mt-2 text-base text-muted sm:text-lg">{goldenRules.subtitle}</p>
          </div>

          <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {goldenRules.items.map((rule) => (
              <li
                key={rule.number}
                className="rounded-card border border-line bg-white p-5 shadow-card"
              >
                <div className="flex items-center gap-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-brand-200 bg-brand-50 text-sm font-extrabold text-brand-800">
                    {rule.number}
                  </span>
                  <h3 className="text-lg font-bold text-ink">{rule.title}</h3>
                </div>
                <p className="mt-3 text-sm font-medium leading-relaxed text-muted">
                  {rule.text}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Block 4 — Final CTA (single primary solid button bg-brand-600) */}
      <section className="border-t border-line bg-surface py-section-sm sm:py-16">
        <div className="container-site">
          <div className="flex flex-col items-start justify-between gap-6 rounded-panel border border-line bg-white p-6 shadow-card sm:flex-row sm:items-center sm:p-8">
            <div className="max-w-2xl">
              <h2 className="text-xl font-extrabold tracking-tight text-ink sm:text-2xl">
                {finalCta.title}
              </h2>
              <p className="mt-1 text-base text-muted">{finalCta.text}</p>
            </div>
            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              <Link
                href="/"
                className="inline-flex h-12 min-h-11 items-center justify-center gap-2 rounded-control bg-brand-600 px-6 text-base font-semibold text-white shadow-brand transition hover:bg-brand-700 active:bg-brand-800"
              >
                {finalCta.primaryButton}
              </Link>
              <Link
                href="/para-lava-jatos"
                className="inline-flex h-12 min-h-11 items-center justify-center gap-2 rounded-control border border-line-strong bg-white px-5 text-base font-semibold text-brand-700 transition hover:bg-brand-50"
              >
                {finalCta.secondaryButton}
              </Link>
            </div>
          </div>
        </div>
      </section>
    </SiteShell>
  );
}
