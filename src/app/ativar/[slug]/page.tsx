import { Suspense } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { connection } from "next/server";
import { claimCopy } from "@/app/_lib/claim-copy";
import { loadCarWash } from "@/app/l/[slug]/_lib/server";
import { ClaimFlow } from "@/components/claim/ClaimFlow";
import { SiteShell } from "@/components/site/SiteShell";

export const metadata: Metadata = {
  title: claimCopy.activate.metaTitle,
  robots: { index: false, follow: false },
};

export default function Page({ params }: PageProps<"/ativar/[slug]">) {
  return (
    <SiteShell tone="soft">
      <div className="container-site py-8 sm:py-12">
        <div className="mx-auto w-full max-w-[480px] rounded-card border border-line bg-white p-6 shadow-raised sm:p-8">
          <Suspense fallback={<p role="status">{claimCopy.loading}</p>}>
            <ClaimContent params={params} />
          </Suspense>
        </div>
      </div>
    </SiteShell>
  );
}

async function ClaimContent({ params }: { params: PageProps<"/ativar/[slug]">["params"] }) {
  // Reads the live profile status: render per request, not at prerender.
  await connection();
  const { slug } = await params;
  const data = await loadCarWash(slug);
  if (!data) notFound();
  const { carWash } = data;
  // Only profiles without an owner can be activated or removed.
  if (carWash.status !== "UNCLAIMED" && carWash.status !== "CLAIM_PENDING") notFound();
  return <ClaimFlow mode="activate" slug={slug} carWashName={carWash.name} />;
}
