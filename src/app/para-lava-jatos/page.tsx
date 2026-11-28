import { Fragment } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { JsonLd, buildFaqJsonLd } from "@/components/seo/JsonLd";
import { PhonePreview } from "@/components/site/PhonePreview";
import { SiteShell } from "@/components/site/SiteShell";
import { buttonClass } from "@/components/ui/buttonStyles";
import { CheckIcon, ChevronDownIcon } from "@/components/ui/icons";
import { partnerCopy } from "./copy";

export const metadata: Metadata = {
  title: { absolute: partnerCopy.meta.title },
  description: partnerCopy.meta.description,
  alternates: { canonical: "/para-lava-jatos" },
  openGraph: {
    title: partnerCopy.meta.title,
    description: partnerCopy.meta.description,
    url: "/para-lava-jatos",
  },
};

export default function ForCarWashesPage() {
  const { hero, how, benefits, faq, finalCta } = partnerCopy;

  return (
    <SiteShell hasPrimaryCta>
      <JsonLd data={buildFaqJsonLd(faq.items)} />
      {/* Hero */}
      <section className="overflow-hidden bg-white">
        <div className="container-site grid items-center gap-10 py-10 md:py-14 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16 lg:py-16">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-brand-700">{hero.badge}</p>
            <h1 className="mt-3 text-4xl font-extrabold leading-tight tracking-tight text-ink sm:text-display">
              {hero.headline}
            </h1>
            <p className="mt-4 max-w-xl text-lg text-muted sm:text-xl">{hero.subheadline}</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href="/cadastro" className={buttonClass("primary", "lg")}>
                {hero.primaryCta}
              </Link>
              <Link href="#como-funciona" className={buttonClass("secondary", "lg")}>
                {hero.secondaryCta}
              </Link>
            </div>
            <ul className="mt-8 flex flex-col gap-2 text-slate-800 sm:flex-row sm:flex-wrap sm:gap-x-6">
              {hero.points.map((point) => (
                <li key={point} className="flex items-center gap-2 font-semibold">
                  <CheckIcon className="shrink-0 text-brand-700" />
                  {point}
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-col items-center gap-3">
            <PhonePreview />
            <p className="text-sm text-muted">{hero.previewCaption}</p>
          </div>
        </div>
      </section>

      {/* How it works */}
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

      {/* Benefits */}
      <section className="bg-surface py-section-sm md:py-section">
        <div className="container-site">
          <h2 className="text-3xl font-extrabold tracking-tight">{benefits.title}</h2>
          <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {benefits.items.map((item) => (
              <li key={item.title} className="rounded-card border border-line bg-white p-6 shadow-card">
                <span className="flex size-10 items-center justify-center rounded-control bg-brand-50 text-brand-700">
                  <CheckIcon />
                </span>
                <h3 className="mt-4 text-lg font-bold">{item.title}</h3>
                <p className="mt-2 text-muted">{item.text}</p>
              </li>
            ))}
          </ul>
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
