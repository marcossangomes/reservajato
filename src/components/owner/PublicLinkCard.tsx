"use client";

import { useState } from "react";
import { ownerCopy } from "@/app/dashboard/copy";
import { WhatsappIcon } from "@/components/ui/icons";
import { buttonClass } from "@/components/ui/buttonStyles";
import { SecondaryButton } from "./FormField";
import { useCarWash } from "./OwnerContext";
import { useReadiness } from "./ReadinessContext";

export function PublicLinkCard() {
  const carWash = useCarWash();
  const readiness = useReadiness();
  const notReady = readiness.status === "ready" && !readiness.acceptingBookings;
  const [copied, setCopied] = useState(false);
  const path = `/l/${carWash.slug}`;

  // The real origin is only read on click, so server and client render the same text.
  const fullUrl = () => `${window.location.origin}${path}`;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(fullUrl());
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt(ownerCopy.agenda.copyLink, fullUrl());
    }
  }

  function shareUrl() {
    return `https://wa.me/?text=${encodeURIComponent(ownerCopy.agenda.shareText(fullUrl()))}`;
  }

  return (
    <section className="mt-6 rounded-card border border-line bg-white p-5 shadow-card">
      <h2 className="font-bold">{ownerCopy.agenda.publicLink}</h2>
      <p className="mt-1 break-all text-slate-800">reservajato.com.br{path}</p>
      {notReady && (
        <p className="mt-2 rounded-control bg-warning-100 px-3 py-2 font-semibold text-warning-800">
          {ownerCopy.setup.notReadyWarning}
        </p>
      )}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <SecondaryButton type="button" onClick={copyLink} className="flex-1">
          {copied ? ownerCopy.agenda.copied : ownerCopy.agenda.copyLink}
        </SecondaryButton>
        <button
          type="button"
          onClick={() => window.open(shareUrl(), "_blank", "noopener,noreferrer")}
          className={`${buttonClass("whatsapp", "lg")} flex-1`}
        >
          <WhatsappIcon />
          {ownerCopy.agenda.share}
        </button>
      </div>
      <p role="status" className="sr-only">
        {copied ? ownerCopy.agenda.copied : ""}
      </p>
    </section>
  );
}
