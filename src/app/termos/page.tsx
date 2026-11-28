import type { Metadata } from "next";
import { LegalPage } from "@/components/site/LegalPage";
import { termsOfUse } from "../legal-copy";
import { SITE_NAME } from "../site";

export const metadata: Metadata = {
  title: termsOfUse.title,
  description: termsOfUse.description,
  alternates: { canonical: "/termos" },
  openGraph: {
    title: `${termsOfUse.title} · ${SITE_NAME}`,
    description: termsOfUse.description,
    url: "/termos",
  },
};

export default function TermsPage() {
  return <LegalPage document={termsOfUse} />;
}
