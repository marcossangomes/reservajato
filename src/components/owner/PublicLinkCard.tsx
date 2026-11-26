"use client";

import { useState } from "react";
import { ownerCopy } from "@/app/dashboard/copy";
import { SecondaryButton } from "./FormField";
import { useCarWash } from "./OwnerContext";

export function PublicLinkCard() {
  const carWash = useCarWash();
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
    <section className="mt-6 rounded-xl border-2 border-slate-300 p-4">
      <h2 className="font-bold">{ownerCopy.agenda.publicLink}</h2>
      <p className="mt-1 break-all text-slate-800">lavajato.app{path}</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <SecondaryButton type="button" onClick={copyLink} className="flex-1">
          {copied ? ownerCopy.agenda.copied : ownerCopy.agenda.copyLink}
        </SecondaryButton>
        <button
          type="button"
          onClick={() => window.open(shareUrl(), "_blank", "noopener,noreferrer")}
          className="min-h-12 flex-1 rounded-xl bg-green-800 px-4 font-bold text-white"
        >
          {ownerCopy.agenda.share}
        </button>
      </div>
      <p role="status" className="sr-only">
        {copied ? ownerCopy.agenda.copied : ""}
      </p>
    </section>
  );
}
