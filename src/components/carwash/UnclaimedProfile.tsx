"use client";

import Link from "next/link";
import { useState } from "react";
import { sendInterest } from "@/app/_lib/claims";
import type { CarWash } from "@/app/l/[slug]/_lib/api";
import { buildMapUrl, formatAddress } from "@/app/l/[slug]/_lib/contact";
import { copy } from "@/app/l/[slug]/copy";
import { buttonClass } from "@/components/ui/buttonStyles";
import { MapPinIcon } from "@/components/ui/icons";
import { Avatar } from "./CarWashHeader";

/**
 * Public profile of a car wash that has no owner yet (UNCLAIMED / CLAIM_PENDING).
 * No services and no booking bar: only the identity, the interest button and the owner call.
 */
export function UnclaimedProfile({ carWash }: { carWash: CarWash }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const address = formatAddress(carWash);
  const text = copy.unclaimed;

  async function handleInterest() {
    if (state === "sending" || state === "sent") return;
    setState("sending");
    try {
      await sendInterest(carWash.slug);
      setState("sent");
    } catch {
      setState("error");
    }
  }

  return (
    <>
      <header className="border-b border-line bg-white">
        <div className="container-site flex items-center gap-3 py-4 sm:gap-4 sm:py-5">
          <Avatar name={carWash.name} size="lg" />
          <div className="min-w-0 flex-1">
            <h1 className="line-clamp-2 text-2xl leading-tight text-ink sm:text-headline">{carWash.name}</h1>
            {address && <p className="text-sm text-muted">{address}</p>}
            {address && (
              <a
                href={buildMapUrl(address)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-800 underline underline-offset-4"
              >
                <MapPinIcon className="size-4 shrink-0" />
                {text.viewMap}
              </a>
            )}
          </div>
        </div>
      </header>

      <main className="container-site flex flex-1 flex-col gap-5 py-6 lg:max-w-2xl lg:py-10">
        <section className="rounded-card border border-line bg-white p-5 shadow-card sm:p-6">
          <p className="inline-block rounded-full bg-slate-100 px-3 py-1 text-sm font-bold text-slate-800">
            {text.badge}
          </p>
          <button
            type="button"
            onClick={handleInterest}
            disabled={state === "sending" || state === "sent"}
            className={`${buttonClass("secondary", "lg")} mt-4 w-full`}
          >
            {text.wantToBook}
          </button>
          <div aria-live="polite">
            {state === "sent" && <p className="mt-3 font-semibold text-success-700">{text.interestSent}</p>}
            {state === "error" && <p className="mt-3 font-medium text-danger-800">{text.interestError}</p>}
          </div>
          {!!carWash.interestCount && (
            <p className="mt-2 text-sm text-muted">{text.interestCount(carWash.interestCount)}</p>
          )}
        </section>

        <section className="rounded-card border-2 border-brand-600 bg-brand-50 p-5 sm:p-6">
          <h2 className="text-xl font-extrabold text-ink">{text.ownerTitle}</h2>
          <p className="mt-1 text-slate-800">{text.ownerText}</p>
          <Link href={`/ativar/${carWash.slug}`} className={`${buttonClass("primary", "lg")} mt-4 w-full`}>
            {text.ownerCta}
          </Link>
        </section>

        <Link
          href={`/remover/${carWash.slug}`}
          className="flex min-h-11 items-center justify-center text-sm text-muted underline underline-offset-4"
        >
          {text.remove}
        </Link>
      </main>
    </>
  );
}
