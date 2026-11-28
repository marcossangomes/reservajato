import type { Metadata } from "next";
import { LegalPage } from "@/components/site/LegalPage";
import { privacyPolicy } from "../legal-copy";
import { SITE_NAME } from "../site";

export const metadata: Metadata = {
  title: privacyPolicy.title,
  description: privacyPolicy.description,
  alternates: { canonical: "/privacidade" },
  openGraph: {
    title: `${privacyPolicy.title} · ${SITE_NAME}`,
    description: privacyPolicy.description,
    url: "/privacidade",
  },
};

export default function PrivacyPage() {
  return <LegalPage document={privacyPolicy} />;
}
