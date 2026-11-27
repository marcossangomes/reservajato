import type { Metadata } from "next";
import { LegalPage } from "@/components/site/LegalPage";
import { termsOfUse } from "../legal-copy";

export const metadata: Metadata = {
  title: termsOfUse.title,
  description: termsOfUse.description,
};

export default function TermsPage() {
  return <LegalPage document={termsOfUse} />;
}
